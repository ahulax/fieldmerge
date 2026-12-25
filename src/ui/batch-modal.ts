import { ButtonComponent, Setting, type TFolder } from 'obsidian';
import { noteSource, notesInFolder } from '../app-files';
import type FieldmergePlugin from '../main';
import type { PlannedFile } from '../merge';
import type { NoteSource } from '../types';
import { TemplateModal } from './template-modal';
import { renderUnlockPanel } from './unlock-panel';

/** Rows drawn at once. More are added with a button, so that large folders stay fast. */
const PAGE = 300;

export type BatchInput = { folder: TFolder } | { rows: NoteSource[]; name: string };

/** Fills one template for many notes: a preview list first, then one Word file each. */
export class BatchModal extends TemplateModal {
	private subfolders = false;
	private onlyProblems = false;
	private shown = PAGE;
	/** Notes the user has unticked, by path. */
	private readonly skipped = new Set<string>();

	constructor(
		plugin: FieldmergePlugin,
		private readonly input: BatchInput,
	) {
		super(plugin);
		this.setTitle('Fill a Word template for many notes');
	}

	protected sources(): NoteSource[] {
		if ('rows' in this.input) return this.input.rows;
		return notesInFolder(this.input.folder, this.subfolders).map((file) => noteSource(this.app, file));
	}

	protected renderTop(parent: HTMLElement): void {
		if ('rows' in this.input) {
			new Setting(parent).setName('Notes').setDesc(`${this.input.rows.length} rows from the view "${this.input.name}", in the same order`);
			return;
		}
		new Setting(parent)
			.setName('Notes')
			.setDesc(this.input.folder.isRoot() ? 'All notes at the top of the vault' : `Folder: ${this.input.folder.path}`)
			.addToggle((toggle) => {
				toggle.setValue(this.subfolders).onChange((value) => {
					this.subfolders = value;
					this.refresh();
				});
				toggle.toggleEl.setAttribute('aria-label', 'Include subfolders');
				toggle.toggleEl.insertAdjacentElement('beforebegin', createSpan({ cls: 'fieldmerge-hint', text: 'Include subfolders' }));
			});
	}

	protected renderBody(parent: HTMLElement): void {
		const { files } = this;
		if (files.length === 0) {
			parent.createDiv({ cls: 'fieldmerge-callout', text: 'There are no notes here.' });
			return;
		}
		const withProblems = files.filter((file) => file.problems.length > 0);
		if (withProblems.length === 0) this.onlyProblems = false;

		const bar = parent.createDiv({ cls: 'fieldmerge-bar' });
		bar.createSpan({
			cls: withProblems.length > 0 ? 'fieldmerge-problem' : 'fieldmerge-ok',
			text: withProblems.length > 0 ? `${withProblems.length} of ${files.length} notes ${withProblems.length === 1 ? 'needs' : 'need'} a look` : `All ${files.length} notes have every field`,
		});
		if (withProblems.length > 0) {
			new ButtonComponent(bar).setButtonText(this.onlyProblems ? 'Show all' : 'Show only these').onClick(() => {
				this.onlyProblems = !this.onlyProblems;
				this.refresh();
			});
			new ButtonComponent(bar).setButtonText('Skip these').onClick(() => {
				for (const file of withProblems) this.skipped.add(file.source.path);
				this.refresh();
			});
		}

		const footer = createDiv();
		this.renderList(parent, this.onlyProblems ? withProblems : files, () => this.renderFooter(footer));
		parent.appendChild(footer);
		this.renderFooter(footer);
	}

	private selected(): PlannedFile[] {
		return this.files.filter((file) => !this.skipped.has(file.source.path));
	}

	private renderList(parent: HTMLElement, files: PlannedFile[], onChange: () => void): void {
		const list = parent.createDiv({ cls: 'fieldmerge-scroll fieldmerge-preview' });
		for (const file of files.slice(0, this.shown)) {
			const row = list.createEl('label', { cls: 'fieldmerge-preview-row' });
			const box = row.createEl('input', { type: 'checkbox' });
			box.checked = !this.skipped.has(file.source.path);
			box.addEventListener('change', () => {
				if (box.checked) this.skipped.delete(file.source.path);
				else this.skipped.add(file.source.path);
				onChange();
			});
			const text = row.createDiv({ cls: 'fieldmerge-preview-text' });
			text.createDiv({ text: file.path.split('/').pop() ?? file.path });
			const notes = [`From: ${file.source.basename}`];
			if (file.renamed) notes.push('number added, the name is in use');
			text.createDiv({ cls: 'fieldmerge-hint', text: notes.join(', ') });
			for (const problem of file.problems) text.createDiv({ cls: 'fieldmerge-problem', text: problem });
		}
		if (files.length > this.shown) {
			new ButtonComponent(list).setButtonText(`Show more (${files.length - this.shown} left)`).onClick(() => {
				this.shown += PAGE;
				this.refresh();
			});
		}
	}

	private renderFooter(footer: HTMLElement): void {
		footer.empty();
		const files = this.selected();
		const count = `${files.length} Word ${files.length === 1 ? 'file' : 'files'}`;
		const locked = files.length > 1 && !this.plugin.settings.unlocked;
		if (locked) {
			const box = footer.createDiv({ cls: 'fieldmerge-paid' });
			box.createDiv({ cls: 'fieldmerge-paid-title', text: `The full version saves these ${count} in one go` });
			box.createDiv({ text: 'In the free version you can fill this template from one note at a time, as often as you like.' });
			renderUnlockPanel(box, this.plugin, () => this.refresh());
		}
		const buttons = footer.createDiv({ cls: 'modal-button-container' });
		new ButtonComponent(buttons).setButtonText('Cancel').onClick(() => this.close());
		if (locked) return;
		new ButtonComponent(buttons)
			.setButtonText(`Save ${count}`)
			.setCta()
			.setDisabled(files.length === 0)
			.onClick(() => void this.save(files));
	}
}
