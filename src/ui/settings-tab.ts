import { PluginSettingTab, Setting, type SettingDefinitionItem } from 'obsidian';
import type FieldmergePlugin from '../main';
import { DEFAULT_SETTINGS } from '../settings';
import { renderUnlockPanel } from './unlock-panel';

type TextKey = 'outputFolder' | 'templateFolder' | 'fileNamePattern' | 'dateFormat' | 'yesText' | 'noText';

interface Row {
	name: string;
	desc: string;
	/** Left out for rows that are always there. */
	visible?: () => boolean;
	/** Adds the control. Left out for rows with text only. */
	render?: (setting: Setting) => void;
}

interface Section {
	heading?: string;
	rows: Row[];
}

export class FieldmergeSettingTab extends PluginSettingTab {
	constructor(private readonly plugin: FieldmergePlugin) {
		super(plugin.app, plugin);
	}

	/** Obsidian 1.13 and newer. */
	override getSettingDefinitions(): SettingDefinitionItem[] {
		return this.sections(() => this.update()).map(({ heading, rows }) => ({
			type: 'group',
			heading,
			items: rows.map(({ name, desc, visible, render }) => {
				const base = { name, desc, visible };
				return render ? { ...base, render: (setting: Setting) => render(setting) } : base;
			}),
		}));
	}

	/** Obsidian before 1.13. */
	override display(): void {
		this.renderAll();
	}

	private renderAll(): void {
		const { containerEl } = this;
		containerEl.empty();
		for (const { heading, rows } of this.sections(() => this.renderAll())) {
			if (heading !== undefined) new Setting(containerEl).setName(heading).setHeading();
			for (const { name, desc, visible, render } of rows) {
				if (visible && !visible()) continue;
				const setting = new Setting(containerEl).setName(name).setDesc(desc);
				render?.(setting);
			}
		}
	}

	/** The one list of settings that both versions of the tab show. */
	private sections(refresh: () => void): Section[] {
		const { plugin } = this;
		const unlocked = (): boolean => plugin.settings.unlocked;
		const locked = (): boolean => !plugin.settings.unlocked;
		return [
			{
				rows: [
					this.text('outputFolder', 'Folder for finished documents', 'Created when you save the first file. Existing files are never replaced.'),
					this.text('fileNamePattern', 'File name', 'You can use markers, for example {client} - {date}. {file.name} is the name of the note.'),
				],
			},
			{
				heading: 'Values',
				rows: [
					this.text('dateFormat', 'Date format', 'For example D MMMM YYYY or DD.MM.YYYY. Leave it empty to keep dates as they are in the note.'),
					this.text('yesText', 'Text for a ticked checkbox', ''),
					this.text('noText', 'Text for an unticked checkbox', ''),
					{
						name: 'When a field has no value',
						desc: 'You always see the missing fields before a file is saved.',
						render: (setting) => {
							setting.addDropdown((dropdown) =>
								dropdown
									.addOption('blank', 'Leave it blank')
									.addOption('keep', 'Keep the marker')
									.setValue(plugin.settings.whenMissing)
									.onChange(async (value) => {
										plugin.settings.whenMissing = value === 'keep' ? 'keep' : 'blank';
										await plugin.saveSettings();
									}),
							);
						},
					},
				],
			},
			{
				heading: 'Sample templates',
				rows: [
					this.text('templateFolder', 'Folder for sample templates', 'Your own templates can be anywhere in the vault.'),
					{
						name: 'Contract, invoice and certificate',
						desc: 'Three Word files to change as you like. The contract is only a sample: have a professional check it before use.',
						render: (setting) => {
							setting.addButton((button) => button.setButtonText('Create sample templates').onClick(() => void plugin.createSamples()));
						},
					},
				],
			},
			{
				heading: 'License',
				rows: [
					{ name: 'Full version', desc: 'Unlocked. Filling many notes and repeating table rows are on.', visible: unlocked },
					{
						name: 'Free version',
						desc: 'Filling one note at a time is free without limits. The full version fills a folder or a base in one go and repeats table rows.',
						visible: locked,
					},
					{
						name: 'License key',
						desc: '',
						visible: locked,
						render: (setting) => renderUnlockPanel(setting.controlEl, plugin, refresh),
					},
				],
			},
		];
	}

	private text(key: TextKey, name: string, desc: string): Row {
		const { plugin } = this;
		return {
			name,
			desc,
			render: (setting) => {
				setting.addText((text) =>
					text
						.setPlaceholder(DEFAULT_SETTINGS[key])
						.setValue(plugin.settings[key])
						.onChange(async (value) => {
							plugin.settings[key] = value;
							await plugin.saveSettings();
						}),
				);
			},
		};
	}
}
