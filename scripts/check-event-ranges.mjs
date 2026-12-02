// node --use-env-proxy scripts/check-event-ranges.mjs [outputFile]
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {eventTargets} from '../lib/core/event-count.ts';
import {runEventForecast} from '../lib/server/event-data.ts';

const root=new URL('../',import.meta.url);
const files=['lib/core/paired-errors.ts','lib/core/event-count.ts','lib/server/event-data.ts','lib/server/response-size.ts','lib/server/research-deadline.ts'];
const digest=createHash('sha256');
for(const path of files)digest.update(path+'\0').update(readFileSync(new URL(path,root))).update('\0');
const now=Date.now();
const options={};
for(const target of Object.keys(eventTargets)){
    const r=await runEventForecast(target,fetch,now);
    options[target]={hits:r.hits,weeks:r.cases,averageError:r.mae,baselineError:r.baselineMae,
        thresholdError:r.candidateMae,ungatedError:r.ungatedMae,thresholdComparison:r.thresholdComparison,observations:r.observed,start:r.observedStart,end:r.observedEnd,
        firstScored:new Date(Date.parse(r.observedStart)+r.firstScoredDay*86_400_000).toISOString().slice(0,10),
        lastScored:new Date(Date.parse(r.observedStart)+r.lastScoredDay*86_400_000).toISOString().slice(0,10),
        source:r.source,sourceUrls:r.sourceUrls};
}
const out=process.argv[2] ?? fileURLToPath(new URL('public/validation/event-accuracy.json',root));
writeFileSync(out,JSON.stringify({model:'weekly-count-regime-v4',checked:new Date(now).toISOString().slice(0,10),
    files,sha256:digest.digest('hex'),options},null,2)+'\n');
