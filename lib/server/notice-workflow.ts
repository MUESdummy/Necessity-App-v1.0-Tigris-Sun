import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

export const NOTICE_AUDIENCE = 'https://enecessity.io/api/demo/dispatch-notices';
const issuer = 'https://token.actions.githubusercontent.com';
const repository = 'MUESdummy/Necessity-App-v1.0-Tigris-Sun';
const repositoryId = '1394024852';
const ownerId = '215427795';
const ref = 'refs/heads/main';
const workflow = repository+'/.github/workflows/copper-email.yml@'+ref;
const validSubjects = new Set([
    'repo:'+repository+':ref:'+ref,
    'repo:MUESdummy@'+ownerId+'/Necessity-App-v1.0-Tigris-Sun@'+repositoryId+':ref:'+ref,
]);
const githubKeys = createRemoteJWKSet(new URL(issuer+'/.well-known/jwks'), { timeoutDuration: 4500 });

export async function verifyNoticeWorkflow(token: string, keys: JWTVerifyGetKey = githubKeys, checkOnly=false) {
    const {payload} = await jwtVerify(token, keys, {
        issuer, audience: NOTICE_AUDIENCE, algorithms: ['RS256'],
        requiredClaims: ['exp','iat','nbf','sub'], maxTokenAge: '6m', clockTolerance: 5,
    });
    return payload.repository_id===repositoryId && payload.repository_owner_id===ownerId
        && payload.repository===repository && payload.ref===ref && payload.workflow_ref===workflow
        && (!payload.job_workflow_ref || payload.job_workflow_ref===workflow)
        && (payload.event_name==='schedule' || payload.event_name==='workflow_dispatch' || (checkOnly && payload.event_name==='push'))
        && validSubjects.has(payload.sub!);
}
