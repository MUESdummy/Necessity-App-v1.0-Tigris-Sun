"""Eight isolated, offline rebuilds, cross-checks and targeted rejection tests."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import contextlib
import datetime
import io
import json
import os
from pathlib import Path
import platform
import shutil
import sqlite3
import subprocess
import sys
import tempfile

import audit100
import replay
from catalog import digest
from history import require

# Recompute each edited file checksum in temporary copies. A rejection must
# come from the specified semantic check, not just a corrupted gzip header.
PROBES = [
    ("UTC", "options", 11, "control removed"),
    ("Asia/Riyadh", "catalog", 14, "source removed"),
    ("America/New_York", "catalog", 24, "series digest changed"),
    ("Pacific/Auckland", "disagreements", 42, "revision sign reversed"),
    ("Asia/Tokyo", "weather", 55, "negative rainfall accepted"),
    ("Europe/Paris", "future", 59, "unobserved CPI outcome populated"),
    ("America/Los_Angeles", "market_history", 68, "eligibility toggled"),
    ("Asia/Kolkata", "diagnostics", 80, "directional hit count changed")
]


def probe(folder, i):
    _, name, expected, _ = PROBES[i]
    data = replay.report(folder,name)
    if i == 0:
        data[0]["proposed_control"] = ""
    elif i == 1:
        data[0]["source"] = ""
    elif i == 2:
        data[0]["sha256"] = "0"*64
    elif i == 3:
        data[0]["delta"] *= -1
    elif i == 4:
        data[0]["ecmwf_precip_mm"] = -1
    elif i == 5:
        data["us_cpi"]["actual"] = 0
    elif i == 6:
        data[0]["eligible"] = not data[0]["eligible"]
    else:
        next(r for r in data if r.get("calls"))["hits"] += 1
    with tempfile.TemporaryDirectory() as tmp:
        copy = Path(tmp)/"probe"
        shutil.copytree(folder,copy)
        path = copy/"manifest.json"
        manifest = json.loads(path.read_bytes())
        filename = name + (".json.gz" if name in replay.LARGE else ".json")
        replay.put(copy,filename,json.dumps(data,allow_nan=False).encode(),manifest)
        path.write_text(json.dumps(manifest))
        try:
            audit100.audit(copy)
        except ValueError as exc:
            require(str(exc).startswith(str(expected)+": "), f"unexpected rejection {exc}")
            return str(exc)
    raise ValueError("probe went undetected")


def worker(folder,i):
    zone, _, _, label = PROBES[i]
    with contextlib.redirect_stdout(io.StringIO()):
        replay.verify(folder)
        titles = audit100.audit(folder)
        rejection = probe(folder,i)
    return dict(cycle=i+1, zone=zone, hash_seed=os.environ["PYTHONHASHSEED"],
                optimized=bool(sys.flags.optimize), reproduced=True, passes=len(titles),
                perturbation=label, rejected_by=rejection, titles=titles)


def review(folder,jobs):
    def run(i):
        flags = ["-O"] if i%2 else []
        env = dict(os.environ,TZ=PROBES[i][0],PYTHONHASHSEED=str(20261224+i))
        output = subprocess.check_output([sys.executable,"-B",*flags,str(Path(__file__).resolve()),
                                         str(folder),"--worker",str(i)],env=env)
        result = json.loads(output)
        print("Cycle",i+1,"complete",result["passes"],"checks and",result["rejected_by"],file=sys.stderr,flush=True)
        return result
    before = digest((folder/"manifest.json").read_bytes())
    with ThreadPoolExecutor(max_workers=jobs) as pool:
        cycles = list(pool.map(run, range(len(PROBES))))
    titles = cycles[0]["titles"]
    require(all(r.pop("titles")==titles for r in cycles) and len(titles)==100 and len(cycles)==8, "audit changed")
    require(digest((folder/"manifest.json").read_bytes())==before, "edition changed")
    return dict(manifest_sha256=before,checked_utc=datetime.datetime.now(datetime.timezone.utc).isoformat(),
                python=platform.python_version(), sqlite=sqlite3.sqlite_version, cycles=cycles,
                checks={f"{i:03}":t for i,t in enumerate(titles,1)},
                scope="Eight repetitions of the same 100 checks. No independent statistical trials or certifications.")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("edition",nargs="?",type=Path,default=replay.EDITION)
    cli.add_argument("--jobs",type=int,default=2,choices=range(1,5))
    cli.add_argument("--worker",type=int,choices=range(8),help=argparse.SUPPRESS)
    cli.add_argument("--save",type=Path)
    args = cli.parse_args()
    if args.worker is not None:
        print(json.dumps(worker(args.edition,args.worker)))
    else:
        summary = json.dumps(review(args.edition,args.jobs),indent=2,ensure_ascii=False)+"\n"
        if args.save:
            with args.save.open("x", encoding="utf8") as out:
                out.write(summary)
        else:
            print(summary,end="")
