import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lib } from './helpers.mjs';

async function openTab() {
	const app = { workspace: { on: () => ({}), getActiveFile: () => null } };
	const plugin = new lib.FieldmergePlugin(app, { id: 'fieldmerge' });
	await plugin.onload();
	return { plugin, tab: new lib.FieldmergeSettingTab(plugin) };
}

/** What the new API shows: headings and visible rows, in order. */
function declared(tab) {
	return tab.getSettingDefinitions().flatMap(({ heading, items }) => [
		...(heading ? [heading] : []),
		...items.filter((item) => item.visible?.() ?? true).map((item) => item.name),
	]);
}

/** What the old API shows. */
function displayed(tab) {
	tab.display();
	return tab.containerEl.rows.map((row) => row.name);
}

const wait = () => new Promise((resolve) => setImmediate(resolve));

test('old and new settings API show the same rows, locked and unlocked', async () => {
	const { plugin, tab } = await openTab();
	const locked = displayed(tab);
	assert.deepEqual(declared(tab), locked);
	assert.deepEqual(locked.slice(-3), ['License', 'Free version', 'License key']);
	plugin.settings.unlocked = true;
	assert.deepEqual(declared(tab), displayed(tab));
	assert.deepEqual(declared(tab).slice(-2), ['License', 'Full version']);
});

test('settings are saved from the new API', async () => {
	const { plugin, tab } = await openTab();
	const rows = tab.getSettingDefinitions().flatMap((group) => group.items);
	const control = (name) => {
		const setting = new lib.Setting();
		rows.find((row) => row.name === name).render(setting);
		return setting.controls[0];
	};
	await control('Folder for finished documents').change('Letters');
	await control('When a field has no value').change('keep');
	assert.equal(plugin.saved.outputFolder, 'Letters');
	assert.equal(plugin.saved.whenMissing, 'keep');
	assert.equal(control('Folder for finished documents').value, 'Letters');
});

test('unlock in the settings: no key and a made-up key stay locked, a good key unlocks', async () => {
	const { plugin, tab } = await openTab();
	const setting = new lib.Setting();
	tab.getSettingDefinitions().at(-1).items.find((row) => row.name === 'License key').render(setting);
	const input = setting.controls.find((c) => c.text === undefined);
	const unlock = setting.controls.find((c) => c.text === 'Unlock');
	const press = async (key, answer) => {
		let requests = 0;
		lib.network.reply = () => {
			requests++;
			return answer;
		};
		input.setValue(key);
		unlock.click();
		await wait();
		lib.network.reply = null;
		return requests;
	};
	assert.equal(await press('', null), 0);
	assert.equal(plugin.settings.unlocked, false);
	assert.equal(await press('MADE-UP', { status: 404, text: '{"success":false,"message":"That license does not exist."}' }), 1);
	assert.equal(plugin.settings.unlocked, false);
	assert.deepEqual([plugin.saved, tab.updates], [null, 0]);
	assert.equal(await press('GOOD', { status: 200, text: '{"success":true,"purchase":{}}' }), 1);
	assert.equal(plugin.saved.unlocked, true);
	assert.equal(tab.updates, 1);
});
