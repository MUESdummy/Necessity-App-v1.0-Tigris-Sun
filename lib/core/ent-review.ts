import { ENT_BUNDLE } from './ent-bundle.ts';

/** Documentary review of the sealed model. Each receipt retains its original source inventory. */
export const ENT_REVIEW = {
    reviewedOn: '2026-12-12',
    revision: '09f96b801ae61922aa3614b0d3f083f04a1d1a6f',
    wikiRevision: 'a1a5766c99c834d89c0bc63a013eb7082ac0b01d',
    manifestPath: '/ent-bundle/manifest-2026-12-12.json',
    manifestSha256: '96b6cccba030973e8696d6e18f51e1088dc6b29d644cdaf2c8dd7b50509d39f1',
    marketApplication: {
        path: '/ent-bundle/market-application-v2.json',
        sha256: '48beebd89404a0980a777564dde4a4dab4526bd5855a5f19854f5841ebc91421',
    },
    correctionUrl: ENT_BUNDLE.repository + '/blob/09f96b801ae61922aa3614b0d3f083f04a1d1a6f/docs/ENT_AI_Proxy_Sign_Convention_2026-12-03.md',
} as const;
