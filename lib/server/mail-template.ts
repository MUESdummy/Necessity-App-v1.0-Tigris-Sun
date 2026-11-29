function escapeHtml(value:string){
    return value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]!);
}
export type MailAction={actionLabel:string;actionUrl:string;verificationCode?:string};
export function brandedMail(subject:string,text:string,action?:MailAction){
    let button='';
    if(action){
        const url=new URL(action.actionUrl);
        if(url.protocol!=='https:'||url.username||url.password)throw Error('An HTTPS action link is required.');
        button=`<p style="margin:8px 0 20px"><a href="${escapeHtml(url.href)}" style="display:inline-block;background:#2b4fe9;color:#fff;text-decoration:none;font-weight:bold;border-radius:6px;padding:11px 18px">${escapeHtml(action.actionLabel)}</a></p>`;
    }
    const paragraphs=text.split(/\n\s*\n/).map(paragraph=>{
        if(action && paragraph.trim()===action.actionUrl)return button;
        let content=escapeHtml(paragraph).replace(/\n/g,'<br>');
        const code=action?.verificationCode;
        if(code && /^[A-Z2-9]{5}$/.test(code))
            content=content.replace('Enter '+code+' in', 'Enter <strong style="font-family:monospace;font-size:22px;letter-spacing:2px">'+code+'</strong> in');
        return '<p style="margin:0 0 16px">'+content+'</p>';
    }).join('');
    return `<!doctype html><html lang="en"><body style="margin:0;background:#f4f6fa;color:#192238;font-family:Arial,Helvetica,sans-serif">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:20px 12px">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff;border:1px solid #dce2ec">
        <tr><td style="padding:20px 24px;border-bottom:1px solid #e5e9f1;font-size:24px;font-weight:bold">
        <span aria-hidden="true" style="display:inline-block;background:#2b4fe9;color:white;padding:5px 8px;border-radius:7px;font-size:20px">eN</span>
        necessity<span style="color:#2b4fe9">.</span></td></tr><tr><td style="padding:24px;font-size:16px;line-height:1.55">
        <h1 style="margin:0 0 18px;font-size:21px;line-height:1.3">${escapeHtml(subject.replace(/^Necessity · /,''))}</h1>
        ${paragraphs}</td></tr></table></td></tr></table></body></html>`;
}
