import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { docx, fill, lib, para, readParts, run, table } from './helpers.mjs';

test('fills a marker in one run', () => {
	assert.deepEqual(fill(docx(para('Dear {client}, hello {client}.')), { client: 'Acme' }), ['Dear Acme, hello Acme.']);
});

test('fills markers that Word split over several runs and keeps the formatting', () => {
	const body = para(run('Dear {cl', '<w:b/>'), '<w:proofErr w:type="spellStart"/>', run('ie', '<w:i/>'), run('nt} and {a', '<w:i/>'), run('ge}', ''), run('!'));
	const bytes = docx(body);
	assert.deepEqual(fill(bytes, { client: 'Acme', age: 7 }), ['Dear Acme and 7!']);
	const template = lib.DocxTemplate.open(bytes);
	const xml = readParts(template.render(() => ({ text: 'X', items: ['X'], status: 'ok' }), { repeatRows: false }))['word/document.xml'];
	assert.match(xml, /<w:b\/><\/w:rPr><w:t xml:space="preserve">Dear X</);
	assert.match(xml, /proofErr/);
});

test('every way to split a marker over two runs works', () => {
	const text = 'A {client name} B';
	for (let i = 1; i < text.length; i++) {
		assert.deepEqual(fill(docx(para(run(text.slice(0, i)), run(text.slice(i)))), { 'client name': 'Zed' }), ['A Zed B'], `split at ${i}`);
	}
	assert.deepEqual(fill(docx(para(...Array.from(text, (c) => run(c)))), { 'client name': 'Zed' }), ['A Zed B']);
});

test('a marker is not joined across a line break or across paragraphs', () => {
	const body = para('<w:r><w:t>{cli</w:t><w:br/><w:t>ent}</w:t></w:r>') + para('{cli') + para('ent}');
	assert.deepEqual(fill(docx(body), { client: 'Acme' }), ['{cli\nent}', '{cli', 'ent}']);
	assert.ok(lib.DocxTemplate.open(docx(body)).warnings.length > 0);
});

test('fills headers, footers, footnotes and table cells', () => {
	const bytes = docx(table(['{client}', 'x'], ['{a', '{city}']), {
		header1: para(run('Head {cli'), run('ent}')),
		header2: para('Second {client}'),
		footer1: para('Foot {city}'),
		footnotes: `<w:footnote w:id="1">${para('Note {city}')}</w:footnote>`,
	});
	const values = { client: 'Acme', city: 'Kraków' };
	assert.deepEqual(fill(bytes, values), ['Acme', 'x', '{a', 'Kraków']);
	assert.deepEqual(fill(bytes, values, { part: 'word/header1.xml' }), ['Head Acme']);
	assert.deepEqual(fill(bytes, values, { part: 'word/header2.xml' }), ['Second Acme']);
	assert.deepEqual(fill(bytes, values, { part: 'word/footer1.xml' }), ['Foot Kraków']);
	assert.deepEqual(fill(bytes, values, { part: 'word/footnotes.xml' }), ['Note Kraków']);
});

test('fills a text box inside a paragraph without mixing the two texts', () => {
	const box = `<w:r><w:pict><w:txbxContent>${para('Box {city}')}</w:txbxContent></w:pict></w:r>`;
	assert.deepEqual(fill(docx(para(run('Out {cli'), box, run('ent}'))), { client: 'Acme', city: 'Rome' }), ['Out AcmeBox Rome', 'Box Rome']);
});

test('special characters stay text: accents, Thai, & and <', () => {
	const value = 'Žofie & Søn <b>"x"</b> สวัสดีครับ 😀 {client}';
	assert.deepEqual(fill(docx(para('[{client}]')), { client: value }), [`[${value}]`]);
	// One name is written with a combined letter, the other with letter plus accent.
	assert.deepEqual(fill(docx(para('{ชื่อ} {Prénom}')), { ชื่อ: 'สมชาย', ['Prénom'.normalize('NFD')]: 'Zoé' }), ['สมชาย Zoé']);
});

test('characters that XML forbids are dropped, line breaks and tabs are kept', () => {
	const forbidden = String.fromCharCode(0, 11);
	const halfPair = String.fromCharCode(0xd800);
	assert.deepEqual(fill(docx(para('{a}')), { a: `one${forbidden}\r\ntwo\tthree${halfPair}\n` }), ['one\ntwo\tthree']);
});

