import { headers } from 'next/headers';
import { emailUser } from '@/lib/server/email-session';

export async function getEmailUser() {
    return emailUser((await headers()).get('cookie'));
}
