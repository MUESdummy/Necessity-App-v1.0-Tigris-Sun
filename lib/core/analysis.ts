/** Necessity research v3. Application contracts, not a redefinition of ENT. */
export const ANALYSIS_VERSION = 'necessity-research-3.1';
export const THEORY = {
  paper: 'https://philarchive.org/rec/PAOQVJ',
  manuscript: 'https://zenodo.org/records/17517075',
  code: 'https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT/tree/0dee4f916dd5f8f594907a816a1fc0a0b847736a',
};
export type Candle = { at: number; close: number };
export type Observation = {
  id: string; family: number; label: string; source: string; url: string;
  value: string; observedAt: string | null; fetchedAt: string | null;
  status: 'available' | 'stale' | 'unavailable'; role: 'measurement' | 'context' | 'discovery';
  limitation: string; origin: string;
};
export type Family = { name: string; status: 'partial' | 'missing'; observationIds: string[]; checkpoint: string; falsifier: string };
export type Review = { name: string; status: 'passed' | 'blocked'; reason: string };
export type Scenario = { name: string; assumption: string; median: number; lower: number; upper: number; withinTwelve: number };
export type Analysis = {
  version: string; instrument: string; days: number; startedAt: string; completedAt: string;
  target: string; outcomeWindow: string; observations: Observation[]; families: Family[];
  reviews: Review[]; scenarios: Scenario[]; pathsPerScenario: number; scenarioCount: number;
  candles: Candle[]; seed: number; spot: number | null; spotAt: string | null;
  historyIssue: string | null; ent: { tau: null; threshold: null; reason: string };
  release: { status: 'withheld'; probability: null; reason: string };
  receipt: { hash: string; network: 'off-chain'; previousHash: string | null };
};

/** S and D must be declared nonnegative domain proxies. Missing tau_c stays missing. */
export function entRatio(support: number, disruption: number, epsilon: number, threshold: number | null) {
  if (![support, disruption, epsilon].every(Number.isFinite) || support < 0 || disruption < 0 || epsilon <= 0 ||
      (threshold !== null && (!Number.isFinite(threshold) || threshold <= 0))) throw new Error('Invalid ENT measurement contract.');
  const tau = support / (disruption + epsilon);
  const kappa = threshold === null ? null : tau / threshold;
  if (!Number.isFinite(tau) || (kappa !== null && !Number.isFinite(kappa))) throw new Error('ENT ratio overflow.');
  return { tau, kappa, aboveThreshold: threshold === null ? null : tau >= threshold };
}

export function validateCandles(input: Candle[], now: number) {
  if (input.length < 90 || input.length > 300) throw new Error('At least 90 complete daily observations are needed.');
  const rows = [...input].sort((a,b) => a.at-b.at);
  for (let i=0; i<rows.length; i++) {
    const c = rows[i];
    if (![c.at,c.close].every(Number.isFinite) || c.close <= 0 || c.at <= 0 || c.at + 86400000 > now ||
      (i > 0 && c.at-rows[i-1].at !== 86400000)) throw new Error('Daily history has missing, duplicate, invalid or incomplete buckets.');
  }
  if (now-(rows.at(-1)!.at+86400000)>48*3600000) throw new Error('Daily history is stale.');
  return rows;
}

const SCENARIOS = [
  ['Recent regime', 'Seven-day blocks; recent mean and variability retained.', 1, 1, 0],
  ['No predictable drift', 'Same blocks, with their overall mean removed.', 1, 0, 0],
  ['Volatility shock', 'Return deviations doubled; recent mean retained.', 2, 1, 0],
  ['Immediate drawdown', 'One immediate 15% price shock, then recent regime.', 1, 1, -.15],
  ['Demand expansion', 'One immediate 15% price rise, then recent regime.', 1, 1, .15],
  ['Direction reversal', 'Mean return reverses; recent variability retained.', 1, -1, 0],
  ['Fragile liquidity', 'Volatility multiplied by 2.5 after a 20% drawdown.', 2.5, 0, -.2],
  ['Calmer market', 'Return deviations halved; no assumed drift.', .5, 0, 0],
] as const;
export function scenarios(candles: Candle[], spot: number, days: number, count: number, seed: number, now: number, paths=2048): Scenario[] {
  const rows = validateCandles(candles, now);
  if (!Number.isFinite(spot) || spot <= 0 || ![12,28,84].includes(days) || !Number.isInteger(count) || count < 4 || count > 8 || !Number.isInteger(paths) || paths < 256 || paths > 8192 || !Number.isInteger(seed)) throw new Error('Invalid scenario request.');
  const returns = rows.slice(1).map((c,i)=>Math.log(c.close/rows[i].close));
  const mean = returns.reduce((a,b)=>a+b,0)/returns.length;
  // Common random numbers support sensitivity comparisons. Scenarios are not independent votes.
  return SCENARIOS.slice(0,count).map(([name,assumption,volatility,drift,shock])=>{
    let state = seed >>> 0;
    const random = () => { state = (Math.imul(1664525,state)+1013904223)>>>0; return state/4294967296; };
    const values: number[] = [];
    for(let p=0;p<paths;p++) {
      let logPrice = Math.log(spot)+Math.log1p(shock), start=0;
      for(let day=0;day<days;day++) {
        if(day%7===0) start=Math.floor(random()*(returns.length-6));
        logPrice+=(returns[start+day%7]-mean)*volatility+mean*drift;
      }
      const value=Math.exp(logPrice);
      if(!Number.isFinite(value)||value<=0) throw new Error('Scenario overflow. No range can be reported.');
      values.push(value);
    }
    values.sort((a,b)=>a-b);
    const quantile=(q:number)=>{const k=(values.length-1)*q,lo=Math.floor(k);return values[lo]+(values[Math.ceil(k)]-values[lo])*(k-lo);};
    const median=quantile(.5);
    return {name,assumption,median,lower:quantile(.025),upper:quantile(.975),withinTwelve:values.filter(v=>v>=median*.88&&v<=median*1.12).length/paths};
  });
}