test('double braces work and code-like braces are left alone', () => {
	assert.deepEqual(fill(docx(para('{{client}} { } {}')), { client: 'Acme' }), ['Acme { } {}']);
});

test('repeats a table row for each list item', () => {
	const bytes = docx(table(['Item', 'Price', 'For'], ['{items[]}', '{prices[]}', '{client}'], ['Total', '{total}', '']));
	const props = { items: ['Logo & card', 'Site', 'Ads'], prices: [100, 250.5, 30], client: 'Acme', total: 380.5 };
	assert.deepEqual(fill(bytes, props), ['Item', 'Price', 'For', 'Logo & card', '100', 'Acme', 'Site', '250.5', 'Acme', 'Ads', '30', 'Acme', 'Total', '380.5', '']);
	assert.deepEqual(fill(bytes, props, { repeatRows: false }).slice(3, 6), ['Logo & card, Site, Ads', '100, 250.5, 30', 'Acme']);
});

test('repeating rows: split runs, nested values, uneven lists, single value, empty list', () => {
	const split = docx(table([para(run('{it'), run('ems['), run(']}')), '{n[]}']));
	assert.deepEqual(fill(split, { items: ['a', 'b'], n: [1] }), ['a', '1', 'b', '']);
	assert.deepEqual(fill(split, { items: 'only', n: [] }), ['only', '']);
	assert.deepEqual(fill(split, { items: [], n: null }), ['', '']);
	const nested = docx(table(['{items[].name}', '{items[].price}']));
	assert.deepEqual(fill(nested, { items: [{ name: 'a', price: 1 }, { name: 'b', price: 2 }] }), ['a', '1', 'b', '2']);
});

test('repeating rows in a table inside a table', () => {
	const inner = table(['{b[]}']);
	const bytes = docx(table([`${para('{a[]}')}${inner}${para('')}`]));
	assert.deepEqual(fill(bytes, { a: ['1', '2'], b: ['x', 'y'] }), ['1', 'x', 'y', '', '2', 'x', 'y', '']);
});

test('copied rows do not repeat paragraph IDs or bookmarks', () => {
	const row = '<w:tr w14:paraId="AA" w14:textId="BB"><w:tc><w:p w14:paraId="CC"><w:bookmarkStart w:id="1" w:name="b"/><w:r><w:t>{a[]}</w:t></w:r><w:bookmarkEnd w:id="1"/></w:p></w:tc></w:tr>';
	const template = lib.DocxTemplate.open(docx(`<w:tbl>${row}</w:tbl>`));
	const xml = readParts(template.render(() => ({ text: 'x', items: ['1', '2', '3'], status: 'ok' }), { repeatRows: true }))['word/document.xml'];
	assert.equal(xml.match(/<w:tr/g).length, 3);
	for (const once of ['"AA"', '"CC"', 'bookmarkStart']) assert.equal(xml.split(once).length - 1, 1, once);
});

test('the template bytes are not changed and other parts are copied as they are', () => {
	const bytes = docx(para('{a}'));
	const before = Buffer.from(bytes).toString('hex');
	const parts = readParts(lib.DocxTemplate.open(bytes).render(() => ({ text: 'x', items: [], status: 'ok' }), { repeatRows: true }));
	assert.equal(Buffer.from(bytes).toString('hex'), before);
	assert.equal(parts['_rels/.rels'], readParts(bytes)['_rels/.rels']);
	assert.equal(Object.keys(parts)[0], '[Content_Types].xml');
});

test('files that are not usable give a plain message', () => {
	const open = (bytes) => () => lib.DocxTemplate.open(bytes);
	assert.throws(open(new Uint8Array()), /empty/);
	assert.throws(open(strToU8('hello')), /not a Word \.docx file/);
	assert.throws(open(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])), /password/);
	assert.throws(open(zipSync({ 'a.txt': strToU8('a') })), /not a Word/);
	assert.throws(open(docx('<w:p>')), /damaged/);
	assert.throws(open(docx(para('x')).slice(0, 200)), /damaged/);
});
