export async function readForecastResponse<T>(response:Response, fallback:string):Promise<T> {
    let data;
    try { data=await response.json(); }
    catch { throw new Error(fallback); }
    if(typeof data!=='object'||data===null||Array.isArray(data))throw new Error(fallback);
    if(!response.ok){
        const problem=data as Record<string,unknown>;
        throw Object.assign(new Error(typeof problem.error==='string'?problem.error:fallback),{
            code:typeof problem.code==='string'?problem.code:undefined,
            canOpenPrevious:problem.code==='DEMO_USED'&&problem.canOpenPrevious===true,
        });
    }
    return data as T;
}
