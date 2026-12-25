import assert from 'node:assert/strict';
import { test } from 'node:test';
import { docx, format, lib, memoryStore, note, para, paragraphs, plan, readParts, table } from './helpers.mjs';

const template = lib.DocxTemplate.open(docx(para('Dear {client}, total {total}.')));
const clients = (count) => Array.from({ length: count }, (_, i) => note(`Client ${i + 1}`, { client: `Client <${i + 1}>`, total: i }));
const write = (files, store, options = {}, using = template) =>
	lib.writeFiles(using, files, store, { unlocked: true, folder: 'Out', signal: { cancelled: false }, ...options });

for (const count of [1, 30, 300]) {
	test(`fills ${count} notes, one valid file each with its own values`, async () => {
		const store = memoryStore();
		const seen = [];
		const result = await write(plan(template, clients(count)), store, { onProgress: (done, total) => seen.push([done, total]) });
		assert.equal(result.written.length, count);
		assert.deepEqual(result.failed, []);
		assert.equal(result.cancelled, false);
		assert.equal(store.files.size, count);
		assert.deepEqual(seen.at(-1), [count, count]);
		for (let i = 1; i <= count; i++) {
			const xml = readParts(store.files.get(`Out/Client ${i}.docx`))['word/document.xml'];
			assert.deepEqual(paragraphs(xml), [`Dear Client <${i}>, total ${i - 1}.`]);
		}
	});
}

test('cancel stops after the current file and keeps what is done', async () => {
	const store = memoryStore();
	const signal = { cancelled: false };
	const result = await write(plan(template, clients(300)), store, {
		signal,
		onProgress: (done) => {
			if (done === 12) signal.cancelled = true;
		},
	});
	assert.equal(result.cancelled, true);
	assert.equal(result.written.length, 12);
	assert.equal(store.files.size, 12);
});

test('the free version writes one file at most, whatever is asked', async () => {
	for (const count of [2, 30, 300]) {
		const store = memoryStore();
		await assert.rejects(write(plan(template, clients(count)), store, { unlocked: false }), lib.LockedError);
		assert.equal(store.files.size, 0);
	}
	const store = memoryStore();
	const one = await write(plan(template, clients(1)), store, { unlocked: false });
	assert.equal(one.written.length, 1);
	assert.equal(store.files.size, 1);
});

test('the free version does not repeat table rows', async () => {
	const rows = lib.DocxTemplate.open(docx(table(['{items[]}'])));
	const files = plan(rows, [note('A', { items: ['x', 'y'] })]);
	assert.equal(files[0].rows, 2);
	for (const [unlocked, expected] of [[false, ['x, y']], [true, ['x', 'y']]]) {
		const store = memoryStore();
		await write(files, store, { unlocked }, rows);
		assert.deepEqual(paragraphs(readParts(store.files.get('Out/A.docx'))['word/document.xml']), expected);
	}
});

test('existing files are never replaced', async () => {
	const store = memoryStore({ 'Out/client 1.docx': 'mine', 'Out/Client 1 (2).docx': 'mine too' });
	const result = await write(plan(template, clients(1)), store);
	assert.deepEqual(result.written, ['Out/Client 1 (3).docx']);
	assert.equal(store.files.get('Out/client 1.docx'), 'mine');
	assert.equal(store.files.get('Out/Client 1 (2).docx'), 'mine too');
});

test('a file that appears at the last moment is not replaced', async () => {
	const store = memoryStore();
	const { create } = store;
	let first = true;
	store.create = async (path, data) => {
		if (first) {
			first = false;
			store.files.set(path, 'other program');
		}
		return create(path, data);
	};
	const result = await write(plan(template, clients(1)), store);
	assert.deepEqual(result.written, ['Out/Client 1 (2).docx']);
	assert.equal(store.files.get('Out/Client 1.docx'), 'other program');
});

test('one failed file is reported and the rest are written', async () => {
	const store = memoryStore();
	const { create } = store;
	store.create = async (path, data) => {
		if (path.includes('Client 2.')) throw new Error('Disk is full.');
		return create(path, data);
	};
	const result = await write(plan(template, clients(3)), store);
	assert.equal(result.written.length, 2);
	assert.deepEqual(result.failed, [{ path: 'Out/Client 2.docx', reason: 'Disk is full.' }]);
});

test('duplicate names get a number and are shown in the preview', () => {
	const files = plan(template, [note('a', { client: 'Acme' }), note('b', { client: 'ACME' }), note('c', { client: 'Acme' })], {
		pattern: '{client}',
		taken: new Set(['out/acme.docx']),
	});
	assert.deepEqual(files.map((f) => f.path), ['Out/Acme (2).docx', 'Out/ACME (3).docx', 'Out/Acme (4).docx']);
	assert.ok(files.every((f) => f.renamed));
});

test('illegal, reserved, empty and very long file names', () => {
	const name = (client, pattern = '{client}') => lib.fileNameFor(pattern, note('Fallback', { client }), format());
	assert.equal(name('A/B\\C: "D" <E>?*|#^[x]').name, 'A-B-C- D E-x');
	assert.equal(name('../../secret').name, '-..-secret');
	assert.equal(name('CON').name, 'CON_');
	assert.equal(name('.hidden').name, 'hidden');
	assert.equal(name('a\nb').name, 'a b');
	assert.deepEqual(name('???'), { name: 'Fallback', empty: [], fallback: true });
	assert.deepEqual(name('Acme', '{client} - {date}.docx'), { name: 'Acme', empty: ['{date}'], fallback: false });
	assert.equal(name('Acme', '').name, 'Fallback');
	const long = name('สวัสดี'.repeat(100)).name;
	assert.ok(Buffer.byteLength(long) <= 200 && long.isWellFormed());
	const files = plan(template, [note('a', { client: 'Acme', date: '2026-02-01' })], { pattern: '{client} - {date}' });
	assert.equal(files[0].path, 'Out/Acme - 2026-02-01.docx');
	assert.equal(plan(template, [note('a')], { folder: '' })[0].path, 'a.docx');
});

test('problems are listed before anything is written', () => {
	const rows = lib.DocxTemplate.open(docx(para('{client} {email} {address}') + table(['{a[]}', '{b[]}'])));
	const [bad, bare, good] = plan(rows, [
		note('bad', { client: 'x', email: '', address: { city: 'y' }, a: [1, 2], b: [1] }),
		note('bare'),
		note('good', { client: 'x', email: 'e', address: 'a', a: [1], b: [2] }),
	]);
	assert.deepEqual(bad.problems, [
		'Empty: {email}',
		'Holds nested values that cannot be shown as text: {address}',
		'The lists for the repeating rows have different lengths.',
	]);
	assert.equal(bare.problems[0], 'This note has no properties.');
	assert.match(bare.problems[1], /Missing: \{client\}, \{email\}, \{address\}, \{a\[\]\}/);
	assert.deepEqual(good.problems, []);
});

test('rows of a base keep their order, across groups, each note once', () => {
	const entry = (path) => ({ file: { path } });
	const [a, b, c] = ['z.md', 'a.md', 'm.md'].map(entry);
	assert.deepEqual(lib.rowsInOrder([{ entries: [a, b] }, { entries: [c, a] }]), [a, b, c]);
});
