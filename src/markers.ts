import type { Marker } from './types';

/** Matches {name} and also {{name}}, which other tools use. */
const MARKER = /\{\{([^{}\n]{1,200})\}\}|\{([^{}\n]{1,200})\}/g;
const LIST = /^(.+?)\s*\[\s*\](?:\.(.+))?$/;

export interface MarkerMatch {
	marker: Marker;
	start: number;
	end: number;
}

export function parseMarker(inner: string): Marker | null {
	const name = inner.replace(/\s+/g, ' ').trim();
	if (!/[\p{L}\p{N}]/u.test(name)) return null;
	const list = LIST.exec(name);
	if (list?.[1] === undefined) return { label: `{${name}}`, name, list: false };
	const sub = list[2]?.trim();
	const label = `{${list[1]}[]${sub ? `.${sub}` : ''}}`;
	return { label, name: list[1], list: true, ...(sub ? { sub } : {}) };
}

export function findMarkers(text: string): MarkerMatch[] {
	const found: MarkerMatch[] = [];
	for (const match of text.matchAll(MARKER)) {
		const marker = parseMarker(match[1] ?? match[2] ?? '');
		if (marker) found.push({ marker, start: match.index, end: match.index + match[0].length });
	}
	return found;
}

/** Returns the text around a "{" or "}" that has no partner, or null when all is well. */
export function findUnclosed(text: string): string | null {
	const rest = text.replace(MARKER, (match) => ' '.repeat(match.length));
	const at = rest.search(/[{}]/);
	if (at < 0) return null;
	return text.slice(Math.max(0, at - 10), at + 30).replace(/\s+/g, ' ').trim();
}
