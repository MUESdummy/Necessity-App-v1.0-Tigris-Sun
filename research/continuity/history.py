"""Reassemble pinned public Git trees without executing a data branch."""
import argparse
import datetime as dt
import gzip
import hashlib
import io
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import re
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[2]
RAW = Path("research/continuity/raw")
REPO = "MUESdummy/Necessity-App-v1.0-Tigris-Sun"
PIN = "3bd52238bc71c07248ca0deae3999d29a979ecfd"
TREES = {
    "field-constraints": "ea324dc8fcdba5797f8bbbca8b205edfd1e05b42",
    "transmission": "0ded750482eb8a8e9b662d38db90827cb47a11b4",
    "release": "8d57670b6d55664fcff3ac3cd439709cc832e133",
}
PUBLIC = {"forecasts.json", "market-status.json", "market-nasdaq.json"}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def fetch(url):
    require(url.startswith("https://"), "TLS required")
    return subprocess.check_output(["curl", "-fsS", "--max-time", "90",
                                    "--retry", "2", "--max-filesize", "32000000",
                                    "--user-agent", "NecessityResearch/1.0", url])


def object_id(kind, data):
    return hashlib.sha1(f"{kind} {len(data)}\0".encode() + data).digest()


def git_tree(files):
    groups, entries = {}, []
    for name, content in files.items():
        head, sep, tail = name.partition("/")
        require(head not in {"", ".", ".."} and "\\" not in head, "unsafe name")
        if sep:
            groups.setdefault(head, {})[tail] = content
        else:
            entries.append((head, b"100644 " + head.encode() + b"\0" + object_id("blob", content.encode())))
    for name, group in groups.items():
        entries.append((name + "/", b"40000 " + name.encode() + b"\0" + git_tree(group)))
    return object_id("tree", b"".join(v for _, v in sorted(entries)))


def snapshot(sha):
    require(re.fullmatch("[a-f0-9]{40}", sha), "bad commit")
    raw = fetch(f"https://codeload.github.com/{REPO}/zip/{sha}")
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        require(z.comment.decode() == sha, "commit mismatch")
        return {p.partition("/")[2]: z.read(p) for p in z.namelist() if not p.endswith("/")}


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    raw = json.dumps(data, ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode()
    with tempfile.NamedTemporaryFile(dir=path.parent) as f:
        f.write(gzip.compress(raw, compresslevel=9, mtime=0))
        f.flush()
        path.hardlink_to(f.name)  # never replace a prior file


def studies(root):
    for name, tree in TREES.items():
        files = json.loads(gzip.decompress((root / RAW / f"{name}.json.gz").read_bytes()))
        require(git_tree(files).hex() == tree, name)
        yield name, files


def backfill(root):
    files = snapshot(PIN)
    for name, tree in TREES.items():
        prefix = f"examples/research/{name}-2026-12-12/"
        selected = {p[len(prefix):]: v.decode() for p, v in files.items() if p.startswith(prefix)}
        require(git_tree(selected).hex() == tree, name)
        dest = root / RAW / f"{name}.json.gz"
        if not dest.exists():
            save(dest, selected)
    print({name: len(files) for name, files in studies(root)})


def receipts(root):
    previous = None
    last = ""
    for path in sorted((root / RAW / "public").glob("*.json.gz")):
        bundle = json.loads(gzip.decompress(path.read_bytes()))
        require(bundle and path.name == bundle[-1]["time"].replace(":", "") + "-" +
                bundle[-1]["commit"][:12] + ".json.gz", "receipt filename")
        for row in bundle:
            require(row["parent"] == previous, "publication chain discontinuity")
            require(re.fullmatch("[a-f0-9]{40}", row["commit"]) and last < row["time"] and
                    dt.datetime.fromisoformat(row["time"]).tzinfo == dt.timezone.utc, "publication ordering")
            last = row["time"]
            require(set(row["files"]) <= PUBLIC and "forecasts.json" in row["files"], "file list")
            require(git_tree(row["files"]).hex() == row["tree"], "publication tree")
            previous = row["commit"]
            yield row


def refresh(root):
    previous = next(reversed(list(receipts(root))), {}).get("commit")
    pending, cursor = [], "weather-data"
    while True:
        data = json.loads(fetch(f"https://api.github.com/repos/{REPO}/commits?sha={cursor}&per_page=100"))
        require(data and isinstance(data, list), "empty branch")
        for item in data:
            if item["sha"] == previous:
                break
            parents = item["parents"]
            require(len(parents) <= 1, "review merge")
            pending.append(dict(commit=item["sha"], time=item["commit"]["committer"]["date"],
                                tree=item["commit"]["tree"]["sha"],
                                parent=parents[0]["sha"] if parents else None))
        else:
            cursor = pending[-1]["parent"]
            if cursor:
                continue
        break
    if not pending:
        print("Public feed already current")
        return
    pending.reverse()
    for item in pending:
        require(item["parent"] == previous, "non-fast-forward or missing publication")
        previous = item["commit"]

    def read(item):
        data = snapshot(item["commit"])
        require(set(data) <= PUBLIC, "unexpected feed path")
        item["files"] = {p: v.decode() for p, v in data.items()}
        require(git_tree(item["files"]).hex() == item["tree"], "feed tree")
        for v in item["files"].values():
            json.loads(v)
        return item

    with ThreadPoolExecutor(max_workers=4) as pool:
        batch = list(pool.map(read, pending))
    name = batch[-1]["time"].replace(":", "") + "-" + previous[:12] + ".json.gz"
    save(root / RAW / "public" / name, batch)
    print(len(list(receipts(root))), "verified Git publications")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["backfill", "refresh", "verify", "extract"])
    parser.add_argument("destination", nargs="?", type=Path)
    args = parser.parse_args()
    if args.action == "backfill":
        backfill(ROOT)
    elif args.action == "refresh":
        refresh(ROOT)
    elif args.action == "extract":
        require(args.destination is not None, "new output directory required")
        args.destination.mkdir()
        for name, files in studies(ROOT):
            for path, text in files.items():
                out = args.destination / f"{name}-2026-12-12" / path
                out.parent.mkdir(exist_ok=True, parents=True)
                with out.open("xb") as f:
                    f.write(text.encode())
    else:
        pubs = list(receipts(ROOT))
        require(pubs, "missing public archive")
        print({name: len(files) for name, files in studies(ROOT)}, len(pubs))
