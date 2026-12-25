// A small stand-in for the app API. Only what the logic touches.
import momentModule from 'moment';

export const moment = momentModule;
export const normalizePath = (path) =>
	path.replace(/[\\/]+/g, '/').replace(/^\/|\/$/g, '').replace(/\u{a0}/gu, ' ').normalize('NFC') || '/';
export class TAbstractFile {}
export class TFile extends TAbstractFile {
	constructor(path, parent) {
		super();
		this.path = path;
		this.name = path.split('/').pop();
		this.extension = this.name.includes('.') ? this.name.split('.').pop() : '';
		this.basename = this.name.replace(/\.[^.]+$/, '');
		this.parent = parent ?? null;
	}
}
export class TFolder extends TAbstractFile {
	constructor(path, children = []) {
		super();
		this.path = path;
		this.name = path.split('/').pop();
		this.children = children;
	}
	isRoot() {
		return this.path === '/';
	}
}
export class Vault {
	static recurseChildren(root, visit) {
		visit(root);
		for (const child of root.children ?? []) Vault.recurseChildren(child, visit);
	}
}
export class Plugin {
	constructor(app, manifest) {
		this.app = app;
		this.manifest = manifest;
		this.commands = [];
		this.views = [];
		this.saved = null;
	}
	addCommand(command) {
		this.commands.push(command);
	}
	registerEvent() {}
	registerBasesView(id, registration) {
		this.views.push({ id, registration });
	}
	addSettingTab() {}
	async loadData() {
		return this.saved;
	}
	async saveData(data) {
		this.saved = JSON.parse(JSON.stringify(data));
	}
}
export const notices = [];
export class Notice {
	constructor(message) {
		notices.push(message);
	}
}
export class Modal {}
export class FuzzySuggestModal {}
export class PluginSettingTab {
	constructor(app) {
		this.app = app;
		this.containerEl = { rows: [], empty() { this.rows = []; } };
		this.updates = 0;
	}
	update() {
		this.updates++;
	}
}
export class BasesView {}
export class Value {
	constructor(data) {
		this.data = data;
	}
	toString() {
		return String(this.data);
	}
	isTruthy() {
		return Boolean(this.data);
	}
}
export class NullValue extends Value {}
export class NotNullValue extends Value {}
export class BooleanValue extends NotNullValue {}
export class NumberValue extends NotNullValue {}
export class ListValue extends NotNullValue {
	length() {
		return this.data.length;
	}
	get(index) {
		return this.data[index];
	}
}
/** The app returns formula errors like this. The class itself is not part of the public API. */
export class FormulaError extends Value {}
/** Chainable control that remembers its values and handlers. */
class Control {
	constructor() {
		this.options = [];
		this.inputEl = { setAttribute() {}, addClass() {}, addEventListener() {} };
	}
	setPlaceholder() {
		return this;
	}
	addOption(value) {
		this.options.push(value);
		return this;
	}
	setValue(value) {
		this.value = value;
		return this;
	}
	getValue() {
		return this.value;
	}
	setButtonText(text) {
		this.text = text;
		return this;
	}
	setDisabled() {
		return this;
	}
	onChange(handler) {
		this.change = handler;
		return this;
	}
	onClick(handler) {
		this.click = handler;
		return this;
	}
}
/** An element that remembers the controls made inside it. */
export class FakeElement {
	constructor(controls = []) {
		this.controls = controls;
	}
	createDiv() {
		return new FakeElement(this.controls);
	}
	createSpan() {
		return new FakeElement(this.controls);
	}
	setText(text) {
		this.text = text;
	}
}
export class Setting {
	constructor(containerEl) {
		this.controlEl = new FakeElement();
		this.controls = this.controlEl.controls;
		containerEl?.rows.push(this);
	}
	setName(name) {
		this.name = name;
		return this;
	}
	setDesc(desc) {
		this.desc = desc;
		return this;
	}
	setHeading() {
		this.heading = true;
		return this;
	}
	add(build) {
		const control = new Control();
		this.controls.push(control);
		build(control);
		return this;
	}
	addText(build) {
		return this.add(build);
	}
	addDropdown(build) {
		return this.add(build);
	}
	addButton(build) {
		return this.add(build);
	}
}
export class ButtonComponent extends Control {
	constructor(parent) {
		super();
		parent.controls.push(this);
	}
}
export class TextComponent extends ButtonComponent {}
/** Tests set network.reply. Without it, any request is an error. */
export const network = { reply: null };
export const requestUrl = async (request) => {
	if (!network.reply) throw new Error('Tests must not use the network.');
	return network.reply(request);
};
