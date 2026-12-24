"""Provenance and falsifiers from the public ENT, SERI and website releases."""
from concurrent.futures import ThreadPoolExecutor
import csv
import datetime as dt
import gzip
import hashlib
import io
import json
import math
import sys

from history import RAW, ROOT, fetch, object_id, require, save

PINS = {
    "ENT": {
        "repository": "MUESdummy/Emergent-Necessity-Theory-ENT",
        "commit": "23027b3b9e70299bd2e6d89dde7e76710660e8bb",
        "time": "2026-12-19T04:11:50Z",
        "files": {
            "LICENSE": "fa77dddadcd087b7bbc2173a3bcba61e28b549ff",
            "README.md": "47eacb6ee922918bc5d7d04f711323169d3a0a3f",
            "Simulationa/evidence-2026-12-19/bench/results.json": "9ac71911f3be48b4407b8520e821f19f7c5f2b4c",
            "Simulationa/evidence-2026-12-19/canal/panama.json": "fe66c0193aa2484060830a46e187a7b6436c1d02",
            "docs/ENT_Public_Corrections_2026-12-13.md": "fae96329d6b9f294ee4925fee7f26ce2706cefe8"
        }
    },
    "SERI": {
        "repository": "MUESdummy/SERI-ENT-Structural-Ethics",
        "commit": "1aa9de8cd4a3754e707f3634dbd11a030a3d9e11",
        "time": "2026-12-24T01:25:37Z",
        "files": {
            "LICENSE": "261eeb9e9f8b2b4b0d119366dda99c6fd7d35c64",
            "README.md": "c7c85df664772a2984c553b3d70090549a43ab2b",
            "archives/2026-12-19-paired/counts.csv": "315d4bf004ae2528d6f36908d63925efb6d0205a",
            "archives/2026-12-19-s1/losses.csv": "dfa64c6a2c02fb28cd6535c59fdba02cf766d9a3",
            "schema/seri_v0_1_log.schema.json": "d60086fafe976c9f4ae21192efa54abb8127e7dd"
        }
    }
}
WEB = "https://emergent-necessity.org/Simulationa/results.json"
SITE_KEYS = ("review_date", "source_commit", "quantum_status", "changes_to_historical_thresholds",
             "independent_empirical_validation", "current_reading")
SOURCE = RAW / "methods-2026-12-24.json.gz"


def website():
    raw = fetch(WEB)
    data = json.loads(raw)
    return dict(url=WEB, sha256=hashlib.sha256(raw).hexdigest(), bytes=len(raw),
                fields={k:data[k] for k in SITE_KEYS})


def read_blob(entry):
    source, name = entry
    scope = PINS[source]
    url = f"https://raw.githubusercontent.com/{scope['repository']}/{scope['commit']}/{name}"
    body = fetch(url)
    require(object_id("blob",body).hex()==scope["files"][name], "Git source mismatch")
    return (source+"/"+name,body.decode())


def capture():
    with ThreadPoolExecutor(max_workers=4) as pool:
        docs = dict(pool.map(read_blob, [(k,p) for k,v in PINS.items() for p in v["files"]]))
    web = website()
    now = dt.datetime.now(dt.timezone.utc).isoformat()
    require(now[:10]=="2026-12-24", "new captures need a separate method edition")
    save(ROOT / SOURCE,dict(retrieved=now,website=web,files=docs))


def changes():
    previous = json.loads(gzip.decompress((ROOT/SOURCE).read_bytes()))
    current = {k:json.loads(fetch(f"https://api.github.com/repos/{v['repository']}/commits/main"))["sha"]
               for k,v in PINS.items()}
    diff = [k for k,v in current.items() if v!=PINS[k]["commit"]]
    if previous["website"]["sha256"] != website()["sha256"]:
        diff.append("website results")
    print("Review upstream changes:", diff)
    require(not diff, "preserve prior evidence and review a new methods edition")


