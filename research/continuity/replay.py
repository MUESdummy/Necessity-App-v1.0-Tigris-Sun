"""Build, verify, query and resume the public research archive offline by default."""
import argparse
import csv
from datetime import datetime, timezone
import gzip
import io
import json
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import tempfile

import catalog
from catalog import BASE, CADENCES, digest, normalized
from history import ROOT, require

EDITION = ROOT / BASE / "editions/2026-12-24"
LARGE = {"catalog", "diagnostics", "paths", "weather", "quotes", "publications", "overlap",
         "disagreements", "prior_decisions"}
SPLIT = 50000


def put(folder, name, raw, files):
    actual = gzip.compress(raw, compresslevel=6, mtime=0) if name.endswith(".gz") else raw
    (folder / name).write_bytes(actual)
    files[name] = {"sha256": digest(actual), "content": digest(raw), "bytes": len(actual)}


def make(root, destination):
    records, reports = catalog.assemble(root)
    files = {}
    for name, obj in sorted(reports.items()):
        big = name in LARGE
        content = normalized(obj) if big else json.dumps(
            obj, indent=2, sort_keys=True, ensure_ascii=False, allow_nan=False)
        put(destination, name + (".json.gz" if big else ".json"), (content+"\n").encode(), files)
    for clock in CADENCES:
        count = part = 0
        for row in records:
            if row["cadence"] != clock:
                continue
            for d, v in row["points"]:
                if count % SPLIT == 0:
                    if count:
                        put(destination, f"{clock}-{part:03d}.csv.gz", stream.getvalue().encode(), files)
                    part += 1
                    stream = io.StringIO()
                    writer = csv.writer(stream, lineterminator="\n")
                    writer.writerow(["id","vintage","period","value"])
                writer.writerow([row["id"], row["vintage"], d, v])
                count += 1
        require(count == reports["summary"]["counts"][clock] > 0, "empty cadence")
        put(destination, f"{clock}-{part:03d}.csv.gz", stream.getvalue().encode(), files)
    require(catalog.inputs(root) == reports["source_files"], "inputs changed during replay")
    (destination / "manifest.json").write_text(json.dumps(files, indent=2, sort_keys=True)+"\n")
    return reports["summary"]


def build(destination):
    require(not destination.exists(), "use a new edition path")
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=destination.parent) as tmp:
        stage = Path(tmp) / "edition"
        stage.mkdir()
        info = make(ROOT, stage)
        check_files(stage)
        stage.rename(destination)
    print(normalized(info))


def read(file):
    raw = file.read_bytes()
    return gzip.decompress(raw) if file.suffix == ".gz" else raw


def report(folder, name):
    return json.loads(read(folder / (name + (".json.gz" if name in LARGE else ".json"))))


def rows(folder, clock):
    for f in sorted(folder.glob(f"{clock}-*.csv.gz")):
        with gzip.open(f, "rt", encoding="utf8", newline="") as stream:
            reader = csv.reader(stream, strict=True)
            require(next(reader) == ["id","vintage","period","value"], "CSV header")
            for s, vintage, d, v in reader:
                yield s, vintage, d, json.loads(v)


def check_files(folder):
    manifest = json.loads((folder / "manifest.json").read_bytes())
    require({f.name for f in folder.iterdir()} == {*manifest, "manifest.json"}, "edition roster")
    for name, meta in manifest.items():
        f = folder / name
        require(f.is_file() and not f.is_symlink() and f.stat().st_size == meta["bytes"] and
                digest(f.read_bytes()) == meta["sha256"] and digest(read(f)) == meta["content"], name)
    return {k:v["content"] for k,v in manifest.items()}


def pin_sources(folder, destination):
    for name, sha in report(folder, "source_files").items():
        path = ROOT / name
        require(path.resolve().is_relative_to(ROOT) and not Path(name).is_absolute()
                and ".." not in Path(name).parts and not path.is_symlink()
                and digest(path.read_bytes()) == sha, "changed source " + name)
        dest = destination / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, dest)


def verify(folder):
    expected = check_files(folder)
    with tempfile.TemporaryDirectory() as tmp:
        src, out = Path(tmp) / "pinned", Path(tmp) / "rebuilt"
        out.mkdir()
        pin_sources(folder, src)
        summary = make(src, out)
        rebuilt = check_files(out)
        require(rebuilt == expected, "replay differs: " + str([k for k in set(rebuilt)|set(expected)
                                                   if rebuilt.get(k) != expected.get(k)]))
    print(len(expected), "files reproduced,", summary["rows"], "dated rows")


