import { accountEmail } from './email-session';
import { db } from './db';
import { mailReady,sendMail } from './mail';
import { processDueNotices } from './demo-notice-processor';
export async function deliverDue(limit=5) {
    if (!mailReady()) return {configured:false,accepted:0,retry:0};
    return processDueNotices({db:db(),now:Date.now,send:sendMail,recipient:accountEmail},limit);
}
