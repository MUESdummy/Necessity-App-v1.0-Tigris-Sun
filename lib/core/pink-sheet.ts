import {inflateRawSync} from 'node:zlib';
import {commodityTargets,commodityIds,type Commodity,type MonthRow} from './commodity-model.ts';

const decoder=new TextDecoder();
const error=()=>new Error('The official monthly workbook format could not be verified.');
/** Reads only the four expected Open XML parts from the official workbook. */
function members(input:Uint8Array) {
    const v=new DataView(input.buffer,input.byteOffset,input.byteLength);
    let end=input.length-22;
    while(end>Math.max(0,input.length-65558)&&v.getUint32(end,true)!==0x06054b50)end--;
    if(end<=0||v.getUint32(end,true)!==0x06054b50)throw error();
    const count=v.getUint16(end+10,true);let cursor=v.getUint32(end+16,true);
    if(count>250||input.length>5_000_000)throw error();
    const entries=new Map<string,{start:number;size:number;method:number;uncompressed:number}>();
    for(let i=0;i<count;i++){
        if(v.getUint32(cursor,true)!==0x02014b50)throw error();
        const len=v.getUint16(cursor+28,true),extra=v.getUint16(cursor+30,true),comment=v.getUint16(cursor+32,true);
        const name=decoder.decode(input.subarray(cursor+46,cursor+46+len));const local=v.getUint32(cursor+42,true);
        if(entries.has(name)||v.getUint32(local,true)!==0x04034b50)throw error();
        entries.set(name,{start:local+30+v.getUint16(local+26,true)+v.getUint16(local+28,true),size:v.getUint32(cursor+20,true),uncompressed:v.getUint32(cursor+24,true),method:v.getUint16(cursor+10,true)});
        cursor+=46+len+extra+comment;
    }
    return (name:string,limit:number)=>{
        const e=entries.get(name);
        if(!e||e.uncompressed>limit||e.start+e.size>input.length||e.method!==8)throw error();
        const bytes=inflateRawSync(input.subarray(e.start,e.start+e.size),{maxOutputLength:limit});
        if(bytes.length!==e.uncompressed)throw error();
        return decoder.decode(bytes);
    };
}
const attr=(tag:string,name:string)=>tag.match(new RegExp('(?:^|\\s)'+name+'="([^"]+)"'))?.[1];
export function parsePinkSheet(input:Uint8Array,fullHistory=false){
    const read=members(input);
    const sheet=read('xl/workbook.xml',120000).match(/<sheet\s[^>]*name="Monthly Prices"[^>]*\/>/g);
    if(sheet?.length!==1)throw error();
    const id=attr(sheet[0],'r:id'),rel=read('xl/_rels/workbook.xml.rels',100000).match(/<Relationship\s[^>]+\/>/g)?.find(tag=>attr(tag,'Id')===id);
    const target=rel&&attr(rel,'Target');
    if(!target||!/^worksheets\/sheet\d+\.xml$/.test(target))throw error();
    const strings=Array.from(read('xl/sharedStrings.xml',500000).matchAll(/<si>([\s\S]*?)<\/si>/g),m=>
        Array.from(m[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g),t=>t[1]).join(''));
    const xml=read('xl/'+target,5_000_000);
    const columns=new Map<string,Commodity>();
    let updated='',verifiedTitle=false,verifiedUnits=false;
    const rows:MonthRow[]=[];
    for(const [,body] of xml.matchAll(/<row\s[^>]*>([\s\S]*?)<\/row>/g)){
        // Only read valued cells. Styled empty cells are self-closing.
        const cells=new Map<string,string>();
        for(const [,col,properties,raw] of body.matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?<!\/)>(?:<f[^>]*>[\s\S]*?<\/f>)?<v>([^<]*)<\/v><\/c>/g))
            cells.set(col,properties.includes('t="s"')?strings[Number(raw)]:raw);
        const first=cells.get('A')??'';
        if(first==='World Bank Commodity Price Data (The Pink Sheet)')verifiedTitle=true;
        if(first.startsWith('Updated on '))updated=first;
        if([...cells.values()].includes('Crude oil, Brent')){
            for(const id of commodityIds){
                const matches=[...cells].filter(([,s])=>s===commodityTargets[id].series);
                if(matches.length!==1)throw error();
                columns.set(matches[0][0],id);
            }
            continue;
        }
        if(!verifiedUnits&&columns.size){
            if([...columns].some(([col,id])=>cells.get(col)!==commodityTargets[id].sourceUnit))throw error();
            verifiedUnits=true;continue;
        }
        const m=/^(\d{4})M(0[1-9]|1[0-2])$/.exec(first);
        if(!m)continue;
        const values={} as Record<Commodity,number>;
        for(const [col,id] of columns)values[id]=Number(cells.get(col));
        rows.push({month:Number(m[1])*12+Number(m[2])-1,values});
    }
    if(!verifiedTitle||!verifiedUnits||!updated||rows.length<300)throw error();
    return {updated,rows:fullHistory?rows:rows.slice(-300)};
}

/** Follow only the World Bank monthly workbook linked from its official index. */
export function discoverWorkbook(html:string){
    const matches=new Set<string>();
    for(const link of html.matchAll(/\bhref\s*=\s*["']([^"']+)["']/gi)){
        let u:URL;try{u=new URL(link[1],'https://www.worldbank.org');}catch{continue;}
        if(u.origin==='https://thedocs.worldbank.org' && !u.username && !u.password &&
            /^\/en\/doc\/[A-Za-z0-9-]+\/related\/CMO-Historical-Data-Monthly\.xlsx$/i.test(u.pathname))matches.add(u.origin+u.pathname);
    }
    if(matches.size!==1)throw new Error('Could not identify a unique official monthly benchmark workbook.');
    return [...matches][0];
}
