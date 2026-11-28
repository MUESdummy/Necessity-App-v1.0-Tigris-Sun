// Archive only derived monthly changes for this issue date and a hash of the publisher response.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { goldBridgeSnapshot } from '../lib/core/gold-market-bridge.ts';
const [file, issuedOn, output]=process.argv.slice(2);
if(!file || !/^\d{4}-\d{2}-\d{2}$/.test(issuedOn??'') || !output)throw new Error('Pass a GLD chart JSON path, UTC issue date, and output JSON path.');
const raw=readFileSync(file);
const data=goldBridgeSnapshot(JSON.parse(raw),Date.parse(issuedOn+'T00:00:00Z'),createHash('sha256').update(raw).digest('hex'));
writeFileSync(output,JSON.stringify(data)+'\n');
console.log('Verified '+data.moves.length+' monthly comparisons through '+data.through);
