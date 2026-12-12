"""Supplemental synthetic contract checks only. No network, forecasts or scoring."""
import hashlib
import json
import math
import random
import statistics
from bisect import bisect_right
from collections import Counter
from datetime import datetime, timedelta, timezone
from fractions import Fraction

PREFIX = 'ENT26-second-800'
REVISION = '0e7aa54f9dca5f46adca5557e9297623bbd7956e'
EVENTS = 'epa-proposals faa-proposals world-m55 japan-m50 chile-m50 indonesia-m50'.split()
SITES = 'riyadh delhi tokyo athens lagos cairo chicago mexico sydney cape sao buenos custom'.split()
BLOCKED = 'ANKR APE API3 ARB ATOM AUDIO AXS BAL BAT BLUR CHZ COMP COTI CRV CVX DASH ENS ETC GMT GRT IMX LDO LRC MANA MASK NMR OP SAND SHIB SNX STX UMA XTZ YFI ZRX'.split()
MISSING = '2800.HK 2828.HK CSPX.L EIMI.L'.split()
EDITION = {'opec': (3,'unavailable'), 'ukraine': (2,'unavailable'),
           'iran': (3,'publisher'), 'us': (3,'publisher')}
SIGNALS = ('DCOILBRENTEU','DGS10','DEXUSEU')
OPTIONS = dict(events=EVENTS, heat=SITES, solar=['sunspots'], lunar=['moon'],
               policy=['global','stress',*EDITION], markets=BLOCKED+MISSING+['1306.T'])

