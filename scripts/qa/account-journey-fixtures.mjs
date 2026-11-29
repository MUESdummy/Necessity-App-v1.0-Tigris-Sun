// Deterministic external inputs for account and balance testing. These fixtures
// do not measure the real model, source availability, or future price accuracy.
export function gatherCopperPanel(instrument) {
    const day=86_400_000;
    const issuedAt=Date.now(),referenceAt=Math.floor(issuedAt/day)*day;
    const hits=instrument==='DOGE'?13:14;
    const cases=Array.from({length:20},(_,i)=>({actual:i<hits?100:150,ent:{estimate:100,lower:80,upper:120}}));
    return {rows:[[1]],receipt:{
        id:crypto.randomUUID(),instrument,issuedAt,referenceAt,maturesAt:referenceAt+12*day,
        model:'Synthetic checkout fixture',historyProvider:'Coinbase Exchange',
        historyUrl:'https://api.exchange.coinbase.com/products/'+instrument+'-USD/candles?granularity=86400',
        estimate:100,lower:80,upper:120,confidence:{status:'no-added-skill'},
        backtest:{ent:{count:cases.length,rangeHits:hits,toleranceHits:hits},cases},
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
