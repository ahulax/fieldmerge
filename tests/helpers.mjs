import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { build } from 'esbuild';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import moment from 'moment';

globalThis.DOMParser = DOMParser;
globalThis.XMLSerializer = XMLSerializer;

const here = path.dirname(fileURLToPath(import.meta.url));
const cache = path.join(here, '..', 'node_modules', '.cache');
await mkdir(cache, { recursive: true });
const bundle = path.join(cache, `fieldmerge-test-${process.pid}.mjs`);
await build({
	entryPoints: [path.join(here, 'entry.ts')],
	bundle: true,
	format: 'esm',
	platform: 'node',
	outfile: bundle,
	alias: { obsidian: path.join(here, 'obsidian-stub.mjs') },
	external: ['moment', 'fflate'],
	logLevel: 'error',
});
export const lib = await import(pathToFileURL(bundle).href);

export const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml';

export const run = (text, props = '') => `<w:r>${props && `<w:rPr>${props}</w:rPr>`}<w:t>${text}</w:t></w:r>`;
export const para = (...runs) => `<w:p>${runs.map((r) => (r.startsWith('<') ? r : run(r))).join('')}</w:p>`;
export const table = (...rows) =>
	`<w:tbl><w:tblPr/><w:tblGrid/>${rows.map((cells) => `<w:tr>${cells.map((c) => `<w:tc>${c.startsWith('<') ? c : para(c)}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`;

/** Builds a small .docx. Extra parts: { header1: xml, footer1: xml, footnotes: xml }. */
export function docx(body, extra = {}) {
	const kinds = { header: 'hdr', footer: 'ftr', footnotes: 'footnotes' };
	const files = {
		'[Content_Types].xml':
			'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
			`<Override PartName="/word/document.xml" ContentType="${TYPE}.document.main+xml"/>` +
			Object.keys(extra).map((name) => `<Override PartName="/word/${name}.xml" ContentType="${TYPE}.${name.replace(/\d+$/, '')}+xml"/>`).join('') +
			'</Types>',
		'_rels/.rels':
			'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
		'word/document.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${W}" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"><w:body>${body}<w:sectPr/></w:body></w:document>`,
	};
	for (const [name, xml] of Object.entries(extra)) {
		const tag = kinds[name.replace(/\d+$/, '')];
		files[`word/${name}.xml`] = `<w:${tag} xmlns:w="${W}">${xml}</w:${tag}>`;
	}
	return zipSync(Object.fromEntries(Object.entries(files).map(([name, xml]) => [name, strToU8(xml)])));
}

/** Unzips a result, parses every XML part strictly and returns the parts. */
export function readParts(bytes) {
	const parts = {};
	for (const [name, data] of Object.entries(unzipSync(new Uint8Array(bytes)))) {
		const text = strFromU8(data);
		if (/\.(xml|rels)$/.test(name)) {
			new DOMParser({
				onError: (level, message) => {
					throw new Error(`${name}: ${level} ${message}`);
				},
			}).parseFromString(text, 'application/xml');
		}
		parts[name] = text;
	}
	return parts;
}

/** Text of each paragraph in one part. Breaks and tabs become \n and \t. */
export function paragraphs(xml) {
	const doc = new DOMParser().parseFromString(xml, 'application/xml');
	const text = (node) => {
		if (node.localName === 't') return node.textContent;
		if (node.localName === 'br') return '\n';
		if (node.localName === 'tab') return '\t';
		return Array.from(node.childNodes ?? []).map(text).join('');
	};
	return Array.from(doc.getElementsByTagNameNS(W, 'p')).map(text);
}

export const format = (changes = {}) => ({
	dateFormat: 'D MMMM YYYY',
	yesText: 'Yes',
	noText: 'No',
	whenMissing: 'blank',
	today: '2026-12-25',
	formatDate: (iso, pattern) => moment.parseZone(iso).format(pattern),
	...changes,
});

export const note = (basename, props = {}, extra) => ({ path: `Clients/${basename}.md`, basename, folder: 'Clients', props, extra });

export function plan(template, notes, changes = {}) {
	return lib.planFiles(template, notes, { pattern: '{file.name}', folder: 'Out', taken: new Set(), format: format(), ...changes });
}

/** Fills one template from one note and returns the paragraph texts of the body. */
export function fill(bytes, props, { repeatRows = true, part = 'word/document.xml', ...options } = {}) {
	const template = lib.DocxTemplate.open(bytes);
	const source = note('Note', props);
	const result = template.render((marker) => lib.resolveField(marker, source, format(options)), { repeatRows });
	return paragraphs(readParts(result)[part]);
}

/** An in-memory vault that refuses to overwrite, as the app does. */
export function memoryStore(existing = {}) {
	const files = new Map(Object.entries(existing));
	const find = (path) => [...files.keys()].find((key) => key.toLowerCase() === path.toLowerCase());
	return {
		files,
		exists: async (path) => find(path) !== undefined,
		ensureFolder: async () => {},
		create: async (path, data) => {
			if (find(path) !== undefined) throw new Error('File already exists.');
			files.set(path, data);
		},
	};
}

export async function tempDir() {
	return mkdtemp(path.join(tmpdir(), 'fieldmerge-'));
}
export { writeFile, path };
