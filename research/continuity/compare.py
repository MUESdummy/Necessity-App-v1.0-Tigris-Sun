"""Match only normalized equivalent periods, preserve disagreements and revision history."""
import csv
from collections import defaultdict
from itertools import combinations
import math
from statistics import correlation, StatisticsError

from history import require
from threshold import tick
from world import GEOS, SELECT


def concept(row):
    key = row["id"]
    if key.startswith("week."):
        return "week." + concept(dict(row, id=key[5:], path=row["path"][:-1]))
    if key.startswith(("legacy.econ.", "legacy.trade.", "legacy.social.")):
        return "wdi." + key.split(".", 2)[2]
    if key.startswith("legacy.pink"):
        return "pink." + key.rsplit(".", 1)[1]
    if key.startswith(("legacy.market02.", "legacy.paired02.", "legacy.market12.")):
        return "close." + ".".join(row["path"][-2:])
    return key


def collisions(records):
    groups = defaultdict(list)
    for row in records:
        groups[concept(row)].append(row)
    overlaps, differences = [], []
    for name, group in sorted(groups.items()):
        # Keep adjacent revisions for each source. Join different adapters on
        # their latest editions only. Avoid quadratic growth on daily updates.
        adapters = defaultdict(list)
        for row in sorted(group, key=lambda r:(r["vintage"], r["id"])):
            adapters[row["id"]].append(row)
        pairs = [(a,b) for rows in adapters.values() for a,b in zip(rows, rows[1:])]
        pairs.extend(combinations(sorted((rows[-1] for rows in adapters.values()),
                                         key=lambda r:(r["vintage"], r["id"])), 2))
        for a, b in pairs:
            require(a["cadence"] == b["cadence"] and a["geo"] == b["geo"], "matched series identity")
            # WDI codes define units. Different labels from the two adapters are retained.
            require(name.startswith("wdi.") or a["unit"] == b["unit"], "incompatible units")
            left, right = dict(a["points"]), dict(b["points"])
            common = sorted(left.keys() & right.keys())
            join = dict(concept=name, a=a["id"], a_vintage=a["vintage"], b=b["id"], b_vintage=b["vintage"])
            n = tiny = 0
            for day in common:
                x, y = left[day], right[day]
                if x == y:
                    continue
                close = math.isclose(x, y, rel_tol=1e-12, abs_tol=1e-12)
                n += 1
                tiny += close
                differences.append(dict(join, period=day, left=x, right=y, delta=y-x, within_tolerance=close))
            overlaps.append(dict(join, matched=len(common), exact=len(common)-n, small=tiny,
                                 changed=n-tiny, only_a=len(left)-len(common), only_b=len(right)-len(common)))
    return overlaps, differences


def deltas(row):
    points = {tick(day, row["cadence"]): (day, x) for day,x in row["points"]}
    return {t: (d, x-points[t-1][1]) for t,(d,x) in points.items() if t-1 in points}


def corr(x, y):
    if len(x) < 6:
        return None
    try:
        return round(correlation(x, y), 8)
    except StatisticsError:
        return None


def lag(a, b, c):
    """Join differences observed at t, t+1 and t+2. Never forward-fill."""
    periods = sorted(t for t in a.keys() & c.keys() if t+1 in b and t+2 in c and t+2 in a)
    stats = dict(n=len(periods), first=a[periods[0]][0] if periods else None,
                 last=c[periods[-1]+2][0] if periods else None, causal_pct=None, release="withheld")
    if len(periods) < 12:
        return dict(stats, status="insufficient common consecutive observations")
    x = [a[t][1] for t in periods]
    y = [b[t+1][1] for t in periods]
    z = [c[t+2][1] for t in periods]
    m = len(periods)//2
    stats.update(xy=corr(x,y), yz=corr(y,z), xz=corr(x,z),
                 early=corr(x[:m],z[:m]), late=corr(x[m:],z[m:]),
                 reversed=corr([c[t][1] for t in periods], [a[t+2][1] for t in periods]),
                 concurrent=corr(x,[c[t][1] for t in periods]))
    status = "descriptive only"
    if any(stats[k] is None for k in ("xy","yz","xz","early","late","reversed","concurrent")):
        status = "degenerate comparison"
    elif stats["early"] * stats["late"] <= 0:
        status = "unstable direction"
    elif abs(stats["reversed"]) >= abs(stats["xz"]):
        status = "reverse as strong or stronger"
    elif stats["xy"] * stats["yz"] * stats["xz"] <= 0:
        status = "inconsistent path signs"
    return dict(stats, status=status)


def pathways(root, index):
    with (root / "research/continuity/pathways.csv").open(encoding="utf8") as f:
        design = list(csv.DictReader(f, strict=True))
    results, cache = [], {}
    for num, spec in enumerate(design, 1):
        cols = [spec[k] for k in ("driver","bridge","response")]
        require(len(set(cols)) == 3 and len(spec) == 5 and all(spec.values()), "invalid path")
        annual = cols[0] in SELECT
        if annual:
            require(all(x in SELECT for x in cols), "WDI code not tracked")
        for geo in GEOS if annual else ["mixed"]:
            keys = [f"wdi.{key}.{geo}" if annual else key for key in cols]
            label = dict(path=num, geo=geo, driver=keys[0], bridge=keys[1], response=keys[2])
            if any(k not in index for k in keys):
                require(annual, "missing monthly or weekly pathway")
                results.append(dict(label, n=0, causal_pct=None, release="withheld", status="missing series"))
                continue
            require(len({index[k]["cadence"] for k in keys}) == 1, "cadence mismatch")
            for k in keys:
                if k not in cache:
                    cache[k] = deltas(index[k])
            results.append(dict(label, **lag(*(cache[k] for k in keys))))
    return results
