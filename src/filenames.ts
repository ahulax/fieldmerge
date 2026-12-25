import { findMarkers } from './markers';
import type { FormatOptions, NoteSource } from './types';
import { resolveField } from './values';

/** Leaves room for " (123).docx" under the 255 byte limit of common file systems. */
const MAX_BYTES = 200;
const RESERVED = /^(?:con|prn|aux|nul|com\d|lpt\d)$/i;

function shorten(name: string): string {
	const encoder = new TextEncoder();
	let result = '';
	let size = 0;
	for (const char of name) {
		size += encoder.encode(char).length;
		if (size > MAX_BYTES) break;
		result += char;
	}
	return result;
}

/** Removes everything that Windows, macOS, Linux or a note link cannot have in a file name. */
export function cleanFileName(name: string): string {
	const cleaned = Array.from(name.normalize('NFC'))
		.map((char) => ((char.codePointAt(0) ?? 0) < 0x20 ? ' ' : char))
		.join('')
		.replace(/[\\/:|]/g, '-')
		.replace(/[*?"<>#^[\]]/g, '')
		.replace(/\s+/g, ' ')
		.trim()
		.replace(/^\.+/, '');
	const short = shorten(cleaned).trim();
	return RESERVED.test(short) ? `${short}_` : short;
}

export interface FileName {
	name: string;
	/** Markers in the pattern that had no value for this note. */
	empty: string[];
	/** True when nothing was left and the note name was used instead. */
	fallback: boolean;
}

/** Turns a pattern such as "{client} - {date}" into a file name without extension. */
export function fileNameFor(pattern: string, source: NoteSource, options: FormatOptions): FileName {
	const empty: string[] = [];
	let name = pattern.replace(/\.docx\s*$/i, '');
	for (const { marker, start, end } of findMarkers(name).reverse()) {
		const { text } = resolveField(marker, source, options, 'filename');
		if (text === '') empty.unshift(marker.label);
		name = name.slice(0, start) + text + name.slice(end);
	}
	name = cleanFileName(name);
	// "Acme - " with an empty date becomes "Acme".
	if (empty.length > 0) name = name.replace(/^[\s\-_,]+|[\s\-_,]+$/g, '');
	if (name !== '') return { name, empty, fallback: false };
	return { name: cleanFileName(source.basename) || 'Document', empty, fallback: true };
}

/** Compares names the way macOS and Windows do. */
export function nameKey(path: string): string {
	return path.normalize('NFC').toLowerCase();
}

/** Adds " (2)", " (3)" and so on until the path is free. */
export function freePath(folder: string, name: string, taken: ReadonlySet<string>): string {
	const base = folder === '' || folder === '/' ? name : `${folder}/${name}`;
	let path = `${base}.docx`;
	for (let n = 2; taken.has(nameKey(path)); n++) path = `${base} (${n}).docx`;
	return path;
}
