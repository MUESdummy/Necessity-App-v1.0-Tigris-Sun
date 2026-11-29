import {writeFile} from 'node:fs/promises';
import {economicSnapshotDate} from '../lib/server/economic-external.ts';
import {archivedEconomy} from '../lib/server/economic-source.ts';
import archive from '../lib/server/economic-publication.json' with {type:'json'};
import {societalCountries} from '../lib/server/societal-countries.ts';

const year=Number(archive.downloaded.slice(0,4)),options=[];
const audit={issuedVsRepeat:{lower:0,equal:0,higher:0},wideVsCore:{lower:0,equal:0,higher:0},
    entVsSameSignals:{lower:0,equal:0,higher:0},pairedSampleSizes:{},unmatched:0};
function compare(counts,a,b){counts[Math.abs(a-b)<1e-10?'equal':a<b?'lower':'higher']++;}
for(const [code,name] of Object.entries(societalCountries)){
    let r;
    try{r=archivedEconomy(code,year);}
    catch{continue;} // Ineligible annual histories do not enter the published menu.
    options.push({code,name,hits:r.hits,cases:r.cases,lastTest:r.lastTest});
    compare(audit.issuedVsRepeat,r.selectedError,r.baselineError);
    if(!r.paired||!r.inputs.some(k=>k!=='currency')){audit.unmatched++;continue;}
    const {errors,count}=r.paired;
    audit.pairedSampleSizes[count]=(audit.pairedSampleSizes[count]??0)+1;
    compare(audit.wideVsCore,errors.signals,errors.core);
    compare(audit.entVsSameSignals,errors.structural,errors.signals);
}
if(options.length<10)throw new Error('Insufficient verified coverage. Check the publication and scoring.');
options.sort((a,b)=>a.name.localeCompare(b.name,'en'));
if(process.argv.includes('--audit')){
    console.log(JSON.stringify({edition:economicSnapshotDate,economies:options.length,...audit},null,2));
}else{
    await writeFile(new URL('../lib/core/economic-menu.json',import.meta.url),
        JSON.stringify({downloaded:archive.downloaded,externalChecked:economicSnapshotDate,options})+'\n');
    console.log(options.length+' economies meet the annual history and replay checks.');
}
