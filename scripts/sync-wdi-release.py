"""Build a dated WDI fallback from matching official CSV and API releases."""
import argparse
import csv
import hashlib
import io
import json
import math
import re
import tempfile
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'public/validation/wdi-release.json'
INDICATORS = ['SL.TLF.CACT.FM.ZS', 'SG.GEN.PARL.ZS', 'SI.POV.GINI', 'SI.DST.FRST.20',
              'NY.GDP.PCAP.KD.ZG', 'FP.CPI.TOTL.ZG']
FIRST_YEAR = 1990


def collect(indicator, countries, through, inputs):
    bulk_url = f'https://api.worldbank.org/v2/en/indicator/{indicator}?downloadformat=csv'
    api_url = (f'https://api.worldbank.org/v2/country/all/indicator/{indicator}'
               f'?source=2&date={FIRST_YEAR}:{through}&format=json&per_page=14000')
    def download(url, extension):
        if inputs:
            return (inputs / f'wdi-fallback-{indicator}.{extension}').read_bytes()
        with urlopen(url, timeout=55) as response:
            return response.read()
    archive = download(bulk_url, 'zip')
    api = download(api_url, 'json')
    with zipfile.ZipFile(io.BytesIO(archive)) as source:
        [data_file] = [entry for entry in source.namelist() if entry.startswith('API_') and entry.endswith('.csv')]
        csv_data = list(csv.reader(io.StringIO(source.read(data_file).decode('utf-8-sig'))))
    if csv_data[0][:2] != ['Data Source', 'World Development Indicators'] or csv_data[2][0] != 'Last Updated Date':
        raise ValueError('Unexpected WDI release metadata.')
    released = csv_data[2][1]
    meta, records = json.loads(api)
    if (meta['sourceid'] != '2' or meta['pages'] != 1 or meta['page'] != 1 or meta['total'] != len(records)
            or meta['lastupdated'] != released):
        raise ValueError('Incomplete or mismatched API release.')
    api_values = {}
    for record in records:
        code = record['countryiso3code']
        if code not in countries:
            continue
        year = int(record['date'])
        key = (code, year)
        if record['indicator']['id'] != indicator or key in api_values or not FIRST_YEAR <= year <= through:
            raise ValueError('Unexpected WDI indicator, date or duplicate.')
        api_values[key] = (record['value'], record['obs_status'])
    columns = [(year,csv_data[4].index(str(year))) for year in range(FIRST_YEAR,through+1)]
    values = {}
    for row in csv_data[5:]:
        if not row or row[1] not in countries:
            continue
        code = row[1]
        if row[3] != indicator or code in values:
            raise ValueError('Unexpected CSV contract.')
        series = []
        for year, column in columns:
            csv_value = float(row[column]) if row[column] else None
            api_value, flag = api_values[(code,year)]
            if csv_value != api_value or (csv_value is not None and not math.isfinite(csv_value)):
                raise ValueError(f'Disagreement across official WDI formats: {indicator}/{code}/{year}')
            series.append(None if flag else csv_value)
        values[code] = series
    if set(values) != countries:
        raise ValueError('Country coverage mismatch.')
    return indicator, dict(released=released,bulkUrl=bulk_url,apiUrl=api_url,
                           csvArchiveSha256=hashlib.sha256(archive).hexdigest(),
                           apiSha256=hashlib.sha256(api).hexdigest(),countries=values)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--input-dir-local-today',type=Path,help='Official downloads collected today, for offline verification')
    args=parser.parse_args()
    day=datetime.now(timezone.utc).date()
    countries=set(re.findall(r'"([A-Z]{3})": ',(ROOT/'lib/server/societal-countries.ts').read_text()))
    if len(countries)<200:
        raise ValueError('Country catalog missing.')
    with ThreadPoolExecutor(max_workers=6) as pool:
        indicators=dict(pool.map(lambda indicator: collect(indicator,countries,day.year-1,args.input_dir_local_today),INDICATORS))
    for series in indicators.values():
        age=(day-datetime.strptime(series['released'],'%Y-%m-%d').date()).days
        if not 0<=age<45:
            raise ValueError('Source release is outside the fallback window.')
    snapshot=dict(source='World Development Indicators',sourceId='2',downloaded=day.isoformat(),
                  firstYear=FIRST_YEAR,lastYear=day.year-1,indicators=indicators)
    OUTPUT.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(mode='w',dir=OUTPUT.parent,delete=False) as out:
        json.dump(snapshot,out,separators=(',',':'),allow_nan=False);out.write('\n')
    Path(out.name).chmod(0o644)
    Path(out.name).replace(OUTPUT)


if __name__=='__main__':
    main()
