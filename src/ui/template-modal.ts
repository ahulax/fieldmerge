import { ButtonComponent, Modal, Notice, Setting, TFile } from 'obsidian';
import { findTemplates, folderPath, formatOptions, takenPaths, vaultStore } from '../app-files';
import { DocxTemplate } from '../docx/template';
import type FieldmergePlugin from '../main';
import { planFiles, reasonText, writeFiles, type PlannedFile, type WriteResult } from '../merge';
import type { NoteSource } from '../types';

/** Shared parts of the two windows: template choice, file name and saving. */
export abstract class TemplateModal extends Modal {
	protected template: DocxTemplate | null = null;
	protected files: PlannedFile[] = [];
	protected pattern: string;
	protected bodyEl!: HTMLElement;
	private templatePath = '';
	private templateError = '';
	private nameSetting: Setting | null = null;
	private signal = { cancelled: false };
	private saving = false;

	constructor(protected readonly plugin: FieldmergePlugin) {
		super(plugin.app);
		this.pattern = plugin.settings.fileNamePattern;
	}

	protected abstract sources(): NoteSource[];
	/** Controls that come before the template choice. */
	protected abstract renderTop(parent: HTMLElement): void;
	/** Everything that depends on the template and the notes. */
	protected abstract renderBody(parent: HTMLElement): void;

	override onOpen(): void {
		this.modalEl.addClass('fieldmerge-modal');
		this.renderAll();
		void this.loadTemplate(this.templatePath);
	}

	override onClose(): void {
		// Closing the window stops after the file that is being written.
		this.signal.cancelled = true;
		this.contentEl.empty();
	}

	private renderAll(): void {
		this.contentEl.empty();
		const templates = findTemplates(this.app, this.plugin.settings);
		if (templates.length === 0) {
			this.renderNoTemplates();
			return;
		}
		const last = this.plugin.settings.lastTemplate;
		this.templatePath = templates.find((file) => file.path === last)?.path ?? templates[0]?.path ?? '';
		this.renderTop(this.contentEl);
		new Setting(this.contentEl).setName('Template').addDropdown((dropdown) => {
			for (const file of templates) dropdown.addOption(file.path, file.path.replace(/\.docx$/i, ''));
			dropdown.setValue(this.templatePath).onChange((path) => void this.loadTemplate(path));
		});
		this.nameSetting = new Setting(this.contentEl).setName('File name').addText((text) => {
			text.setValue(this.pattern).onChange((value) => {
				this.pattern = value;
				this.refresh();
			});
			text.inputEl.addClass('fieldmerge-wide');
			text.inputEl.setAttribute('aria-label', 'File name');
		});
		this.bodyEl = this.contentEl.createDiv();
	}

	private renderNoTemplates(): void {
		const box = this.contentEl.createDiv({ cls: 'fieldmerge-empty' });
		box.createEl('p', { text: 'There is no Word template in this vault yet.' });
		box.createEl('p', {
			text: 'Write markers such as {client} in a Word file, and save it as .docx in your vault folder. Or start with the sample templates.',
		});
		new ButtonComponent(box)
			.setButtonText('Create sample templates')
			.setCta()
			.onClick(async () => {
				await this.plugin.createSamples();
				this.renderAll();
				await this.loadTemplate(this.templatePath);
			});
	}

	private async loadTemplate(path: string): Promise<void> {
		if (path === '') return;
		this.templatePath = path;
		this.template = null;
		this.templateError = '';
		try {
			const file = this.app.vault.getAbstractFileByPath(path);
			if (!(file instanceof TFile)) throw new Error('This template is no longer in the vault.');
			const template = DocxTemplate.open(await this.app.vault.readBinary(file));
			if (this.templatePath !== path) return;
			this.template = template;
		} catch (error) {
			if (this.templatePath !== path) return;
			this.templateError = reasonText(error);
		}
		this.refresh();
		if (this.template === null || this.plugin.settings.lastTemplate === path) return;
		this.plugin.settings.lastTemplate = path;
		await this.plugin.saveSettings();
	}

