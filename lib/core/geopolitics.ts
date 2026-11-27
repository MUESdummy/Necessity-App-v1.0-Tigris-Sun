/** Monthly newspaper measures published by Caldara & Iacoviello (2022). */
export const GPR_FILE = 'https://www.matteoiacoviello.com/gpr_files/data_gpr_export.dta';
export const GPR_METHOD = 'https://www.matteoiacoviello.com/gpr_country.htm';
export const gprRegions = {
    GLOBAL:'Worldwide', ARG:'Argentina', AUS:'Australia', BEL:'Belgium', BRA:'Brazil', CAN:'Canada', CHL:'Chile',
    CHN:'China', COL:'Colombia', DNK:'Denmark', EGY:'Egypt', FIN:'Finland', FRA:'France', DEU:'Germany',
    HKG:'Hong Kong', HUN:'Hungary', IND:'India', IDN:'Indonesia', ISR:'Israel', ITA:'Italy', JPN:'Japan',
    MYS:'Malaysia', MEX:'Mexico', NLD:'Netherlands', NOR:'Norway', PER:'Peru', PHL:'Philippines', POL:'Poland',
    PRT:'Portugal', RUS:'Russia', SAU:'Saudi Arabia', ZAF:'South Africa', KOR:'South Korea', ESP:'Spain',
    SWE:'Sweden', CHE:'Switzerland', TWN:'Taiwan', THA:'Thailand', TUN:'Tunisia', TUR:'Türkiye', UKR:'Ukraine',
    GBR:'United Kingdom', USA:'United States', VEN:'Venezuela', VNM:'Vietnam',
} as const;
export type GprRegion = keyof typeof gprRegions;
export type GprMonth = {month:number; value:number; threats:number; acts:number};
export function gprMonthKey(date:Date) {return (date.getUTCFullYear()-1960)*12+date.getUTCMonth();}
export function gprMonthLabel(month:number) {return new Date(Date.UTC(1960,month,1)).toISOString().slice(0,7);}

/** Read the provider's Stata 118 monthly float fields. Reject structural changes and missing recent months. */
export function gprMonthlyData(bytes:Uint8Array, region:GprRegion, currentMonth:number):GprMonth[] {
    const fail=():never=>{throw new Error('Unverified monthly GPR data');};
    if(bytes.byteLength<2000||bytes.byteLength>2_000_000)fail();
    const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength), decoder=new TextDecoder();
    const text=(pos:number,n:number)=>decoder.decode(bytes.subarray(pos,pos+n));
    const header=text(0,512), prefix='<stata_dta><header><release>118</release><byteorder>LSF</byteorder><K>';
    if(!header.startsWith(prefix))fail();
    const k=dv.getUint16(prefix.length,true), n=Number(dv.getBigUint64(prefix.length+2+'</K><N>'.length,true));
    const tag='</header><map>', mapStart=header.indexOf(tag);
    if(k<10||k>180||n<240||n>4000||mapStart<0)fail();
    function block(i:number,label:string) {
        const offset=Number(dv.getBigUint64(mapStart+tag.length+i*8,true));
        if(!Number.isSafeInteger(offset)||offset<0||offset+label.length>bytes.length||text(offset,label.length)!==label)fail();
        return offset+label.length;
    }
    const types=block(2,'<variable_types>'), names=block(3,'<varnames>'), data=block(9,'<data>');
    const target=region==='GLOBAL'?'GPR':'GPRC_'+region;
    const columns=new Map<string,number>();
    let stride=0;
    for(let i=0;i<k;i++){
        const type=dv.getUint16(types+i*2,true), name=text(names+129*i,129).split('\0')[0];
        if(['month',target,'GPRT','GPRA'].includes(name)){
            if(type!==65527||columns.has(name))fail();
            columns.set(name,stride);
        }
        const width=type>=1&&type<=2045?type:({65530:1,65529:2,65528:4,65527:4,65526:8} as Record<number,number>)[type];
        if(!width)fail();
        stride+=width;
    }
    if(columns.size!==4||text(data+n*stride,7)!=='</data>')fail();
    const rows:GprMonth[]=[];
    for(let i=0;i<n;i++){
        const field=(key:string)=>dv.getFloat32(data+i*stride+columns.get(key)!,true);
        const month=field('month');
        if(!Number.isSafeInteger(month))fail();
        if(month<currentMonth-260||month>=currentMonth)continue;
        const value=field(target), threats=field('GPRT'), acts=field('GPRA');
        if([value,threats,acts].some(v=>!Number.isFinite(v)||v<0||v>=1.7014118e38)||(region!=='GLOBAL'&&value>100))fail();
        rows.push({month,value,threats,acts});
    }
    if(rows.length<230 || rows.some((r,i)=>i>0&&r.month!==rows[i-1].month+1))fail();
    return rows;
}

