'use client';
import { useState } from 'react';
import { convertExact, POINTS, type Metal } from '@/lib/core/economy';
export function TokenCalculator(){const [amount,setAmount]=useState('7'),[from,setFrom]=useState<Metal>('silver'),[to,setTo]=useState<Metal>('copper');let result='Choose a valid whole-token bundle.';try{result=convertExact(Number(amount),from,to)+' '+to;}catch{}
 return <div className="conversion"><h3>Conversion calculator</h3><p>7 silver = 11 copper · 3 gold = 7 silver. Calculator only; balances do not change.</p><div className="conversion-inputs"><input type="number" aria-label="Conversion amount" value={amount} min="0" step="1" onChange={e=>setAmount(e.target.value)}/><select aria-label="Convert from" value={from} onChange={e=>setFrom(e.target.value as Metal)}>{Object.keys(POINTS).map(m=><option key={m}>{m}</option>)}</select><span>to</span><select aria-label="Convert to" value={to} onChange={e=>setTo(e.target.value as Metal)}>{Object.keys(POINTS).map(m=><option key={m}>{m}</option>)}</select></div><strong>{result}</strong></div>;
}
