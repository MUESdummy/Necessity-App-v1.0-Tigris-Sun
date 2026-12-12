import {HORIZON} from '@/lib/core/market-horizon';
import { ChartNoAxesCombined, Globe2 } from 'lucide-react';
import {fullTime,fullDate} from '@/lib/core/forecast-window';
import { marketField, type Market } from '@/lib/core/forecast-markets';

export const appRepository = 'https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun';
export const interests = {
    markets: { title: 'Markets', description: 'Commodities, exchange-traded funds (ETFs), stocks and crypto', icon: ChartNoAxesCombined },
    events: { title: 'World events', description: 'Weather, astronomy, earthquakes, inflation, public policy and trade', icon: Globe2 },
} as const;

export const branches = {
    commodities: { field:'markets', title:'Commodities', detail:'Gold, silver, copper and other benchmarks' },
    equities: { field:'markets', title:'Stocks', detail:'Individual listed companies' },
    crypto: { field:'markets', title:'Cryptocurrency', detail:'USD trading pairs and their latest published turnover checks' },
    etfs: { field:'markets', title:'Exchange-traded funds (ETFs)', detail:'Compare funds listed on different exchanges' },
    weather: { field:'events', title:'Weather and heat', detail:'Compare seven-day temperatures with local climate records' },
    sky: { field:'events', title:'Astronomy', detail:'Forecast the monthly sunspot number or look up the next four lunar phases' },
    economic: { field:'events', title:'Cost of living', detail:'Estimate annual consumer price inflation for a selected economy' },
    geopolitics: { field:'events', title:'Geopolitics and trade', detail:'Global trends, economic pressures, diplomacy and trade routes' },
    politics: { field:'events', title:'Government rulemaking', detail:'How many proposals a selected agency may publish' },
    geophysics: { field:'events', title:'Earthquakes', detail:'Estimate next week’s earthquake count for a region and minimum magnitude' },
} as const;

export type Interest = keyof typeof interests;
export type Branch = keyof typeof branches;
export function interestSelection(field:unknown,branch:unknown) {
    if(typeof field!=='string')return {field:'' as const,branch:'' as const};
    // Keep existing public links useful after moving them into a parent category.
    if(Object.hasOwn(branches,field)){
        const key=field as Branch;
        return {field:branches[key].field,branch:key};
    }
    if(!Object.hasOwn(interests,field))return {field:'' as const,branch:'' as const};
    const key=typeof branch==='string'&&Object.hasOwn(branches,branch)?branch as Branch:null;
    return {field:field as Interest,branch:key&&branches[key].field===field?key:'' as const};
}
export function horizonLabel(asset:Market,days:number=HORIZON) {
    return days + (marketField(asset) === 'crypto' ? ' calendar days' : ' trading sessions');
}

export function closeLabel(asset:Market, cutoff:number) {
    if(marketField(asset)==='crypto')return fullTime(cutoff,'Asia/Riyadh');
    const session=new Date(cutoff-86400000).toISOString().slice(0,10);
    return fullDate(session)+' trading session · verification cutoff '+fullTime(cutoff,'Asia/Riyadh');
}

export function MarketInterests({onSelect}:{onSelect:(field:Interest)=>void}){
    return <><div className="interest-grid" role="group" aria-label="Choose a research field">{(Object.keys(interests) as Interest[]).map(key=>{
        const {title,description,icon:Icon}=interests[key];
        return <a className="interest-choice" key={key} href={'/?field='+key} onClick={e=>{
            if(e.button===0&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){e.preventDefault();onSelect(key);}
        }}><Icon aria-hidden="true" size={21}/><span><strong>{title}</strong><small>{description}</small></span></a>;
    })}</div>
    <aside className="planned-fields" aria-label="Upcoming research fields">
        <h2>More research fields are coming</h2>
        <p>Developers can contribute through the <a href={appRepository}>GitHub repository</a>.</p>
    </aside></>;
}
export function BranchPicker({field,branch,disabled,onChange}:{field:Interest;branch:Branch|'';disabled:boolean;onChange:(value:Branch|'')=>void}){
    const label=field==='markets'?'Market type':'World event type';
    return <div className="branch-picker">
        <label className="market-label" htmlFor="research-branch">{label}</label>
        <select className="market-selector" id="research-branch" value={branch} disabled={disabled} onChange={e=>onChange(e.target.value as Branch|'')}>
            <option value="">Choose {field==='markets'?'a market type':'an event type'}</option>
            {(Object.entries(branches) as [Branch,typeof branches[Branch]][]).filter(([,item])=>item.field===field).map(([key,item])=><option value={key} key={key}>{item.title}</option>)}
        </select>
        {branch&&<p className="muted-note">{branches[branch].detail}.</p>}
    </div>;
}
