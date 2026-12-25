import type { FieldStatus, FieldValue, FormatOptions, Marker, NoteSource } from './types';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const WIKILINK = /!?\[\[([^[\]]+)\]\]/g;

function normalizeName(name: string): string {
	return name.normalize('NFC').replace(/\s+/g, ' ').trim();
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Date);
}

/** Finds a key: exact match first, then without regard to upper and lower case. */
function readKey(record: Record<string, unknown>, name: string): unknown {
	const wanted = normalizeName(name);
	const keys = Object.keys(record);
	const key =
		keys.find((k) => normalizeName(k) === wanted) ??
		keys.find((k) => normalizeName(k).toLowerCase() === wanted.toLowerCase());
	return key === undefined ? undefined : record[key];
}

function readPath(record: Record<string, unknown>, name: string): unknown {
	const direct = readKey(record, name);
	if (direct !== undefined) return direct;
	const dot = name.indexOf('.');
	if (dot <= 0) return undefined;
	const parent = readKey(record, name.slice(0, dot));
	return isRecord(parent) ? readPath(parent, name.slice(dot + 1)) : undefined;
}

/** Raw value for a marker name. Returns undefined when the note does not have it. */
export function lookup(source: NoteSource, name: string, today: string): unknown {
	const own = readPath(source.props, name);
	if (own !== undefined) return own;
	const lower = normalizeName(name).toLowerCase();
	if (lower === 'file.name') return source.basename;
	if (lower === 'file.folder') return source.folder;
	if (lower === 'today') return today;
	if (lower.startsWith('note.')) return readPath(source.props, name.trim().slice(5));
	return source.extra?.(name.trim());
}

/** [[Folder/Note|Alias]] becomes "Alias", [[Folder/Note]] becomes "Note". */
export function linkText(text: string): string {
	return text.replace(WIKILINK, (_match, inner: string) => {
		const bar = inner.indexOf('|');
		if (bar >= 0) return inner.slice(bar + 1).trim();
		const hash = inner.indexOf('#');
		const target = hash > 0 ? inner.slice(0, hash) : inner.replace(/^#+/, '');
		return (target.split('/').pop() ?? target).replace(/\.md$/i, '').trim();
	});
}

/** True for characters that XML 1.0 allows. */
function isAllowed(code: number): boolean {
	if (code < 0x20) return code === 0x09 || code === 0x0a || code === 0x0d;
	return !(code >= 0xd800 && code <= 0xdfff) && code !== 0xfffe && code !== 0xffff;
}

function cleanText(text: string): string {
	return Array.from(text)
		.filter((char) => isAllowed(char.codePointAt(0) ?? 0))
		.join('')
		.replace(/\r\n?/g, '\n')
		.trim();
}

function numberText(value: number): string {
	if (!Number.isFinite(value)) return '';
	// Hides rounding noise such as 0.1 + 0.2 = 0.30000000000000004.
	return String(Number.isInteger(value) ? value : Number(value.toPrecision(15)));
}

type Target = 'document' | 'filename';

function dateText(iso: string, options: FormatOptions, target: Target): string {
	if (target === 'filename') return iso.slice(0, 10);
	if (options.dateFormat.trim() === '') return iso;
	const format = iso.length > 10 ? `${options.dateFormat} HH:mm` : options.dateFormat;
	return options.formatDate(iso, format);
}

function scalarText(value: unknown, options: FormatOptions, target: Target): string {
	if (typeof value === 'string') {
		const text = cleanText(linkText(value));
		return ISO_DATE.test(text) ? dateText(text, options, target) : text;
	}
	if (typeof value === 'number') return numberText(value);
	if (typeof value === 'boolean') return value ? options.yesText : options.noText;
	if (value instanceof Date && !Number.isNaN(value.getTime())) {
		return dateText(value.toISOString().slice(0, 10), options, target);
	}
	return '';
}

function hasNested(value: unknown): boolean {
	return Array.isArray(value) ? value.some((item) => isRecord(item) || Array.isArray(item)) : isRecord(value);
}

/** Works out the text for one marker from one note. */
export function resolveField(
	marker: Marker,
	source: NoteSource,
	options: FormatOptions,
	target: Target = 'document',
): FieldValue {
	const raw = lookup(source, marker.name, options.today);
	const list: unknown[] = Array.isArray(raw) ? raw : raw === undefined || raw === null ? [] : [raw];
	const { sub } = marker;
	const values = sub === undefined ? list : list.map((item) => (isRecord(item) ? readPath(item, sub) : undefined));
	const items = values.map((item) => scalarText(item, options, target));
	const text = items.filter((item) => item !== '').join(', ');

	let status: FieldStatus = 'ok';
	if (raw === undefined) status = 'missing';
	else if (hasNested(sub === undefined ? raw : values)) status = 'unsupported';
	else if (text === '') status = 'empty';

	if (text === '' && target === 'document' && options.whenMissing === 'keep') {
		return { text: marker.label, items: [marker.label], status };
	}
	return { text, items, status };
}
