import { body,json,failure,HttpError } from '@/lib/server/http';
import { migrateLegacyEmails } from '@/lib/server/email-session';
import { db } from '@/lib/server/db';
import { advanceCopperResearch } from '@/lib/server/demo-research';
import { settleDue } from '@/lib/server/demo-wallet';
import { deliverDue } from '@/lib/server/demo-notifications';
export async function POST(request:Request) {
    try {
        const args=await body(request),d=db(),now=Date.now();
        if (args.action==='prepare') {
            // Only the Site administrator's database tooling can read this short-lived ticket.
            // Preparing cannot rotate a still-valid permit, settle a forecast, send mail or reveal data.
            const ticket=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
            await d.prepare(`INSERT INTO demo_ticks(id,ticket,expires_at,last_run) VALUES(1,?,?,0)
                ON CONFLICT(id) DO UPDATE SET ticket=excluded.ticket, expires_at=excluded.expires_at
                WHERE demo_ticks.expires_at<=? AND demo_ticks.last_run<=?`).bind(ticket,now+180000,now,now-60000).run();
            return json({prepared:true});
        }
        if((args.action!=='run'&&args.action!=='research')||typeof args.ticket!=='string'||!/^[0-9a-f]{64}$/.test(args.ticket))throw new HttpError(403,'Scheduler authorization required.');
        const consumed=await d.prepare(`UPDATE demo_ticks SET ticket='',expires_at=0,last_run=CASE WHEN ?='run' THEN ? ELSE last_run END WHERE id=1 AND ticket=? AND expires_at>? RETURNING id`).bind(args.action,now,args.ticket,now).first();
        if(!consumed)throw new HttpError(403,'Scheduler ticket expired or already used.');
        if(args.action==='research')return json({completed:true,research:await advanceCopperResearch()});
        const settlement=await settleDue(5);
        const mail=await deliverDue(5);
        const research=await advanceCopperResearch().catch(()=>({unavailable:true}));
        const privacyMigration=await migrateLegacyEmails().catch(()=>({unavailable:true}));
        return json({completed:true,settlement,mail,research,privacyMigration});
    }catch(e){return failure(e);}
}
