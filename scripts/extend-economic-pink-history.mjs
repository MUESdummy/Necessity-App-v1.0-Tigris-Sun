import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import archive from '../public/validation/commodity-pink-sheet-2026-10.json' with {type:'json'};
import {parsePinkSheet} from '../lib/core/pink-sheet.ts';

// Append only the older portion of the very same workbook edition. Later editions must refresh both files.
const [path,mode]=process.argv.slice(2);
if(!path||mode&&mode!=='--check')throw Error('Pass the exact Pink Sheet workbook and optionally --check.');
const bytes=await readFile(path);
if(createHash('sha256').update(bytes).digest('hex')!==archive.fingerprint)throw Error('Workbook differs from the pinned commodity edition.');
const {rows}=parsePinkSheet(bytes,true);
if(rows.some((r,i)=>i&&r.month!==rows[i-1].month+1))throw Error('Workbook contains a missing or duplicate calendar month.');
const cut=rows.length-archive.rows.length;
if(cut<=0)throw Error('Workbook contains no earlier history.');
for(const [i,row] of archive.rows.entries()){
    const other=rows[cut+i];
    if(row.month!==other.month||row.values.brent!==other.values.brent||row.values.wheat!==other.values.wheat)
        throw Error('Older and recent extracts do not derive from the same price table.');
}
const positive=x=>Number.isFinite(x)&&x>0?x:null;
const history={downloadUrl:archive.downloadUrl,retrievedAt:archive.retrievedAt,fingerprint:archive.fingerprint,
    firstMonth:rows[0].month,months:rows.slice(0,cut).map(r=>[positive(r.values.brent),positive(r.values.wheat)])};
const output=new URL('../lib/server/economic-commodity-history.json',import.meta.url);
const serialized=JSON.stringify(history)+'\n';
if(mode==='--check'){
    if(await readFile(output,'utf8')!==serialized)throw Error('Published history differs from original workbook.');
}else await writeFile(output,serialized);
console.log(cut+' older months and '+archive.rows.length+' recent overlapping checks verified against workbook SHA-256 '+archive.fingerprint+'.');
