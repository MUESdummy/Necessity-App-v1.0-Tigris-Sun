import type {DemoWallet} from './copper-wallet';

type Request = (path:string, body?:unknown, signal?:AbortSignal)=>Promise<DemoWallet>;

// A visible tab can be polling the same due close when Refresh wallet is pressed.
// Share that work only within this workspace and the same account revision.
export function createWalletReader(request:Request){
    let pending:{revision:number;result:Promise<DemoWallet>}|undefined;
    return (revision:number,mode:'read'|'settle',signal?:AbortSignal)=>{
        if(mode==='read')return request('/api/demo',undefined,signal);
        if(pending?.revision===revision)return pending.result;
        const result=request('/api/demo',{action:'settle'},signal??AbortSignal.timeout(15_000))
            .finally(()=>{if(pending?.result===result)pending=undefined;});
        pending={revision,result};
        return result;
    };
}
