"""E27 retrospective challenge. No network calls or edits to the frozen trial."""
import argparse
from collections import Counter
import csv
from fractions import Fraction
import gzip
import hashlib
import importlib.util
import io
import json
from pathlib import Path
from statistics import mean

HERE = Path(__file__).resolve().parent
FROZEN = HERE.parents[1] / "prospective" / "electricity"
ORIGINS = range(2000, 2024)


def require(condition, why):
    if not condition:
        raise ValueError(why)


def check(file, digest):
    require(hashlib.sha256(file.read_bytes()).hexdigest() == digest, str(file))


def load_module(name, digest):
    file = FROZEN / (name + ".py")
    check(file, digest)
    spec = importlib.util.spec_from_file_location("e27_" + name, file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


freeze = load_module("freeze", "4851579d5d2496220f2f68fc229ec0a6eef4517afa4a21fb863804158b81a770")
resolve = load_module("resolve", "beda65d351de33d75ae52b458cd92f03f225febb00f4d5fc5d5c6025aaac72e5")


def read_inputs(folder):
    check(FROZEN/"input-sha256.json", "57061563ce298cc43a8b55cf6de495e476b8382ea3c7c2b78069295b94e873b0")
    # Verifies the nine files and reproduces the original 2027 ledger for integrity only.
    frozen_rows = freeze.generate(folder)
    require(hashlib.sha256(freeze.render(frozen_rows)).hexdigest() == resolve.LEDGER, "E27 digest")
    ids = {"wdi." + r["indicator"] + "." + r["geo"]: r for r in frozen_rows}
    data = {i: {} for i in ids}
    for fname in json.loads((FROZEN/"input-sha256.json").read_text()):
        if not fname.startswith("annual-"):
            continue
        with gzip.open(folder/fname, "rt", encoding="utf8", newline="") as stream:
            for r in csv.DictReader(stream):
                if r["id"] not in data:
                    continue
                x = data[r["id"]]
                y = int(r["period"][:4])
                require(y <= 2025 and y not in x, "Bad year")
                x[y] = Fraction(r["value"])
    return ids, data


def forecast(xs, origin):
    # The original controls expect 2025. Relabel all historical years by the
    # same offset. This preserves both order and gaps, without exposing a future value.
    past = {y: x for y, x in xs.items() if y <= origin}
    if origin not in past:
        return dict(status="missing_origin", training_n=None, **dict.fromkeys(resolve.METHODS))
    state, status = freeze.state(past)
    controls = freeze.controls({y + 2025 - origin: v for y, v in past.items()})
    if status == "issued":
        require(state["proxy"] == controls["three_year"] and None not in controls.values(),
                "Mismatched proxy and three-year control")
    for name, h in (("last", 1), ("two_year", 2), ("three_year", 3)):
        if all(y in past for y in range(origin-h, origin+1)):
            require(controls[name] == freeze.sign(past[origin] - past[origin-h]), "Clock shift")
        else:
            require(controls[name] is None, "Gap")
    return dict(status=status, training_n=state["training_n"], proxy=state["proxy"], **controls)


def history(folder):
    ids, data = read_inputs(folder)
    results = []
    for key, meta in sorted(ids.items()):
        x = data[key]
        for origin in ORIGINS:
            pred = forecast(x, origin)
            target = origin + 2
            obs = freeze.sign(x[target]-x[origin]) if target in x and origin in x else None
            results.append(dict(geo=meta["geo"], indicator=meta["indicator"], measure=meta["measure"],
                                origin=origin, target=target, **pred, direction=obs))
    require(len({(r["indicator"], r["geo"], r["origin"]) for r in results}) == 308*24, "Coverage")
    return results


def compare(rows, name):
    calls = [r for r in rows if r["status"] == "issued"]
    scored = [r for r in calls if r["direction"] is not None]
    score = resolve.metrics(scored)
    result = dict(scope=name, cells=len(rows), issued=len(calls), unresolved=len(calls)-len(scored),
                  n=len(scored), countries=len({r["geo"] for r in scored}),
                  distinct_origins=len({r["origin"] for r in scored}),
                  distinct_indicators=len({r["indicator"] for r in scored}))
    if scored:
        disagreements = [r for r in scored if r["last"] != r["proxy"]]
        disagreement_score = resolve.metrics(disagreements)
        result.update(proxy_hits=score["hits"]["proxy"], last_hits=score["hits"]["last"],
                      two_year_hits=score["hits"]["two_year"],
                      proxy_minus_two_pp=100*(score["hits"]["proxy"]-score["hits"]["two_year"])/len(scored),
                      proxy_pct=100*score["hits"]["proxy"]/score["n"],
                      last_pct=100*score["hits"]["last"]/score["n"],
                      gap_pp=100*score["proxy_minus_last"],
                      country_balanced_gap_pp=100*score["country_balanced"],
                      disagreements=len(disagreements),
                      proxy_only=score["paired_wins"], last_only=score["paired_losses"],
                      tied_on_disagreement=len(disagreements)-score["paired_wins"]-score["paired_losses"])
        if disagreements:
            result["disagreement_gap_pp"] = 100*disagreement_score["proxy_minus_last"]
        require(result["proxy_hits"]-result["last_hits"] == result["proxy_only"]-result["last_only"],
                "Unreconciled paired scores")
    # The frozen scorer consumes CSV strings for predictions and integers for labels.
    comparable = [dict(r, three_year=str(r["three_year"])) for r in rows if r["training_n"] is not None]
    comparable = [{k:v for k,v in r.items() if v is not None} for r in comparable]
    sel = resolve.selectivity(comparable)
    require(sel["issued"]["resolved"] == len(scored)
            and sel["issued"]["eligible"] == len(calls), "Selection coverage")
    require(sel["issued"]["hits"] == sum(r["proxy"]*r["direction"] > 0 for r in scored),
            "Selection count")
    for group in ("issued", "other"):
        result[group+"_eligible"] = sel[group]["eligible"]
        result[group+"_resolved"] = sel[group]["resolved"]
        result[group+"_hits"] = sel[group]["hits"]
    if sel["issued"]["resolved"] and sel["other"]["resolved"]:
        result["selection_gap_pp"] = 100*(sel["issued"]["hits"]/sel["issued"]["resolved"] -
                                           sel["other"]["hits"]/sel["other"]["resolved"])
    return result


def analyze(a):
    calls = [r for r in a if r["status"] == "issued" and r["direction"] is not None]
    differing = [r for r in calls if r["last"] != r["proxy"]]
    panels = [compare(a, "all"), compare(differing, "resolved disagreements only")]
    for field in ["indicator", "origin", "geo"]:
        for key in sorted({r[field] for r in a}):
            panels.append(compare([r for r in a if r[field] == key], f"only {field} {key}"))
            panels.append(compare([r for r in a if r[field] != key], f"omit {field} {key}"))
    panels.append(compare([r for r in a if r["measure"] not in ("coal", "natural_gas")], "omit coal + gas"))
    panels.append(compare([r for r in a if r["measure"] == "access"], "omit IEA"))
    for step in (2, 3):
        for offset in range(step):
            panels.append(compare([r for r in a if (r["origin"]-2000) % step == offset],
                                  f"origin every {step} offset {offset}"))
    controls = []
    for name, sample in [("all", calls), ("proxy differs from last", differing)]:
        scores = resolve.metrics(sample)
        for method in resolve.METHODS:
            h = scores["hits"][method]
            controls.append(dict(sample=name, method=method, n=len(sample), strict_hits=h,
                                 strict_pct=100*h/len(sample), exact_matches=scores["exact_matches"][method]))
    counts = Counter(r["status"] for r in a)
    summary = dict(scope="Retrospective two-year endpoint, not an E27 outcome", origins=[2000,2023],
                   disposition=dict(counts), forecast_ledger_sha256=resolve.LEDGER,
                   all=panels[0], disagreement_only=panels[1],
                   omit_coal_gas=next(x for x in panels if x["scope"] == "omit coal + gas"),
                   omit_iea=next(x for x in panels if x["scope"] == "omit IEA"))
    for k in ("geo", "indicator", "origin"):
        cases = [x for x in panels if x["scope"].startswith("omit "+k+" ")]
        observed = [x["gap_pp"] for x in cases if x["n"]]
        vs_two = [x["proxy_minus_two_pp"] for x in cases if x["n"]]
        summary["omit_"+k] = dict(two_year_beaten=sum(v > 0 for v in vs_two),
                                  two_year_tied=vs_two.count(0),
                                  two_year_ahead=sum(v < 0 for v in vs_two),
                                  combinations=len(cases), available=len(observed), min_pp=min(observed),
                                  max_pp=max(observed), leads=sum(v > 0 for v in observed),
                                  ties=observed.count(0), losses=sum(v < 0 for v in observed))
    return panels, controls, summary


def table(records):
    out = io.StringIO()
    writer = csv.DictWriter(out, list(dict.fromkeys(k for r in records for k in r)), lineterminator="\n")
    writer.writeheader()
    writer.writerows(records)
    return out.getvalue().encode("utf8")


def run():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--inputs", type=Path, default=freeze.default_inputs())
    args.add_argument("--export", type=Path, help="Write only to a new directory. Default verifies saved results.")
    cfg = args.parse_args()
    rows = history(cfg.inputs)
    panels, scores, summary = analyze(rows)
    files = {"cases.csv": table(rows), "panels.csv": table(panels), "controls.csv": table(scores),
             "summary.json": (json.dumps(summary, indent=2, allow_nan=False)+"\n").encode("utf8")}
    if cfg.export:
        cfg.export.mkdir(parents=True, exist_ok=False)
    for name, content in files.items():
        if cfg.export:
            with (cfg.export/name).open("xb") as handle:
                handle.write(content)
        else:
            require((HERE/"results"/name).read_bytes() == content, name + " mismatch")
    print(files["summary.json"].decode())


if __name__ == "__main__":
    run()
