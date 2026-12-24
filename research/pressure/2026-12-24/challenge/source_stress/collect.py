"""Retrieve public historical USD spot bars only. Derived historical observations are the offline inputs."""
import csv, datetime as dt, hashlib, json, math, subprocess, sys, time
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor

HERE=Path(__file__).resolve().parent
END=1798070400
DAY=86400
BARS={END-DAY*(1+15*i) for i in range(25)}
SYMS=[r['symbol'] for r in csv.DictReader((HERE/'../../prospective/january/predictions.csv').open())]
def pair(s):
    code={'ALGO':'ALG','BCH':'BCHN'}.get(s,s)
    return code+(':' if len(code)>3 else '')+'USD'

def url(venue,s):
    if venue=='Bitstamp':
        return f'https://www.bitstamp.net/api/v2/ohlc/{s.lower()}usd/?step=86400&limit=365&end={max(BARS)}'
    if venue=='Bitfinex':
        return f'https://api-pub.bitfinex.com/v2/candles/trade:1D:t{pair(s)}/hist?limit=365&end={max(BARS)*1000}'
    raise ValueError(venue)

def rows(venue,s,data):
    if venue=='Bitstamp':
        if data['data']['pair']!=s+'/USD':raise ValueError('wrong_pair')
        for r in data['data']['ohlc']:
            yield (int(r['timestamp']),*[float(r[k]) for k in ('open','close','high','low','volume')])
    else:
        if type(data)!=list:raise ValueError('api_error')
        for row in data:
            t,o,c,h,l,v=row
            if type(t)!=int or t%1000: raise ValueError('bad_time')
            yield (t//1000,*map(float,(o,c,h,l,v)))

def capture(venue,folder):
    logs=[];prices=[]
    for s in SYMS:
        url0=url(venue,s)
        seen={};rejected=0
        for attempt in range(1,3):
            f=folder/f'{venue}-{s}-{attempt}.json'
            stamp=dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds')
            proc=subprocess.run(['curl','--silent','--show-error','--max-time','24','-o',str(f),'-w','%{http_code}',url0],capture_output=True,text=True)
            body=f.read_bytes() if f.is_file() else b''
            status='ok'
            try:
                if proc.returncode or proc.stdout!='200':raise ValueError('http_failure')
                data=json.loads(body)
                seen={};rejected=0
                for t,o,c,h,l,v in rows(venue,s,data):
                    if t not in BARS: continue
                    if t in seen:raise ValueError('duplicate')
                    if not (all(math.isfinite(z) and z>0 for z in [o,c,h,l,v]) and l<=min(o,c)<=max(o,c)<=h):
                        rejected+=1
                        continue
                    seen[t]=[o,c,h,l,v]
                if not seen:status='no_valid_bars'
            except (ValueError,TypeError,KeyError,IndexError) as e:
                status=type(e).__name__+' '+str(e)[:50]; seen={}
            logs.append(dict(venue=venue,symbol=s,attempt=attempt,request_utc=stamp,url=url0,http=proc.stdout,
                             exit_code=proc.returncode,body_bytes=len(body),sha256=hashlib.sha256(body).hexdigest(),
                             status=status,matched=len(seen),rejected=rejected))
            time.sleep(1.12)
            if status=='ok' or proc.stdout in ('400','404'):break
        for t,(o,c,h,l,v) in sorted(seen.items()):
            prices.append(dict(venue=venue,symbol=s,start_s=t,open=o,close=c,high=h,low=l,volume=v))
        print(venue,s,status,len(seen),flush=True)
    return logs,prices

if __name__=='__main__':
    folder=Path(sys.argv[1]);folder.mkdir(exist_ok=False)
    with ThreadPoolExecutor(2) as pool:
        runs=list(pool.map(lambda v:capture(v,folder),['Bitfinex','Bitstamp']))
    for j,name in enumerate(['requests.csv','observations.csv']):
        results=[r for run in runs for r in run[j]]
        with (folder/name).open('x') as f:
            w=csv.DictWriter(f,results[0].keys(),lineterminator='\n')
            w.writeheader();w.writerows(results)
