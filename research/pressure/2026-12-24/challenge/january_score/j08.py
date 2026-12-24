"""Offline January 8 adjudication. No retrieval, publication or eligibility actions."""
import argparse, csv, gzip, hashlib, io, json, os, re, subprocess, tarfile, tempfile, time
from decimal import Decimal
from fractions import Fraction
from itertools import combinations
from pathlib import Path

HERE = Path(__file__).resolve().parent
REG = HERE.parents[1] / "prospective/january"
SOURCE = "907e824a21bbc74f79a1c502d3d90889ace7602a"
START = "b98566b7905caf8947b9a9ab53ec7423db65e187"
FREEZE = "4c1715a6a6ac2a353e0c8677897e55752ec46a40"
FIRST = "d21899b14f669c8a4038c715beb37269b112f0668b53a336a013be6ddde5e070"
PIN = "425593e878a0814ecd607b905224e355108a00a26c0b0f38a7057515eba7b505"
PROTOCOL = "fa396f8304001c16b3b766b0755a17e40d04a482f2a23e1848876edb9ed83ffd"
MASK_PIN = "d9298a6826b7e8504d4e1cc490d194e9ae91ae4428d63bdee74a8470fb05f6a1"
CB, KR = "Coinbase Exchange", "Kraken"
TARGET = 1798070400000 + 15 * 86400000
A = "ratioReturn"
BASE = "noChange"
CONTROLS = "noChange returnOnly allReturns spotReturn analog withoutMemory standard ent".split()


def check(v, why):
    if not v:
        raise ValueError(why)


def sha(b):
    return hashlib.sha256(b).hexdigest()


def pairs(items):
    result = dict(items)
    check(len(items) == len(result), "duplicate JSON field")
    return result


def parse(raw):
    return json.loads(raw, object_pairs_hook=pairs)


def git(repo, *args):
    return subprocess.check_output(["git", "--no-replace-objects", "-C", str(repo), *args])


def forecasts():
    raw = (REG/"predictions.csv").read_bytes()
    check(sha(raw) == PIN and sha((REG/"PROTOCOL.md").read_bytes()) == PROTOCOL, "registration bytes")
    rows = list(csv.DictReader(io.StringIO(raw.decode())))
    check(len(rows) == len({r["receipt"] for r in rows}) == len({r["symbol"] for r in rows}) == 18, "scope")
    check(sum(r["venue"] == CB for r in rows) == 15, "venue count")
    return {r["symbol"]: r for r in rows}


def ledger(paths, read, rows):
    previous = 0
    parent = None
    records, receipts, known = {}, [], set()
    ids = {r["receipt"] for r in rows.values()}
    now = time.time_ns()//1000000
    for i, path in enumerate(paths):
        check(re.fullmatch(r"ledger/\d{13}-[0-9a-f]{12}\.json\.gz", path), "ledger path")
        raw = read(path)
        b = parse(gzip.decompress(raw))
        check(b["key"] == path[7:-8] and b["parent"] == parent and b["version"] == 1, "chain")
        check(previous < int(b["key"][:13]) == b["asOf"] <= now, "clock")
        previous = b["asOf"]
        parent = sha(raw)
        if i == 0:
            check(parent == FIRST, "original evidence bytes")
            code = b["scoringCode"]
            records = {r["id"]:r for r in b["records"] if r["id"] in ids}
            check(set(records) == ids, "missing original receipt")
            for s, row in rows.items():
                r = records[row["receipt"]]
                check((r["instrument"],r["venue"],r["currency"],r["maturesAt"]) ==
                      (s,row["venue"],"USD",TARGET), "contract identity")
                check(all(Fraction(row[m]) == Fraction(str(v["estimate"])) for m,v in r["models"].items()),
                      "hosted model price")
        check(b["scoringCode"] == code, "incompatible outcome parser")
        for r in b["records"]:
            check(r["protocol"] == b["protocol"] and r["id"] not in known and r["issuedAt"] <= b["asOf"] < r["maturesAt"], "forecast chronology")
            known.add(r["id"])
        for o in b["added"]:
            check(o["id"] in known and o["retrievedAt"] <= b["asOf"], "receipt chronology")
            if o["id"] in ids:
                parse(o["raw"])  # reject duplicate object keys even inside captured responses
                receipts.append(o)
    tip = parse(read("latest.json"))
    check(parent and (tip["runs"],tip["ledgerSha256"],tip["asOf"],tip["key"]) ==
          (len(paths),parent,b["asOf"],b["key"]), "truncated ledger")
    return list(records.values()), receipts, b["asOf"]


