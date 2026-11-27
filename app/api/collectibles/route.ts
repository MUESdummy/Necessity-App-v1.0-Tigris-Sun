import { body, failure, json } from '@/lib/server/http';
import { reportFor } from '@/lib/collectibles/valuation';
export async function POST(request:Request) {
    let input;
    try {input=await body(request);} catch (error) {return failure(error);}
    try {return json(reportFor(input.id,input.sales,input.attested));}
    catch(error){return json({error:error instanceof Error ? error.message : 'Unable to calculate the comparison.'},400);}
}
