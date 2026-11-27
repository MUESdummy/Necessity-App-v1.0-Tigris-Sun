import { dateUTC, type Point } from './forecast-evidence.ts';

// One contracted Stata 118 little-endian table, not a general-purpose spreadsheet reader.
// Metadata offsets come from Stata's map; no binary content is interpreted as executable code.
export function gprPoints(bytes: Uint8Array, start: number, end: number): Point[] {
    const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.length), decoder=new TextDecoder('utf-8',{fatal:true});
    const fail=():never=>{throw new Error('Geopolitical source format or data could not be verified');};
    const text=(at:number,len:number)=>decoder.decode(bytes.subarray(at,at+len));
    const tagged=(at:number,tag:string)=>{if(text(at,tag.length)!==tag)fail();return at+tag.length;};
    if(bytes.length<300||bytes.length>4_000_000)fail();
    let pos=tagged(0,'<stata_dta><header><release>118</release><byteorder>LSF</byteorder><K>');
    const k=v.getUint16(pos,true); pos=tagged(pos+2,'</K><N>');
    const n=Number(v.getBigUint64(pos,true));
    if(k<3||k>64||n<700||n>50_000)fail();
    const mapTag=new TextDecoder('latin1').decode(bytes.subarray(0,1024)).indexOf('</header><map>');
    if(mapTag<0)fail();
    const map=mapTag+'</header><map>'.length;
    const offset=(i:number)=>{const n=Number(v.getBigUint64(map+8*i,true));if(!Number.isSafeInteger(n)||n<0||n>=bytes.length)fail();return n;};
    const types=tagged(offset(2),'<variable_types>'), names=tagged(offset(3),'<varnames>'), data=tagged(offset(9),'<data>');
    tagged(types+2*k,'</variable_types>');tagged(names+129*k,'</varnames>');
    let stride=0,day=-1,score=-1;
    for(let i=0;i<k;i++){
        const type=v.getUint16(types+2*i,true), at=names+129*i;
        const len=bytes.subarray(at,at+129).indexOf(0);if(len<0)fail();
        const name=text(at,len);
        if(name==='DAY'){if(type!==8||day!==-1)fail();day=stride;}
        if(name==='GPRD'){if(type!==65527||score!==-1)fail();score=stride;}
        const width=type>=1&&type<=2045?type:({65530:1,65529:2,65528:4,65527:4,65526:8} as Record<number,number>)[type];
        if(!width)fail();stride+=width;
    }
    if(day<0||score<0||data+n*stride>=bytes.length)fail();
    tagged(data+n*stride,'</data>');
    const points:Point[]=[];
    const isoKey=(at:number)=>new Date(at).toISOString().slice(0,10).replaceAll('-','');
    const lo=isoKey(start),hi=isoKey(end);
    for(let i=0;i<n;i++){
        const at=data+i*stride, d=text(at+day,8);
        if(d<lo || d>=hi)continue;
        const date=dateUTC(d.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'));
        if(!Number.isFinite(date))fail();
        if(date<start || date>=end)continue;
        const value=v.getFloat32(at+score,true);
        if(value>=1.7014118e38)continue; // Stata float missing values
        if(!Number.isFinite(value)||value<0)fail();
        points.push({at:date,value});
    }
    return points;
}
