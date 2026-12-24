"""Supplementary opposite-exchange USD observations. Exclude the live bar."""
from collect import BARS, SYMS, HERE, END, DAY, dt, csv, hashlib, subprocess, json, math, Path, time, sys
from concurrent.futures import ThreadPoolExecutor
UTC=dt.timezone.utc
def iso(t):return dt.datetime.fromtimestamp(t,UTC).strftime('%Y-%m-%dT%H:%M:%SZ')
def run(a):
    sym,orig,folder=a
    venue='Coinbase' if orig=='Kraken' else 'Kraken'
    if venue=='Kraken':
        code={'BTC':'XBT','DOGE':'XDG'}.get(sym,sym)
        urls=[f'https://api.kraken.com/0/public/OHLC?pair={code}USD&interval=1440&since={min(BARS)-DAY}']
    else:
        urls=[f'https://api.exchange.coinbase.com/products/{sym}-USD/candles?granularity=86400&start={iso(i)}&end={iso(j)}'
              for i,j in [(min(BARS),END-180*DAY),(END-180*DAY,END)]]
    logs=[];seen={};conflict=False
    for k,url in enumerate(urls):
        for att in (1,2):
            file=folder/f'{venue}-{sym}-{k}-{att}.json'
            t0=dt.datetime.now(UTC).isoformat(timespec='seconds')
            proc=subprocess.run(['curl','--silent','--show-error','--max-time','30','-o',str(file),'-w','%{http_code}',url],capture_output=True,text=True)
            body=file.read_bytes() if file.is_file() else b''
            status='ok';bars={}
            try:
                if proc.returncode or proc.stdout!='200':raise ValueError('http_failure')
                d=json.loads(body)
                if venue=='Kraken':
                    if d['error']:raise ValueError(str(d['error']))
                    keys=set(d['result'])-{'last'}
                    if len(keys)!=1 or not keys.issubset({code+'USD','X'+code+'ZUSD',code+'ZUSD'}):raise ValueError('pair '+str(keys))
                    rows=d['result'][next(iter(keys))][:-1]
                    rows=[(t,o,c,h,l,v) for t,o,h,l,c,wap,v,n in rows if int(n)>0]
                else:
                    rows=[(t,o,c,h,l,v) for t,l,h,o,c,v in d]
                for t,*values in rows:
                    if t not in BARS:continue
                    o,c,h,l,v=map(float,values)
                    if not (all(math.isfinite(z) and z>0 for z in (o,c,h,l,v)) and l<=min(o,c)<=max(o,c)<=h):continue
                    if t in bars:raise ValueError('duplicate')
                    bars[t]=[o,c,h,l,v]
                if not bars:status='no_valid_bars'
            except (ValueError,TypeError,KeyError,IndexError) as e:
                status=type(e).__name__+' '+str(e)[:65];bars={}
            logs.append(dict(venue=venue,symbol=sym,part=k,attempt=att,request_utc=t0,url=url,http=proc.stdout,exit_code=proc.returncode,
                body_bytes=len(body),sha256=hashlib.sha256(body).hexdigest(),status=status,matched=len(bars)))
            time.sleep(1.2)
            if status=='ok' or proc.stdout in ('400','404'):break
        for t,val in bars.items():
            if t in seen and seen[t]!=val:conflict=True
            seen[t]=val
    if conflict:raise ValueError('conflicting bars '+sym)
    print(sym,venue,status,len(seen),flush=True)
    return logs,[dict(venue=venue,symbol=sym,start_s=t,open=o,close=c,high=h,low=l,volume=v) for t,(o,c,h,l,v) in sorted(seen.items())]

if __name__=='__main__':
    folder=Path(sys.argv[1]);folder.mkdir(exist_ok=False)
    contracts=list(csv.DictReader((HERE/'../../prospective/january/predictions.csv').open()))
    with ThreadPoolExecutor(3) as pool:
        runs=list(pool.map(run,[(r['symbol'],r['venue'],folder) for r in contracts]))
    for j,name in enumerate(['opposite_requests.csv','opposite_observations.csv']):
        a=[r for run in runs for r in run[j]]
        with (folder/name).open('x') as f:
            w=csv.DictWriter(f,a[0].keys(),lineterminator='\n');w.writeheader();w.writerows(a)
