// Deterministic external inputs for account and balance testing. These fixtures
// do not measure the real model, source availability, or future price accuracy.
export function gatherCopperPanel(instrument) {
    const day=86_400_000;
    const issuedAt=Date.now(),referenceAt=Math.floor(issuedAt/day)*day;
    const horizon=15;
    const origins=Array.from({length:300},(_,i)=>{
        const at=referenceAt-(314-i)*day;
        const hit=(i%13)<(instrument==='DOGE'?7:12);
        return {at,resolvesAt:at+horizon*day,actual:hit?100:150,ent:{estimate:100,lower:80,upper:120}};
    });
    const cases=origins.filter((_,i)=>i%horizon===0);
    const hits=cases.filter(c=>c.actual===100).length;
    const rollingOrigins={count:origins.length,jointHits:origins.filter(c=>c.actual===100).length,
        firstOrigin:origins[0].at,lastOrigin:origins.at(-1).at};
    return {rows:[[1]],receipt:{
        id:crypto.randomUUID(),instrument,issuedAt,referenceAt,days:horizon,maturesAt:referenceAt+horizon*day,
        model:'Synthetic checkout fixture',historyProvider:'Coinbase Exchange',
        historyUrl:'https://api.exchange.coinbase.com/products/'+instrument+'-USD/candles?granularity=86400',
        estimate:100,lower:80,upper:120,confidence:{status:'no-added-skill'},
        backtest:{rollingOrigins,ent:{count:cases.length,rangeHits:hits,toleranceHits:hits},cases},
    }};
}

// The real Moon route parses this calendar and issues/stores its own response.
export function lunarCalendar(today=new Date()) {
    const lines=['Universal Time (UT)'];
    for(let i=0;i<4;i++){
        const when=new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth(),today.getUTCDate()+1+i*7,12));
        const month=when.toLocaleString('en-GB',{month:'short',timeZone:'UTC'});
        lines.push(' '+when.getUTCFullYear()+'   '+' '.repeat(18*i)+month+' '+when.getUTCDate()+' 12:00');
    }
    return lines.join('\n');
}