const LOOKBACK=120, NEIGHBORS=12, CALIBRATION=36, TEST=36;
const absMean=(xs:number[])=>xs.reduce((s,x)=>s+Math.abs(x),0)/xs.length;
const median=(xs:number[])=>{const a=[...xs].sort((x,y)=>x-y);return (a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2;};
export function estimateGpr(series:GprMonth[],region:GprRegion,issueDate:Date){
    const last=series.length-1, current=gprMonthKey(issueDate);
    const horizon=current+1-series[last]?.month;
    if(horizon<2||horizon>3||series.length<230||!Number.isInteger(horizon))throw new Error('The latest completed month is unavailable');
    const bound=(x:number)=>Math.min(region==='GLOBAL'?Infinity:100,Math.max(0,x));
    // Log ratios to trailing levels compare regimes across decades. No future observations enter these features.
    const features=series.map((row,i)=>{
        const before=series.slice(Math.max(0,i-12),i);
        return (['value','threats','acts'] as const).map(key=>Math.log1p(row[key])-Math.log1p(median(before.map(r=>r[key]))));
    });
    function fit(origin:number,withGlobal:boolean) {
        const first=origin-horizon-LOOKBACK+1;
        const dimensions=withGlobal?3:1;
        const scales=Array.from({length:dimensions},(_,d)=>{
            const values=features.slice(first,first+LOOKBACK).map(row=>row[d]);
            const center=median(values);
            return Math.max(0.001,median(values.map(x=>Math.abs(x-center))));
        });
        const neighbors=Array.from({length:LOOKBACK},(_,k)=>{
            const j=first+k;
            const distance=features[origin].slice(0,dimensions).reduce((s,x,i)=>s+((x-features[j][i])/scales[i])**2,0);
            return {j,distance};
        }).sort((a,b)=>a.distance-b.distance||b.j-a.j).slice(0,NEIGHBORS);
        const deltas=neighbors.map(({j})=>Math.log1p(series[j+horizon].value)-Math.log1p(series[j].value));
        return {point:bound(Math.expm1(Math.log1p(series[origin].value)+median(deltas))),neighbors};
    }
    const residual=new Map<number,number>();
    const firstTest=last-horizon-TEST+1;
    for(let i=firstTest-horizon-CALIBRATION+1;i<=last-horizon;i++)residual.set(i,series[i+horizon].value-fit(i,true).point);
    function band(origin:number,point:number){
        const end=origin-horizon;
        const errors=Array.from({length:CALIBRATION},(_,j)=>residual.get(end-CALIBRATION+1+j)!);
        const sorted=errors.sort((a,b)=>a-b);
        return [bound(point+sorted[Math.floor(.1*(CALIBRATION-1))]),bound(point+sorted[Math.ceil(.9*(CALIBRATION-1))])];
    }
    const errors:number[]=[], flat:number[]=[], domestic:number[]=[];
    let covered=0;
    for(let i=firstTest;i<=last-horizon;i++){
        const actual=series[i+horizon].value,error=residual.get(i)!;
        const [lo,hi]=band(i,actual-error);
        errors.push(error);flat.push(actual-series[i].value);domestic.push(actual-fit(i,false).point);
        if(actual>=lo&&actual<=hi)covered++;
    }
    const prediction=fit(last,true), [lower,upper]=band(last,prediction.point);
    return {region,name:gprRegions[region],unit:region==='GLOBAL'?'index points':'% of articles',
        errorUnit:region==='GLOBAL'?'index points':'percentage points',reference:series[last].value,estimate:prediction.point,
        lower,upper,latest:gprMonthLabel(series[last].month),target:gprMonthLabel(current+1),issuedAt:issueDate.toISOString(),
        cases:TEST,coverage:covered,mae:absMean(errors),flatMae:absMean(flat),localMae:absMean(domestic),
        firstTest:gprMonthLabel(series[firstTest+horizon].month),lastTest:gprMonthLabel(series[last].month),horizon,
        threats:series[last].threats,acts:series[last].acts,localEstimate:fit(last,false).point,
        analogs:prediction.neighbors.map(x=>gprMonthLabel(series[x.j].month)),source:GPR_FILE};
}
export type GprResult=ReturnType<typeof estimateGpr>;
