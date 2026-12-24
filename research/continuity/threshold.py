"""Descriptive ENT-inspired persistence diagnostic. No inference or production writes."""
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal, localcontext
import math
from statistics import fmean, median
if __package__:
    from .market import wilson
else:
    from market import wilson

# width of movement window, half-life in observations, minimum calibration ratios
CLOCKS = {"annual": (3, 2, 8), "monthly": (6, 3, 18), "weekly": (4, 4, 26),
          "daily": (7, 7, 60)}
SUM_UNITS = {"vessel passages", "earthquakes", "documents", "mm"}


def tick(day, clock):
    d = date.fromisoformat(day)
    if clock == "annual":
        return d.year
    if clock == "monthly":
        return d.year * 12 + d.month
    return d.toordinal() // 7 if clock == "weekly" else d.toordinal()


def week(row):
    """Complete calendar weeks only. Never infer zero from absence."""
    if row["cadence"] != "daily":
        return None
    bins = defaultdict(list)
    last = date.min
    for day, value in row["points"]:
        d = date.fromisoformat(day)
        if d <= last:
            raise ValueError("duplicate or unordered day")
        last = d
        bins[(d + timedelta(days=6-d.weekday())).isoformat()].append(value)
    addition = row["unit"] in SUM_UNITS
    op = sum if addition else fmean
    points = [[day, op(xs)] for day, xs in sorted(bins.items()) if len(xs) == 7]
    if points:
        method = "sum" if addition else "arithmetic mean"
        return dict(row, id="week." + row["id"], cadence="weekly", points=points,
                    note=f"Monday–Sunday {method} of seven published days. " + row["note"],
                    path=[*row["path"], "Complete weeks, " + method])


def pressure(changes, net=None):
    """Symmetric directional coherence. Zero movement is undefined."""
    changes = [v if isinstance(v, Decimal) else Decimal(str(v)) for v in changes]
    scale = sum(map(abs, changes))
    if scale == 0:
        return None
    if net is None:
        net = sum(changes)
    distance = min(scale, abs(net))
    tau = (11*scale + 10*distance) / (11*scale - 10*distance)
    return (net > 0) - (net < 0), tau


def transition(old, sign, kappa, half):
    side, previous, memory, run = old
    decay = 2 ** (-1 / half)
    same = side == sign and sign != 0
    crossing = same and previous < 1 <= kappa
    memory = decay * (memory if same else 0) + (1-decay) * (kappa-1)
    run = ((run if same else 0)+1) if sign and kappa >= 1 else 0
    return (sign, kappa, memory, run), crossing


def diagnostic(row):
    key, clock, points = row["id"], row["cadence"], row["points"]
    info = dict(id=key, vintage=row["vintage"], field=row["path"][0], cadence=clock,
                n=len(points), through=points[-1][0], decision="withheld",
                evidence="retrospective", confidence_pct=None, causal_pct=None, probability_pct=None)
    if clock not in CLOCKS:
        return dict(info, reason="needs venue session calendar")
    width, half, minimum = CLOCKS[clock]
    ticks = [tick(d, clock) for d,_ in points]
    if any(b <= a for a,b in zip(ticks, ticks[1:])):
        raise ValueError("duplicate or unordered period")
    cut = len(points)//2
    with localcontext() as ctx:
        ctx.prec = 65
        x = [Decimal(str(v)) for _,v in points]
        dx = [Decimal(0)] + [b-a for a,b in zip(x, x[1:])]
        ratios = {i: p for i in range(width, len(points)) if ticks[i]-ticks[i-width] == width
                  and (p := pressure(dx[i-width+1:i+1], x[i]-x[i-width])) is not None}
    fit = sorted(p[1] for i, p in ratios.items() if i < cut)
    info.update(training=len(fit), training_end=points[cut-1][0] if cut else None)
    if len(fit) < minimum:
        return dict(info, reason="insufficient contiguous non-flat training history")
    boundary = fit[math.ceil(.75 * len(fit))-1]
    info["boundary"] = float(boundary)
    previous = (0, 0., 0., 0)
    hits = calls = last = above = crossings = persistent = trials = simple_hits = 0
    info["last_state"] = None
    for i in range(cut, len(points)):
        if i not in ratios:
            previous = (0, 0., 0., 0)
            continue
        direction, tau = ratios[i]
        kappa = float(tau / boundary)
        if kappa == 1. and tau != boundary:
            kappa = math.nextafter(1., 0. if tau < boundary else math.inf)
        previous, cross = transition(previous, direction, kappa, half)
        _, _, memory, run = previous
        above += int(bool(run))
        crossings += int(cross)
        signal = run >= 2 and memory > 0
        persistent += int(signal)
        if i == len(points)-1:
            info["last_state"] = dict(direction=direction, tau=float(tau), kappa=kappa, memory=memory,
                                      dwell=run, crossing=cross, persistent=signal)
        if i+1 == len(points) or ticks[i+1] != ticks[i]+1 or not direction:
            continue
        # Outcome occurs strictly after the signal. A tie never earns a hit.
        trials += 1
        simple_hits += int(dx[i+1]*direction > 0)
        if signal:
            calls += 1
            hits += int(dx[i+1]*direction > 0)
            last += int((dx[i+1] > 0 and dx[i] > 0) or (dx[i+1] < 0 and dx[i] < 0))
    bound = wilson(hits, calls) * 100 if calls else None
    passes = calls >= 200 and hits*10 > calls*7 and bound > 70
    info.update(above=above, crossings=crossings, persistent=persistent, trials=trials,
                ungated_hits=simple_hits, calls=calls, hits=hits, last_change_hits=last,
                hit_pct=100*hits/calls if calls else None, confidence_pct=bound,
                saturated=boundary == 21, historical_screen=passes,
                reason="threshold at theoretical ceiling" if boundary == 21 else "requires independent prospective evidence"
                if passes else "insufficient calls or weak retrospective support")
    return info
