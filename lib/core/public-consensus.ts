import type {IssuedEconomicModel} from './economic-evidence.ts';
/** A comparison is part of the issued receipt. Old receipts never acquire newer survey data. */
type Source = {name:string; url:string; vintage:string};
export type PublicConsensus =
    | {status:'matched'; source:Source; period:string; panelMean:number; estimate:number; differencePoints:number; explanation:string;
        ent?:{estimate:number; differencePoints:number; issuedMethod:IssuedEconomicModel}}
    | {status:'unavailable'; reason:string; context?:{text:string; source:Source}}
    | {status:'inapplicable'; reason:string};
export type WithConsensus = {publicConsensus?:PublicConsensus};

export const noSurvey = (reason:string):PublicConsensus => ({status:'unavailable',reason});

export function marketConsensus(instrument:string):PublicConsensus {
    return noSurvey('The app has no verified survey average for '+instrument+' at this exact closing time and venue. A longer-term analyst target would answer a different question.');
}

export function commodityConsensus(id:string,targetMonth:string,issuedAt:number):PublicConsensus {
    const missing:PublicConsensus = {status:'unavailable',reason:'The app has no verified survey average for this benchmark across this exact calendar month.'};
    // This poll is useful context for December only. Its year-end quote must never enter a numeric monthly gap.
    if(id==='gold'&&targetMonth==='2026-12'&&issuedAt>=Date.UTC(2026,7,12)) {
        missing.context={
            text:'In a July poll, 16 analysts expected gold to end 2026 near $4,500 per troy ounce on average. That is a year-end price. eNecessity estimates the average across all of December, so the two numbers cannot give a meaningful forecast gap.',
            source:{name:'London Bullion Market Association',vintage:'11 August 2026',url:'https://www.lbma.org.uk/articles/gold-price-lbma-snapshot-survey-of-professional-analysts'},
        };
    }
    return missing;
}

export const worldConsensus = {
    shipping:noSurvey('The app has no verified survey average for the number of commercial crossings on this route during these seven days.'),
    event:noSurvey('The app has no verified survey average for this same area or agency, event definition and seven-day period.'),
    sunspots:noSurvey('The app has no verified survey average for this individual month’s unsmoothed sunspot index. Solar-cycle projections often smooth activity across many months.'),
    moon:{status:'inapplicable',reason:'These times come from NASA’s lunar calendar. eNecessity makes no separate prediction to compare.'},
    weather:{status:'inapplicable',reason:'eNecessity uses the public weather model temperatures shown here to check for a sustained warm spell. It does not produce an independent temperature forecast to compare with them.'},
    weatherSingle:{status:'inapplicable',reason:'This is the Norwegian Meteorological Institute’s forecast. No separate eNecessity temperature estimate or panel average was issued.'},
} satisfies Record<string,PublicConsensus>;
