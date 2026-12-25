import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

// The MIT license of fflate asks for its notice in every copy, so it goes into main.js.
const fflateLicense = (await readFile('node_modules/fflate/LICENSE', 'utf8')).trim();

await build({
	entryPoints: ['src/main.ts'],
	bundle: true,
	external: ['obsidian'],
	format: 'cjs',
	target: 'es2021',
	outfile: 'main.js',
	logLevel: 'info',
	treeShaking: true,
	banner: { js: `/*\nFieldmerge, MIT license. Source code: https://github.com/ahulax/fieldmerge\n\nThis file includes fflate 0.8.4:\n${fflateLicense}\n*/` },
});
