import {writeFile} from 'node:fs/promises';
import {archivedEconomy} from '../lib/server/economic-source.ts';
import archive from '../lib/server/economic-publication.json' with {type:'json'};
import {societalCountries} from '../lib/server/societal-countries.ts';

const year=Number(archive.downloaded.slice(0,4)),options=[];
for(const [code,name] of Object.entries(societalCountries)){
    try{
        const r=archivedEconomy(code,year);
        options.push({code,name,hits:r.hits,cases:r.cases,lastTest:r.lastTest});
    }catch{ /* Economies without a scored, recent annual forecast are ineligible for this edition. */ }
}
if(options.length<10)throw new Error('Insufficient verified coverage. Check the publication and scoring.');
options.sort((a,b)=>a.name.localeCompare(b.name,'en'));
await writeFile(new URL('../lib/core/economic-menu.json',import.meta.url),
    JSON.stringify({downloaded:archive.downloaded,options})+'\n');
console.log(options.length+' economies meet the annual history and replay checks.');
