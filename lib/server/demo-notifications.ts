import { accountEmail } from './email-session';
import { db } from './db';
import { mailReady,sendMail } from './mail';
import { nextQueuedNoticeWake,processDueNotices } from './demo-notice-processor';
import { nextProgressWake } from './progress-schedule';

export async function deliverDue(limit=5,claimBudgetMs=Infinity) {
    if (!mailReady()) return {configured:false,accepted:0,retry:0};
    return processDueNotices({db:db(),now:Date.now,send:sendMail,recipient:accountEmail},limit,claimBudgetMs);
}

export async function nextNoticeWake(withinMs:number):Promise<number|null> {
    if(!mailReady()||!Number.isFinite(withinMs)||withinMs<0)return null;
    const now=Date.now(), until=now+Math.min(Math.floor(withinMs),3600000), database=db();
    const [queued,planned]=await Promise.all([
        nextQueuedNoticeWake(database,now,until),nextProgressWake(database,now,until),
    ]);
    if(queued===null)return planned;
    if(planned===null)return queued;
    return Math.min(queued,planned);
}
