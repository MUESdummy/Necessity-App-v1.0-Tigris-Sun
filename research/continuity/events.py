"""Append one verified public event and solar vintage. No forecasts or private state."""

import argparse
import gzip
import hashlib
import json
import math
import re
import subprocess
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.parse import urlencode

if __package__:
    from .legacy import month_end, record, require
else:
    from legacy import month_end, record, require

ROOT = Path(__file__).resolve().parents[2]
DIR = Path('research/continuity/raw/events')
DAY = timedelta(days=1)
FIRST = date(2020, 11, 24)
SOLAR = 'https://services.swpc.noaa.gov/json/solar-cycle/observed-solar-cycle-indices.json'
USGS = 'https://earthquake.usgs.gov/fdsnws/event/1/'
REGISTER = 'https://www.federalregister.gov/api/v1/documents.json'
AGENCIES = {'epa-proposals': 'environmental-protection-agency',
            'faa-proposals': 'federal-aviation-administration'}
BOXES = {'japan-m50': (29, 46, 129, 146), 'chile-m50': (-56, -17, -77, -66),
         'indonesia-m50': (-12, 7, 94, 142)}
FEEDS = ('usgs', *AGENCIES)


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def encode(obj):
    return json.dumps(obj, separators=(',', ':'), allow_nan=False, sort_keys=True).encode()


def fetch(url):
    return subprocess.check_output(['curl', '-q', '-fsS', '--max-time', '55', '--retry', '2',
                                    '--max-filesize', '12000000', '-H', 'Accept: application/json',
                                    '--user-agent', 'NecessityResearch/1.0', url])


def windows(vintage):
    first, last = FIRST, vintage - 3 * DAY
    while first <= last:
        end = min(date(first.year, 12, 31), last)
        yield first.isoformat(), end.isoformat()
        first = end + DAY


def urls(key, start, end):
    if key == 'usgs':
        filters = dict(starttime=start + 'T00:00:00.000Z', endtime=end + 'T23:59:59.999Z',
                       minmagnitude='5.0')
        return (USGS + 'query?' + urlencode(dict(eventtype='earthquake', format='geojson',
                                                 **filters, limit=5000)),
                USGS + 'count?' + urlencode(dict(eventtype='earthquake', **filters)))
    return (REGISTER + '?' + urlencode({'conditions[type][]': 'PRORULE',
                                        'conditions[agencies][]': AGENCIES[key],
                                        'conditions[publication_date][gte]': start,
                                        'conditions[publication_date][lte]': end,
                                        'per_page': 1000, 'fields[]': ['publication_date',
                                            'document_number', 'type', 'agencies']}, doseq=True),)


def register_rows(data):
    count = data.get('count')
    rows = data.get('results', [])
    # First days of January may have only a zero count and request description.
    require(type(count) is int and isinstance(rows, list) and count == len(rows) < 1000
            and data.get('total_pages', 0) == int(count > 0) and not data.get('next_page_url'),
            'incomplete register response')
    return rows


def capture(key, start, end):
    url, *second = urls(key, start, end)
    raw = fetch(url)
    data = json.loads(raw)
    out = dict(start=start, end=end, url=url, hash=digest(raw), rows=[])
    if key == 'usgs':
        info = data['metadata']
        require(data['type'] == 'FeatureCollection' and info['status'] == 200, 'USGS response')
        count_raw = fetch(second[0])
        count = int(count_raw)
        require(info.get('count', count) == count, 'USGS changed before count check')
        out.update(count=count, countUrl=second[0], countHash=digest(count_raw))
        for row in data['features']:
            p, g = row['properties'], row['geometry']
            require(g['type'] == 'Point' and p['type'] == 'earthquake', 'USGS event type')
            out['rows'].append([row['id'], p['time'], p['mag'], *g['coordinates'][:2]])
    else:
        rows = register_rows(data)
        out.update(count=data['count'])
        for row in rows:
            require(row['type'] == 'Proposed Rule' and
                    any(a.get('slug') == AGENCIES[key] for a in row['agencies'] if a),
                    'register document out of scope')
            out['rows'].append([row['document_number'], row['publication_date']])
    out.update(captured=datetime.now(UTC).isoformat(), projection=digest(encode(out['rows'])))
    return out


