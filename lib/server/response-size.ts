export async function boundedText(response: Response, limit = 1000000) {
    return new TextDecoder().decode(await boundedBytes(response,limit));
}
export async function boundedBytes(response: Response, limit: number) {
    const reader=response.body?.getReader();
    if(!reader)throw new Error('Empty upstream response');
    const chunks:Uint8Array[]=[]; let size=0;
    for(;;){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>limit){await reader.cancel();throw new Error('Upstream response too large');}chunks.push(part.value);}
    const bytes=new Uint8Array(size);let at=0;for(const c of chunks){bytes.set(c,at);at+=c.length;}return bytes;
}
