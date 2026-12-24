"""Verify electricity forecasts offline against the pinned research archive."""
import argparse
import csv
from collections import Counter, defaultdict
from decimal import Decimal
from fractions import Fraction
import gzip
import hashlib
import io
import json
import math
from pathlib import Path

HERE = Path(__file__).resolve().parent
COUNTRIES = """ARE ARG AUS BGD BHR BRA CAN CHL CHN COD DEU EGY ESP ETH FRA GBR IDN
IND IRN ITA JOR JPN KEN KOR KWT MAR MEX MYS NGA NOR NZL OMN PAK PAN POL QAT RUS
SAU SGP TUR UKR USA VNM ZAF""".split()
CODES = """EG.ELC.ACCS.ZS EG.ELC.COAL.ZS EG.ELC.HYRO.ZS EG.ELC.LOSS.ZS
EG.ELC.NGAS.ZS EG.ELC.NUCL.ZS EG.USE.ELEC.KH.PC""".split()
NAMES = ["access", "coal", "hydro", "losses", "natural_gas", "nuclear", "consumption"]


def require(test, reason):
    if not test:
        raise ValueError(reason)


def sign(x):
    return (x > 0) - (x < 0)


def state(points):
    """Exact rational tau plus the archive's double-precision memory update."""
    years = sorted(points)
    x = [Fraction(points[y]) for y in years]
    split = len(years) // 2
    states = {}
    for i in range(3, len(x)):
        if years[i] - years[i-3] != 3:
            continue
        length = sum(abs(x[j] - x[j-1]) for j in range(i-2, i+1))
        if not length:
            continue
        net = x[i] - x[i-3]
        a, b = 11 * length, 10 * abs(net)
        states[i] = sign(net), (a+b)/(a-b)
    fit = sorted(ratio for i, (_, ratio) in states.items() if i < split)
    n = len(fit)
    info = dict(training_n=n, training_end=years[split-1] if split else None,
                boundary=None, tau=None, memory=None, dwell=None, proxy=None)
    if n < 8:
        return info, "training_short"
    boundary = fit[(3*n-1)//4]
    info["boundary"] = float(boundary)
    previous = dwell = 0
    memory = 0.
    alpha = 2**(-1/2)
    for i in range(split, len(years)):
        if i not in states:
            previous = dwell = 0
            memory = 0.
            continue
        direction, tau = states[i]
        kappa = float(tau / boundary)
        if kappa == 1 and tau != boundary:
            kappa = math.nextafter(1., math.inf if tau > boundary else 0.)
        if not direction or previous != direction:
            memory = 0.
            dwell = 0
        memory = alpha*memory + (1-alpha)*(kappa-1)
        dwell = dwell+1 if direction and tau >= boundary else 0
        previous = direction
    if len(x)-1 in states:
        info.update(tau=float(tau), memory=memory, dwell=dwell)
    if boundary == 21:
        return info, "threshold_ceiling"
    if len(x)-1 not in states:
        return info, "invalid_final_window"
    if dwell < 2:
        return info, "dwell_below_two"
    if memory <= 0:
        return info, "nonpositive_memory"
    info["proxy"] = previous
    return info, "issued"


def controls(points):
    years = sorted(points)
    x = {y: Fraction(v) for y, v in points.items()}
    train = years[:len(years)//2]
    changes = [sign(x[y]-x[y-2]) for i, y in enumerate(train)
               if i >= 2 and train[i-2] == y-2]

    def momentum(width):
        if all(y in x for y in range(2025-width, 2026)):
            return sign(x[2025] - x[2025-width])

    last = momentum(1)
    return dict(last=last, two_year=momentum(2), three_year=momentum(3),
                reverse_last=None if last is None else -last,
                training_majority=sign(sum(changes)) if changes else None,
                no_change=0)


def generate(folder):
    pins = json.loads((HERE/"input-sha256.json").read_text())
    for name, expected in pins.items():
        require(hashlib.sha256((folder/name).read_bytes()).hexdigest() == expected,
                f"Input mismatch in {name}")

    def records(name):
        with gzip.open(folder/name, "rt", encoding="utf-8") as stream:
            return json.load(stream)

    universe = {f"wdi.{code}.{geo}" for geo in COUNTRIES for code in CODES}
    catalog = {a["id"]: a for a in records("catalog.json.gz")
               if a["id"].startswith("wdi.") and a["path"][0] == "Electricity"
               and a["geo"] != "WLD"}
    diag = {r["id"]: r for r in records("diagnostics.json.gz") if r["id"] in universe}
    require(len(universe) == 308 and universe == set(catalog) == set(diag), "Universe")
    panel = defaultdict(dict)
    for name in sorted(pins):
        if not name.startswith("annual-"):
            continue
        with gzip.open(folder/name, "rt", encoding="utf-8", newline="") as stream:
            for r in csv.DictReader(stream):
                key = r["id"]
                if key not in universe:
                    continue
                y = int(r["period"][:4])
                require(y <= 2025 and r["period"] == f"{y}-12-31", "Period violation")
                require(r["vintage"] == "2026-12-24", "Mixed release")
                require(y not in panel[key] and Decimal(r["value"]).is_finite(), "Bad value")
                panel[key][y] = r["value"]
    rows = []
    for key in sorted(universe):
        code, geo = key[4:].rsplit(".", 1)
        series = panel[key]
        archived = diag[key]
        require(len(series) == catalog[key]["count"] == archived["n"], "Point count")
        require(max(series) == int(archived["through"][:4]), "Endpoint")
        info, status = state(series)
        require(archived["training"] == info["training_n"], "Training count")
        if info["boundary"] is not None:
            require(math.isclose(archived["boundary"], info["boundary"], rel_tol=1e-13),
                    f"Boundary mismatch {key}")
            frozen = archived["last_state"]
            if frozen is not None:
                require(frozen["persistent"] == (status == "issued")
                        and frozen["dwell"] == info["dwell"]
                        and math.isclose(frozen["memory"], info["memory"], abs_tol=1e-13)
                        and math.isclose(frozen["tau"], info["tau"], rel_tol=1e-13),
                        f"Frozen state mismatch {key}")
                if status == "issued":
                    require(frozen["direction"] == info["proxy"], "Direction mismatch")
            else:
                require(info["tau"] is None and status != "issued", "Invalid window")
        baseline = controls(series)
        if 2025 not in series:
            status = "missing_2025"
            info = dict.fromkeys(info)
            baseline = dict.fromkeys(baseline)
        if status == "issued":
            require(info["proxy"] == baseline["three_year"]
                    and all(x is not None for x in baseline.values()), "Controls missing")
        rows.append(dict(geo=geo, indicator=code, measure=NAMES[CODES.index(code)],
                         unit=catalog[key]["unit"], last_input_year=max(series),
                         reference_2025=series.get(2025), target_year=2027,
                         status=status, **info, **baseline))
    return rows


def render(rows):
    f = io.StringIO()
    w = csv.DictWriter(f, fieldnames=rows[0].keys(), lineterminator="\n")
    w.writeheader()
    w.writerows(rows)
    return f.getvalue().encode("utf-8")


def default_inputs():
    rel = Path("research/continuity/editions/2026-12-24")
    return next((r/rel for r in HERE.parents if (r/rel).is_dir()), rel)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--inputs", type=Path, default=default_inputs())
    parser.add_argument("--export", type=Path, help="Create a new comparison file only")
    args = parser.parse_args()
    rows = generate(args.inputs)
    data = render(rows)
    if args.export:
        with args.export.open("xb") as stream:
            stream.write(data)
    else:
        require(data == (HERE/"forecasts.csv").read_bytes(), "Changed prediction ledger")
    print("SHA-256", hashlib.sha256(data).hexdigest())
    print("Research rows", len(rows), dict(Counter(r["status"] for r in rows)))
