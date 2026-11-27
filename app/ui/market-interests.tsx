import { ChartNoAxesCombined, Coins, Globe2, Layers3, UsersRound } from 'lucide-react';
import { meccaTime } from '@/lib/core/predictions';
import { marketField, type Market } from '@/lib/core/forecast-markets';

export const appRepository = 'https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun';
export const interests = {
    markets: { title: 'Markets', description: 'Commodities, stocks and liquid crypto', accuracy: 'Historical checks by instrument', icon: ChartNoAxesCombined },
    etfs: { title: 'ETFs', description: 'Stock, bond and commodity funds', accuracy: 'Historical checks by fund', icon: Layers3 },
    events: { title: 'World events', description: 'Choose the events you want to track', accuracy: 'Historical checks by event series', icon: Globe2 },
    societal: { title: 'Social and societal predictions', description: 'Social and economic equality by country', accuracy: 'Historical checks by indicator', icon: UsersRound },
    collectables: { title: 'Collectables', description: 'Choose an item to value', accuracy: 'Valuation evidence varies by item', icon: Coins },
} as const;

export const branches = {
    commodities: { field:'markets', title:'Commodities', detail:'Gold, silver, copper and other benchmarks' },
    equities: { field:'markets', title:'Stocks', detail:'Individual listed companies' },
    crypto: { field:'markets', title:'Liquid crypto', detail:'USD pairs with sufficient trading activity' },
    social: { field:'societal', title:'Social equality', detail:'Compare measured gaps in social participation' },
    economic: { field:'societal', title:'Economic equality', detail:'Compare measures of income distribution' },
    geopolitics: { field:'events', title:'Geopolitics', detail:'Geopolitical risk in news coverage by region' },
    politics: { field:'events', title:'Politics', detail:'Proposed regulations by agency' },
    geophysics: { field:'events', title:'Geophysical events', detail:'Earthquake catalogs by region and magnitude' },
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
export function horizonLabel(asset:Market) {
    return marketField(asset) === 'crypto' ? '12 calendar days' : '12 trading sessions';
}

export function closeLabel(asset:Market, cutoff:number) {
    if(marketField(asset)==='crypto')return meccaTime(cutoff);
    const session=new Date(cutoff-86400000).toISOString().slice(0,10);
    return session+' US session · verification cutoff '+meccaTime(cutoff);
}

export function MarketInterests({onSelect}:{onSelect:(field:Interest)=>void}){
    return <div className="interest-grid" role="group" aria-label="Choose a research field">{(Object.keys(interests) as Interest[]).map(key=>{
        const {title,description,accuracy,icon:Icon}=interests[key];
        return <a className="interest-choice" key={key} href={'/?field='+key} onClick={e=>{
            if(e.button===0&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){e.preventDefault();onSelect(key);}
        }}><Icon aria-hidden="true" size={21}/><span><strong>{title}</strong><small>{description}</small><small>{accuracy}</small></span></a>;
    })}</div>;
}
export function BranchPicker({field,branch,disabled,onChange}:{field:Interest;branch:Branch|'';disabled:boolean;onChange:(value:Branch|'')=>void}){
    const label=field==='markets'?'Market type':field==='events'?'World event type':'Area of equality';
    return <div className="branch-picker">
        <label className="market-label" htmlFor="research-branch">{label}</label>
        <select className="market-selector" id="research-branch" value={branch} disabled={disabled} onChange={e=>onChange(e.target.value as Branch|'')}>
            <option value="">Choose {field==='markets'?'a market type':field==='events'?'an event type':'an area of equality'}</option>
            {(Object.entries(branches) as [Branch,typeof branches[Branch]][]).filter(([,item])=>item.field===field).map(([key,item])=><option value={key} key={key}>{item.title} · {item.detail}</option>)}
        </select>
        <p className="muted-note">Historical accuracy varies by {field==='markets'?'instrument':field==='events'?'event series':'country and indicator'}.</p>
    </div>;
}
