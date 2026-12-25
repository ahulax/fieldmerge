import { BasesView, ButtonComponent, type BasesEntry, type BasesPropertyId, type QueryController } from 'obsidian';
import { noteSource } from '../app-files';
import { plainValue } from '../base-values';
import type FieldmergePlugin from '../main';
import type { NoteSource } from '../types';
import { linkText } from '../values';
import { BatchModal } from './batch-modal';

export const DOCUMENTS_VIEW = 'fieldmerge-documents';
const MAX_DRAWN = 200;
const MAX_COLUMNS = 5;

/** The rows of a base in the order the user sees them, each note once. */
export function rowsInOrder(groups: { entries: BasesEntry[] }[]): BasesEntry[] {
	const seen = new Set<string>();
	return groups
		.flatMap((group) => group.entries)
		.filter((entry) => {
			if (seen.has(entry.file.path)) return false;
			seen.add(entry.file.path);
			return true;
		});
}

/** Short text for one cell of the list. */
function cellText(entry: BasesEntry, property: BasesPropertyId): string {
	const value = plainValue(entry.getValue(property));
	return linkText((Array.isArray(value) ? value : [value]).filter((item) => item !== undefined).join(', '));
}

/** A base view with one button: fill a template for the rows that the filter and sort give. */
export class DocumentsView extends BasesView {
	readonly type = DOCUMENTS_VIEW;
	private readonly rootEl: HTMLElement;

	constructor(
		controller: QueryController,
		parentEl: HTMLElement,
		private readonly plugin: FieldmergePlugin,
	) {
		super(controller);
		this.rootEl = parentEl.createDiv({ cls: 'fieldmerge-view' });
	}

	onDataUpdated(): void {
		const entries = rowsInOrder(this.data.groupedData);
		this.rootEl.empty();
		const bar = this.rootEl.createDiv({ cls: 'fieldmerge-bar' });
		bar.createSpan({ text: `${entries.length} ${entries.length === 1 ? 'note' : 'notes'}` });
		new ButtonComponent(bar)
			.setButtonText('Fill a Word template for these notes')
			.setCta()
			.setDisabled(entries.length === 0)
			.onClick(() => {
				const rows = entries.map((entry) => this.toSource(entry));
				new BatchModal(this.plugin, { rows, name: this.config.name }).open();
			});

		const columns = this.config
			.getOrder()
			.filter((property) => property !== 'file.name')
			.slice(0, MAX_COLUMNS);
		const table = this.rootEl.createEl('table', { cls: 'fieldmerge-table' });
		const head = table.createEl('thead').createEl('tr');
		head.createEl('th', { text: 'Note' });
		for (const column of columns) head.createEl('th', { text: this.config.getDisplayName(column) });
		const body = table.createEl('tbody');
		for (const entry of entries.slice(0, MAX_DRAWN)) {
			const row = body.createEl('tr');
			row.createEl('td', { text: entry.file.basename });
			for (const column of columns) row.createEl('td', { text: cellText(entry, column) });
		}
		if (entries.length > MAX_DRAWN) {
			this.rootEl.createDiv({ cls: 'fieldmerge-hint', text: `and ${entries.length - MAX_DRAWN} more. All of them can be filled.` });
		}
	}

	private toSource(entry: BasesEntry): NoteSource {
		return {
			...noteSource(this.app, entry.file),
			// {formula.total} reads a formula of this base.
			extra: (name) => (name.startsWith('formula.') ? plainValue(entry.getValue(name as BasesPropertyId)) : undefined),
		};
	}
}
