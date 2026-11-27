import {writeFile,readFile} from 'node:fs/promises';
import {predictionPDF} from '../lib/client/export-pdf.ts';
import {exportRecord} from '../lib/core/predictions.ts';
const record={id:'illustrative-fixture-not-a-real-prediction',question:'TEST FIXTURE — What could the gold benchmark be in 84 days?',category:'commodities',instrument:'OTHER',days:84,status:'resolved',created_at:1790625600000,issued_at:1790625630000,matures_at:1797883230000,lower_bound:'30',upper_bound:'60',coverage:'80',point_estimate:'40',observed_value:'100',observed_at:1797883230000,unit:'USD / troy ounce',outcome_source:'Test-only observation; no real forecast',metric:'relative_price_closeness_v1'};
const data={exportedAt:'2026-09-28T20:30:00.000Z',timezone:'Asia/Riyadh',method:'relative_price_closeness_v1',records:[exportRecord(record)]};
const bytes=await predictionPDF(data,new Uint8Array(await readFile('public/fonts/DejaVuSans.ttf')));
await writeFile('outputs/export-qa.pdf',bytes);
console.log('Created a clearly labeled PDF test fixture.');