export const FAMILY_CONTRACTS = [
  {name:'Markets & liquidity',checkpoint:'A single exchange history cannot establish independent prices, order-book depth, leverage or market-wide liquidity.',falsifier:'The effect disappears against a no-change baseline or after trading costs.'},
  {name:'Macro & policy',checkpoint:'FX and annual aggregates provide context. Release vintages, real rates, credit conditions and transmission estimates remain necessary.',falsifier:'A point-in-time policy or currency effect fails on an unseen regime.'},
  {name:'Company & industry',checkpoint:'Asset-specific fundamentals, industry capacity and independently observed cash flows are required.',falsifier:'Cash-flow, adoption or inventory evidence contradicts the claimed mechanism.'},
  {name:'Geopolitics & geography',checkpoint:'Events require an explicit location-to-asset exposure map. A disaster or headline alone is not a price signal.',falsifier:'No measurable supply, demand, financing or route exposure connects the event to the asset.'},
  {name:'People & demand',checkpoint:'Annual consumption cannot stand in for present consumer demand. Geography, publication lags and alternative explanations remain unresolved.',falsifier:'Demand proxies reverse or fail after controlling for income and common causes.'},
  {name:'Technology & adjacent systems',checkpoint:'Adoption context needs substitution costs, infrastructure constraints and a demonstrated link to the target.',falsifier:'The proposed technology channel adds no held-out predictive value.'},
];

export function families(observations: Observation[]): Family[] {
  return FAMILY_CONTRACTS.map((f,i)=>{const ids=observations.filter(o=>o.family===i&&o.status!=='unavailable').map(o=>o.id);return {...f,status:ids.length?'partial':'missing',observationIds:ids};});
}

export function reviews(observations: Observation[], runs: Scenario[], historyIssue: string | null): Review[] {
  return [
    {name:'Evidence & mathematics',status:'blocked',reason:historyIssue || 'Measurements are collected, but independent corroboration, usage rights and calibrated domain proxies are not complete.'},
    {name:'Cross-domain coherence',status:'blocked',reason:`${families(observations).filter(f=>f.status==='partial').length}/6 families have some observations. Causal exposures, contradictions and calibrated ENT thresholds still require review.`},
    {name:'Falsification & stress',status:'blocked',reason:runs.length?`${runs.length} conditional scenario runs completed. ENT ablations, strategic-response models and out-of-time baseline tests remain outstanding.`:'Scenario computation withheld because the required price history or live reference is unavailable.'},
    {name:'Calibration & release',status:'blocked',reason:'No prospective finance calibration certifies >95% coverage inside ±12%. A forecast, failure probability and token commitment are withheld.'},
  ];
}

/** Canonical JSON deliberately excludes undefined/non-finite values. */
export function canonical(value: unknown): string {
  if(value===null || typeof value==='string' || typeof value==='boolean')return JSON.stringify(value);
  if(typeof value==='number') {if(!Number.isFinite(value))throw new Error('Non-finite receipt value.');return JSON.stringify(value);}
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
  if(typeof value==='object')return '{'+Object.entries(value as object).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>JSON.stringify(k)+':'+canonical(v)).join(',')+'}';
  throw new Error('Unsupported receipt value.');
}
export async function sha256(value: unknown) {
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(value)));
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}
