"""Offline primary-rule verification from source tables. No shared forecasting code."""
import argparse
import csv
import json
import math
from bisect import insort
from collections import Counter, defaultdict, deque
from datetime import date
from decimal import Decimal
from pathlib import Path
from statistics import fmean, median

HERE = Path(__file__).resolve().parent


def table(filename):
    with filename.open(newline="", encoding="utf-8") as src:
        yield from csv.DictReader(src)


def monthnum(ym):
    yr, mo = ym.split('-')
    return int(yr)*12 + int(mo) - 1


def monthly(filename, column):
    mapped = {}
    for row in table(filename):
        t = monthnum(row['month'])
        assert t not in mapped
        mapped[t] = int(row[column])
        assert mapped[t] > 0
    return mapped


def seasonal(values, t):
    # Reject a gap, including a missing month within the five-year baseline.
    dates = range(t - 60, t + 1, 12)
    if any(d not in values for d in dates):
        return None
    *past, now = [values[d] for d in dates]
    ref = median(past)
    return math.log(ref/now), median(abs(math.log(ref/p)) for p in past)


def stocks_and_use(old, new):
    gas = monthly(old/'energy/us_gas.csv', 'working_mmcf')
    oil = monthly(old/'energy/crude.csv', 'commercial_kb')
    overlap = 0
    for row in table(old/'energy/crude_history.csv'):
        t = monthnum(row['month'])
        before = int(row['non_spr_including_leases_kb']) - int(row['leases_kb'])
        if t in oil:
            assert before == oil[t]
            overlap += 1
        else:
            oil[t] = before
    assert overlap == 132
    series = {'brent': (oil, monthly(new/'crude_use.csv','input_kbd')),
              'gas': (gas, monthly(new/'gas.csv','withdrawal'))}

    def measure(name, origin):
        if name not in series:
            return None, None, None
        stocks, use = series[name]
        t = monthnum(origin)-3
        demand = seasonal(use, t)
        return seasonal(stocks, t-1), seasonal(stocks, t), -demand[0] if demand else None

    return measure


def quoted_markets(old, new):
    paired = {}
    for row in table(old/'funding/funding.csv'):
        if not row['SOFR'] or not row['EFFR']:
            continue
        secured, fed = int(row['SOFRVOL']), int(row['EFFRVOL'])
        if min(secured, fed) <= 0:
            continue
        spread = 100 * (Decimal(row['SOFR']) - Decimal(row['EFFR']))
        assert int(spread) == spread and row['date'] not in paired
        paired[row['date']] = int(spread), secured, fed
    assert len(paired) == 620
    closes = {}
    for row in table(new/'vix.csv'):
        assert row['date'] not in closes
        closes[row['date']] = float(row['close'])

    def pressure(window):
        assert len(window) == 65 and window[0] >= '2024-11-22'
        s, v, f = zip(*(paired[d] for d in window[:60]))
        center, sv, sf = median(s), median(v), median(f)
        def adjust(spread, repo, fed):
            return (spread-center) / math.sqrt((repo/sv)*(fed/sf))
        return (median(adjust(*paired[dt]) for dt in window[60:]),
                max(1, median(abs(rate-center) for rate in s)))

    def measure(currency, origin):
        if currency != 'USD':
            return None, None, None
        dates = sorted(d for d in paired if d < origin)[:-1]
        assert len(dates) >= 70
        old_block, new_block = dates[-70:-5], dates[-65:]
        ten = [closes[d] for d in dates[-10:] if d in closes]
        change = math.log(median(ten[5:])/median(ten[:5])) if len(ten)==10 else None
        return pressure(old_block), pressure(new_block), change

    return measure


def inflation(old, pink):
    prices = defaultdict(dict)
    for row in table(pink):
        y, m = divmod(monthnum(row['month']), 12)
        p = float(row['usd'])
        if p is not None:
            assert p > 0 and m not in prices[y]
            prices[y][m] = p
    annual = {y: fmean(prices[y].values()) for y in prices if len(prices[y]) == 12}
    schedule = defaultdict(list)
    for row in table(old/'tax/vat.csv'):
        schedule[row['key']].append((date.fromisoformat(row['effective']), Decimal(row['rate'])))
    signals = {}
    for key, changes in schedule.items():
        # Integrate each constant-rate segment over its intersection with the calendar year.
        periods = sorted(changes)+[(date(2025,1,1),Decimal(0))]
        means, wedges = {}, {}
        for y in range(2000, 2025):
            first, until = date(y,1,1), date(y+1,1,1)
            durations = [(max(0, (min(end, until)-max(start, first)).days), rate)
                         for (start, rate), (end, _) in zip(periods, periods[1:])]
            assert sum(n for n, _ in durations) == (until-first).days
            means[y] = float(sum(n*r for n, r in durations)/(until-first).days)
            if y >= 2001:
                wedges[y] = 100*((100+means[y])/(100+means[y-1])-1)
            if y >= 2004:
                signals[key,y] = (wedges[y], median(abs(wedges[d]) for d in range(max(2001, y-5), y)))

    def measure(name, origin):
        yr = int(origin)
        brent = math.log(annual[yr]/annual[yr-1]) if yr in annual and yr-1 in annual else None
        return signals.get((name,yr-1)), signals.get((name,yr)), brent

    return measure


