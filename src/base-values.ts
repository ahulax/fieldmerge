import { BooleanValue, ListValue, NotNullValue, type Value } from 'obsidian';

/**
 * Turns a value of a base into a plain one. Empty values and formula errors become undefined,
 * so that an error text never ends up in a document.
 */
export function plainValue(value: Value | null): unknown {
	if (!(value instanceof NotNullValue)) return undefined;
	if (value instanceof BooleanValue) return value.isTruthy();
	if (value instanceof ListValue) return Array.from({ length: value.length() }, (_, index) => plainValue(value.get(index)));
	return value.toString();
}
