// Everything the tests need, bundled together with the obsidian stub.
export * from '../src/app-files';
export * from '../src/base-values';
export * from '../src/docx/samples';
export * from '../src/docx/template';
export * from '../src/filenames';
export * from '../src/license';
export * from '../src/markers';
export * from '../src/merge';
export * from '../src/settings';
export * from '../src/ui/documents-view';
export * from '../src/ui/settings-tab';
export * from '../src/values';
export { default as FieldmergePlugin } from '../src/main';
// @ts-expect-error The stub has more than the real module.
export { BooleanValue, FormulaError, ListValue, network, NullValue, NumberValue, Setting } from 'obsidian';
