'use client';
import { useEffect,useState } from 'react';
import { api } from './settings';
export function Connections(){
 const [status,setStatus]=useState<{licensedPrices:boolean;email:boolean}|null>(null);
 useEffect(()=>{void api('/api/capabilities').then(setStatus).catch(()=>{});},[]);
 const rows=[
  ['Market history & crypto','Coinbase Exchange','Adapter active; source availability shown per run'],
  ['News discovery','GDELT','Adapter active; verification and full-text licensing pending'],
  ['Macro, demand & technology','ECB · World Bank','Adapters active; daily / annual context, not live causal signals'],
  ['Geographical hazards','USGS','Adapter active; asset exposure map pending'],
  ['Equities, gold & commodities','Twelve Data',status?(status.licensedPrices?'Credential configured; entitlements checked by feed':'Needs licensed data account'):'Connection check pending'],
  ['Reasoning & claim extraction','OpenAI or a reproducible open-weight model','Not connected; never substitutes for numerical validation'],
  ['Email & deletion confirmation','Resend',status?(status.email?'Configured; outcome scheduler still needed':'Needs sending account and verified email domain'):'Connection check pending'],
  ['Continuous compute','Queued CPU / GPU workers','Not deployed; this demo updates while open'],
  ['Wallets & permanent settlement','Ethereum + independently reviewed contracts','Not connected; no funds or wallet keys collected'],
 ];
 return <div className="connection-list">{rows.map(([title,provider,state])=><article key={title}><h3>{title}</h3><span>{provider}</span><p>{state}</p></article>)}</div>;
}
