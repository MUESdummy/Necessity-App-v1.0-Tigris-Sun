import { env } from 'cloudflare:workers';
import { json } from '@/lib/server/http';
import { workerStatus } from '@/lib/server/demo-worker-status';
export async function GET(){
 const e=env as unknown as Record<string,string|undefined>;
 return json({licensedPrices:!!e.TWELVE_DATA_API_KEY,email:!!(e.RESEND_API_KEY&&e.MAIL_FROM),inference:false,ethereum:false,maintenance:await workerStatus(),auth:'email-code',calibrated:false});
}
