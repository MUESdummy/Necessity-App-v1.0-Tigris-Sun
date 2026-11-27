import { readFile,stat,writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { parsePinkSheet,discoverWorkbook } from '../lib/core/pink-sheet.ts';
import { monthLabel } from '../lib/core/commodity-model.ts';

const [path,downloadUrl]=process.argv.slice(2);
if(!path||!downloadUrl)throw new Error('Pass a freshly downloaded official workbook path and its World Bank URL.');
const url=discoverWorkbook('<a href="'+downloadUrl+'">workbook</a>');
const bytes=await readFile(path),info=await stat(path),data=parsePinkSheet(bytes);
const month=monthLabel(data.rows.at(-1).month);
const payload={...data,referenceMonth:month,downloadUrl:url,retrievedAt:info.mtime.toISOString(),fingerprint:createHash('sha256').update(bytes).digest('hex')};
const output=new URL('../public/validation/commodity-pink-sheet-'+month+'.json',import.meta.url);
await writeFile(output,JSON.stringify(payload)+'\n');
console.log('Archived',month,data.rows.length,'rows',payload.fingerprint);
