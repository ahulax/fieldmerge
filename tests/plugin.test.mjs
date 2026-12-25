import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { access, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { format, lib, memoryStore, note, path, plan, readParts, tempDir, writeFile } from './helpers.mjs';

const exec = promisify(execFile);
const TEXTUTIL = '/usr/bin/textutil';
const hasTextutil = await access(TEXTUTIL).then(() => true, () => false);
const manifest = JSON.parse(await readFile(new URL('../manifest.json', import.meta.url), 'utf8'));

function fakeApp() {
	const store = memoryStore();
	return {
		store,
		vault: {
			getAbstractFileByPath: () => null,
			adapter: { exists: store.exists },
			createFolder: async () => {},
			createBinary: store.create,
		},
		workspace: { on: () => ({}), getActiveFile: () => null },
	};
}

test('the plugin loads, and its ids and manifest follow the rules', async () => {
	const plugin = new lib.FieldmergePlugin(fakeApp(), manifest);
	await plugin.onload();
	assert.deepEqual(plugin.commands.map((c) => c.id), ['fill-from-note', 'fill-from-folder', 'create-samples']);
	assert.ok(plugin.commands.every((c) => !c.id.includes(manifest.id) && !c.hotkeys));
	assert.equal(plugin.views.length, 1);
	assert.ok(!('fundingUrl' in manifest) && !/obsidian/i.test(manifest.name + manifest.id));
	assert.ok(manifest.description.length <= 250 && manifest.description.endsWith('.'));
});

test('damaged settings fall back to defaults and never unlock by accident', () => {
	assert.deepEqual(lib.readSettings(null), lib.DEFAULT_SETTINGS);
	assert.deepEqual(lib.readSettings({ outputFolder: 5, unlocked: 'yes', whenMissing: 'x' }), lib.DEFAULT_SETTINGS);
	assert.equal(lib.readSettings({ unlocked: true }).unlocked, true);
});

test('sample templates: created once, valid, never replaced', async () => {
	const app = fakeApp();
	const plugin = new lib.FieldmergePlugin(app, manifest);
	await plugin.onload();
	await plugin.createSamples();
	assert.equal(app.store.files.size, 3);
	app.store.files.set('Word templates/Sample invoice.docx', 'edited by the user');
	await plugin.createSamples();
	assert.equal(app.store.files.get('Word templates/Sample invoice.docx'), 'edited by the user');
	for (const sample of lib.SAMPLE_TEMPLATES) {
		const template = lib.DocxTemplate.open(sample.build());
		assert.ok(template.markers.length >= 6, sample.fileName);
		assert.deepEqual(template.warnings, []);
		assert.deepEqual(template.rowMarkers, []);
		readParts(sample.build());
	}
	assert.match(readParts(lib.SAMPLE_TEMPLATES[0].build())['word/header1.xml'], /SAMPLE\. Have a qualified professional check/);
});

async function toText(bytes) {
	const file = path.join(await tempDir(), 'result.docx');
	await writeFile(file, Buffer.from(bytes));
	return (await exec(TEXTUTIL, ['-convert', 'txt', '-stdout', file])).stdout;
}

test('macOS textutil opens a filled sample', { skip: !hasTextutil && 'textutil is only on macOS' }, async () => {
	const store = memoryStore();
	const template = lib.DocxTemplate.open(lib.SAMPLE_TEMPLATES[0].build());
	const props = Object.fromEntries(template.markers.map((m) => [m.name, `<${m.name}> & สวัสดี é`]));
	const files = plan(template, [note('A', props)]);
	await lib.writeFiles(template, files, store, { unlocked: false, folder: 'Out', signal: { cancelled: false } });
	const text = await toText(store.files.get('Out/A.docx'));
	assert.match(text, /this service to the client: <service> & สวัสดี é\./);
	assert.doesNotMatch(text, /\{/);
});

test('a .docx written by another program works', { skip: !hasTextutil && 'textutil is only on macOS' }, async () => {
	const dir = await tempDir();
	const html = path.join(dir, 'in.html');
	await writeFile(html, '<meta charset="utf-8"><p>Dear <b>{cli</b>ent}, <i>{date}</i></p><p>{items[]}</p>');
	const out = path.join(dir, 'in.docx');
	await exec(TEXTUTIL, ['-convert', 'docx', '-output', out, html]);
	const template = lib.DocxTemplate.open(await readFile(out));
	const source = note('A', { client: 'Müller & Co', date: '2026-02-01', items: ['Logo', 'Site'] });
	const text = await toText(template.render((m) => lib.resolveField(m, source, format()), { repeatRows: true }));
	assert.match(text, /Dear Müller & Co, 1 February 2026/);
	// Outside a table a list marker becomes one line.
	assert.match(text, /Logo, Site/);
});
