import { json } from '@/lib/server/http';
export async function POST() {
    return json({ error: 'The guest trial is read-only. Existing receipts remain available; new forecasts use the signed-in demo.' }, 410);
}
