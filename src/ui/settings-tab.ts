import { PluginSettingTab, Setting } from 'obsidian';
import type FieldmergePlugin from '../main';
import { DEFAULT_SETTINGS } from '../settings';
import { renderUnlockPanel } from './unlock-panel';

type TextKey = 'outputFolder' | 'templateFolder' | 'fileNamePattern' | 'dateFormat' | 'yesText' | 'noText';

export class FieldmergeSettingTab extends PluginSettingTab {
	constructor(private readonly plugin: FieldmergePlugin) {
		super(plugin.app, plugin);
	}

	override display(): void {
		const { containerEl } = this;
		containerEl.empty();
		this.addText('outputFolder', 'Folder for finished documents', 'Created when you save the first file. Existing files are never replaced.');
		this.addText('fileNamePattern', 'File name', 'You can use markers, for example {client} - {date}. {file.name} is the name of the note.');

		new Setting(containerEl).setName('Values').setHeading();
		this.addText('dateFormat', 'Date format', 'For example D MMMM YYYY or DD.MM.YYYY. Leave it empty to keep dates as they are in the note.');
		this.addText('yesText', 'Text for a ticked checkbox', '');
		this.addText('noText', 'Text for an unticked checkbox', '');
		new Setting(containerEl)
			.setName('When a field has no value')
			.setDesc('You always see the missing fields before a file is saved.')
			.addDropdown((dropdown) =>
				dropdown
					.addOption('blank', 'Leave it blank')
					.addOption('keep', 'Keep the marker')
					.setValue(this.plugin.settings.whenMissing)
					.onChange(async (value) => {
						this.plugin.settings.whenMissing = value === 'keep' ? 'keep' : 'blank';
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl).setName('Sample templates').setHeading();
		this.addText('templateFolder', 'Folder for sample templates', 'Your own templates can be anywhere in the vault.');
		new Setting(containerEl)
			.setName('Contract, invoice and certificate')
			.setDesc('Three Word files to change as you like. The contract is only a sample: have a professional check it before use.')
			.addButton((button) => button.setButtonText('Create sample templates').onClick(() => void this.plugin.createSamples()));

		new Setting(containerEl).setName('License').setHeading();
		if (this.plugin.settings.unlocked) {
			new Setting(containerEl).setName('Full version').setDesc('Unlocked. Filling many notes and repeating table rows are on.');
			return;
		}
		new Setting(containerEl)
			.setName('Free version')
			.setDesc('Filling one note at a time is free without limits. The full version fills a folder or a base in one go and repeats table rows.');
		renderUnlockPanel(containerEl, this.plugin, () => this.display());
	}

	private addText(key: TextKey, name: string, description: string): void {
		new Setting(this.containerEl)
			.setName(name)
			.setDesc(description)
			.addText((text) =>
				text
					.setPlaceholder(DEFAULT_SETTINGS[key])
					.setValue(this.plugin.settings[key])
					.onChange(async (value) => {
						this.plugin.settings[key] = value;
						await this.plugin.saveSettings();
					}),
			);
	}
}
