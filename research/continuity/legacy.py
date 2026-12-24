"""Read the public, dated archives at Necessity 528e4bfa, without network access.

Period labels refer to the last calendar day covered. Vintage is a *separate*
conservative availability date for the entire extract. These are retrospective
panels, not original-release histories. Do not pool overlapping editions.
"""

import base64
import calendar
import csv
import gzip
import hashlib
import io
import json
import math
import re
import struct
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path


WDI = {
    'FP.CPI.TOTL.ZG': ('Economy', 'Prices', 'Consumer inflation', 'annual %'),
    'NY.GDP.MKTP.KD.ZG': ('Economy', 'Output', 'Real GDP growth', 'annual %'),
    'NY.GDP.PCAP.KD.ZG': ('Economy', 'Output', 'Real GDP growth per capita', 'annual %'),
    'PA.NUS.FCRF': ('Finance', 'Exchange rates', 'Official rate, period average', 'LCU/USD'),
    'SL.TLF.CACT.FM.ZS': ('Labor', 'Participation', 'Female to male ratio, modeled ILO', '%'),
    'SG.GEN.PARL.ZS': ('Governance', 'Representation', 'Women in national parliaments', '% of seats'),
    'SI.POV.GINI': ('Distribution', 'Inequality', 'Gini index', 'index, 0–100'),
    'SI.DST.FRST.20': ('Distribution', 'Income shares', 'Income held by the lowest quintile', '%'),
    'NE.TRD.GNFS.ZS': ('Trade', 'Openness', 'Exports plus imports', '% of GDP'),
}
PINK = {
    'gold': ('Precious metals', 'Gold', 'USD/troy oz', 'WLD'),
    'silver': ('Precious metals', 'Silver', 'USD/troy oz', 'WLD'),
    'platinum': ('Precious metals', 'Platinum', 'USD/troy oz', 'WLD'),
    'copper': ('Industrial metals', 'LME grade A copper', 'USD/metric ton', 'WLD'),
    'brent': ('Energy', 'Brent crude', 'USD/barrel', 'GBR'),
    'gas': ('Energy', 'Henry Hub natural gas', 'USD/MMBtu', 'USA'),
    'wheat': ('Grains', 'US hard red winter wheat', 'USD/metric ton', 'USA'),
    'maize': ('Grains', 'US yellow maize', 'USD/metric ton', 'USA'),
}
FRED = {
    'DCOILBRENTEU': ('Energy', 'Crude oil', 'Brent spot Europe', 'USD/barrel', 'GBR'),
    'DGS10': ('Finance', 'Interest rates', 'Ten-year US Treasury constant maturity', '%', 'USA'),
    'DEXUSEU': ('Finance', 'Exchange rates', 'US dollar per euro', 'USD/EUR', 'USA'),
    'FII10': ('Finance', 'Interest rates', 'Ten-year inflation-indexed US Treasury', '%', 'USA'),
    'TWEXBGSMTH': ('Finance', 'Exchange rates', 'Nominal broad dollar', 'index, Jan 2006=100', 'USA'),
    'FEDFUNDS': ('Monetary policy', 'Interest rates', 'Effective federal funds', '%', 'USA'),
}
ROUTES = {
    'suez': ('chokepoint1', 'Suez Canal'),
    'panama': ('chokepoint2', 'Panama Canal'),
    'malacca': ('chokepoint5', 'Strait of Malacca'),
    'cape': ('chokepoint7', 'Cape of Good Hope'),
}


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def record(name, path, geo, unit, cadence, source, vintage, points, note, *, namespace='legacy'):
    """Common fail-closed boundary. Missing cells must be removed by each source."""
    data = sorted([d, v] for d, v in points)
    cut = date.fromisoformat(vintage)
    require(data, name + ': empty')
    previous = date.min
    for d, v in data:
        parsed = date.fromisoformat(d)
        require(parsed.isoformat() == d and previous < parsed <= cut, name + ': chronology')
        require(type(v) in (float, int) and math.isfinite(v), name + ': invalid value')
        previous = parsed
    return dict(id=namespace + '.' + name, path=list(path), geo=geo, unit=unit, cadence=cadence,
                source=source, vintage=vintage, points=data, note=note)


