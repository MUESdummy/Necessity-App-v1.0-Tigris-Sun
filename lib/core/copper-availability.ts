import {isMarket,marketField, type Market} from './forecast-markets.ts';

export type CopperScreen = {
    state:'passed'|'below'|'low-turnover'|'short-history'|'awaiting-check'|'unavailable';
    checkedAt:number;
    validUntil:number;
};
export type CopperScreens = Partial<Record<Market,CopperScreen>>;
export function measuredCopperState(eligible:boolean,confidenceScore:number|null):CopperScreen['state'] {
    return confidenceScore===null?'short-history':eligible?'passed':'below';
}
export const copperScreenLabels:Record<CopperScreen['state'],string>={
    passed:'Passed copper check',
    below:'Below copper minimum',
    'low-turnover':'Below turnover minimum',
    'short-history':'Insufficient price history',
    'awaiting-check':'New close needs a check',
    unavailable:'Screening unavailable',
};

/** A newer direct quote takes precedence over the public edition for the same close. */
export function currentCopperScreens(published:CopperScreens, quotes:CopperScreens, now:number):CopperScreens {
    const result:CopperScreens={};
    for(const source of [published,quotes]){
        for(const [symbol,screen] of Object.entries(source) as [Market,CopperScreen][]){
            if(screen.checkedAt>now||screen.validUntil<=now)continue;
            if((result[symbol]?.checkedAt??0)<=screen.checkedAt)result[symbol]=screen;
        }
    }
    return result;
}

export function copperAlternatives(selected:Market, screens:CopperScreens) {
    return (Object.keys(screens) as Market[])
        .filter(symbol=>isMarket(symbol)&&symbol!==selected&&screens[symbol]?.state==='passed')
        .sort((a,b)=>Number(marketField(b)===marketField(selected))-Number(marketField(a)===marketField(selected))||a.localeCompare(b))
        .slice(0,3);
}