def canonical(src, records, receipts, cutoff):
    # Delegate exact URLs, closed candles, time, venue, digest and quarantine to the protocol's parser.
    program = """
    import {readFileSync} from 'node:fs';
    import {score} from './research/forward/outcomes.mjs';
    const [records,obs,asOf] = JSON.parse(readFileSync(0,'utf8'));
    const {results} = await score(records,obs,asOf);
    console.log(JSON.stringify(results));
    """
    data = json.dumps([records, receipts, cutoff], allow_nan=False).encode()
    env = {k:v for k,v in os.environ.items() if not k.startswith("NODE_")}
    return parse(subprocess.check_output(["node","--input-type=module","-e",program],cwd=src,
                                        env=env,input=data))


def verified(repo, tip, rows):
    check(re.fullmatch("[0-9a-f]{40}", tip), "supply the independently witnessed evidence commit")
    git(repo, "merge-base", "--is-ancestor", START, tip)
    git(repo, "merge-base", "--is-ancestor", tip, "refs/remotes/origin/forecast-evidence")
    git(repo, "merge-base", "--is-ancestor", SOURCE, FREEZE)
    check(sha(git(repo,"show",FREEZE+":research/pressure/2026-12-24/prospective/january/predictions.csv")) == PIN,
          "published forecast pin")
    paths = git(repo,"ls-tree","-r","--name-only",tip,"ledger").decode().splitlines()
    rec, history, cutoff = ledger(paths, lambda f: git(repo,"show",tip+":"+f), rows)
    # Execute the original reviewed source, never code from the evidence branch.
    with tempfile.TemporaryDirectory() as tmp:
        archive = git(repo,"archive",SOURCE,"research/forward/outcomes.mjs","lib/core",
                      "lib/server/response-size.ts","package.json")
        with tarfile.open(fileobj=io.BytesIO(archive)) as t:
            t.extractall(tmp, filter="data")
        result = canonical(tmp,rec,history,cutoff)
    return result, history, cutoff


def positive(x):
    v = Decimal(str(x))
    check(v.is_finite() and v > 0 and abs(v.adjusted()) < 100, "price")
    return Fraction(v)


def rounded(x):
    return round(float(x), 12)


def evaluate(rows, values, masks=None, alternatives=None):
    check(set(values) == set(rows) and len(values) == 18, "incomplete panel")
    methods = list(next(iter(rows.values())))[8:]
    check(len(methods) == 23, "model count")
    f = {s:{m:positive(r[m]) for m in methods} for s,r in rows.items()}
    y = {s:positive(v) for s,v in values.items()}

    def loss(s,m,z):
        return 100*abs(f[s][m]-z)/z

    def delta(s,z,m=BASE):
        return loss(s,A,z)-loss(s,m,z)

    def gap(sample,z,m=BASE):
        return sum(delta(s,z[s],m) for s in sample)/len(sample)

    def summary(group):
        means = {m:sum(loss(s,m,y[s]) for s in group)/len(group) for m in methods}
        return dict(n=len(group),mape={m:rounded(z) for m,z in means.items()},
                    candidateMinusPP={m:rounded(means[A]-z) for m,z in means.items()},
                    wins={m:sum(delta(s,y[s],m)<0 for s in group) for m in methods},
                    ties={m:sum(delta(s,y[s],m)==0 for s in group) for m in methods})

    venues = {v:[s for s,r in rows.items() if r["venue"]==v] for v in (CB,KR)}
    groups = {"all":list(rows),**venues}
    exclusions = {}
    required = {m:gap(rows,y,m)<0 for m in CONTROLS}
    for v,sample in groups.items():
        if v != "all":
            required[v] = gap(sample,y)<0
        for n in (1,2):
            for removed in combinations(sample,n):
                left = [s for s in sample if s not in removed]
                key = v+" minus "+",".join(removed)
                d = gap(left,y)
                exclusions[key] = rounded(d)
                if v=="all" and n==1:
                    required[key] = d<0
    stress = {}
    for p in (1,5):
        minus = {s:q*(100-p)/100 for s,q in y.items()}
        plus = {s:q*(100+p)/100 for s,q in y.items()}
        # Within each interval the gap is monotone between prediction breakpoints.
        worst = {s:max([minus[s],plus[s]]+[z for z in (f[s][A],f[s][BASE]) if minus[s] <= z <= plus[s]],
                       key=lambda z:delta(s,z)) for s in y}
        for k,z in (("minus",minus),("plus",plus),("adverse",worst)):
            stress[k+str(p)] = {v:rounded(gap(sample,z)) for v,sample in groups.items()}
    mask_results = {}
    if masks:
        for name,pred in masks.items():
            check(set(pred)==set(rows), "partial mask")
            mask_results[name] = {v:rounded(sum(100*(abs(positive(pred[s])-y[s])-
                                       abs(f[s][BASE]-y[s]))/y[s] for s in g)/len(g))
                                  for v,g in groups.items()}
    secondary = {}
    for v in (CB, KR, "Bitstamp", "Bitfinex"):
        eligible = [s for s in y if rows[s]["venue"]!=v]
        z = {s:positive(x) for s,x in (alternatives or {}).get(v,{}).items()}
        check(set(z)<=set(eligible), "wrong secondary venue")
        secondary[v] = dict(matched=len(z), missing=sorted(set(eligible)-set(z)),
                            primaryGapPP=rounded(gap(z,y)) if z else None,
                            alternateGapPP=rounded(gap(z,z)) if z else None,
                            details={s:dict(priceDifferenceBP=rounded(10000*(z[s]/y[s]-1)),
                                            primaryPP=rounded(delta(s,y[s])), alternatePP=rounded(delta(s,z[s])))
                                     for s in z})
    return dict(groups={v:summary(sample) for v,sample in groups.items()}, strictChecks=required,
                pointCriteriaMet=all(required.values()), exclusionsPP=exclusions, shockPP=stress,
                masksPP=mask_results, diagnosticsOnlyAlternates=secondary,
                perMarket={s:dict(ape={m:rounded(loss(s,m,y[s])) for m in methods},
                                  candidateMinusPP={m:rounded(delta(s,y[s],m)) for m in methods}) for s in y})