def read(root, source):
    return json.loads((root / source).read_bytes())


def unpacked(item):
    raw = gzip.decompress(base64.b64decode(item.get('data') or item['gzip'], validate=True))
    require(len(raw) == item.get('bytes', item.get('originalBytes'))
            and hashlib.sha256(raw).hexdigest() == item['sha256'], 'embedded archive mismatch')
    return raw


def month_end(key):
    year, m = divmod(key, 12)
    return date(year, m + 1, calendar.monthrange(year, m + 1)[1]).isoformat()


def development(root):
    for edition, source in [
        ('econ', 'lib/server/economic-publication.json'),
        ('social', 'public/validation/wdi-release.json'),
        ('trade', 'lib/server/shipping-wdi-publication.json'),
    ]:
        data = read(root, source)
        vintage = data.get('downloaded') or data['checked']
        for code, body in (data.get('indicators') or data['series']).items():
            *path, unit = WDI[code]
            require(body['released'] <= vintage, 'WDI vintage order')
            for geo, cells in (body.get('values') or body['countries']).items():
                if edition == 'trade':
                    years = cells
                else:
                    years = zip(range(data['firstYear'], data['lastYear'] + 1), cells, strict=True)
                points = [(f'{y}-12-31', v) for y, v in years if v is not None]
                if points:
                    yield record(f'{edition}.{code}.{geo}', path, geo, unit, 'annual', source,
                                 vintage, points, f'World Bank WDI {code}, released {body["released"]}. '
                                 'Null years omitted. Year label only. Other WDI extracts can overlap.')


def portwatch(root):
    source = 'lib/server/shipping-publication.json'
    data = read(root, source)
    require(data['routes'].keys() == ROUTES.keys(), 'PortWatch route roster')
    for route, item in data['routes'].items():
        port, name = ROUTES[route]
        values = []
        for row in json.loads(unpacked(item))['features']:
            a = row['attributes']
            require(a['portid'] == port and type(a['n_total']) is int and a['n_total'] >= 0,
                    'PortWatch mismatched route/count')
            values.append((a['date'], a['n_total']))
        last = date.fromisoformat(item['through'])
        require(len(values) == 1820 and all(last - timedelta(days=i) == date.fromisoformat(d)
                                            for i, (d, _) in enumerate(values)), 'PortWatch gap')
        yield record('port.' + route, ['Transport', 'Maritime chokepoints', name], route,
                     'vessel passages', 'daily', source, data['checkedAt'][:10], values,
                     'IMF/Oxford PortWatch daily n_total. Crossings can repeat a vessel. '
                     'Route counts alone do not identify diversions or cargo volume.')


def commodities(root):
    for edition in ('Early', '10', '11'):
        if edition == 'Early':
            source = 'lib/server/economic-commodity-history.json'
            data = read(root, source)
            names = ('brent', 'wheat')
            rows = [(data['firstMonth'] + i, dict(zip(names, values, strict=True)))
                    for i, values in enumerate(data['months'])]
        else:
            source = 'public/validation/commodity-pink-sheet-2026-' + edition + '.json'
            data = read(root, source)
            names = PINK.keys()
            rows = [(r['month'], r['values']) for r in data['rows']]
            require(month_end(rows[-1][0])[:7] == data['referenceMonth'], 'Pink Sheet last month')
        require(all(month == rows[0][0] + i and set(prices) == set(names)
                    for i, (month, prices) in enumerate(rows)), 'Pink Sheet month or column gap')
        for key in names:
            family, label, unit, geo = PINK[key]
            pts = [(month_end(m), values[key]) for m, values in rows if values[key] is not None]
            yield record('pink' + edition + '.' + key, ['Commodities', family, label], geo, unit,
                         'monthly', source, data['retrievedAt'][:10], pts,
                         'World Bank Pink Sheet monthly average. Basis changes affect gold and '
                         'platinum in 2025 and wheat in 2020. Compare editions before splicing.')


