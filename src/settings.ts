export interface FieldmergeSettings {
	outputFolder: string;
	templateFolder: string;
	fileNamePattern: string;
	dateFormat: string;
	yesText: string;
	noText: string;
	whenMissing: 'blank' | 'keep';
	lastTemplate: string;
	licenseKey: string;
	unlocked: boolean;
}

export const DEFAULT_SETTINGS: FieldmergeSettings = {
	outputFolder: 'Word documents',
	templateFolder: 'Word templates',
	fileNamePattern: '{file.name}',
	dateFormat: 'D MMMM YYYY',
	yesText: 'Yes',
	noText: 'No',
	whenMissing: 'blank',
	lastTemplate: '',
	licenseKey: '',
	unlocked: false,
};

/** Reads saved settings and falls back to the default for anything that is not usable. */
export function readSettings(data: unknown): FieldmergeSettings {
	const saved = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>;
	const text = (key: keyof FieldmergeSettings, fallback: string): string => {
		const value = saved[key];
		return typeof value === 'string' ? value : fallback;
	};
	return {
		outputFolder: text('outputFolder', DEFAULT_SETTINGS.outputFolder),
		templateFolder: text('templateFolder', DEFAULT_SETTINGS.templateFolder),
		fileNamePattern: text('fileNamePattern', DEFAULT_SETTINGS.fileNamePattern),
		dateFormat: text('dateFormat', DEFAULT_SETTINGS.dateFormat),
		yesText: text('yesText', DEFAULT_SETTINGS.yesText),
		noText: text('noText', DEFAULT_SETTINGS.noText),
		whenMissing: saved.whenMissing === 'keep' ? 'keep' : 'blank',
		lastTemplate: text('lastTemplate', ''),
		licenseKey: text('licenseKey', ''),
		unlocked: saved.unlocked === true,
	};
}
