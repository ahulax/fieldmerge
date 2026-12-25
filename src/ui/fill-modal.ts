import { ButtonComponent, type TFile } from 'obsidian';
import { noteSource } from '../app-files';
import type FieldmergePlugin from '../main';
import type { PlannedFile } from '../merge';
import type { NoteSource } from '../types';
import { TemplateModal } from './template-modal';
import { renderUnlockPanel } from './unlock-panel';

/** Fills one template from one note. Free, apart from repeating table rows. */
export class FillModal extends TemplateModal {
	constructor(
		plugin: FieldmergePlugin,
		private readonly note: TFile,
	) {
		super(plugin);
		this.setTitle(`Fill a Word template from "${note.basename}"`);
	}

	protected sources(): NoteSource[] {
		return [noteSource(this.app, this.note)];
	}

	protected renderTop(): void {
		// One note needs no extra controls.
	}

	protected renderBody(parent: HTMLElement): void {
		const file = this.files[0];
		if (!file) return;
		if (file.problems.length > 0) {
			const box = parent.createDiv({ cls: 'fieldmerge-callout' });
			box.createDiv({ text: 'Check before you save:' });
			const list = box.createEl('ul');
			for (const problem of file.problems) list.createEl('li', { text: problem });
			if (this.plugin.settings.whenMissing === 'blank') box.createDiv({ text: 'Fields without a value stay blank in the Word file.' });
			else box.createDiv({ text: 'Fields without a value keep their marker in the Word file.' });
		} else if (file.fields.length > 0) {
			parent.createDiv({ cls: 'fieldmerge-ok', text: 'All fields have a value.' });
		}
		this.renderFields(parent, file);

		// One row looks the same in both versions, so there is nothing to offer.
		const locked = file.rows > 1 && !this.plugin.settings.unlocked;
		if (locked) this.renderRepeatPreview(parent, file);

		const buttons = parent.createDiv({ cls: 'modal-button-container' });
		new ButtonComponent(buttons).setButtonText('Cancel').onClick(() => this.close());
		new ButtonComponent(buttons)
			.setButtonText(locked ? 'Save without repeating rows' : 'Save Word file')
			.setCta()
			.onClick(() => void this.save([file]));
	}

	private renderFields(parent: HTMLElement, file: PlannedFile): void {
		if (file.fields.length === 0) return;
		const table = parent.createDiv({ cls: 'fieldmerge-scroll' }).createEl('table', { cls: 'fieldmerge-table' });
		const head = table.createEl('thead').createEl('tr');
		head.createEl('th', { text: 'Marker' });
		head.createEl('th', { text: 'Value from this note' });
		const body = table.createEl('tbody');
		for (const { marker, value } of file.fields) {
			const row = body.createEl('tr');
			row.createEl('td', { text: marker.label });
			if (value.status === 'ok') row.createEl('td', { text: value.text });
			else row.createEl('td', { cls: 'fieldmerge-problem', text: value.status === 'unsupported' ? 'nested value' : value.status });
		}
	}

	private renderRepeatPreview(parent: HTMLElement, file: PlannedFile): void {
		const box = parent.createDiv({ cls: 'fieldmerge-paid' });
		const labels = new Set(this.template?.rowMarkers.map((marker) => marker.label));
		const fields = file.fields.filter((field) => labels.has(field.marker.label));
		box.createDiv({
			cls: 'fieldmerge-paid-title',
			text: `With the full version, this table gets ${file.rows} rows`,
		});
		const table = box.createEl('table', { cls: 'fieldmerge-table' });
		const head = table.createEl('thead').createEl('tr');
		for (const { marker } of fields) head.createEl('th', { text: marker.label });
		const body = table.createEl('tbody');
		for (let index = 0; index < Math.min(file.rows, 10); index++) {
			const row = body.createEl('tr');
			for (const { value } of fields) row.createEl('td', { text: value.items[index] ?? '' });
		}
		if (file.rows > 10) box.createDiv({ cls: 'fieldmerge-hint', text: `and ${file.rows - 10} more rows` });
		box.createDiv({ text: 'In the free version the whole list goes into one row, separated by commas.' });
		renderUnlockPanel(box, this.plugin, () => this.refresh());
	}
}
