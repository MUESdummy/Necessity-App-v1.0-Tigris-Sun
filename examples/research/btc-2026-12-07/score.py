"""Score a frozen BTC-USD forecast on its specified Coinbase daily candle."""
import argparse
import hashlib
import json
import math
import pathlib
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timezone, timedelta
from fractions import Fraction

def score(receipt, rows, now):
    target = datetime.fromisoformat(receipt['target_utc'].replace('Z', '+00:00'))
    if now < target:
        return {'status': 'pending', 'target_utc': receipt['target_utc']}
    start = int((target - timedelta(days=1)).timestamp())
    matches = [r for r in rows if isinstance(r,list) and len(r)==6 and r[0]==start]
    if len(matches)!=1:
        raise ValueError('The target candle is missing or duplicated.')
    _,low,high,opening,actual,volume=matches[0]
    if not all(type(x) in (int,float) and math.isfinite(x) for x in matches[0]) or not (0 < low <= min(opening,actual) <= max(opening,actual) <= high and volume>=0):
        raise ValueError('Invalid target candle.')
    scores={}
    for name,p in receipt['forecasts'].items():
        estimate,lo,hi=p['estimate'],p['lower'],p['upper']
        err=abs(estimate-actual)/actual
        scores[name]={'absolute_percentage_error':100*err,'interval_hit':lo<=actual<=hi,
                      'joint_hit':lo<=actual<=hi and 100*abs(Fraction(str(actual))-Fraction(str(estimate)))<=12*Fraction(str(actual)),
                      'interval_score_over_reference':(hi-lo+10*max(lo-actual,actual-hi,0))/receipt['reference_price']}
    return {'status':'observed','target_utc':receipt['target_utc'],'actual':actual,'scores':scores}

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('receipt',nargs='?',default=str(pathlib.Path(__file__).with_name('forward-receipt.json')))
    args=parser.parse_args(); r=json.loads(pathlib.Path(args.receipt).read_text())
    now=datetime.now(timezone.utc); target=datetime.fromisoformat(r['target_utc'].replace('Z','+00:00'))
    rows=[]; raw=None
    if now>=target:
        iso=lambda d:d.strftime('%Y-%m-%dT%H:%M:%SZ')
        query=urllib.parse.urlencode({'start':iso(target-timedelta(days=1)),'end':iso(target),'granularity':86400})
        url='https://api.exchange.coinbase.com/products/BTC-USD/candles?'+query
        req=urllib.request.Request(url,headers={'User-Agent':'Necessity forecast verification'})
        with urllib.request.urlopen(req,timeout=20) as resp: raw=resp.read(65537)
        if len(raw)>65536:sys.exit('Unexpected response size.')
        rows=json.loads(raw)
    result=score(r,rows,now)
    if raw is not None:result.update(source=url,source_sha256=hashlib.sha256(raw).hexdigest(),checked_at=now.isoformat())
    print(json.dumps(result,indent=2))
