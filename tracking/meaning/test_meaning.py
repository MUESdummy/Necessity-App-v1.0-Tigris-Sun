"""From this directory run python3 -B -m unittest test_meaning."""
import hashlib
import os
import importlib.util
import subprocess
import tempfile
import unittest
from pathlib import Path
from decimal import Decimal, localcontext

# Load the companion script even if the surrounding project has its own meaning package.
spec = importlib.util.spec_from_file_location("reference", Path(__file__).with_name("meaning.py"))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class Tests(unittest.TestCase):
    def setUp(self):
        self.raw = m.CATALOG.read_bytes()
        self.ref = m.catalog(self.raw)

    def test_replay(self):
        self.assertEqual(len(set(m.replay(self.ref))), 6)

    def test_changed_catalog(self):
        with self.assertRaisesRegex(ValueError, "catalog bytes"):
            m.catalog(self.raw.replace(b"\n", b"\r\n"))

    def test_source_damage(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            p = root / "sample"
            expected = "بلى.\n".encode()
            record = {"sources": {p.name: {"sha256": hashlib.sha256(expected).hexdigest()}}}
            with self.assertRaises(FileNotFoundError):
                m.read_sources(record, root=root)
            p.write_bytes(expected)
            self.assertEqual(m.read_sources(record, root=root)[p.name].encode(), expected)
            p.write_bytes("نعم.\n".encode())
            with self.assertRaisesRegex(ValueError, "changed bytes"):
                m.read_sources(record, root=root)

    def test_git_snapshot_differs_from_checkout(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            def git(*args):
                return subprocess.check_output(["git", "-C", tmp, *args], text=True,
                     env={"PATH": os.environ["PATH"], "HOME": tmp, "GIT_CONFIG_GLOBAL":os.devnull,
                          "GIT_CONFIG_NOSYSTEM":"1"}).strip()
            git("init", "-q")
            p = root / "sample"
            p.write_bytes(b"first")
            git("add", "sample")
            git("-c", "user.name=Test", "-c", "user.email=fixture@example.invalid",
                "-c", "commit.gpgsign=false", "commit", "-qm", "fixture")
            record = {"commit": git("rev-parse", "HEAD"),
                      "sources": {"sample": {"sha256": hashlib.sha256(b"first").hexdigest()}}}
            p.write_bytes(b"second")
            self.assertEqual(m.read_sources(record, git=root), {"sample": "first"})
            with self.assertRaisesRegex(ValueError, "changed bytes"):
                m.read_sources(record, root=root)

    def test_wilson_against_direct_lower_bound(self):
        z = m.F(self.ref["historical_screen"]["z"])
        with localcontext() as ctx:
            ctx.prec = 45
            c = Decimal(self.ref["historical_screen"]["z"])
            for n in range(1, 201):
                for hits in range(n + 1):
                    p = Decimal(hits) / n
                    variance = p*(1-p)/n + c*c/(4*n*n)
                    lower = (p+c*c/(2*n)-c*variance.sqrt())/(1+c*c/n)
                    self.assertEqual(m.eligible(180, 200, hits, n, z), lower > Decimal("0.70"))

    def test_rounding(self):
        self.assertEqual(m.v5(m.F("130.000001"), 100), "below")
        self.assertEqual(m.v5(m.F("129.999999"), 100), "met")
        self.assertFalse(m.joint(100, m.F("112.000001"), 88, 114))

    def test_invalid_prices(self):
        with self.assertRaisesRegex(ValueError, "nonpositive"):
            m.v5(100, 0)

    def test_evidence_change(self):
        self.ref["continuity_edition"]["new_forecast_claims"] = 1
        with self.assertRaisesRegex(ValueError, "forecast status"):
            m.replay(self.ref)


if __name__ == "__main__":
    unittest.main()
