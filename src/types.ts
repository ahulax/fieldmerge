/** A marker found in a template, such as {client} or {items[]}. */
export interface Marker {
	/** How the marker is shown to the user, for example "{items[]}". */
	label: string;
	/** The property name, without braces and without []. */
	name: string;
	/** True for {items[]}: the table row repeats for each list item. */
	list: boolean;
	/** For {items[].price}: the key inside each list item. */
	sub?: string;
}

export type FieldStatus = 'ok' | 'empty' | 'missing' | 'unsupported';

/** The value that goes into the document for one marker. */
export interface FieldValue {
	text: string;
	items: string[];
	status: FieldStatus;
}

/** One note (or one row of a base) that can fill a template. */
export interface NoteSource {
	path: string;
	basename: string;
	folder: string;
	props: Record<string, unknown>;
	/** Extra values that are not note properties, such as base formulas. */
	extra?: (name: string) => unknown;
}

export interface FormatOptions {
	/** Moment format, or an empty string to keep dates as written. */
	dateFormat: string;
	yesText: string;
	noText: string;
	whenMissing: 'blank' | 'keep';
	/** Formats an ISO date. Passed in so that the logic has no dependency on the app. */
	formatDate: (iso: string, format: string) => string;
	/** Today as YYYY-MM-DD. */
	today: string;
}
