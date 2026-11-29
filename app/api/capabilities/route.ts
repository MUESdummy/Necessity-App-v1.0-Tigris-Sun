import { env } from 'cloudflare:workers';
import { json } from '@/lib/server/http';
import { workerStatus } from '@/lib/server/demo-worker-status';
import { mailReady } from '@/lib/server/mail';
export async function GET(){
 const e=env as unknown as Record<string,string|undefined>;
 return json({licensedPrices:!!e.TWELVE_DATA_API_KEY,email:mailReady(),inference:false,ethereum:false,maintenance:await workerStatus(),auth:'email-link',calibrated:false});
}