	/** Works out all values again and redraws the lower part. */
	protected refresh(): void {
		if (!this.bodyEl || this.saving) return;
		this.bodyEl.empty();
		if (!this.template) {
			this.nameSetting?.setDesc('');
			if (this.templateError) this.bodyEl.createDiv({ cls: 'fieldmerge-callout is-error', text: this.templateError });
			return;
		}
		const folder = folderPath(this.plugin.settings.outputFolder);
		this.files = planFiles(this.template, this.sources(), {
			pattern: this.pattern,
			folder,
			taken: takenPaths(this.app),
			format: formatOptions(this.plugin.settings),
		});
		const first = this.files[0];
		this.nameSetting?.setDesc(first ? `Saves as: ${first.path}` : 'You can use markers, for example {client} - {date}.');
		for (const warning of this.template.warnings) this.bodyEl.createDiv({ cls: 'fieldmerge-callout', text: warning });
		if (this.template.markers.length === 0) {
			this.bodyEl.createDiv({
				cls: 'fieldmerge-callout',
				text: 'This template has no markers. Write a property name in braces in Word, for example {client}.',
			});
		}
		this.renderBody(this.bodyEl);
	}

	/** Writes the files, shows progress and then the result. */
	protected async save(files: PlannedFile[]): Promise<void> {
		const { template, plugin } = this;
		if (!template || this.saving || files.length === 0) return;
		this.saving = true;
		this.signal = { cancelled: false };
		const { signal } = this;
		let lastPause = Date.now();
		this.contentEl.empty();
		const status = this.contentEl.createEl('p', { text: `Saving 0 of ${files.length}`, attr: { role: 'status' } });
		const bar = this.contentEl.createEl('progress', { cls: 'fieldmerge-progress' });
		bar.max = files.length;
		bar.value = 0;
		const buttons = this.contentEl.createDiv({ cls: 'modal-button-container' });
		new ButtonComponent(buttons).setButtonText('Cancel').onClick(() => {
			signal.cancelled = true;
		});
		try {
			const result = await writeFiles(template, files, vaultStore(this.app), {
				unlocked: plugin.settings.unlocked,
				folder: folderPath(plugin.settings.outputFolder),
				signal,
				onProgress: (done, total) => {
					bar.value = done;
					status.setText(`Saving ${done} of ${total}`);
				},
				pause: async () => {
					// Timers are slow while the window is hidden, and then there is nothing to draw.
					if (activeDocument.hidden || Date.now() - lastPause < 50) return;
					await new Promise((resolve) => window.setTimeout(resolve, 0));
					lastPause = Date.now();
				},
			});
			this.renderResult(result, files.length);
		} catch (error) {
			this.contentEl.empty();
			this.contentEl.createDiv({ cls: 'fieldmerge-callout is-error', text: `Nothing was saved. ${reasonText(error)}` });
			new Notice(`Nothing was saved. ${reasonText(error)}`);
		} finally {
			this.saving = false;
		}
	}

	private renderResult(result: WriteResult, total: number): void {
		const count = result.written.length;
		const summary = `${result.cancelled ? 'Stopped. ' : ''}Saved ${count} of ${total} Word ${total === 1 ? 'file' : 'files'}.`;
		new Notice(summary);
		this.contentEl.empty();
		this.setTitle(result.cancelled ? 'Stopped' : result.failed.length > 0 ? 'Finished with problems' : 'Saved');
		this.contentEl.createEl('p', { text: summary });
		if (result.failed.length > 0) {
			const box = this.contentEl.createDiv({ cls: 'fieldmerge-callout is-error' });
			box.createDiv({ text: 'These files were not saved:' });
			const list = box.createEl('ul');
			for (const item of result.failed) list.createEl('li', { text: `${item.path}: ${item.reason}` });
		}
		const list = this.contentEl.createEl('ul', { cls: 'fieldmerge-list' });
		for (const path of result.written) list.createEl('li', { text: path });
		const buttons = this.contentEl.createDiv({ cls: 'modal-button-container' });
		const [only] = result.written;
		if (count === 1 && only !== undefined) {
			new ButtonComponent(buttons).setButtonText('Open').onClick(() => {
				void this.app.workspace.openLinkText(only, '', false);
				this.close();
			});
		}
		new ButtonComponent(buttons)
			.setButtonText('Done')
			.setCta()
			.onClick(() => this.close());
	}
}
