import assert from 'node:assert/strict';
import { test } from 'node:test';
import { format, lib, note } from './helpers.mjs';

const value = (props, name, options, target) => lib.resolveField(lib.parseMarker(name), note('Acme Ltd', props), format(options), target);
const text = (raw, options, target) => value({ v: raw }, 'v', options, target).text;

test('missing and empty values are told apart', () => {
	assert.equal(value({}, 'v').status, 'missing');
	for (const empty of [null, '', '   ', [], [null, '']]) assert.equal(value({ v: empty }, 'v').status, 'empty', JSON.stringify(empty));
	assert.equal(value({ v: 0 }, 'v').status, 'ok');
	assert.equal(value({ v: false }, 'v').status, 'ok');
	assert.equal(value({}, 'v', { whenMissing: 'keep' }).text, '{v}');
	assert.equal(value({}, 'v').text, '');
});

test('numbers and checkboxes', () => {
	assert.equal(text(0), '0');
	assert.equal(text(1200.5), '1200.5');
	assert.equal(text(0.1 + 0.2), '0.3');
	assert.equal(text(12345678901), '12345678901');
	assert.equal(text(true), 'Yes');
	assert.equal(text(false, { noText: 'Nein' }), 'Nein');
});

test('dates', () => {
	assert.equal(text('2026-02-01'), '1 February 2026');
	assert.equal(text('2026-02-01', { dateFormat: 'DD.MM.YYYY' }), '01.02.2026');
	assert.equal(text('2026-02-01', { dateFormat: '' }), '2026-02-01');
	assert.equal(text('2026-02-01T09:30:00'), '1 February 2026 09:30');
	assert.equal(text('2026-02-01T23:30:00+07:00'), '1 February 2026 23:30');
	assert.equal(text('2026-02-01', {}, 'filename'), '2026-02-01');
	assert.equal(text('Invoice 2026-02-01'), 'Invoice 2026-02-01');
});

test('lists and links', () => {
	assert.equal(text(['a', 2, true, null, '2026-02-01']), 'a, 2, Yes, 1 February 2026');
	assert.equal(text('[[Clients/Acme Ltd]]'), 'Acme Ltd');
	assert.equal(text('[[Clients/Acme Ltd|Acme]] and [[B#Part]]'), 'Acme and B');
	assert.equal(text(['[[A]]', '[[x/B.md]]']), 'A, B');
	assert.equal(text('plain [text](url)'), 'plain [text](url)');
});

test('nested values are flagged and can be reached with a dot', () => {
	assert.equal(value({ address: { City: 'Rome' } }, 'address').status, 'unsupported');
	assert.equal(value({ address: { City: 'Rome' } }, 'address.city').text, 'Rome');
	assert.equal(value({ 'a.b': 'x' }, 'a.b').text, 'x');
});

test('property names ignore case and extra spaces, an exact name wins', () => {
	assert.equal(value({ 'Client Name': 'x' }, ' client  name ').text, 'x');
	assert.equal(value({ CLIENT: 'big', client: 'small' }, 'client').text, 'small');
});

test('built-in names and base formulas', () => {
	assert.equal(value({}, 'file.name').text, 'Acme Ltd');
	assert.equal(value({}, 'today').text, '25 December 2026');
	assert.equal(value({ today: 'mine' }, 'today').text, 'mine');
	const source = note('A', {}, (name) => (name === 'formula.total' ? '42' : undefined));
	assert.equal(lib.resolveField(lib.parseMarker('formula.total'), source, format()).text, '42');
	assert.equal(lib.resolveField(lib.parseMarker('formula.other'), source, format()).status, 'missing');
});

test('values of a base: errors and empty values never become text', () => {
	const { plainValue, BooleanValue, FormulaError, ListValue, NullValue, NumberValue } = lib;
	assert.equal(plainValue(null), undefined);
	assert.equal(plainValue(new NullValue()), undefined);
	assert.equal(plainValue(new FormulaError('Error: Cannot find function')), undefined);
	assert.equal(plainValue(new BooleanValue(false)), false);
	assert.deepEqual(plainValue(new ListValue([new NumberValue(1), new NullValue(), new BooleanValue(true)])), ['1', undefined, true]);
});

test('markers', () => {
	assert.deepEqual(lib.parseMarker('items[]'), { label: '{items[]}', name: 'items', list: true });
	assert.deepEqual(lib.parseMarker('items [ ].price'), { label: '{items[].price}', name: 'items', list: true, sub: 'price' });
	assert.equal(lib.parseMarker(' - '), null);
	assert.equal(lib.findUnclosed('a {b} c'), null);
	assert.match(lib.findUnclosed('a {b} and {client'), /\{client/);
});