def fred(root):
    source = 'lib/server/global-stress-publication.json'
    data = read(root, source)
    monthly = 'public/validation/gold-monthly-macro.json'
    rates = read(root, monthly)
    require(hashlib.sha256(rates['csv'].encode()).hexdigest() == rates['sha256'], 'FRED CSV hash')
    tables = [(source, [code], unpacked(item).decode(), data['retrievedAt'])
              for code, item in data['series'].items()]
    tables.append((monthly, ['FII10', 'TWEXBGSMTH', 'FEDFUNDS'], rates['csv'], rates['retrievedAt']))
    for filename, codes, raw, checked in tables:
        rows = csv.DictReader(io.StringIO(raw))
        require(rows.fieldnames == ['observation_date', *codes], 'FRED column change')
        values = {code: [] for code in codes}
        for row in rows:
            stamp = date.fromisoformat(row['observation_date'])
            if filename == monthly:
                require(stamp.day == 1, 'FRED monthly origin')
                d = month_end(stamp.year * 12 + stamp.month - 1)
            else:
                d = stamp.isoformat()
            for code in codes:
                if row[code] != '':
                    values[code].append((d, float(row[code])))
        for code in codes:
            *path, unit, geo = FRED[code]
            yield record('fred.' + code, path, geo, unit, 'monthly' if filename == monthly else 'daily',
                         filename, checked[:10], values[code], f'FRED {code}, blank cells omitted. '
                         'Monthly observations are labeled by month end. Daily calendars omit closures.')


def geopolitics(root):
    """Read only the fixed float panel from this archived Stata 118 file."""
    source = 'lib/server/gpr-publication.json'
    data = read(root, source)
    raw = unpacked(data)
    prefix = b'<stata_dta><header><release>118</release><byteorder>LSF</byteorder><K>'
    require(raw.startswith(prefix), 'GPR file format')
    k = struct.unpack_from('<H', raw, len(prefix))[0]
    n = struct.unpack_from('<Q', raw, raw.index(b'<N>') + 3)[0]
    require(k == 113 and n == 1522, 'GPR archive shape')
    offsets = struct.unpack_from('<14Q', raw, raw.index(b'<map>') + 5)

    def block(pos, tag, size):
        start = offsets[pos]
        end = start + len(tag) + size
        require(raw.startswith(tag, start) and raw.startswith(b'</' + tag[1:], end), 'GPR block')
        return raw[start + len(tag):end]

    require(block(2, b'<variable_types>', 2 * k) == struct.pack('<H', 65527) * k, 'GPR dtype')
    names = [entry.split(b'\0')[0].decode('ascii') for entry, in
             struct.iter_unpack('129s', block(3, b'<varnames>', 129 * k))]
    require(names[0] == 'month' and len(set(names)) == k, 'GPR fields')
    rows = list(struct.iter_unpack(f'<{k}f', block(9, b'<data>', n * k * 4)))
    require(all(row[0] == i - 720 for i, row in enumerate(rows)), 'GPR monthly index')
    dates = [month_end(1960 * 12 + int(row[0])) for row in rows]
    require(dates[-1][:7] == data['through'], 'GPR endpoint')
    for j, field in enumerate(names):
        match = re.fullmatch(r'GPR(H?)(T|A|C_[A-Z]{3})?', field)
        if not match:
            continue
        label = 'Historical press panel' if match[1] else 'Modern press panel'
        if (match[2] or '').startswith('C_'):
            kind, unit, geo = 'Country mentions', '% of articles', field[-3:]
        else:
            kind = {None: 'Risk', 'T': 'Threats', 'A': 'Acts'}[match[2]]
            unit, geo = 'index', 'WLD'
        # Stata reserved system-missing float starts at 2**127.
        pts = [(d, row[j]) for d, row in zip(dates, rows) if row[j] < 2**127]
        require(len(pts) == (1522 if match[1] else 502) and
                all(v >= 0 and (geo == 'WLD' or v <= 100) for _, v in pts), 'GPR coverage')
        yield record('gpr.' + field, ['Geopolitics', label, kind], geo, unit, 'monthly',
                     source, data['retrievedOn'], pts,
                     f'Caldara and Iacoviello {field}. Newspaper coverage can reflect attention '
                     'and editing. Panels overlap. These are not counts of verified incidents.')