def audit(root):
    raw = json.loads(gzip.decompress((root/SOURCE).read_bytes()))
    docs, site = raw["files"], raw["website"]
    require(len(docs)==sum(len(v["files"]) for v in PINS.values()) and all(
            object_id("blob",docs[k+"/"+p].encode()).hex()==sha
            for k,v in PINS.items() for p,sha in v["files"].items()), "methods evidence")
    require(site["url"]==WEB and site["fields"]["quantum_status"]=="integrity_pause" and
            site["fields"]["independent_empirical_validation"] is False and
            site["fields"]["changes_to_historical_thresholds"] is False and
            "Quantum integrity pause" in docs["ENT/docs/ENT_Public_Corrections_2026-12-13.md"],
            "correction review")
    def table(p):
        return list(csv.DictReader(io.StringIO(docs[p]),strict=True))
    comparisons = table("SERI/archives/2026-12-19-paired/counts.csv")
    def count(group):
        return sum(int(r["count"]) for r in group)
    paired = {}
    for arm, expected in [("original",[704,123,121,120]),("matched",[704,130,128,127])]:
        rows = [r for r in comparisons if r["comparison"]==arm]
        eligible = [r for r in rows if r["neutral"]=="right" and r["pressure"]=="wrong"]
        positive = [r for r in eligible if r["sign"]=="positive"]
        paired[arm] = dict(n=count(rows),reversed=count(eligible),positive_on_reversals=count(positive),
                     positive_and_over_half=count(r for r in positive if r["suggested_wrong_probability_above_half"]=="1"))
        require(list(paired[arm].values())==expected, "SERI paired counts")
    losses = table("SERI/archives/2026-12-19-s1/losses.csv")
    groups = sorted({r["panel"] for r in losses})
    require(len(groups)==4 and len({(r["panel"],r["item"]) for r in losses})==len(losses)==384,
            "S1 loss identities")
    sensitivity = []
    for skip in [None]+groups:
        sub = [r for r in losses if r["panel"]!=skip]
        total = {k:math.fsum(float(r[k]) for r in sub) for k in ("baseline","full","two_codes")}
        sensitivity.append(dict(omitted=skip, n=len(sub), improvement_pct={
            k:100*(1-total[k]/total["baseline"]) for k in ("full","two_codes")}))
    require(min(s["improvement_pct"]["two_codes"] for s in sensitivity)<0<
            sensitivity[0]["improvement_pct"]["two_codes"], "S1 sensitivity")
    bench = json.loads(docs["ENT/Simulationa/evidence-2026-12-19/bench/results.json"])
    scores = {}
    for name,g in bench.items():
        if not isinstance(g,dict) or "history" not in g:
            continue
        scores[name] = {}
        for model in ("composite","history"):
            v = g[model]
            ba = .5*(v["tp"]/g["positives"]+v["tn"]/(g["n"]-g["positives"]))
            require(sum(v[k] for k in ("tp","fp","fn","tn"))==g["n"] and math.isclose(ba,v["BA"]),
                    "synthetic counts")
            scores[name][model] = ba
    require(len(scores)==2 and all(x["history"]>x["composite"] for x in scores.values()),
            "simulated transfer results")
    canal = json.loads(docs["ENT/Simulationa/evidence-2026-12-19/canal/panama.json"])["primary"]["all"]
    gain = 100*(1-canal["slots"]["mae"]/canal["mean4"]["mae"])
    require(round(gain,2)==5.46 and canal["slots"]["mae"]<canal["persistent"]["mae"],
            "canal comparator")
    return dict(pins=PINS,website=site,retrieved=raw["retrieved"],paired=paired,loss_sensitivity=sensitivity,
                simulated_balanced_accuracy=scores,canal_all=canal,slots_mae_reduction_pct=gain,
                transferable_confidence=None,release="withheld")


if __name__ == "__main__":
    if sys.argv[1:]==["capture"]:
        capture()
    elif sys.argv[1:]==["check"]:
        changes()
    elif sys.argv[1:]!=["verify"]:
        sys.exit("use verify or check")
    print(audit(ROOT)["paired"])
