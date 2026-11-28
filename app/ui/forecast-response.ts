export async function readForecastResponse<T>(response:Response, fallback:string):Promise<T> {
    let data;
    try { data=await response.json(); }
    catch { throw new Error(fallback); }
    if(typeof data!=='object'||data===null||Array.isArray(data))throw new Error(fallback);
    if(!response.ok)throw new Error('error' in data&&typeof data.error==='string'?data.error:fallback);
    return data as T;
}
