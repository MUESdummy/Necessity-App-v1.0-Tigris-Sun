import archive from '../../public/validation/gold-bridge-2026-11-28.json' with {type:'json'};
import {goldBridgeSnapshot,goldTapeUrl,type GoldBridgeEvidence,type GoldBridgeSnapshot,type GoldMarketBridge} from '../core/gold-market-bridge';
import {boundedBytes,cacheRead} from './feeds';

export async function loadGoldMarketBridge(now:number,signal:AbortSignal,publicationLag:0|1=0):Promise<{
    bridge:GoldMarketBridge; bridgeEvidence:GoldBridgeEvidence;
}>{
    const issueDate=new Date(now).toISOString().slice(0,10);
    const url=goldTapeUrl(now);
    const deadline=AbortSignal.any([signal,AbortSignal.timeout(9000)]);
    const live=await cacheRead('gold-fund-bridge:v1:'+issueDate+':'+publicationLag,6*3600000,async()=>{
        const response=await fetch(url,{headers:{Accept:'application/json'},signal:deadline,redirect:'manual'});
        if(response.status<200||response.status>=300 || !response.headers.get('content-type')?.includes('json'))throw new Error('Fund history is unavailable.');
        const data=await boundedBytes(response,1800000);
        const hash=await crypto.subtle.digest('SHA-256',new Uint8Array(data));
        const fingerprint=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
        return goldBridgeSnapshot(JSON.parse(new TextDecoder().decode(data)),now,fingerprint,publicationLag);
    },deadline).catch(()=>null);
    const snapshot=live?.issueDate===issueDate?live:publicationLag===0&&archive.issueDate===issueDate?archive as GoldBridgeSnapshot:null;
    return {bridge:{moves:new Map(snapshot?.moves),latest:snapshot?.through??null},bridgeEvidence:{
        status:live?.issueDate===issueDate?'provider':snapshot?'archived-publication':'unavailable',
        through:snapshot?.through??null,issueDay:new Date(now).getUTCDate(),sourceUrl:url,fingerprint:snapshot?.fingerprint??null,
    }};
}