def score_series(field, key, rows, measure):
    # Pending outcomes leave this queue only after their target date.
    price = field != 'economy'
    queue = deque()
    errors = [[], []]
    squares, products = [], []
    for i, row in enumerate(rows):
        t = row['origin']
        assert t < row['target'] and (i == 0 or rows[i-1]['target'] <= t)
        while queue and queue[0][0] < t:
            _, exposure, observed, forecasts, scored = queue.popleft()
            if price and exposure is not None:
                squares.append(exposure[0]**2)
                products.append(exposure[0]*math.log(observed/forecasts[0]))
            if scored:
                for sorted_errors, estimate in zip(errors, forecasts):
                    residual = math.log(observed/estimate) if price else observed-estimate
                    insort(sorted_errors, abs(residual))
        identifier = row['currency'] if field == 'market' else key
        lag, current, w = measure(identifier, t)
        n = len(squares)
        ready = lag is not None and (not price or (n >= 6 and math.fsum(squares)>0))
        common = ready and current is not None and w is not None
        entered = ready and abs(lag[0]) > lag[1]
        holds = (entered and current is not None and lag[0]*current[0]>0
                 and abs(current[0]) > current[1]/2)
        active = holds and w is not None and lag[0]*w>0
        base = estimate = float(row['A'])
        if active:
            if price:
                coefficient = math.fsum(products)/math.fsum(squares)*n/(n+6)
                estimate = base * math.exp(coefficient*lag[0])
            else:
                estimate = base - lag[0]/2
        forecasts = (base, estimate)
        actual = float(row['actual'])
        queue.append((row['target'], lag, actual, forecasts, i >= 6))
        if i < 6:
            continue
        metrics, bounds = {}, {}
        for label, center, ordered in zip(('A','primary'), forecasts, errors):
            metrics[label+'_point'] = abs(center-actual)*(100/actual if price else 1)
            if len(ordered) >= 4:
                k = math.ceil((len(ordered)+1)*4/5)
                q = ordered[k-1]
                low, high = ((center*math.exp(-q), center*math.exp(q)) if price
                             else (center-q, center+q))
                bounds[label] = (low, high)
                metrics[label+'_interval'] = (high-low+10*max(0,low-actual,actual-high))/(base if price else 1)
                metrics[label+'_coverage'] = int(low <= actual <= high)
        output = (field, key, t, estimate, *bounds.get('primary', ('', '')), int(active))
        flags = {
            'measured': lag is not None, 'ready': ready, 'common': common, 'entered': entered,
            'held': holds, 'held_band': holds and abs(current[0]) <= current[1],
            'held_opposite': holds and w is not None and lag[0]*w<0,
            'active': active, 'changed': base!=estimate, 'bands': bool(bounds),
            'active_band': active and abs(current[0])<=current[1],
            'recent': i >= len(rows)-math.ceil((len(rows)-6)/3)
        }
        yield output, flags, metrics


def report(results):
    for field, records in results.items():
        assert len(records) == {'commodity':1120, 'economy':1205, 'market':486}[field]
        print(field, len(records))
        for subset in ('all','common','recent'):
            counts = Counter()
            loss = defaultdict(lambda: defaultdict(list))
            for (f,key,t,*_), flags, metrics in records:
                if subset != 'all' and not flags[subset]:
                    continue
                counts.update(flags)
                counts['N'] += 1
                for name, value in metrics.items():
                    loss[name][key].append(value)
            print(subset, dict(counts))
            print('mean', {label: fmean(fmean(x) for x in by_key.values()) for label, by_key in loss.items()})
        print('activated', Counter(out[1] for out, flags, _ in records if flags['active']))
        print('active periods', sorted(set(out[2][:7] for out, flags, _ in records if flags['active'])))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--old',type=Path,default=HERE.parent/'field-constraints-2026-12-12/data')
    parser.add_argument('--new',type=Path,default=HERE.parent/'transmission-2026-12-12/data')
    parser.add_argument('--pink',type=Path,default=HERE/'data/brent.csv')
    parser.add_argument('--out',type=Path,default=HERE/'primary.csv')
    args = parser.parse_args()
    measures = {'market': quoted_markets(args.old, args.new), 'economy': inflation(args.old, args.pink),
                'commodity': stocks_and_use(args.old, args.new)}
    grouped = defaultdict(list)
    for row in table(args.old/'panel.csv'):
        grouped[row['field'],row['key']].append(row)
    results = defaultdict(list)
    with args.out.open('w', newline='') as fp:
        writer = csv.writer(fp, lineterminator='\n')
        writer.writerow(['field','key','origin','pred','lo','hi','activated'])
        for (field, key), rows in grouped.items():
            for result in score_series(field, key, rows, measures[field]):
                results[field].append(result)
                writer.writerow(result[0])
    assert len(set(out[:3] for records in results.values() for out, _, _ in records)) == 2811
    report(results)


if __name__ == '__main__':
    main()
