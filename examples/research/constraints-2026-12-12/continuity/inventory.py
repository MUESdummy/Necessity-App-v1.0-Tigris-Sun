"""Offline validation of 27 options from pinned public records. No live calls or new forecasts.

Run python3 -B inventory.py with the five named source JSONs in inputs/.
Place options.csv and public-issuance-2026-12-12.json in inputs/ or supply the
first research kit at ../review/ with the five frozen inputs already fetched.
Requires Python 3.12 and an IANA time-zone database.
"""
import base64
import csv
import gzip
import hashlib
import io
import json
import math
import re
from collections import Counter
from datetime import date, datetime, timedelta
from pathlib import Path
from urllib.parse import urlencode, parse_qs, urlparse
from zoneinfo import ZoneInfo

HERE = Path(__file__).resolve().parent
PIN = "3466678a0852e07ec069a3d4e72010b3c10d86fe"
REPO = "https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/blob/" + PIN + "/"
REF = datetime.fromisoformat("2026-12-12T00:00:00Z")
D = timedelta(days=1)
PINS = {
    "weather": ("lib/server/weather-publication.json", "d42be249dd0d8a1446796f893cbc13662c512498cf929a0a5897923519488218"),
    "lunar": ("lib/core/lunar-calendar-2026-2030.json", "7d0c56eb51ca74f82329da793a6762149c895b4654761e44693f83c5ec14641d"),
    "indicators": ("lib/server/global-stress-publication.json", "ddf16b9c81063d45836dc85cb153ad7331a249a9835815f01a688d719e9f7a81"),
    "events": ("public/validation/event-accuracy.json", "5f86277450ee4ade66b2db233f206f8986263e96d66e2229995cc233ea635036"),
    "comparisons": ("public/validation/domain-comparisons.json", "46888bd4c00754edd09e272a8c099273f85df4c32e805560851a8fc805189b02"),
    "public": ("public/validation/public-issuance-2026-12-12.json", "4e96166d1f5ebf45143be2c47376e2e6556aa7522af4e0e578a4a2ccdd26c66e"),
    "options": ("options.csv", "2ff2c27a46d068093ebed75837c83d7e64ee4427cb73ec7ad725ce1dc4770218"),
}
# Pinned lib/core/weather.ts presets, preserving the requested grid locations.
CITIES = {
    "riyadh": (24.7136,46.6753,"Asia/Riyadh"), "delhi": (28.61,77.21,"Asia/Kolkata"),
    "tokyo": (35.68,139.69,"Asia/Tokyo"), "athens": (37.98,23.73,"Europe/Athens"),
    "lagos": (6.52,3.38,"Africa/Lagos"), "cairo": (30.04,31.24,"Africa/Cairo"),
    "chicago": (41.88,-87.63,"America/Chicago"), "mexico": (19.43,-99.13,"America/Mexico_City"),
    "sydney": (-33.87,151.21,"Australia/Sydney"), "cape": (-33.92,18.42,"Africa/Johannesburg"),
    "sao": (-23.55,-46.63,"America/Sao_Paulo"), "buenos": (-34.60,-58.38,"America/Argentina/Buenos_Aires"),
}
MODELS = ("ecmwf_ifs025", "gfs_global")


