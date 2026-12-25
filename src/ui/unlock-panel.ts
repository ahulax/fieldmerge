import { ButtonComponent, requestUrl, TextComponent } from 'obsidian';
import { BUY_URL, PRICE, verifyLicense } from '../license';
import type FieldmergePlugin from '../main';

/** Price, "Buy" button and license key field. Shown only where the user starts a paid step, and in settings. */
export function renderUnlockPanel(parent: HTMLElement, plugin: FieldmergePlugin, onUnlocked: () => void): void {
	const panel = parent.createDiv({ cls: 'fieldmerge-unlock' });
	const buy = panel.createDiv({ cls: 'fieldmerge-unlock-row' });
	buy.createSpan({ text: `${PRICE}, one payment.` });
	new ButtonComponent(buy).setButtonText('Buy a license').onClick(() => {
		window.open(BUY_URL);
	});

	const keyRow = panel.createDiv({ cls: 'fieldmerge-unlock-row' });
	const input = new TextComponent(keyRow).setPlaceholder('License key').setValue(plugin.settings.licenseKey);
	input.inputEl.setAttribute('aria-label', 'License key');
	input.inputEl.addClass('fieldmerge-key');
	const message = panel.createDiv({ cls: 'fieldmerge-message', attr: { role: 'status' } });
	const button = new ButtonComponent(keyRow).setButtonText('Unlock');

	const unlock = async (): Promise<void> => {
		button.setDisabled(true);
		message.setText('Checking the key with Gumroad...');
		const result = await verifyLicense(input.getValue(), requestUrl);
		button.setDisabled(false);
		message.setText(result.message);
		if (!result.unlocked) return;
		plugin.settings.licenseKey = input.getValue().trim();
		plugin.settings.unlocked = true;
		await plugin.saveSettings();
		onUnlocked();
	};
	button.onClick(() => void unlock());
	input.inputEl.addEventListener('keydown', (event) => {
		if (event.key === 'Enter' && !event.isComposing) void unlock();
	});
	panel.createDiv({
		cls: 'fieldmerge-hint',
		text: 'The key is checked with Gumroad once, when you press Unlock. After that it works offline.',
	});
}
