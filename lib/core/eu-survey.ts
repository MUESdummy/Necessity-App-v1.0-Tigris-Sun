import { type Point } from './forecast-evidence.ts';

// Validate the actual JSON-stat cell identities; the general endpoint can return many distinct surveys.
export function surveyPoints(raw: unknown): Point[] {
    const obj=raw as {class?:string;source?:string;id?:string[];size?:number[];dimension?:Record<string,{category?:{index?:Record<string,number>}}>;value?:Record<string,number|null>}|null;
    const expected={freq:'M',indic:'BS-CSMCI',s_adj:'SA',unit:'BAL',geo:'EU27_2020'};
    if(!obj||obj.class!=='dataset'||obj.source!=='ESTAT'||obj.id?.join(',')!=='freq,indic,s_adj,unit,geo,time'||obj.size?.length!==6||!obj.dimension||!obj.value)throw new Error('EU survey metadata missing');
    for(const [i,[dim,value]] of Object.entries(expected).entries()){
        const index=obj.dimension[dim]?.category?.index;
        if(obj.size[i]!==1||index?.[value]!==0||Object.keys(index).length!==1)throw new Error('Different EU survey series returned');
    }
    const periods=obj.dimension.time?.category?.index;
    if(!periods||Object.keys(periods).length!==obj.size[5]||obj.size[5]>200)throw new Error('Invalid EU survey periods');
    const seen=new Set<number>();
    const points:Point[]=[];
    for(const [month,offset] of Object.entries(periods)){
        if(!/^\d{4}-(0[1-9]|1[012])$/.test(month)||!Number.isSafeInteger(offset)||offset<0||offset>=obj.size[5]||seen.has(offset))throw new Error('Invalid EU survey date');
        seen.add(offset);
        const value=obj.value[String(offset)];
        if(value===null||value===undefined)continue;
        if(typeof value!=='number'||!Number.isFinite(value)||Math.abs(value)>100)throw new Error('Invalid EU survey balance');
        // Provider dates are reference months, not publication instants; anchor to end of month before imposing the extra lag.
        points.push({at:Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0),value});
    }
    return points;
}