def adjudicate(rows, result, history, cutoff, masks=None, alternatives=None):
    by = {x["id"]:x for x in result}
    check(len(by)==len(result)==18 and set(by)=={r["receipt"] for r in rows.values()}, "result roster")
    status, values, rechecks = {}, {}, {}
    for s,r in rows.items():
        x = by[r["receipt"]]
        check(x["instrument"]==s and x["maturesAt"]==TARGET, "result mismatch")
        status[s] = x["status"]
        if x["status"] != "observed":
            continue
        checks = sorted((o for o in history if o["id"]==x["id"]),key=lambda a:a["retrievedAt"])
        check(cutoff >= TARGET and checks and x["closes"] == [checks[0]["close"]] and
              all(o["close"] == checks[0]["close"] for o in checks), "revision")
        values[s] = checks[0]["close"]
        rechecks[s] = dict(first=checks[0]["retrievedAt"], digests=[o["sourceSha256"] for o in checks],
                           day7=checks[-1]["requestedAt"]>=checks[0]["retrievedAt"]+7*86400000)
    out = dict(asOf=cutoff, status=status, primaryCloses=values, review=rechecks, releaseAllowed=False,
               robustLead=False, dateBlocks=1 if values else 0, complete=len(values)==18)
    if out["complete"]:
        out["descriptive"] = evaluate(rows, values, masks, alternatives)
    return out


def diagnostics(rows, options):
    masks, alt, digests = {}, {}, {}
    if options.masks:
        data = options.masks.read_bytes()
        digests["maskFile"] = sha(data)
        check(digests["maskFile"] == MASK_PIN, "changed mask file")
        for x in csv.DictReader(io.StringIO(data.decode())):
            s = x["symbol"]
            v = masks.setdefault(x["mask"],{})
            check(s not in v and x["venue"]==rows[s]["venue"] and
                  positive(x["noChange"])==positive(rows[s][BASE]) and
                  positive(x["original"])==positive(rows[s][A]), "mask identity")
            v[s] = x[A]
        check(masks and all(set(v)==set(rows) for v in masks.values()), "incomplete masks")
    if options.secondary:
        raw = options.secondary.read_bytes()
        digests["secondaryFile"] = sha(raw)
        for x in csv.DictReader(io.StringIO(raw.decode())):
            s, v = x["symbol"],x["venue"]
            check(s in rows and v in (CB,KR,"Bitstamp","Bitfinex") and v!=rows[s]["venue"]
                  and x["currency"]=="USD" and x["target_utc"]==rows[s]["target_utc"]
                  and x["receipt"]==rows[s]["receipt"] and re.fullmatch("[a-f0-9]{64}",x["sourceSha256"]),
                  "secondary contract")
            check(s not in alt.setdefault(v,{}), "secondary duplicate")
            positive(x["close"])
            alt[v][s] = x["close"]
    return masks, alt, digests


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("repo",type=Path)
    p.add_argument("tip",help="independently recorded full forecast-evidence commit ID")
    p.add_argument("--masks",type=Path,default=HERE.parent/"source_stress/masks.csv")
    p.add_argument("--secondary",type=Path)
    args = p.parse_args()
    rows = forecasts()
    result, history, cutoff = verified(args.repo,args.tip,rows)
    masks, alt, digests = diagnostics(rows,args)
    out = adjudicate(rows,result,history,cutoff,masks,alt)
    out.update(evidenceCommit=args.tip, freeze=FREEZE, source=SOURCE, diagnosticPins=digests)
    print(json.dumps(out,indent=2,allow_nan=False))


if __name__ == "__main__":
    main()