def database(folder, output):
    check_files(folder)
    require(not output.exists(), "database exists")
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        dest = Path(tmp) / "data.sqlite"
        db = sqlite3.connect(dest)
        try:
            db.executescript("""
            PRAGMA foreign_keys=ON;
            CREATE TABLE series(id TEXT,vintage TEXT,field TEXT,path TEXT,geo TEXT,unit TEXT,
                cadence TEXT,source TEXT,note TEXT,PRIMARY KEY(id,vintage)) WITHOUT ROWID;
            CREATE TABLE observations(id TEXT,vintage TEXT,period TEXT,value REAL NOT NULL,
                PRIMARY KEY(id,vintage,period),FOREIGN KEY(id,vintage) REFERENCES series) WITHOUT ROWID;
            CREATE INDEX field_geo ON series(field,geo);
            CREATE VIEW latest AS SELECT * FROM observations AS o WHERE o.vintage=(
                SELECT MAX(vintage) FROM series WHERE id=o.id);
            CREATE TABLE evidence(kind TEXT, seq INTEGER, payload TEXT CHECK(json_valid(payload)),
                PRIMARY KEY(kind,seq)) WITHOUT ROWID;
            """)
            db.executemany("INSERT INTO series VALUES (?,?,?,?,?,?,?,?,?)",
                           ((s["id"],s["vintage"],s["path"][0],normalized(s["path"]),s["geo"],
                             s["unit"],s["cadence"],s["source"],s["note"]) for s in report(folder,"catalog")))
            for clock in CADENCES:
                db.executemany("INSERT INTO observations VALUES (?,?,?,?)", rows(folder, clock))
            for path in sorted(folder.glob("*.json*")):
                name = path.name.split(".")[0]
                data = json.loads(read(path))
                batch = data if isinstance(data, list) else [data]
                db.executemany("INSERT INTO evidence VALUES (?,?,?)",
                               ((name,i,normalized(obj)) for i,obj in enumerate(batch)))
            db.commit()
            require(db.execute("PRAGMA integrity_check").fetchall() == [("ok",)] and
                    not db.execute("PRAGMA foreign_key_check").fetchall(), "SQLite integrity")
            require(db.execute("SELECT count(*) FROM observations").fetchone()[0] ==
                    report(folder,"summary")["rows"], "lost rows")
        finally:
            db.close()
        output.hardlink_to(dest)
    print("Built", output)


def receipts(folder):
    return {str(p.relative_to(folder)):digest(p.read_bytes()) for p in sorted(folder.glob("**/*"))
            if p.is_file() and not any(x.startswith(".") for x in p.relative_to(folder).parts)}


def collect():
    # Isolate network access from replay. Keep successful sources on partial failure.
    from fcntl import flock, LOCK_EX, LOCK_NB
    work = ROOT / "outputs/continuity"
    work.mkdir(parents=True, exist_ok=True)
    with (work/"refresh.lock").open("a") as lock:
        flock(lock.fileno(), LOCK_EX | LOCK_NB)
        today = datetime.now(timezone.utc).date()
        # A successful refresh must never conceal loss of earlier material.
        if EDITION.exists():
            check_files(EDITION)
            for name, sha in report(EDITION, "source_files").items():
                if name.startswith(str(BASE / "raw") + "/"):
                    require(digest((ROOT / name).read_bytes()) == sha, "missing or revised original " + name)
        state = work / "checkpoints.json"
        stamps = json.loads(state.read_bytes()) if state.exists() else {}
        failed = []
        for module, days in [("history",1),("events",1),("observed",1),("world",28)]:
            last = stamps.get(module)
            folder = ROOT / BASE / "raw" / {"history":"public","events":"events",
                                             "observed":"daily","world":"wdi"}[module]
            if last:
                actual = receipts(folder)
                require(last["files"] and last["files"].items() <= actual.items(),
                        "restore missing or changed receipts for " + module)
                elapsed = (today - today.fromisoformat(last["day"])).days
                require(elapsed >= 0, "clock regression")
                if elapsed < days and last["files"] == actual:
                    continue
            try:
                extra = ["--full"] if module=="events" and (
                    not last or last["day"][:7]!=today.isoformat()[:7]) else []
                subprocess.run([sys.executable, "-B", str(ROOT/BASE/(module+".py")), "refresh", *extra],
                               timeout=1200, check=True)
            except (subprocess.SubprocessError, OSError):
                failed.append(module)
                continue
            stamps[module] = dict(day=today.isoformat(), files=receipts(folder))
            require(stamps[module]["files"], "no receipts for " + module)
            temp = work / "checkpoints.tmp"
            temp.write_text(normalized(stamps))
            temp.replace(state)
        require(not failed, "collection incomplete: " + ", ".join(failed))
        target = work / today.isoformat()
        if target.exists():
            require(report(target, "source_files") == catalog.inputs(ROOT),
                    "sources changed since today's candidate, build to a new path")
            verify(target)
        else:
            build(target)
        print("Local candidate only. Review coverage, timestamps and differences before adoption.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    subs = parser.add_subparsers(dest="action", required=True)
    subs.add_parser("collect")
    subs.add_parser("build").add_argument("destination", type=Path)
    subs.add_parser("verify").add_argument("--edition", type=Path, default=EDITION)
    sql = subs.add_parser("database")
    sql.add_argument("destination", type=Path)
    sql.add_argument("--edition", type=Path, default=EDITION)
    args = parser.parse_args()
    if args.action == "build":
        build(args.destination)
    elif args.action == "verify":
        verify(args.edition)
    elif args.action == "database":
        database(args.edition, args.destination)
    else:
        collect()