def closes(root):
    """Reference and resolved target prices only. Collapse duplicates within a source."""
    base = 'public/validation/'
    study = 'examples/research/ent-v2-2026-12-12/'
    origin = read(root, base + 'market-accuracy-2026-12-02.json')
    paired = read(root, base + 'market-horizon-comparison-2026-12-02.json')
    later = read(root, study + 'forecasts.json')
    editions = [
        ('market02', base + 'market-origins-2026-12-02.csv.gz',
         {k: v['observation']['venue'] for k, v in origin['options'].items() if 'observation' in v},
         origin['replay']['lastRetrievedAt'][:10], [('origin_utc', 'reference'), ('cutoff_utc', 'observed')]),
        ('paired02', base + 'market-horizon-pairs-2026-12-02.csv.gz',
         {v['symbol']: v['venue'] for v in paired['markets']}, paired['evaluationClock'][:10],
         [('origin_utc', 'reference'), ('target12_utc', 'observed12'), ('target15_utc', 'observed15')]),
        ('market12', study + 'cases.csv', {v['symbol']: v['venue'] for v in later['forecasts']},
         '2026-12-12', [('origin', 'reference'), ('target', 'actual')]),
    ]
    for tag, source, venues, vintage, cols in editions:
        raw = (root / source).read_bytes()
        if tag == 'paired02':
            require(hashlib.sha256(raw).hexdigest() == paired['csvSha256'], 'paired CSV hash')
        csv_bytes = gzip.decompress(raw) if source.endswith('.gz') else raw
        by_symbol = defaultdict(dict)
        for row in csv.DictReader(io.StringIO(csv_bytes.decode())):
            ticker = row.get('market') or row['symbol']
            prices = by_symbol[ticker]
            for clock, amount in cols:
                # docs/ENT_MARKET_MODEL.md: each dated close is stored at next UTC midnight.
                day = (date.fromisoformat(row[clock]) - timedelta(days=1)).isoformat()
                v = float(row[amount])
                require(v > 0 and prices.setdefault(day, v) == v, 'inconsistent market close')
        require(by_symbol.keys() == venues.keys(), 'unmatched instrument')
        for ticker, prices in by_symbol.items():
            venue = venues[ticker]
            listed = venue == 'Yahoo Finance'
            require(listed or venue in ('Coinbase Exchange', 'Kraken'), 'unmapped market venue')
            geo, unit = {'AX': ('AUS', 'AUD'), 'TO': ('CAN', 'CAD'),
                         '': ('USA' if listed else 'WLD', 'USD')}[ticker.partition('.')[2]]
            category = ('Equities' if ticker in ('AAPL', 'MSFT', 'NVDA', 'JPM')
                        else 'Exchange-traded funds' if listed else 'Crypto')
            yield record(tag + '.' + ticker, ['Markets', category, venue, ticker], geo, unit,
                         'session' if listed else 'daily', source, vintage, prices.items(),
                         'Bar date is one day before the archived UTC close timestamp. '
                         'Only reference and realized closes from scored cases. Gaps can reflect '
                         'study selection. The other replays reuse many of the same bars.')


def series(root: Path):
    """Yield only nonempty public observation series. No customer or wallet data."""
    for reader in (development, portwatch, commodities, fred, geopolitics, closes):
        yield from reader(root)
