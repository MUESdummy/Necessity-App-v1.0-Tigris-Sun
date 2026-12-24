"""Freeze lagged research covariates from a checked public continuity edition."""

import argparse
from datetime import UTC, date, datetime, timedelta
import gzip
import hashlib
import json
import math
from pathlib import Path
import sys
from tempfile import NamedTemporaryFile

ROOT = Path(__file__).resolve().parents[2]
BASE = Path("research/continuity")
sys.path.insert(0, str(ROOT / BASE))
import events
import observed
from history import require

START = "2026-12-24"
PIN = "73341fae88cf1c82bda354e0d0e78149a79068439f5dd9d5a23ca62bf8b524a8"
DAY = 86_400_000
EPOCH = datetime(1970, 1, 1, tzinfo=UTC)
PRIOR = 84
DEBT = "fiscal.debt_held_public_amt"
EPA = "events.epa-proposals"
QUAKES = "events.world-m55"


def encode(obj):
    return json.dumps(obj, ensure_ascii=False, allow_nan=False, sort_keys=True,
                      separators=(",", ":")).encode()


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def utc(text):
    stamp = datetime.fromisoformat(text)
    require(stamp.utcoffset() == timedelta(0), "need a UTC timestamp")
    return stamp


def millis(stamp):
    # Never round the capture back in time.
    return -((EPOCH - stamp) // timedelta(milliseconds=1))


def check_file(path, expected):
    raw = path.read_bytes()
    require(sha(raw) == expected, "archive digest mismatch " + path.name)
    return raw


def snapshots(root, folder, vintage, source=None):
    """Reconstruct two panels. For a replayed edition, also require its catalog hashes."""
    source = source if source is not None else root
    paths = {k: (BASE / "raw" / k / (vintage + ".json.gz")).as_posix()
             for k in ("daily", "events")}
    if folder is not None:
        raw = (folder / "manifest.json").read_bytes()
        if vintage == START:
            require(sha(raw) == PIN, "original continuity manifest changed")
        manifest = json.loads(raw)
        files = json.loads(check_file(folder / "source_files.json", manifest["source_files.json"]["sha256"]))
        if vintage == START:
            # observed.cities reads the geography contract from the first public receipt.
            first = min((root / BASE / "raw/public").glob("*.json.gz"))
            check_file(first, files[first.relative_to(root).as_posix()])
        catalog = json.loads(gzip.decompress(check_file(
            folder / "catalog.json.gz", manifest["catalog.json.gz"]["sha256"])))
        expected = {row["id"]: row for row in catalog if row["vintage"] == vintage}
        manifest_sha = sha(raw)
    else:
        files = {p: sha((source / p).read_bytes()) for p in paths.values()}
        expected = None
        manifest_sha = None
    daily = json.loads(gzip.decompress(check_file(source / paths["daily"], files[paths["daily"]])))
    event_path = source / paths["events"]
    check_file(event_path, files[paths["events"]])
    bundle = events.load(event_path)
    cities = dict(observed.cities(root))
    require(len(cities) == 12, "city universe changed")
    inputs = {}
    for row in (*observed.daily(daily, vintage, paths["daily"], cities),
                *events.series(source, vintage)):
        key = row["id"]
        if key not in (DEBT, EPA, QUAKES) and not key.startswith("climate."):
            continue
        pts = row["points"]
        digest = sha(encode(pts))
        if expected is not None:
            ref = expected[key]
            require(ref["source"] == row["source"] and ref["unit"] == row["unit"]
                    and ref["count"] == len(pts) and ref["sha256"] == digest,
                    "normalized series mismatch " + key)
        if key in (EPA, QUAKES):
            feed = "usgs" if key == QUAKES else "epa-proposals"
            at = max(utc(p["captured"]) for p in bundle["panels"][feed])
        else:
            at = utc(daily["treasury" if key == DEBT else row["geo"]]["at"])
        require(key not in inputs and at.date().isoformat() == vintage, "wrong vintage " + key)
        inputs[key] = dict(points=pts, capturedAt=millis(at), unit=row["unit"],
                           sha256=digest, source=row["source"])
    check_file(source / paths["daily"], files[paths["daily"]])
    check_file(event_path, files[paths["events"]])
    require(len(inputs) == 27, "incomplete source roster")
    return inputs, dict(vintage=vintage, manifestSha256=manifest_sha,
                        files={p: files[p] for p in paths.values()})


def archive(root, as_of, daily=False, source=None):
    require(source is None or daily, "external archive requires daily mode")
    pinned = root / BASE / "editions" / START
    original, proof = snapshots(root, pinned, START)
    if daily:
        vintage = as_of.date().isoformat()
        require(vintage >= START, "daily capture predates the pinned archive")
        if vintage == START and source is None:
            current, meta = original, proof
        else:
            current, meta = snapshots(root, pinned if vintage == START else None, vintage, source)
        require(ready(current, as_of), "daily acquisition after cutoff")
        require(current.keys() == original.keys(), "source roster changed")
        return current, original, meta
    # replay.collect installs both panels in a dated folder after a checked build.
    # Never mix the two half-snapshots from an interrupted fetch.
    for path in sorted((root / "outputs/continuity").glob("????-??-??"), reverse=True):
        if START < path.name <= as_of.date().isoformat() and path.is_dir():
            current, meta = snapshots(root, path, path.name)
            if ready(current, as_of):
                require(current.keys() == original.keys(), "source roster changed")
                return current, original, meta
    require(ready(original, as_of), "no complete edition acquired before cutoff")
    return original, original, proof


def ready(inputs, as_of):
    return all(row["capturedAt"] * timedelta(milliseconds=1) <= as_of - EPOCH
               for row in inputs.values())


def describe(new, old):
    before = dict(old["points"])
    after = dict(new["points"])
    return dict(**{k: v for k, v in new.items() if k != "points"},
                count=len(after), first=min(after), last=max(after),
                added=len(after.keys() - before.keys()), removed=len(before.keys() - after.keys()),
                revised=sum(before[d] != after[d] for d in before.keys() & after.keys()))


def dated(points, lag, max_gap=1):
    rows = [((date.fromisoformat(d) - EPOCH.date()).days * DAY + lag * DAY, value)
            for d, value in points]
    require(rows and all(math.isfinite(v) for _, v in rows)
            and all(0 < b - a <= max_gap * DAY for (a, _), (b, _) in zip(rows, rows[1:])),
            "unsupported gap or non-finite input")
    return rows


def weekly(rows, transform):
    return [(rows[i][0], transform(math.fsum(v for _, v in rows[i-6:i+1])))
            for i in range(6, len(rows))]


def climate(inputs, keys, thermal):
    series = [dated(inputs[k]["points"], 10) for k in keys]
    values = []
    for i, day in enumerate(zip(*series, strict=True)):
        dates = {t for t, _ in day}
        require(len(dates) == 1, "unmatched city days")
        if thermal:
            if i < 28:
                continue
            mean = math.fsum(abs(v - math.fsum(x for _, x in s[i-28:i]) / 28)
                             for (_, v), s in zip(day, series, strict=True)) / len(day)
        else:
            mean = math.fsum(v for _, v in day) / len(day)
        values.append((day[0][0], mean))
    return weekly(values, (lambda x: x / 7) if thermal else math.log1p)


def signed_scores(rows):
    """Directional hypothesis shared by all single-source stress tests."""
    scores = []
    for i in range(PRIOR, len(rows)):
        prior = [v for _, v in rows[i-PRIOR:i]]
        mean = math.fsum(prior) / PRIOR
        variance = math.fsum((x - mean) ** 2 for x in prior) / PRIOR
        if variance == 0 or min(prior) == max(prior):
            continue
        t, value = rows[i]
        score = (mean - value) / math.sqrt(variance)
        scores.append([t, max(-3.0, min(3.0, score))])
    return scores


def cascade(policy, treasury):
    by_time = dict(policy)
    return [[t, min(0.0, max(s, by_time[t-7*DAY]))]
            for t, s in treasury if t-7*DAY in by_time]


def features(inputs):
    signals = []

    def add(name, family, keys, lag, age, points, formula, control=False):
        captured = max(inputs[k]["capturedAt"] for k in keys)
        # No advance-dated publication proxy in this snapshot.
        points = [[t, v] for t, v in points if t <= captured]
        require(points and all(-3 <= v <= 3 for _, v in points), "undefined scores " + name)
        signals.append(dict(id=name, family=family, sources=keys, lagDays=lag, maxAgeDays=age,
                            capturedAt=captured, control=control, points=points, formula=formula))
        return points

    debt = dated(inputs[DEBT]["points"], 3, max_gap=7)
    require(all(v > 0 for _, v in debt), "undefined debt ratio")
    change = [(debt[i][0], debt[i][1] / debt[i-10][1] - 1) for i in range(10, len(debt))]
    treasury = add("treasury-pressure", "fiscal", [DEBT], 3, 7, signed_scores(change),
                   "-z(debt held by public / value 10 reports earlier - 1)")
    for thermal, suffix, name, rule in [
        (True, "temperature_2m_max", "thermal-pressure",
         "-z(7-day mean of city mean absolute high deviations from each prior 28-day mean)"),
        (False, "precipitation_sum", "rain-pressure",
         "-z(log1p(7-day sum of city mean daily precipitation in mm))"),
    ]:
        keys = sorted(k for k in inputs if k.endswith("." + suffix))
        add(name, "climate", keys, 10, 3, signed_scores(climate(inputs, keys, thermal)), rule)
    policy = add("epa-proposals", "policy", [EPA], 3, 3,
                 signed_scores(weekly(dated(inputs[EPA]["points"], 3), math.log1p)),
                 "-z(log1p(7-day count of EPA proposed rules))")
    add("policy-funding-cascade", "interaction", [EPA, DEBT], 3, 7, cascade(policy, treasury),
        "min(0, max(epa-proposals[t-7 calendar days], treasury-pressure[t]))")
    add("seismic-control", "geophysics", [QUAKES], 3, 3,
        signed_scores(weekly(dated(inputs[QUAKES]["points"], 3), math.log1p)),
        "-z(log1p(7-day count of magnitude >= 5.5 earthquakes worldwide))", control=True)
    return signals


def build(root, as_of, daily=False, source=None):
    inputs, baseline, edition = archive(root, as_of, daily, source)
    return dict(version=1, horizon=15, edition=edition, comparisonVintage=START,
                clock="Modeled UTC availability. Historical revisions possible. Require capturedAt <= issue.",
                scaling="Negative z, prior 84 observations only, population SD, clipped to +/-3 before joins.",
                sources={k: describe(v, baseline[k]) for k, v in inputs.items()},
                signals=features(inputs))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--as-of", type=utc, help="latest allowed acquisition, ISO 8601 UTC")
    parser.add_argument("--daily", action="store_true", help="require today's UTC daily and events captures")
    parser.add_argument("--archive", type=Path, help="offline capture root for --daily --as-of")
    args = parser.parse_args()
    now = datetime.now(UTC)
    require(args.as_of is None or args.as_of <= now, "future acquisition cutoff")
    if args.archive is not None:
        require(args.daily and args.as_of, "external archive needs --daily and --as-of")
    else:
        require(not args.daily or not args.as_of or args.as_of.date() == now.date(), "daily needs today's UTC date")
    data = build(ROOT, args.as_of or now, args.daily, args.archive)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=args.output.parent) as tmp:
        tmp.write(encode(data) + b"\n")
        tmp.flush()
        args.output.hardlink_to(tmp.name)
    print(json.dumps({s["id"]: len(s["points"]) for s in data["signals"]}, sort_keys=True))


if __name__ == "__main__":
    main()