def require(ok, context):
    if not ok:
        raise ValueError(context)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def encoded(x):
    return json.dumps(x, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()


def read(kind):
    rel, expected = PINS[kind]
    paths = [HERE/"inputs"/Path(rel).name, HERE/rel, HERE.parent/"review"/rel, HERE.parent/rel]
    path = next((p for p in paths if p.is_file()), None)
    require(path is not None, "Missing " + rel)
    raw = path.read_bytes()
    require(sha(raw) == expected, "Changed " + rel)
    if kind == "options":
        return list(csv.DictReader(io.StringIO(raw.decode("utf-8"))))
    return json.loads(raw)


def longest(seq):
    best = length = 0
    for yes in seq:
        length = length + 1 if yes else 0
        best = max(best, length)
    return best


def seasonal_index(day):
    return (day.replace(year=2000) - date(2000, 1, 1)).days


def city(name, rec):
    lat, lon, tz = CITIES[name]
    stamp = datetime.fromisoformat(rec["forecastCheckedAt"])
    climate = rec["climate"]
    require(datetime.fromisoformat(climate["checkedAt"]) <= stamp < REF, name + " chronology")
    first = stamp.astimezone(ZoneInfo(tz)).date() + D
    dates = [first + D*i for i in range(9)]
    for archive, url in ((True, climate["url"]), (False, rec["forecastUrl"])):
        base = "https://archive-api.open-meteo.com/v1/archive?" if archive else "https://api.open-meteo.com/v1/forecast?"
        params = dict(latitude=lat, longitude=lon, timezone=tz,
                      daily="temperature_2m_max" if archive else "temperature_2m_max,precipitation_sum",
                      temperature_unit="celsius", cell_selection="land", start_date="1991-01-01" if archive else str(first),
                      end_date="2020-12-31" if archive else str(dates[-1]), models="era5_land" if archive else ",".join(MODELS))
        require(url == base + urlencode(params), name + " source query")
    table = climate["days"]
    require(len(table) == 366 and all(len(pair)==2 and -95<=pair[0]<=pair[1]<=65 for pair in table), name+" P50/P90")
    require(sha(encoded(table)) == climate["thresholdSha256"] and re.fullmatch("[0-9a-f]{64}",climate["rawSha256"]), name+" climate digest")
    require(sha(rec["forecastRaw"].encode()) == rec["forecastSha256"],name+" raw digest")
    receipt = [rec[k] for k in ("forecastUrl","forecastCheckedAt","forecastSha256")]
    require(sha(encoded(receipt)) == rec["forecastReceiptSha256"], name+" receipt hash")
    raw = json.loads(rec["forecastRaw"])
    daily, units = raw["daily"], raw["daily_units"]
    require(abs(raw["latitude"]-lat)<=0.65 and abs(raw["longitude"]-lon)<=0.65 and raw["timezone"]==tz, name+" grid")
    require(units["time"]=="iso8601" and daily["time"]==list(map(str,dates)), name+" date range")
    require(all(datetime.combine(d,datetime.min.time(),ZoneInfo(tz)).utcoffset().total_seconds()==raw["utc_offset_seconds"] for d in dates), name+" offset")
    invalidRain=[]
    for m in MODELS:
        for k,unit in [("temperature_2m_max_"+m,"°C"),("precipitation_sum_"+m,"mm")]:
            require(units[k]==unit and len(daily[k])==9, name+" units and series")
            for i,v in enumerate(daily[k]):
                require(type(v) in (int,float) and math.isfinite(v), name+" nonfinite")
                if unit=="°C":
                    require(-95<=v<=65, name+" temperature bounds")
                elif v<0:
                    invalidRain.append(dict(model=m,localDate=str(dates[i]),rawMm=v,insideSelectedWeek=i<7))
    # Only the seven dates immediately following the local retrieval day are scored for forecast agreement.
    detail=[]
    for i,d in enumerate(dates[:7]):
        median,cut=table[seasonal_index(d)]
        a,b=(daily["temperature_2m_max_"+m][i] for m in MODELS)
        detail.append(dict(localDate=str(d),P50=median,P90=cut,IFS=a,GFS=b,ifsAbove=a>cut,gfsAbove=b>cut,both=min(a,b)>cut))
    shared=longest(r["both"] for r in detail)
    starts=[r["localDate"] for i,r in enumerate(detail[:5]) if all(z["both"] for z in detail[i:i+3])]
    require((shared>=3)==bool(starts), name+" shared run mismatch")
    currentStart = REF.astimezone(ZoneInfo(tz)).date()+D
    return dict(receipt=dict(zip(("url","retrieved","sha256"),receipt)), receiptSha256=rec["forecastReceiptSha256"],
                climate={k:v for k,v in climate.items() if k!="days"},grid={k:v for k,v in raw.items() if k not in ("daily","daily_units")},
                units=units,days=detail,verifiedThrough=str(dates[-1]),usedThrough=str(dates[6]),
                sourceExpiredAtReference=REF-stamp>timedelta(hours=48), coversReferenceWeek=first<=currentStart<=dates[-1]-6*D,
                invalidPrecipitation=invalidRain,
                rainMm=None if any(r["insideSelectedWeek"] for r in invalidRain) else
                    {m:round(math.fsum(daily["precipitation_sum_"+m][:7]),4) for m in MODELS},
                ifsLongest=longest(r["ifsAbove"] for r in detail),gfsLongest=longest(r["gfsAbove"] for r in detail),
                disagreements=sum(r["ifsAbove"]!=r["gfsAbove"] for r in detail),sharedLongest=shared,
                sharedThreeDayStarts=starts, sharedSpell=bool(starts))


def weather(data):
    require(CITIES.keys()==data.keys(), "preset roster")
    require(tuple(seasonal_index(date.fromisoformat(d)) for d in ("2024-02-29","2026-03-01","2026-12-31"))==(59,60,365),"leap indexing")
    cityRows = {name:city(name,rec) for name,rec in data.items()}
    return dict(sources=[REPO+f for f in ("lib/core/weather.ts","lib/server/weather-data.ts","docs/WEATHER_DATA.md")],
        presets=len(cityRows),verifiedClimatologyPairs=366*len(cityRows),archivedDaysPerPreset=9,analyzedDaysPerPreset=7,
        models=MODELS,strictP90=True,minimumSharedRun=3,ageLimitHours=48,
        expiredCopies=sum(r["sourceExpiredAtReference"] for r in cityRows.values()),
        withheldPrecipitation=[k for k,v in cityRows.items() if v["rainMm"] is None],
        sharedSpellPresets=[k for k,v in cityRows.items() if v["sharedSpell"]],cities=cityRows,
        gaps=["1991–2020 ERA5-Land derived median and P90 checked against stored table digests. The raw 30-year climate series is absent. The 15-day seasonal window sample sizes and quantiles cannot be independently reconstructed.",
              "The December 12 public capture gives mode and duration only. These older archived forecast receipts cannot recreate that capture. Expired archives say nothing about current provider availability.",
              "An invalid bundled rainfall value suppresses both weekly rainfall totals under the server rule. The independent temperature comparison remains valid.",
              "Custom coordinates have no bundled receipt. Measured outcomes and an independent station record are absent. Model agreement cannot supply accuracy or probability."])


def moon(data):
    names = ("Full moon","Last quarter","New moon","First quarter")
    require(data["firstPhase"]==names[0] and data["timeScale"]=="Universal Time (UT)", "UT origin")
    times = [datetime.fromisoformat(s) for s in data["times"]]
    require(len(times)==248 and all(2026<=t.year<=2030 and t.strftime("%Y-%m-%dT%H:%MZ")==s for t,s in zip(times,data["times"])), "UT precision")
    minutes = [int((b-a).total_seconds()/60) for a,b in zip(times,times[1:])]
    require(min(minutes)>0 and sorted(set(t.year for t in times))==list(range(2026,2031)),"phase ordering")
    rows=[dict(UT=s,phase=names[i%4]) for i,s in enumerate(data["times"])]
    return dict(source=data["source"],credit=data["credit"],scale=data["timeScale"],entries=len(rows),
                phaseCounts=Counter(r["phase"] for r in rows),minuteRange=[min(minutes),max(minutes)],records=rows,
                gaps=["Lookup only. Phases follow the recorded starting phase and sequence. The Z suffix stores tabulated UT minutes. Sub-minute timing and independent ephemeris agreement are unverified."])


def comparison(row, n, candidate, control):
    c=row["thresholdComparison"]
    require(c["cases"]==n==c["wins"]+c["ties"]+c["losses"] and 0<=row["hits"]<=n, "summary counts")
    require(math.isclose(c["meanGain"],control-candidate,abs_tol=1e-10), "gain arithmetic")
    require(c["omitBlockMin"]<=c["meanGain"]<=c["omitBlockMax"],"block checks")


def weekly(data, public):
    require(data["checked"]=="2026-12-02" and len(data["options"])==6,"event snapshot")
    sourceChecks={}
    for key,r in data["options"].items():
        snapshot=public["events",key]
        n=r["weeks"]
        comparison(r,n,r["thresholdError"],r["ungatedError"])
        require((date.fromisoformat(r["lastScored"])-date.fromisoformat(r["firstScored"])).days+1==n*7,"weekly span")
        require(n==snapshot["cases"]==208 and 0<=snapshot["hits"]<=n and r['lastScored']<snapshot['observedEnd']<str(REF.date()),"event update dates")
        expected=date.fromisoformat(r["start"])
        for url in r["sourceUrls"]:
            query=parse_qs(urlparse(url).query)
            if key.endswith("proposals"):
                start,stop=(query["conditions[publication_date]["+s+"]"][0] for s in ("gte","lte"))
                require(query["conditions[type][]"]==["PRORULE"], "proposals only")
            else:
                start,stop=(query[s+"time"][0][:10] for s in ("start","end"))
                require(query["minmagnitude"]==["5.5" if key.endswith("55") else "5.0"],"event magnitude")
            require(str(expected)==start<=stop,"event request dates")
            expected=date.fromisoformat(stop)+D
        require(expected==date.fromisoformat(r["end"])+D,"event range")
        sourceChecks[key]=dict(requestWindows=len(r["sourceUrls"]),evidenceUnit="proposal document" if key.endswith("proposals") else "regional earthquake count")
    return dict(earlierSummary=data,sourceChecks=sourceChecks,
                lowerThresholdErrorThanUngated=sum(r["thresholdError"]<r["ungatedError"] for r in data["options"].values()),
                lowerIssuedMaeThanBaselineDec12=[key for key in data["options"] if public["events",key]["mae"]<public["events",key]["baselineMae"]],
                gaps=["Only summary arithmetic and query coverage checked. Per-origin errors, underlying event observations and actual responses to paginated queries are unavailable.",
                      "December 2 and 12 are overlapping rolling vintages. Do not concatenate their counts. An earlier threshold candidate differs from the selected estimate."])


def policy(data, public):
    first=public["question","global"]["indicators"]
    require(first==public["question","stress"]["indicators"] and len(first)==3,"duplicate indicators")
    signals={}
    for entry in first:
        k=entry["id"]
        record=data["series"][k]
        raw=gzip.decompress(base64.b64decode(record["data"],validate=True))
        require(sha(raw)==record["sha256"] and len(raw)==record["bytes"],"global series integrity")
        rows=list(csv.DictReader(io.StringIO(raw.decode())))
        dates=[date.fromisoformat(x["observation_date"]) for x in rows]
        require(all(b>a for a,b in zip(dates,dates[1:])) and all(math.isfinite(float(r[k])) for r in rows if r[k]),"indicator dates or values")
        last=max(d for d,r in zip(dates,rows) if r[k])
        require(last<=datetime.fromisoformat(data["retrievedAt"]).date()<date.fromisoformat(entry["observedDate"])<=REF.date(),"vintage order")
        signals[k]=dict(rows=len(rows),missing=sum(not r[k] for r in rows),last=str(last),sha256=record["sha256"],bytes=record["bytes"])
    rulings={}
    for key in ("opec","ukraine","iran","us"):
        r=public["question",key]
        start,end=map(datetime.fromisoformat,(r["issuedAt"],r["cutoff"]))
        require(start<=REF<end and not r["expired"],"policy cutoff")
        rulings[key]=dict(notices=r["notices"],durationMinutes=int((end-start).total_seconds()/60),cutoffUTC=r["cutoff"])
    return dict(indicatorArchive=data["retrievedAt"],indicatorMetadata=signals,fixedQuestions=rulings,
                gaps=["Global and stress share three indicator records. There is no unique resolved question-level outcome for either summary.",
                      "The three bundled indicator histories end before their newer public readings. They cannot reproduce the newer estimates.",
                      "Policy snapshot contains citation counts and notice availability, no resolved outcomes. Its elapsed windows are not exactly 15 days."])


def inventory():
    data={k:read(k) for k in PINS}
    catalog={(r["field"],r["target"]):r for r in data["options"]}
    selected={"weather","events","sky","question"}
    rows=[r for r in data["public"]["rows"] if r["kind"] in selected]
    public={(r["kind"],r["target"]):r for r in rows}
    require(data["public"]["date"]==str(REF.date()) and len(catalog)==len(data["options"])==235,"catalog")
    require(len(rows)==len(public)==27 and set(public)=={k for k in catalog if k[0] in selected},"field roster")
    for key,r in public.items():
        stated=catalog[key]
        require(int(stated["public_http"])==r["status"]==200 and int(stated["initial_http"])==r.get("initialStatus",200),"public status")
        if key[0]=="weather":
            require(r["days"]==7 and r["mode"]=="two-model-threshold","weather status")
        if key[0]=="events":
            require(float(stated["public_model_error"])==r['mae'] and float(stated["public_control_error"])==r['baselineMae'],"event catalog")
    dc=data["comparisons"]
    solar=dc["solar"]
    comparison(solar,solar["tests"],solar["thresholdMae"],solar["radioOnlyMae"])
    require(solar["latest"]==public["sky","sunspots"]["latest"] and solar["tests"]==240, "solar summary")
    require(dc["events"]["checked"]==data["events"]["checked"] and dc["events"]["model"]==data["events"]["model"],"event references")
    return dict(studyDateUTC=REF.isoformat(),scope="Archived integrity and summary arithmetic only. No prospective scores.",revision=PIN,
        files={name:dict(path=path,sha256=h,source=REPO+path if name!="options" else "Original local research kit") for name,(path,h) in PINS.items()},
        optionCount=len(rows),capture=rows,weather=weather(data["weather"]),lunar=moon(data["lunar"]),
        weekly=weekly(data["events"],public),policy=policy(data["indicators"],public),
        solar=dict(checked=dc["checked"],summary=solar,
                   gaps=["December 2 summary only. The threshold beats radio-only MAE, but selected and threshold MAE both exceed unchanged. The December 12 retry reports the latest month, without paired errors or raw series."]))


if __name__=="__main__":
    print(json.dumps(inventory(),ensure_ascii=False,indent=2,allow_nan=False))
