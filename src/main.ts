import { Notice, Plugin, TFile, TFolder } from 'obsidian';
import { folderPath, vaultStore } from './app-files';
import { SAMPLE_TEMPLATES } from './docx/samples';
import { reasonText } from './merge';
import { DEFAULT_SETTINGS, readSettings, type FieldmergeSettings } from './settings';
import { BatchModal } from './ui/batch-modal';
import { DOCUMENTS_VIEW, DocumentsView } from './ui/documents-view';
import { FillModal } from './ui/fill-modal';
import { FolderPicker } from './ui/folder-picker';
import { FieldmergeSettingTab } from './ui/settings-tab';

export default class FieldmergePlugin extends Plugin {
	override settings: FieldmergeSettings = { ...DEFAULT_SETTINGS };

	override async onload(): Promise<void> {
		this.settings = readSettings(await this.loadData());

		this.addCommand({
			id: 'fill-from-note',
			name: 'Fill a Word template from this note',
			checkCallback: (checking) => {
				const file = this.app.workspace.getActiveFile();
				if (file?.extension !== 'md') return false;
				if (!checking) new FillModal(this, file).open();
				return true;
			},
		});
		this.addCommand({
			id: 'fill-from-folder',
			name: 'Fill a Word template for every note in a folder',
			callback: () => new FolderPicker(this.app, (folder) => new BatchModal(this, { folder }).open()).open(),
		});
		this.addCommand({
			id: 'create-samples',
			name: 'Create sample Word templates',
			callback: () => void this.createSamples(),
		});

		this.registerEvent(
			this.app.workspace.on('file-menu', (menu, file) => {
				if (file instanceof TFile && file.extension === 'md') {
					menu.addItem((item) =>
						item
							.setTitle('Fill a Word template')
							.setIcon('file-text')
							.onClick(() => new FillModal(this, file).open()),
					);
				} else if (file instanceof TFolder) {
					menu.addItem((item) =>
						item
							.setTitle('Fill a Word template for every note')
							.setIcon('files')
							.onClick(() => new BatchModal(this, { folder: file }).open()),
					);
				}
			}),
		);

		this.registerBasesView(DOCUMENTS_VIEW, {
			name: 'Word documents',
			icon: 'file-text',
			factory: (controller, containerEl) => new DocumentsView(controller, containerEl, this),
		});
		this.addSettingTab(new FieldmergeSettingTab(this));
	}

	override async onExternalSettingsChange(): Promise<void> {
		this.settings = readSettings(await this.loadData());
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	/** Adds the sample templates. A file that is already there is left alone. */
	async createSamples(): Promise<void> {
		const folder = folderPath(this.settings.templateFolder);
		const store = vaultStore(this.app);
		let created = 0;
		try {
			await store.ensureFolder(folder);
			for (const sample of SAMPLE_TEMPLATES) {
				const path = folder === '' ? sample.fileName : `${folder}/${sample.fileName}`;
				if (await store.exists(path)) continue;
				await store.create(path, sample.build().buffer);
				created++;
			}
			const place = folder === '' ? 'the top of your vault' : `"${folder}"`;
			new Notice(created === 0 ? `The sample templates are already in ${place}.` : `Created ${created} sample templates in ${place}.`);
		} catch (error) {
			new Notice(`The sample templates were not all created. ${reasonText(error)}`);
		}
	}
}
