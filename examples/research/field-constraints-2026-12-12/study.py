"""Run with Python 3.12. No outbound requests, credentials or writable database."""
import argparse
import csv
import json
from pathlib import Path
from checks import independent, invariants, pins
from evaluate import analyse, scores, write_series
from forecast import replay, write_details
from project import require
from stress import NAMES, stress


def rounded(value):
    if isinstance(value, float):
        return float(format(value, '.10g'))
    if isinstance(value, dict):
        return {k: rounded(v) for k,v in value.items()}
    return value


def run(out, details=False):
    pins()
    rows = replay()
    invariants(rows)
    independent(rows)
    out.mkdir(parents=True, exist_ok=True)
    if details:
        with (out/'forecasts.csv').open('w', newline='') as h:
            write_details(rows, h)
    with (out/'series.csv').open('w',newline='') as h:
        write_series(rows, h)
    findings = {}
    with (out/'deletions.csv').open('w', newline='') as h:
        writer = csv.writer(h,lineterminator='\n')
        writer.writerow(['field','leaveOut','omitted','metric','nSeries',*NAMES])
        for field, data in rows.items():
            result = findings[field] = analyse(data)
            common = [r for r in data if all(r['ready'].values())]
            result['commonReady'] = scores(common)
            result['stress'] = stress(field,data,result['all']['scores'],writer)
            print(field, len(data), 'promising', result['decision']['promising'])
    (out/'results.json').write_text(json.dumps(rounded(findings), indent=2,
                                               sort_keys=True, allow_nan=False)+'\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path, help='empty output directory')
    parser.add_argument('--details',action='store_true',help='also write all forecasts with source dates')
    args = parser.parse_args()
    require(not args.output.exists() or not any(args.output.iterdir()),'use a fresh output directory')
    run(args.output, args.details)
