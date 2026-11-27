/** Cover the entire research operation, including waits that do not accept an abort signal. */
export async function withinResearchBudget<T>(milliseconds:number, work:(signal:AbortSignal)=>Promise<T>, timeout:()=>Error) {
    const end=Date.now()+milliseconds, controller=new AbortController();
    let timer:ReturnType<typeof setTimeout>|undefined;
    const deadline=new Promise<never>((_,reject)=>{
        timer=setTimeout(()=>{
            const error=timeout();
            controller.abort(error);
            reject(error);
        },milliseconds);
    });
    try {
        const result=await Promise.race([work(controller.signal),deadline]);
        if(Date.now()>=end)throw timeout();
        return result;
    } finally {
        clearTimeout(timer);
        controller.abort();
    }
}
