import {gunzipSync} from 'node:zlib';
import {GPR_FILE,estimateGpr,gprMonthKey,gprMonthlyData,type GprRegion} from '../core/geopolitics.ts';
import {boundedBytes} from './response-size.ts';
import archive from './gpr-publication.json' with {type:'json'};

export async function geopoliticalPublication(region:GprRegion,issued:Date,signal:AbortSignal,request:typeof fetch=fetch){
    const month=gprMonthKey(issued);
    const calculate=(bytes:Uint8Array)=>estimateGpr(gprMonthlyData(bytes,region,month),region,issued);
    try{
        const response=await request(GPR_FILE,{signal:AbortSignal.any([signal,AbortSignal.timeout(11000)])});
        if(!response.ok)throw new Error('Publisher unavailable');
        const result=calculate(await boundedBytes(response,2_000_000));
        return {...result,publication:'publisher',retrievedOn:issued.toISOString().slice(0,10)};
    }catch{
        if(signal.aborted)throw new Error('Research deadline reached');
        // Only the most recent complete calendar month can be substituted from the archive.
        const archiveDate=Date.parse(archive.retrievedOn+'T00:00:00Z');
        const lastRequired=new Date(Date.UTC(issued.getUTCFullYear(),issued.getUTCMonth()-1,1)).toISOString().slice(0,7);
        if(archive.through!==lastRequired||archiveDate>+issued||+issued-archiveDate>40*86400000)throw new Error('Verified current archive unavailable');
        const decoded=gunzipSync(Buffer.from(archive.data,'base64'),{maxOutputLength:2_000_000});
        const result=calculate(decoded);
        if(result.latest!==archive.through)throw new Error('Archived period mismatch');
        return {...result,publication:'verified archive',retrievedOn:archive.retrievedOn};
    }
}
