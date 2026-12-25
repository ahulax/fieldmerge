import { strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { findMarkers, findUnclosed } from '../markers';
import type { FieldValue, Marker } from '../types';

const XML_NS = 'http://www.w3.org/XML/1998/namespace';
const WORD_NAMESPACES = [
	'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
	'http://purl.oclc.org/ooxml/wordprocessingml/main',
];
const FILLED_PART = /wordprocessingml\.(?:document\.main|header|footer|footnotes|endnotes)\+xml$/;
const MAIN_PART = /wordprocessingml\.document\.main\+xml$/;
const ALREADY_COMPRESSED = /\.(?:png|jpe?g|gif|zip|docx|xlsx|mp4)$/i;
const XML_HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/** An error whose message can be shown to the user as it is. */
export class TemplateError extends Error {}

export type FieldLookup = (marker: Marker) => FieldValue;

interface Segment {
	node: Element | null;
	text: string;
}

function parseXml(xml: string, part: string): Document {
	let doc: Document;
	try {
		doc = new DOMParser().parseFromString(xml, 'application/xml');
	} catch {
		throw new TemplateError(`This Word file is damaged: ${part} cannot be read.`);
	}
	if (doc.getElementsByTagName('parsererror').length > 0) {
		throw new TemplateError(`This Word file is damaged: ${part} cannot be read.`);
	}
	return doc;
}

function decode(bytes: Uint8Array): string {
	const utf16 = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
	return new TextDecoder(utf16).decode(bytes);
}

function childElements(parent: Element): Element[] {
	const found: Element[] = [];
	for (let child = parent.firstChild; child; child = child.nextSibling) {
		if (child.nodeType === 1) found.push(child as Element);
	}
	return found;
}

/** One XML part (body, header, footer, notes) with the operations the merge needs. */
class WordPart {
	private readonly ns: string;
	private readonly prefix: string;

	constructor(private readonly doc: Document) {
		const root = doc.documentElement;
		this.ns = WORD_NAMESPACES.find((ns) => ns === root.namespaceURI) ?? WORD_NAMESPACES[0] ?? '';
		this.prefix = root.prefix ? `${root.prefix}:` : '';
	}

	private all(name: string, within: Document | Element = this.doc): Element[] {
		const list = within.getElementsByTagNameNS(this.ns, name);
		const found: Element[] = [];
		for (let i = 0; i < list.length; i++) {
			const element = list.item(i);
			if (element) found.push(element);
		}
		return found;
	}

	private is(element: Element, name: string): boolean {
		return element.namespaceURI === this.ns && element.localName === name;
	}

	/** Text pieces of one paragraph. Word often splits a marker over several of them. */
	private segments(paragraph: Element): Segment[] {
		const found: Segment[] = [];
		const walk = (parent: Element): void => {
			for (const child of childElements(parent)) {
				if (child.namespaceURI !== this.ns) {
					walk(child);
				} else if (child.localName === 't') {
					found.push({ node: child, text: (child.textContent ?? '').replace(/[\n\t]/g, ' ') });
				} else if (['br', 'cr', 'tab'].includes(child.localName)) {
					if (this.is(parent, 'r')) found.push({ node: null, text: '\n' });
				} else if (!['p', 'pPr', 'rPr'].includes(child.localName)) {
					// A paragraph inside this one (a text box) is handled as its own paragraph.
					walk(child);
				}
			}
		};
		walk(paragraph);
		return found;
	}

	private paragraphText(paragraph: Element): string {
		return this.segments(paragraph)
			.map((segment) => segment.text)
			.join('');
	}

	private closestRow(element: Element): Element | null {
		for (let node = element.parentNode; node; node = node.parentNode) {
			if (node.nodeType === 1 && this.is(node as Element, 'tr')) return node as Element;
		}
		return null;
	}

	paragraphTexts(): { text: string; inRow: boolean }[] {
		return this.all('p').map((p) => ({ text: this.paragraphText(p), inRow: this.closestRow(p) !== null }));
	}

	/** Copies each table row that has {list[]} markers, once per list item. */
	private repeatRows(lookup: FieldLookup): Map<Element, number> {
		const rowOf = new Map<Element, number>();
		// Last row first, so that a table inside a table is ready before its outer row is copied.
		for (const row of this.all('tr').reverse()) {
			const own = this.all('p', row).filter((p) => this.closestRow(p) === row);
			const lists = own.flatMap((p) => findMarkers(this.paragraphText(p))).filter((m) => m.marker.list);
			if (lists.length === 0) continue;
			const count = Math.max(1, ...lists.map((m) => lookup(m.marker).items.length));
			const originals = this.all('p', row);
			let last = row;
			for (let index = 1; index < count; index++) {
				const copy = row.cloneNode(true) as Element;
				this.removeIds(copy);
				const copies = this.all('p', copy);
				originals.forEach((p, i) => {
					const target = copies[i];
					if (target) rowOf.set(target, own.includes(p) ? index : (rowOf.get(p) ?? 0));
				});
				last.parentNode?.insertBefore(copy, last.nextSibling);
				last = copy;
			}
			for (const p of own) rowOf.set(p, 0);
		}
		return rowOf;
	}

	/** Word expects paragraph IDs and bookmarks to be unique, so copies must not keep them. */
	private removeIds(copy: Element): void {
		for (const element of [copy, ...this.all('p', copy), ...this.all('tr', copy)]) {
			for (const attribute of Array.from(element.attributes)) {
				if (/(?:^|:)(?:paraId|textId)$/.test(attribute.name)) element.removeAttributeNode(attribute);
			}
		}
		for (const mark of [...this.all('bookmarkStart', copy), ...this.all('bookmarkEnd', copy)]) {
			mark.parentNode?.removeChild(mark);
		}
	}

	fill(lookup: FieldLookup, repeatRows: boolean): void {
		const rowOf = repeatRows ? this.repeatRows(lookup) : new Map<Element, number>();
		for (const paragraph of this.all('p')) {
			this.fillParagraph(paragraph, (marker) => {
				const value = lookup(marker);
				const index = rowOf.get(paragraph);
				return marker.list && index !== undefined ? (value.items[index] ?? '') : value.text;
			});
		}
	}

	private fillParagraph(paragraph: Element, textFor: (marker: Marker) => string): void {
		const segments = this.segments(paragraph);
		const matches = findMarkers(segments.map((segment) => segment.text).join(''));
		if (matches.length === 0) return;
		const starts: number[] = [];
		segments.reduce((at, segment) => {
			starts.push(at);
			return at + segment.text.length;
		}, 0);
		const changed = new Set<Segment>();
		// Last marker first, so that earlier positions stay correct.
		for (const { marker, start, end } of matches.reverse()) {
			let value = textFor(marker);
			segments.forEach((segment, i) => {
				const from = Math.max(0, start - (starts[i] ?? 0));
				const to = Math.min(segment.text.length, end - (starts[i] ?? 0));
				if (!segment.node || from >= to || (starts[i] ?? 0) >= end) return;
				segment.text = segment.text.slice(0, from) + value + segment.text.slice(to);
				value = '';
				changed.add(segment);
			});
		}
		for (const segment of changed) if (segment.node) this.setText(segment.node, segment.text);
	}

	/** Writes text into a w:t element. Line breaks and tabs need their own elements. */
	private setText(node: Element, text: string): void {
		const parent = node.parentNode;
		if (!parent) return;
		for (const piece of text.split(/([\n\t])/)) {
			if (piece === '') continue;
			const name = piece === '\n' ? 'br' : piece === '\t' ? 'tab' : 't';
			const element = this.doc.createElementNS(this.ns, this.prefix + name);
			if (name === 't') {
				element.setAttributeNS(XML_NS, 'xml:space', 'preserve');
				element.appendChild(this.doc.createTextNode(piece));
			}
			parent.insertBefore(element, node);
		}
		parent.removeChild(node);
	}

	toXml(): string {
		return XML_HEADER + new XMLSerializer().serializeToString(this.doc).replace(/^\s*<\?xml[^>]*\?>\s*/, '');
	}
}

export class DocxTemplate {
	/** Every different marker, in the order it appears. */
	readonly markers: Marker[];
	/** Markers written as {name[]} that sit in a table row. */
	readonly rowMarkers: Marker[];
	/** Plain messages about text that looks like a broken marker. */
	readonly warnings: string[];

	private constructor(
		private readonly files: Record<string, Uint8Array>,
		private readonly parts: Map<string, string>,
	) {
		const markers = new Map<string, Marker>();
		const rowMarkers = new Map<string, Marker>();
		const warnings = new Set<string>();
		for (const [name, xml] of parts) {
			for (const { text, inRow } of new WordPart(parseXml(xml, name)).paragraphTexts()) {
				for (const { marker } of findMarkers(text)) {
					if (!markers.has(marker.label)) markers.set(marker.label, marker);
					if (marker.list && inRow) rowMarkers.set(marker.label, marker);
				}
				const unclosed = findUnclosed(text);
				if (unclosed) warnings.add(`A { or } has no partner near "${unclosed}". It stays in the file as it is.`);
			}
		}
		this.markers = [...markers.values()];
		this.rowMarkers = [...rowMarkers.values()];
		this.warnings = [...warnings];
	}

	static open(data: ArrayBuffer | Uint8Array): DocxTemplate {
		const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
		if (bytes.length === 0) throw new TemplateError('This Word file is empty.');
		if (bytes[0] === 0xd0 && bytes[1] === 0xcf) {
			throw new TemplateError('This file has a password or is in the old .doc format. Save it in Word as a normal .docx file.');
		}
		let files: Record<string, Uint8Array>;
		try {
			files = unzipSync(bytes);
		} catch {
			throw new TemplateError('This is not a Word .docx file, or it is damaged.');
		}
		const types = files['[Content_Types].xml'];
		if (!types) throw new TemplateError('This is not a Word .docx file.');

		const names: string[] = [];
		let hasMain = false;
		const overrides = parseXml(decode(types), 'the file list').getElementsByTagNameNS('*', 'Override');
		for (let i = 0; i < overrides.length; i++) {
			const type = overrides.item(i)?.getAttribute('ContentType') ?? '';
			const name = (overrides.item(i)?.getAttribute('PartName') ?? '').replace(/^\//, '');
			if (!FILLED_PART.test(type) || !files[name]) continue;
			if (MAIN_PART.test(type)) {
				hasMain = true;
				names.unshift(name);
			} else names.push(name);
		}
		if (!hasMain) throw new TemplateError('This file has no Word text in it. Save it in Word as a normal .docx file.');
		const parts = new Map(names.map((name) => [name, decode(files[name] ?? new Uint8Array())]));
		return new DocxTemplate(files, parts);
	}

	/** Returns a new Word file. The template itself is never changed. */
	render(lookup: FieldLookup, options: { repeatRows: boolean }): Uint8Array<ArrayBuffer> {
		const output: Zippable = {};
		for (const [name, bytes] of Object.entries(this.files)) {
			if (name.endsWith('/')) continue;
			const xml = this.parts.get(name);
			if (xml === undefined) {
				output[name] = [bytes, { level: ALREADY_COMPRESSED.test(name) ? 0 : 6 }];
				continue;
			}
			const part = new WordPart(parseXml(xml, name));
			part.fill(lookup, options.repeatRows);
			output[name] = strToU8(part.toXml());
		}
		return zipSync(output);
	}
}
