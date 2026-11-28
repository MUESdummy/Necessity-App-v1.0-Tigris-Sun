import {readFile, stat, writeFile} from 'node:fs/promises';
import {goldMacroFingerprint, goldMacroUrl, parseGoldMacro} from '../lib/core/gold-macro.ts';
import {monthKey, monthLabel} from '../lib/core/commodity-model.ts';

const [file] = process.argv.slice(2);
if (!file) throw new Error('Pass the freshly downloaded FRED CSV from ' + goldMacroUrl);
const csv = await readFile(file, 'utf8');
const {mtime} = await stat(file);
const rows = parseGoldMacro(csv, monthKey(mtime.getTime()) - 1);
if (rows.length < 120 || rows.at(-1).month < monthKey(mtime.getTime()) - 2) throw new Error('The input is incomplete or out of date.');
const archive = {sourceUrl: goldMacroUrl, retrievedAt: mtime.toISOString(), sha256: await goldMacroFingerprint(csv), csv};
await writeFile(new URL('../public/validation/gold-monthly-macro.json', import.meta.url), JSON.stringify(archive) + '\n');
console.log('Verified monthly macro history through', monthLabel(rows.at(-1).month), 'SHA-256', archive.sha256);
