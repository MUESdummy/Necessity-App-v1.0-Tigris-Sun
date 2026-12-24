"""Offline checks for the World Development Indicators archive."""
import copy
import gzip
import hashlib
import json
import tempfile
import unittest
from pathlib import Path

if __package__:
    from . import world
else:
    import world


class WorldArchive(unittest.TestCase):
    def test_release_selection(self):
        old = "https://datacatalogfiles.worldbank.org/ddh-published/0037712/DR0045575/WDI_CSV_2025_04_17.zip"
        new = "https://datacatalogfiles.worldbank.org/ddh-published/0037712/DR0095335/WDI_CSV_2026_12_16.zip"
        self.assertEqual(world.latest(f"{new} {old}"), new)
        with self.assertRaises(ValueError):
            world.latest(new.replace("worldbank.org", "example.com"))

    def test_numeric_contract(self):
        self.assertIsNone(world.number(""))
        self.assertEqual(world.number("0"), 0)
        self.assertEqual(world.number("-12.345"), -12.345)
        for wrong in ("NaN", "Infinity", "not reported", "1e500", "1e-500"):
            with self.assertRaises(ValueError):
                world.number(wrong)

    def test_release_and_coverage(self):
        root = Path(__file__).resolve().parents[2]
        data = list(world.series(root))
        self.assertGreater(len({r["path"][0] for r in data}), 15)
        self.assertGreater(len({r["geo"] for r in data}), 30)
        self.assertGreater(len({r["id"] for r in data}), 1000)
        self.assertEqual(len({(r["id"], r["vintage"]) for r in data}), len(data))
        for row in data:
            self.assertIn(row["geo"], world.GEOS)
            self.assertTrue((root / row["source"]).is_file())
            self.assertEqual(row["cadence"], "annual")
            self.assertGreaterEqual(len(row["path"]), 3)
            self.assertTrue(row["unit"])
            dates = [date for date, _ in row["points"]]
            self.assertEqual(dates, sorted(set(dates)))
            self.assertLess(dates[-1], row["vintage"])
        # Independent transport, same publisher. 2026-12-16 release via
        # https://api.worldbank.org/v2/country/WLD/indicator/SP.POP.TOTL?source=2&date=2025&format=json
        pop = next(r for r in data if r["id"] == "wdi.SP.POP.TOTL.WLD"
                   and r["vintage"] == "2026-12-24")
        self.assertEqual(dict(pop["points"])["2025-12-31"], 8216360214)

    def test_initial_source_panel(self):
        root = Path(__file__).resolve().parents[2]
        vintage = root / world.DIR / "2026-12-24"
        receipt = json.loads((vintage / "manifest.json").read_bytes())
        self.assertEqual(receipt["zipSHA256"],
                         "f7354ba43bff804fcaf52592c6847b843501e6042cfdf7ae23f30dffd33a5ccb")
        self.assertEqual(receipt["years"], list(map(str, range(1960, 2026))))
        self.assertEqual(len(receipt["economies"]), 45)
        self.assertEqual(len(receipt["indicators"]), 172)
        metadata = json.loads(gzip.decompress((vintage / "directory.json.gz").read_bytes()))
        self.assertEqual(len(metadata["inventory"]), 1491)
        catalog = {item["Series Code"] for item in metadata["inventory"]
                   if item["License Type"] == "CC BY-4.0"}
        self.assertTrue(set(receipt["indicators"]).issubset(catalog))
        values = empty = notes = available = saudi = 0
        for filename in vintage.glob("panel-*.json.gz"):
            raw = gzip.decompress(filename.read_bytes())
            self.assertEqual(hashlib.sha256(raw).hexdigest(),
                             receipt["files"][filename.name]["canonicalSHA256"])
            for block in json.loads(raw).values():
                notes += sum(map(len, block["footnotes"].values()))
                for geo, vector in block["values"].items():
                    self.assertEqual(len(vector), 66)
                    valid = sum(item != "" for item in vector)
                    available += int(valid > 0)
                    values += valid
                    empty += len(vector) - valid
                    if geo == "SAU":
                        saudi += valid
        self.assertEqual((values, empty, notes, available, saudi), (278938, 231902, 15647, 7316, 5728))
        self.assertEqual(values + empty, 45 * 172 * 66)

    def test_corrupt_archive_rejected(self):
        root = Path(__file__).resolve().parents[2]
        receipt = next((root / world.DIR).glob("*/manifest.json"))
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp) / receipt.parent.relative_to(root)
            dest.mkdir(parents=True)
            original = json.loads(receipt.read_bytes())
            for change in ("remove file", "change hash", "change vintage", "alter text hash",
                           "alter retrieval", "change missingness"):
                bad = copy.deepcopy(original)
                if change == "change vintage":
                    bad["retrieved"] = "1980-01-01"
                for name in bad["files"]:
                    path = dest / name
                    if not path.exists():
                        path.symlink_to(receipt.parent / name)
                first = next(iter(bad["files"]))
                if change == "remove file":
                    (dest / first).unlink()
                if change == "change hash":
                    bad["files"][first]["sha256"] = "f" * 64
                if change == "alter text hash":
                    bad["files"][first]["canonicalSHA256"] = "f" * 64
                if change == "alter retrieval":
                    bad["retrievedUTC"] = "2002-01-01T00:00:00+00:00"
                if change == "change missingness":
                    bad["missing"] += 1
                (dest / "manifest.json").write_text(json.dumps(bad))
                with self.assertRaises((ValueError, FileNotFoundError), msg=change):
                    list(world.series(Path(tmp)))


if __name__ == "__main__":
    unittest.main()
