export const outlookQuestions = {
    global: 'What global economic trends should I watch over the next 15 days?',
    stress: 'Which pressures could affect household costs, trade and borrowing?',
    opec: 'Will OPEC+ revise its oil production targets?',
    ukraine: 'Are Ukraine and Russia likely to agree on settlement terms?',
    iran: 'What is Iran likely to seek through diplomacy?',
    us: 'Is the US likely to change its economic policy toward Iran?',
} as const;

export type OutlookQuestion = keyof typeof outlookQuestions;
export type PolicyQuestion = Exclude<OutlookQuestion, 'global' | 'stress'>;

export type SourceNote = {publisher:string; date:string; detail:string; url:string};
type Assessment = {
    expectation:string; rationale:string; test:string;
    opinion?:string; evidence:SourceNote[];
};

const opecDec:SourceNote = {
    publisher:'OPEC+', date:'2026-11-01',
    detail:'Seven producers adopted their September required production levels for December.',
    url:'https://www.opec.org/pr-detail/620-1-november-2026.html',
};
const mediation:SourceNote = {
    publisher:'Qatar Ministry of Foreign Affairs', date:'2026-12-01',
    detail:'The mediator described continuing contact to revive US–Iran negotiations.',
    url:'https://mofa.gov.qa/en/qatar/latest-articles/latest-news/details/2026/12/01/qatar-continues-efforts-to-revive-us-iran-negotiations--urges-pressure-on-israel-over-gaza',
};
const usNotice:SourceNote = {
    publisher:'US Federal Register', date:'2026-11-05',
    detail:'The president continued the national emergency with respect to Iran for another year. Individual licenses or designations may still change.',
    url:'https://www.govinfo.gov/content/pkg/FR-2026-11-05/pdf/2026-22685.pdf',
};

const assessments:Record<PolicyQuestion,Assessment> = {
    opec:{
        expectation:'The seven producers are more likely to keep their published December targets through the end of the window than to revise them mid-month.',
        rationale:'High freight and insurance costs can limit delivered supply even when quotas stay steady. The producers have kept the option of meeting early. A quota decision and the number of barrels actually delivered are separate outcomes.',
        test:'Compare the November 1 production table with any replacement OPEC+ publishes by the cutoff. A change to a December target counts as a revision. Guidance for January alone does not.',
        evidence:[opecDec,{
            publisher:'OPEC+',date:'2026-11-29',
            detail:'Producers identified shipping and insurance costs as constraints and agreed to continue consultations.',
            url:'https://www.opec.org/pr-detail/623-29-november-2026.html',
        },{
            publisher:'OPEC and non-OPEC Ministerial Meeting',date:'2026-11-29',
            detail:'The group set its next full ministerial meeting for June 2027 and retained the option of an earlier production decision.',
            url:'https://www.opec.org/pr-detail/628-29-november-2026.html',
        }],
    },
    ukraine:{
        expectation:'Further negotiations on guarantees and reconstruction appear more plausible within this window than a comprehensive settlement signed by both Ukraine and Russia.',
        rationale:'Kyiv and its partners have described detailed work on guarantees. Agreement among those participants covers only part of what a bilateral settlement requires. The evidence here leaves Moscow’s willingness to sign unresolved.',
        opinion:'In a November 25–26 telephone survey of 1,000 Ukrainians, 72% wanted a referendum to decide any hypothetical territorial concessions. That finding bears on domestic acceptance. It does not measure willingness to concede or the views of Russians.',
        test:'A comprehensive settlement counts if both governments publicly confirm the same signed terms by the cutoff. A draft, a meeting or a limited exchange is a different outcome.',
        evidence:[{
            publisher:'President of Ukraine',date:'2026-11-30',detail:'Ukraine reported discussions with US and European representatives on specific security guarantees and a reconstruction plan.',
            url:'https://www.president.gov.ua/en/news/prezident-obgovoriv-z-aleksusom-grinkevichem-i-zovnishnopoli-107577',
        },{
            publisher:'Rating Group',date:'2026-11-30',detail:'Survey question, sampled population and field dates for the Ukrainian referendum finding.',
            url:'https://www.ratinggroup.ua/en/news/socpol-nov2026',
        }],
    },
    iran:{
        expectation:'Iran is more likely to keep an indirect negotiating channel open than to announce a comprehensive agreement with the United States during this window.',
        rationale:'Tehran has publicly sought sanctions relief. Mediation offers a way to pursue that goal while the sides still disagree on terms. Qatar’s access to both sides gives it insight into the process and an interest in keeping talks active.',
        test:'Look for a dated acknowledgment of fresh intermediary contacts. A comprehensive agreement requires both parties to confirm the same terms. If the talks receive no public acknowledgment, the contacts part remains unverified.',
        opinion:'This assessment has no comparable recent national survey of Iranians. Government statements alone cannot establish domestic support.',
        evidence:[mediation,{
            publisher:'Iranian Foreign Ministry spokesperson, reported by Reuters',date:'2026-11-09',
            detail:'The spokesperson identified sanctions relief as a condition in the publicly described proposal.',
            url:'https://www.reuters.com/world/iran-defends-two-day-proposal-peace-talks-after-us-rejects-conditions-2026-11-09/',
        },usNotice],
    },
    us:{
        expectation:'Existing US economic restrictions on Iran are likely to remain broadly in place through the cutoff. A change in individual sanctions or licenses would be compatible with that outcome.',
        rationale:'The renewed presidential notice preserves the existing framework while Qatar continues to seek talks. Higher prices create a domestic cost, but the available evidence does not establish that the administration will offer broad relief.',
        opinion:'In an October 29–November 2 weighted survey of 1,000 US adults, preventing higher prices was the more popular priority in a question about policy tradeoffs. A preference on costs cannot determine a negotiating decision.',
        test:'Check presidential notices and Treasury actions for a general suspension or repeal of the Iran sanctions framework. An individual designation or a statement supporting talks does not meet that test.',
        evidence:[usNotice,mediation,{
            publisher:'Institute for Global Affairs / YouGov',date:'2026-11-09',detail:'US public opinion on prices and policy goals. Fieldwork ended November 2.',
            url:'https://instituteforglobalaffairs.org/2026/11/iran-war-poll-pre-election/',
        }],
    },
};

export const policyIssuedAt = '2026-12-02T12:31:00Z';
const DAY = 86_400_000;
export function publicPolicyEdition(question:PolicyQuestion, now:number) {
    const issued=Date.parse(policyIssuedAt);
    const first=Math.floor(issued/DAY)*DAY+DAY;
    const cutoff=first+15*DAY;
    if (!Number.isFinite(now) || now<issued) throw Error('No reviewed policy outlook is available for this date.');
    return {question,issuedAt:policyIssuedAt, start:new Date(first).toISOString().slice(0,10),
        end:new Date(cutoff-DAY).toISOString().slice(0,10),cutoff:new Date(cutoff).toISOString(),
        expired:now>=cutoff, ...assessments[question]};
}
export type PolicyEdition=ReturnType<typeof publicPolicyEdition>;
