import { TemplateError, type DocxTemplate } from './docx/template';
import { fileNameFor, freePath, nameKey } from './filenames';
import type { FieldValue, FormatOptions, Marker, NoteSource } from './types';
import { resolveField } from './values';

export interface PlannedFile {
	source: NoteSource;
	/** Full path in the vault, including .docx. */
	path: string;
	fields: { marker: Marker; value: FieldValue }[];
	/** Things the user should look at before saving. */
	problems: string[];
	/** True when " (2)" was added because the name was in use. */
	renamed: boolean;
	/** How many rows the largest repeating list gives. */
	rows: number;
}

export interface PlanOptions {
	pattern: string;
	folder: string;
	/** Paths already in use, as made by nameKey. */
	taken: ReadonlySet<string>;
	format: FormatOptions;
}

function labels(fields: PlannedFile['fields'], status: FieldValue['status']): string {
	return fields
		.filter((field) => field.value.status === status)
		.map((field) => field.marker.label)
		.join(', ');
}

/** Works out every file name, value and problem. Writes nothing. */
export function planFiles(template: DocxTemplate, sources: NoteSource[], options: PlanOptions): PlannedFile[] {
	const taken = new Set(options.taken);
	return sources.map((source) => {
		const fields = template.markers.map((marker) => ({ marker, value: resolveField(marker, source, options.format) }));
		const problems: string[] = [];
		const missing = labels(fields, 'missing');
		const empty = labels(fields, 'empty');
		const nested = labels(fields, 'unsupported');
		if (Object.keys(source.props).length === 0) problems.push('This note has no properties.');
		if (missing) problems.push(`Missing: ${missing}`);
		if (empty) problems.push(`Empty: ${empty}`);
		if (nested) problems.push(`Holds nested values that cannot be shown as text: ${nested}`);

		const inRows = new Set(template.rowMarkers.map((marker) => marker.label));
		const lengths = fields
			.filter((field) => inRows.has(field.marker.label) && field.value.status === 'ok')
			.map((field) => field.value.items.length);
		if (new Set(lengths).size > 1) problems.push('The lists for the repeating rows have different lengths.');

		const name = fileNameFor(options.pattern, source, options.format);
		if (name.fallback && options.pattern.trim() !== '') problems.push('The file name was empty, so the note name is used.');
		else if (name.empty.length > 0) problems.push(`File name without: ${name.empty.join(', ')}`);
		const path = freePath(options.folder, name.name, taken);
		const renamed = path !== freePath(options.folder, name.name, new Set());
		taken.add(nameKey(path));
		return { source, path, fields, problems, renamed, rows: Math.max(0, ...lengths) };
	});
}

/** The few file operations the merge needs. The app gives the real one, tests give a fake one. */
export interface FileStore {
	exists(path: string): Promise<boolean>;
	ensureFolder(path: string): Promise<void>;
	/** Must fail when the path already exists. */
	create(path: string, data: ArrayBuffer): Promise<void>;
}

export interface WriteOptions {
	unlocked: boolean;
	folder: string;
	signal: { cancelled: boolean };
	onProgress?: (done: number, total: number) => void;
	/** Lets the screen update between files. */
	pause?: () => Promise<void>;
}

export interface WriteResult {
	written: string[];
	failed: { path: string; reason: string }[];
	cancelled: boolean;
}

export class LockedError extends Error {
	constructor() {
		super('Filling more than one note at a time needs the full version.');
	}
}

export function reasonText(error: unknown): string {
	return error instanceof Error && error.message ? error.message : 'Unknown problem.';
}

async function createWithoutOverwrite(store: FileStore, wanted: string, data: ArrayBuffer): Promise<string> {
	const base = wanted.replace(/\.docx$/, '');
	for (let n = 1; n < 10000; n++) {
		const path = n === 1 ? wanted : `${base} (${n}).docx`;
		if (await store.exists(path)) continue;
		try {
			await store.create(path, data);
			return path;
		} catch (error) {
			// Another program made the same file a moment ago: try the next name.
			if (!(await store.exists(path))) throw error;
			if (!/exist/i.test(reasonText(error))) throw error;
		}
	}
	throw new Error('No free file name was found.');
}

/**
 * Writes the planned files, one after the other. This is the only place that creates documents.
 * The free version stops here when more than one file is asked for.
 */
export async function writeFiles(
	template: DocxTemplate,
	files: PlannedFile[],
	store: FileStore,
	options: WriteOptions,
): Promise<WriteResult> {
	if (!options.unlocked && files.length > 1) throw new LockedError();
	const result: WriteResult = { written: [], failed: [], cancelled: false };
	if (files.length === 0) return result;
	await store.ensureFolder(options.folder);
	for (const [index, file] of files.entries()) {
		if (options.signal.cancelled) {
			result.cancelled = true;
			break;
		}
		try {
			const values = new Map(file.fields.map((field) => [field.marker.label, field.value]));
			const lookup = (marker: Marker): FieldValue => {
				const value = values.get(marker.label);
				if (!value) throw new TemplateError(`No value was prepared for ${marker.label}.`);
				return value;
			};
			const bytes = template.render(lookup, { repeatRows: options.unlocked });
			result.written.push(await createWithoutOverwrite(store, file.path, bytes.buffer));
		} catch (error) {
			result.failed.push({ path: file.path, reason: reasonText(error) });
		}
		options.onProgress?.(index + 1, files.length);
		await options.pause?.();
	}
	return result;
}