def capture_solar():
    raw = fetch(SOLAR)
    rows = [[r['time-tag'], r['ssn'], r['f10.7']] for r in json.loads(raw)]
    return dict(url=SOLAR, hash=digest(raw), rows=rows, projection=digest(encode(rows)),
                captured=datetime.now(UTC).isoformat())


def reuse(part, vintage, full=False):
    return not full and date.fromisoformat(part['end']) < vintage - 90 * DAY


def valid_hash(h):
    return re.fullmatch('[0-9a-f]{64}', h)


def check_projection(part, vintage):
    captured = datetime.fromisoformat(part['captured'])
    require(captured.utcoffset() == timedelta(0) and captured.date() <= vintage and
            valid_hash(part['hash']) and digest(encode(part['rows'])) == part['projection'],
            'time or response digest')
    return captured.date()


def number(v):
    return type(v) in (float, int) and math.isfinite(v)


def validate(key, panel, vintage):
    seen = set()
    require([(r['start'], r['end']) for r in panel] == list(windows(vintage)), 'catalog gap')
    for part in panel:
        start, end = part['start'], part['end']
        captured = check_projection(part, vintage)
        require(date.fromisoformat(end) <= captured - 3 * DAY and
                (captured == vintage or reuse(part, vintage)), 'catalog lag')
        url, *second = urls(key, start, end)
        require(url == part['url'] and type(part['count']) is int and
                len(part['rows']) == part['count'] < (5000 if second else 1000), 'catalog count')
        if second:
            require(second[0] == part['countUrl'] and valid_hash(part['countHash']), 'USGS count query')
        for event_id, stamp, *fields in part['rows']:
            require(isinstance(event_id, str) and event_id and event_id not in seen, 'duplicate event')
            seen.add(event_id)
            if second:
                mag, x, y = fields
                require(type(stamp) is int and all(number(v) for v in fields)
                        and mag >= 5 and abs(x) <= 180 and abs(y) <= 90, 'USGS fields')
                stamp = datetime.fromtimestamp(stamp // 1000, UTC).date().isoformat()
            else:
                require(not fields and date.fromisoformat(stamp).isoformat() == stamp, 'document date')
            require(start <= stamp <= end, 'event time outside request')


def solar_rows(solar, vintage):
    require(solar['url'] == SOLAR and check_projection(solar, vintage) == vintage, 'solar receipt')
    spots, flux = [], []
    current = vintage.year * 12 + vintage.month - 1
    for i, (label, ssn, radio) in enumerate(solar['rows']):
        key = 1749 * 12 + i
        d = month_end(key)
        require(label == d[:7] and key <= current, 'solar gap, duplicate or future date')
        if key == current:
            continue
        require(number(ssn) and ssn >= 0 and number(radio) and (radio == -1 or radio > 0),
                'solar observation or missing sentinel changed')
        spots.append([d, ssn])
        if radio > 0:
            flux.append([d, radio])
    require(spots and flux and min(spots[-1][0], flux[-1][0]) >= month_end(current - 2),
            'stale solar data')
    return spots, flux


def verify(bundle, vintage):
    require(bundle['version'] == 1 and bundle['vintage'] == vintage.isoformat()
            and set(bundle['panels']) == set(FEEDS), 'event receipt header')
    for key in FEEDS:
        validate(key, bundle['panels'][key], vintage)
    solar_rows(bundle['solar'], vintage)


def load(path):
    data = json.loads(gzip.decompress(path.read_bytes()))
    verify(data, date.fromisoformat(path.name[:10]))
    return data


def refresh(root, full=False):
    folder = root / DIR
    folder.mkdir(parents=True, exist_ok=True)
    vintage = datetime.now(UTC).date()
    dest = folder / (vintage.isoformat() + '.json.gz')
    archives = sorted(folder.glob('*.json.gz'))
    if archives:
        require(archives[-1] <= dest, 'future archive')
        if archives[-1] == dest:
            load(dest)
            return
    prior = load(archives[-1])['panels'] if archives else {}
    old = {(key, row['start'], row['end']): row for key, panel in prior.items() for row in panel
           if reuse(row, vintage, full)}

    def source(key):
        return [old.get((key, a, b)) or capture(key, a, b) for a, b in windows(vintage)]

    with ThreadPoolExecutor(max_workers=3) as pool:
        panels = dict(zip(FEEDS, pool.map(source, FEEDS)))
    bundle = dict(version=1, vintage=vintage.isoformat(), panels=panels, solar=capture_solar())
    verify(bundle, vintage)
    with NamedTemporaryFile(dir=folder) as tmp:
        tmp.write(gzip.compress(encode(bundle), compresslevel=9, mtime=0))
        tmp.flush()
        dest.hardlink_to(tmp.name)
    load(dest)


def series(root, vintage=None):
    if vintage is not None:
        date.fromisoformat(vintage)
        path = root / DIR / (vintage + '.json.gz')
    else:
        path = max((root / DIR).glob('*.json.gz'))
    src = path.relative_to(root).as_posix()
    bundle = load(path)
    vintage = bundle['vintage']
    cut = date.fromisoformat(vintage)
    counts = {k: Counter() for k in (*BOXES, 'world-m55', *AGENCIES)}
    for part in bundle['panels']['usgs']:
        for _, stamp, mag, x, y in part['rows']:
            d = datetime.fromtimestamp(stamp // 1000, UTC).date().isoformat()
            if mag >= 5.5:
                counts['world-m55'][d] += 1
            for k, (south, north, west, east) in BOXES.items():
                if south <= y <= north and west <= x <= east:
                    counts[k][d] += 1
    for k in AGENCIES:
        for part in bundle['panels'][k]:
            counts[k].update(d for _, d in part['rows'])
    days = [(FIRST + i * DAY).isoformat() for i in range((cut - FIRST).days - 2)]
    for k, table in counts.items():
        if k in AGENCIES:
            labels = ['Governance', 'US proposed rules', AGENCIES[k].replace('-', ' ').title()]
            geo, unit = 'USA', 'documents'
            note = 'Federal Register publication date. Includes proposed rule notices, not final enactments.'
        else:
            labels = ['Geophysics', 'Earthquakes', 'Worldwide magnitude ≥5.5' if k == 'world-m55'
                      else k.partition('-')[0].title() + ' box magnitude ≥5.0']
            geo, unit = ('WLD' if k == 'world-m55' else k.split('-')[0] + '-box'), 'earthquakes'
            note = 'USGS ComCat UTC origin day. Geographic boxes overlap global coverage. Catalogs revise.'
        yield record(k, labels, geo, unit, 'daily', src, vintage,
                     [(d, table[d]) for d in days], note, namespace='events')
    ssn, flux = solar_rows(bundle['solar'], cut)
    for field, label, unit, points in [('ssn', 'International sunspot number', 'index', ssn),
                                       ('f10.7', '10.7 cm radio flux', 'sfu', flux)]:
        yield record(field, ['Astronomy', 'Solar activity', label], 'Sun', unit, 'monthly',
                     src, vintage, points, 'NOAA SWPC unsmoothed observed monthly index. '
                     'International SSN republishes SILSO. Missing flux is omitted.', namespace='events')


def comparisons(root, vintage=None):
    """Compare only the common, exactly matching 2 December study periods."""
    previous = json.loads((root / 'public/validation/event-accuracy.json').read_bytes())
    require(previous['checked'] == '2026-12-02'
            and set(previous['options']) == set(AGENCIES) | set(BOXES) | {'world-m55'},
            'unrecognized comparison baseline')
    results = []
    for source in series(root, vintage):
        if source['cadence'] != 'daily':
            continue
        old = previous['options'][source['id'].removeprefix('events.')]
        first, last = old['start'], old['end']
        matches = [v for d, v in source['points'] if first <= d <= last]
        require(len(matches) == (date.fromisoformat(last) - date.fromisoformat(first)).days + 1,
                'incomplete matched interval')
        later = sum(matches)
        results.append(dict(id=source['id'], start=first, end=last, earlier=old['observations'],
                            later=later, delta=later - old['observations']))
    return results


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('action', choices=['refresh', 'verify'])
    cli.add_argument('--full', action='store_true', help='refetch old years as well as recent windows')
    args = cli.parse_args()
    if args.action == 'refresh':
        refresh(ROOT, args.full)
    for file in sorted((ROOT / DIR).glob('*.json.gz')):
        load(file)
    for s in series(ROOT):
        print(s['id'], len(s['points']), s['points'][0][0], s['points'][-1][0])
    print(json.dumps(comparisons(ROOT), sort_keys=True))
