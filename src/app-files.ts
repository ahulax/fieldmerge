import { moment, normalizePath, TFile, TFolder, Vault, type App } from 'obsidian';
import { nameKey } from './filenames';
import { reasonText, type FileStore } from './merge';
import type { FieldmergeSettings } from './settings';
import type { FormatOptions, NoteSource } from './types';

/** Cleans a folder typed by the user. The vault root becomes an empty string. */
export function folderPath(folder: string): string {
	const path = normalizePath(folder.trim());
	return path === '/' || path === '.' ? '' : path;
}

export function vaultStore(app: App): FileStore {
	const { vault } = app;
	return {
		exists: async (path) => vault.getAbstractFileByPath(path) !== null || (await vault.adapter.exists(path)),
		ensureFolder: async (folder) => {
			let path = '';
			for (const part of folder.split('/').filter((name) => name !== '')) {
				path = path === '' ? part : `${path}/${part}`;
				if (vault.getAbstractFileByPath(path) instanceof TFolder) continue;
				if (vault.getAbstractFileByPath(path) instanceof TFile) {
					throw new Error(`"${path}" is a file, so it cannot be used as a folder.`);
				}
				try {
					await vault.createFolder(path);
				} catch (error) {
					if (!/exist/i.test(reasonText(error))) throw error;
				}
			}
		},
		create: async (path, data) => {
			await vault.createBinary(path, data);
		},
	};
}

/** Every path in the vault, so that a new file never takes a name that is in use. */
export function takenPaths(app: App): Set<string> {
	return new Set(app.vault.getAllLoadedFiles().map((file) => nameKey(file.path)));
}

/** Word files that can be templates. Leaves out finished documents and Word's own lock files. */
export function findTemplates(app: App, settings: FieldmergeSettings): TFile[] {
	const output = folderPath(settings.outputFolder);
	const templates = folderPath(settings.templateFolder);
	const inside = (file: TFile, folder: string): boolean => folder !== '' && file.path.startsWith(`${folder}/`);
	return app.vault
		.getFiles()
		.filter((file) => file.extension.toLowerCase() === 'docx' && !file.name.startsWith('~$'))
		.filter((file) => inside(file, templates) || !inside(file, output))
		.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
}

export function noteSource(app: App, file: TFile): NoteSource {
	const props: Record<string, unknown> = { ...app.metadataCache.getFileCache(file)?.frontmatter };
	delete props.position;
	return { path: file.path, basename: file.basename, folder: file.parent?.name ?? '', props };
}

export function notesInFolder(folder: TFolder, subfolders: boolean): TFile[] {
	const notes: TFile[] = [];
	if (subfolders) {
		Vault.recurseChildren(folder, (file) => {
			if (file instanceof TFile && file.extension === 'md') notes.push(file);
		});
	} else {
		for (const file of folder.children) if (file instanceof TFile && file.extension === 'md') notes.push(file);
	}
	return notes.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
}

export function formatOptions(settings: FieldmergeSettings): FormatOptions {
	return {
		dateFormat: settings.dateFormat,
		yesText: settings.yesText,
		noText: settings.noText,
		whenMissing: settings.whenMissing,
		// Not moment(): the types of the app export a namespace, which strict module settings do not allow to be called.
		today: moment.unix(Date.now() / 1000).format('YYYY-MM-DD'),
		formatDate: (iso, format) => {
			const date = moment.parseZone(iso);
			return date.isValid() ? date.format(format) : iso;
		},
	};
}