# Published UT minute literals from the pinned lunar-calendar-2026-2030.json.
PHASES = ('Full moon','Last quarter','New moon','First quarter')
TIMES = """
2026-01-03T10:03Z 2026-01-10T15:48Z 2026-01-18T19:52Z 2026-01-26T04:47Z 2026-02-01T22:09Z
2026-02-09T12:43Z 2026-02-17T12:01Z 2026-02-24T12:28Z 2026-03-03T11:38Z 2026-03-11T09:39Z
2026-03-19T01:23Z 2026-03-25T19:18Z 2026-04-02T02:12Z 2026-04-10T04:52Z 2026-04-17T11:52Z
2026-04-24T02:32Z 2026-05-01T17:23Z 2026-05-09T21:10Z 2026-05-16T20:01Z 2026-05-23T11:11Z
2026-05-31T08:45Z 2026-06-08T10:00Z 2026-06-15T02:54Z 2026-06-21T21:55Z 2026-06-29T23:57Z
2026-07-07T19:29Z 2026-07-14T09:43Z 2026-07-21T11:06Z 2026-07-29T14:36Z 2026-08-06T02:21Z
2026-08-12T17:37Z 2026-08-20T02:46Z 2026-08-28T04:18Z 2026-09-04T07:51Z 2026-09-11T03:27Z
2026-09-18T20:44Z 2026-09-26T16:49Z 2026-10-03T13:25Z 2026-10-10T15:50Z 2026-10-18T16:13Z
2026-10-26T04:12Z 2026-11-01T20:28Z 2026-11-09T07:02Z 2026-11-17T11:48Z 2026-11-24T14:53Z
2026-12-01T06:09Z 2026-12-09T00:52Z 2026-12-17T05:43Z 2026-12-24T01:28Z 2026-12-30T18:59Z
2027-01-07T20:24Z 2027-01-15T20:34Z 2027-01-22T12:17Z 2027-01-29T10:55Z 2027-02-06T15:56Z
2027-02-14T07:58Z 2027-02-20T23:23Z 2027-02-28T05:16Z 2027-03-08T09:29Z 2027-03-15T16:25Z
2027-03-22T10:44Z 2027-03-30T00:54Z 2027-04-06T23:51Z 2027-04-13T22:57Z 2027-04-20T22:27Z
2027-04-28T20:18Z 2027-05-06T10:58Z 2027-05-13T04:44Z 2027-05-20T10:59Z 2027-05-28T13:58Z
2027-06-04T19:40Z 2027-06-11T10:56Z 2027-06-19T00:44Z 2027-06-27T04:54Z 2027-07-04T03:02Z
2027-07-10T18:39Z 2027-07-18T15:45Z 2027-07-26T16:55Z 2027-08-02T10:05Z 2027-08-09T04:54Z
2027-08-17T07:29Z 2027-08-25T02:27Z 2027-08-31T17:41Z 2027-09-07T18:31Z 2027-09-15T23:04Z
2027-09-23T10:20Z 2027-09-30T02:36Z 2027-10-07T11:47Z 2027-10-15T13:47Z 2027-10-22T17:29Z
2027-10-29T13:36Z 2027-11-06T08:00Z 2027-11-14T03:26Z 2027-11-21T00:48Z 2027-11-28T03:24Z
2027-12-06T05:22Z 2027-12-13T16:09Z 2027-12-20T09:11Z 2027-12-27T20:12Z 2028-01-05T01:40Z
2028-01-12T04:03Z 2028-01-18T19:26Z 2028-01-26T15:12Z 2028-02-03T19:10Z 2028-02-10T15:04Z
2028-02-17T08:08Z 2028-02-25T10:37Z 2028-03-04T09:02Z 2028-03-11T01:06Z 2028-03-17T23:23Z
2028-03-26T04:31Z 2028-04-02T19:15Z 2028-04-09T10:27Z 2028-04-16T16:37Z 2028-04-24T19:47Z
2028-05-02T02:26Z 2028-05-08T19:49Z 2028-05-16T10:43Z 2028-05-24T08:16Z 2028-05-31T07:37Z
2028-06-07T06:09Z 2028-06-15T04:27Z 2028-06-22T18:27Z 2028-06-29T12:10Z 2028-07-06T18:11Z
2028-07-14T20:57Z 2028-07-22T03:02Z 2028-07-28T17:40Z 2028-08-05T08:10Z 2028-08-13T11:45Z
2028-08-20T10:44Z 2028-08-27T01:36Z 2028-09-03T23:48Z 2028-09-12T00:46Z 2028-09-18T18:24Z
2028-09-25T13:10Z 2028-10-03T16:25Z 2028-10-11T11:57Z 2028-10-18T02:57Z 2028-10-25T04:53Z
2028-11-02T09:17Z 2028-11-09T21:26Z 2028-11-16T13:18Z 2028-11-24T00:15Z 2028-12-02T01:40Z
2028-12-09T05:39Z 2028-12-16T02:06Z 2028-12-23T21:45Z 2028-12-31T16:48Z 2029-01-07T13:26Z
2029-01-14T17:24Z 2029-01-22T19:23Z 2029-01-30T06:03Z 2029-02-05T21:52Z 2029-02-13T10:31Z
2029-02-21T15:10Z 2029-02-28T17:10Z 2029-03-07T07:52Z 2029-03-15T04:19Z 2029-03-23T07:33Z
2029-03-30T02:26Z 2029-04-05T19:51Z 2029-04-13T21:40Z 2029-04-21T19:50Z 2029-04-28T10:37Z
2029-05-05T09:48Z 2029-05-13T13:42Z 2029-05-21T04:16Z 2029-05-27T18:37Z 2029-06-04T01:19Z
2029-06-12T03:51Z 2029-06-19T09:54Z 2029-06-26T03:22Z 2029-07-03T17:58Z 2029-07-11T15:51Z
2029-07-18T14:14Z 2029-07-25T13:36Z 2029-08-02T11:15Z 2029-08-10T01:56Z 2029-08-16T18:55Z
2029-08-24T01:51Z 2029-09-01T04:33Z 2029-09-08T10:44Z 2029-09-15T01:29Z 2029-09-22T16:29Z
2029-09-30T20:57Z 2029-10-07T19:14Z 2029-10-14T11:09Z 2029-10-22T09:28Z 2029-10-30T11:32Z
2029-11-06T04:24Z 2029-11-13T00:35Z 2029-11-21T04:03Z 2029-11-28T23:48Z 2029-12-05T14:52Z
2029-12-12T17:49Z 2029-12-20T22:46Z 2029-12-28T09:49Z 2030-01-04T02:49Z 2030-01-11T14:06Z
2030-01-19T15:54Z 2030-01-26T18:14Z 2030-02-02T16:07Z 2030-02-10T11:49Z 2030-02-18T06:20Z
2030-02-25T01:58Z 2030-03-04T06:35Z 2030-03-12T08:48Z 2030-03-19T17:56Z 2030-03-26T09:51Z
2030-04-02T22:02Z 2030-04-11T02:57Z 2030-04-18T03:20Z 2030-04-24T18:39Z 2030-05-02T14:12Z
2030-05-10T17:11Z 2030-05-17T11:19Z 2030-05-24T04:57Z 2030-06-01T06:21Z 2030-06-09T03:36Z
2030-06-15T18:41Z 2030-06-22T17:19Z 2030-06-30T21:34Z 2030-07-08T11:02Z 2030-07-15T02:12Z
2030-07-22T08:07Z 2030-07-30T11:11Z 2030-08-06T16:43Z 2030-08-13T10:44Z 2030-08-21T01:15Z
2030-08-28T23:07Z 2030-09-04T21:55Z 2030-09-11T21:18Z 2030-09-19T19:56Z 2030-09-27T09:55Z
2030-10-04T03:56Z 2030-10-11T10:47Z 2030-10-19T14:50Z 2030-10-26T20:17Z 2030-11-02T11:56Z
2030-11-10T03:30Z 2030-11-18T08:32Z 2030-11-25T06:46Z 2030-12-01T22:57Z 2030-12-09T22:40Z
2030-12-18T00:01Z 2030-12-24T17:32Z 2030-12-31T13:36Z
""".split()
MINUTE = timedelta(minutes=1)
EPOCH = datetime(1970,1,1,tzinfo=timezone.utc)
UTC = tuple(datetime.strptime(s, '%Y-%m-%dT%H:%MZ').replace(tzinfo=timezone.utc) for s in TIMES)
TABLE = tuple((d-EPOCH)//MINUTE for d in UTC)


class Checks:
    def __init__(self, run):
        self.run = run
        self.count = Counter()
        self.failures = []
        self.visited = {}
        self.evidence = {}

    def visit(self, domain, option):
        self.domain = domain
        self.option = option
        self.visited.setdefault(domain,[]).append(option)
        key = f'{PREFIX}:{self.run}:{domain}:{option}'.encode()
        return random.Random(int.from_bytes(hashlib.sha256(key).digest(), 'big'))

    def check(self, name, valid):
        key = self.domain + '/' + name
        self.count[key] += 1
        if not valid:
            self.failures.append([key,self.option])

    def finish(self):
        if self.visited != OPTIONS:
            self.failures.append(['coverage','missing or repeated option'])
        return dict(run_id=self.run, checks=sum(self.count.values()),
                    passed=not self.failures, failures=self.failures, evidence=self.evidence)


def daily_counts(records, complete):
    # Offsets in UTC days from issue. Known late arrivals are excluded as-of.
    days = (52 + 26 + 26 + 208 + 2)*7 + 1
    if not complete:
        return None
    seen = set()
    bins = [0]*days
    for uid, when, released in records:
        if released >= 0:
            continue
        if uid in seen or not -days <= when < 0 or when > released:
            return None
        seen.add(uid)
        bins[days+when] += 1
    return bins if len(seen) >= 12 and any(bins[-90:]) else None


def events(c):
    totals = []
    for name in EVENTS:
        r = c.visit('events',name)
        days = 2199
        offsets = [-days, -90, -7, -1] + [r.randrange(-days,0) for _ in range(r.randrange(8,50))]
        records = [(i,d,r.randint(d,-1)) for i,d in enumerate(offsets)]
        batch = [(100+i,-7,r.randrange(0,8)) for i in range(r.randrange(1,20))]
        inputs = records + batch
        r.shuffle(inputs)
        daily = daily_counts(inputs,True)
        c.check('as_of_backlog', daily is not None and daily == daily_counts(records,True)
                and sum(daily)==len(offsets) and sum(daily[-7:])==sum(d>=-7 for d in offsets))
        c.check('incomplete_slice',daily_counts(inputs,False) is None)
        c.check('duplicate_id',daily_counts(inputs+[records[0]],True) is None)
        c.check('outside_slice',daily_counts(inputs+[(999,-days-1,-1)],True) is None)
        c.check('stale', daily_counts([(i,-91,-1) for i in range(12)],True) is None)
        c.check('sparse', daily_counts(records[:11],True) is None)
        # Distinct sentinels for the omitted issue day and the first day after the target.
        post = [r.randrange(1,25) for _ in range(7)]
        sequence = daily + [10_000] + post + [20_000]
        prefix = [0]
        for n in sequence:
            prefix.append(prefix[-1]+n)
        c.check('gap_and_target',prefix[days+8]-prefix[days+1]==sum(post))
        ends = [days-k*7 for k in range(28)]
        past = [e for e in ends if e+8<=days]
        c.check('resolution_lag',past==ends[2:] and len(past)==26)
        totals.append([len(batch),sum(daily[-7:]),sum(post)])
    c.evidence['events_late_prior7_target7'] = totals


def shared_heat(a,b,t):
    if any(len(x)!=7 for x in (a,b,t)):
        return None
    run = 0
    longest = 0
    for x,y,z in zip(a,b,t):
        if any(v is None or not -95<=v<=65 for v in (x,y,z)):
            return None
        run = run+1 if x>z and y>z else 0
        longest = max(longest,run)
    return longest>=3


def season(values):
    return sorted(values)[math.ceil(0.9*len(values))-1] if len(values)>=425 else None


def heat(c):
    masks = []
    for site in SITES:
        r = c.visit('heat',site)
        n = r.randint(425,450)
        sample = [r.randint(-25,49) for _ in range(n)]
        q = season(sample)
        c.check('rank',10*sum(x<q for x in sample)<9*n<=10*sum(x<=q for x in sample))
        c.check('short_season',season(sample[:424]) is None)
        t = [q+r.randint(-3,3) for _ in range(7)]
        a,b = [[z+r.choice((-1,0,1,2)) for z in t] for _ in range(2)]
        mask = sum(1<<i for i in range(7) if min(a[i],b[i])>t[i])
        reference = bool(mask & (mask>>1) & (mask>>2))
        c.check('bitset',shared_heat(a,b,t)==reference==shared_heat(b,a,t))
        k = r.randrange(5)
        spell = [z+int(k<=i<k+3) for i,z in enumerate(t)]
        c.check('exact_three',shared_heat(spell,spell,t) is True)
        broken = spell.copy()
        broken[k+1] = t[k+1]
        c.check('strict_exceedance',shared_heat(spell,broken,t) is False)
        broken[k+1] = None
        c.check('missing',shared_heat(spell,broken,t) is None and shared_heat(spell,[],t) is None)
        c.check('separate_runs',shared_heat([1,1,1,0,0,0,0],[0,0,0,0,1,1,1],[0]*7) is False)
        masks.append(mask)
    c.evidence['heat_joint_day_masks'] = masks


def solar_proxy(s,first,last,horizon):
    net = s[-1]-s[0]
    distance = sum(abs(y-x) for x,y in zip(s,s[1:]))
    agreement = first is not None and last is not None and (last-first)*net>0
    gate = bool(distance and abs(net)/distance>=0.6 and agreement)
    level = (s[-1]+sum(s)/6)/2
    continued = max(0,s[-1]+0.5*horizon*net/5)
    return gate,continued if gate else level


def solar(c):
    r = c.visit('solar','sunspots')
    h = r.choice([2,3])
    start = r.randint(70,160)
    sign = r.choice([-1,1])
    impulse = r.randint(1,7)
    def path(diff):
        s = [start]
        for d in diff:
            s.append(s[-1]+sign*d)
        return s
    details = []
    for label,deltas in [('flat',[0]*5), ('below',[2,2,2,1,-2]),
                         ('equal',[2,2,2,2,-2]), ('above',[2,2,2,3,-2]),
                         ('variable',[r.randint(-3,3) for _ in range(5)])]:
        r.shuffle(deltas)
        scale = 1 if label=='variable' else impulse
        s = path([d*scale for d in deltas])
        # 60% coherence iff the larger direction accumulates >= 4x the smaller.
        up = sum(max(0,y-x) for x,y in zip(s,s[1:]))
        down = sum(max(0,x-y) for x,y in zip(s,s[1:]))
        direction = 1 if up>=down else -1
        for mode,last in [('missing',None),('opposing',100-direction),
                          ('constant',100),('aligned',100+direction)]:
            gate,value = solar_proxy(s,100,last,h)
            expected = mode=='aligned' and up!=down and max(up,down)>=4*min(up,down)
            ref = max(0,Fraction(10*s[-1]+h*(up-down),10)) if expected else Fraction(6*s[-1]+sum(s),12)
            c.check(label+'_'+mode, gate==expected and abs(value-ref)<1e-10)
        c.check('missing_first',solar_proxy(s,None,100,h)[0] is False)
        details.append([up,down,gate])
    c.check('nonnegative',solar_proxy([90,70,50,30,10,0],110,90,h)==(True,0))
    c.evidence['solar_horizon_up_down_aligned'] = [h,details]


def phases(now):
    if now.astimezone(timezone.utc).year<2026:
        return []
    minute = (now-EPOCH)//MINUTE
    k = bisect_right(TABLE,minute)
    if k+4>len(TABLE) or UTC[k]-now>timedelta(days=9):
        return []
    return [(TIMES[i],PHASES[i%4]) for i in range(k,k+4)]


def lunar(c):
    r = c.visit('lunar','moon')
    i = (c.run-1) % len(TIMES)
    zone = timezone(timedelta(minutes=r.choice([-720,-330,180,345,570,840])))
    stamp = UTC[i]
    c.check('published_minute', stamp.second==0 and stamp.strftime('%Y-%m-%dT%H:%MZ')==TIMES[i])
    for seconds in (-60,-1,0,1,59):
        now = stamp+timedelta(seconds=seconds)
        selected = [j for j,d in enumerate(UTC) if d>now][:4]
        reference = [(UTC[j].strftime('%Y-%m-%dT%H:%MZ'),PHASES[j%4]) for j in selected] if (
            len(selected)==4 and (UTC[selected[0]]-now).total_seconds()<=777600) else []
        c.check('strict_next_and_offset',phases(now.astimezone(zone))==reference)
    c.check('limited_coverage', phases(UTC[-4])==[] and phases(UTC[0]-timedelta(days=3))==[])
    c.check('year_rollover',phases(datetime(2026,12,31,tzinfo=timezone.utc))[0]==('2027-01-07T20:24Z','New moon'))
    c.evidence['lunar_index_offset_minutes'] = [i,stamp.astimezone(zone).utcoffset()//MINUTE]


def financial_inputs(rows,issue):
    prior = {d:v for d,v in rows if d<issue and v is not None}
    if not prior or issue-max(prior)>14:
        return None
    closes = []
    for k in range(25):
        day = max(prior)-k*15
        chosen = next((prior[d] for d in range(day,day-8,-1) if d in prior),None)
        if chosen is None:
            return None
        closes.append(chosen)
    return closes


def policy_record(question,minute,entries,age,live):
    # UTC minutes relative to Dec 2 midnight. Monitoring cannot settle a question.
    issue = 12*60+31
    first = (issue//1440+1)*1440
    if minute<issue:
        return None
    fallback = 0<=age<7*1440
    evidence = tuple(sorted(set(entries))) if live or fallback else ()
    return (question,issue,first+15*1440,EDITION[question][0]), minute>=first+15*1440, evidence


def policy(c):
    evidence = []
    observed = set()
    for q in ('global','stress'):
        r = c.visit('policy',q)
        for sid in SIGNALS:
            observed.add(sid)
            lag = r.randint(1,14)
            samples = [r.randint(1,200) for _ in range(25)]
            rows = [(-lag-15*i,v) for i,v in enumerate(samples)]
            bad = r.randint(1,24)
            day,value = rows[bad]
            rows[bad] = (day-7,value)
            c.check('seven_day_lookback',financial_inputs(rows+[(0,777),(1,999)],0)==samples)
            rows[bad] = (day-8,value)
            c.check('eight_day_gap',financial_inputs(rows,0) is None)
            rows = [(-14-15*i,v) for i,v in enumerate(samples)]
            c.check('lag_limit',financial_inputs(rows,0)==samples and financial_inputs(rows,1) is None)
            evidence.append([lag,bad])
    c.check('shared_indicators',len(observed)==3)
    for q,(n,status) in EDITION.items():
        r = c.visit('policy',q)
        ids = [r.randint(1,4) for _ in range(6)]
        fixed = (q,751,23040,n)
        c.check('before_issue',policy_record(q,750,ids,0,True) is None)
        for m in [751,r.randint(752,23038),23039,23040,23041]:
            original,expired,entries = policy_record(q,m,ids,10080,status=='publisher')
            c.check('fixed_edition',original==fixed and expired==(m>=23040))
            c.check('notice_availability',bool(entries)==(status=='publisher'))
            fresh = policy_record(q,m,ids+ids,10079,False)
            c.check('notice_duplicates',fresh==(original,expired,tuple(sorted(set(ids)))))
            c.check('publisher_outage',all(policy_record(q,m,ids,a,False)==(fixed,expired,()) for a in (-1,10080)))
    c.evidence['policy_lags_gap_indices'] = evidence


def turnover(cents):
    amounts = sorted(cents[-30:])
    if len(amounts)!=30 or amounts[0]<=0:
        return 'invalid'
    return 'below' if amounts[14]+amounts[15]<200_000_000 else 'threshold_met'


def listing(close,states):
    if close is None:
        return 'missing_close'
    return 'short_history' if states<120+15+15*(20+12) else 'history_floor_met'


def markets(c):
    witnesses = []
    for name in BLOCKED:
        r = c.visit('markets',name)
        base = r.randint(10_000,99_999_999)
        # Fourteen low and fourteen high outliers surround two pivotal values.
        tails = [r.randint(1,base-2) for _ in range(14)]+[r.randint(200_000_000,500_000_000) for _ in range(14)]
        for delta in (-1,0,1):
            values = tails+[base,200_000_000-base+delta]
            r.shuffle(values)
            outcome = turnover([900_000_000]*3+values)
            c.check('median_cents',outcome==('below' if delta<0 else 'threshold_met')
                    and (outcome=='below')==(statistics.median(values)<100_000_000))
        c.check('bad_volume',turnover(values[:29])=='invalid' and turnover(values[:29]+[0])=='invalid')
        poor = [r.randint(1,99_999_999) for _ in range(30)]
        c.check('venue_separation',turnover(poor)=='below' and turnover(values)=='threshold_met')
        witnesses.append(base)
    for name in MISSING:
        r = c.visit('markets',name)
        length = r.randint(615,960)
        c.check('reference_missing',listing(None,length)=='missing_close')
        c.check('reference_control',listing(r.randint(1,500),length)=='history_floor_met')
        witnesses.append(length)
    c.visit('markets','1306.T')
    c.check('aligned_floor', [listing(100,n) for n in (536,614,615)]==['short_history','short_history','history_floor_met'])
    c.evidence['markets_pivots_sha256'] = hashlib.sha256(json.dumps(witnesses,separators=(',',':')).encode()).hexdigest()


def main():
    if (len(BLOCKED)!=35 or len(TIMES)!=248 or sum(map(len,OPTIONS.values()))!=67
            or any(len(set(names))!=len(names) for names in OPTIONS.values())):
        raise ValueError('Coverage manifest mismatch')
    records = []
    checks = Counter()
    coverage = Counter()
    for run in range(1,801):
        c = Checks(run)
        for test in (events,heat,solar,lunar,policy,markets):
            test(c)
        records.append(c.finish())
        checks.update(c.count)
        coverage.update(d+'/'+name for d,items in c.visited.items() for name in items)
    failures = sum(len(x['failures']) for x in records)
    report = dict(scope='Synthetic input and integrity tests only. No scoring or app execution.',
                  prefix=PREFIX, revision=REVISION, options=OPTIONS, fixed_policy_metadata=EDITION,
                  signals=SIGNALS, check_counts=checks, coverage_by_option=coverage, runs=records,
                  aggregate=dict(runs=len(records),passed_runs=sum(x['passed'] for x in records),
                                 checks=sum(checks.values()),failed_checks=failures,
                                 option_visits=sum(coverage.values()),passed=failures==0))
    print(json.dumps(report,sort_keys=True,separators=(',',':'),allow_nan=False))
    if failures:
        raise SystemExit(1)


if __name__=='__main__':
    main()
