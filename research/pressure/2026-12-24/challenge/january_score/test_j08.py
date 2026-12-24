"""Offline fixtures only. No network and no changes to registered files."""
import unittest
import j08 as j


class Tests(unittest.TestCase):
    def setUp(self):
        self.rows = j.forecasts()
        self.y = {s:10 for s in self.rows}
        self.s = next(iter(self.rows))
        self.results, self.history = [], []
        for s,r in self.rows.items():
            for name in list(r)[8:]:
                r[name] = "10" if name==j.A else "11"
            self.results.append(dict(id=r["receipt"],instrument=s,maturesAt=j.TARGET,
                                     status="observed",closes=[10]))
            self.history.append(dict(id=r["receipt"],requestedAt=j.TARGET,retrievedAt=j.TARGET+1,
                                     sourceSha256="0"*64,close=10))

    def run_score(self):
        return j.adjudicate(self.rows,self.results,self.history,j.TARGET+1)

    def test_balanced(self):
        a = self.run_score()
        self.assertFalse(a["releaseAllowed"] or a["robustLead"])
        self.assertTrue(a["complete"])
        e = a["descriptive"]
        self.assertTrue(e["pointCriteriaMet"])
        self.assertEqual(len(e["strictChecks"]),28)
        self.assertEqual(len(e["groups"]["all"]["mape"]),23)
        self.assertEqual(e["groups"]["all"]["candidateMinusPP"][j.BASE],-10)
        self.assertEqual(len(e["exclusionsPP"]),171+120+6)
        self.assertEqual(e["shockPP"]["adverse5"]["all"],0)

    def test_tie_precludes_lead(self):
        for r in self.rows.values():
            r["ent"] = "10"
        e = self.run_score()["descriptive"]
        self.assertFalse(e["pointCriteriaMet"])
        self.assertEqual(e["groups"]["all"]["ties"]["ent"],18)

    def test_advantage_depends_on_single_symbol(self):
        for s,r in self.rows.items():
            r[j.BASE] = "10"
        self.rows[self.s][j.BASE] = "11"
        e = self.run_score()["descriptive"]
        self.assertTrue(e["strictChecks"][j.BASE])
        self.assertFalse(e["strictChecks"]["all minus "+self.s])
        self.assertFalse(e["pointCriteriaMet"])

    def test_unresolved(self):
        for status in ["pending","unavailable","revised","withdrawn","repeated"]:
            self.results[0]["status"] = status
            self.assertNotIn("descriptive",self.run_score())

    def test_identity_and_revision(self):
        self.results[0]["id"] = "wrong"
        with self.assertRaises(ValueError):
            self.run_score()
        self.results[0]["id"] = self.history[0]["id"]
        self.history.append(dict(self.history[0],close=11))
        with self.assertRaises(ValueError):
            self.run_score()

    def test_partial_and_invalid(self):
        for bad in [0,-1,"NaN","Infinity"]:
            with self.assertRaises(ValueError):
                j.evaluate(self.rows,dict(self.y, BTC=bad))
        self.y.pop("BTC")
        with self.assertRaises(ValueError):
            j.evaluate(self.rows,self.y)

    def test_diagnostics_never_replace(self):
        e = j.evaluate(self.rows,self.y,{"mask":{s:12 for s in self.y}},{"Bitstamp":{"BTC":11}})
        self.assertTrue(e["pointCriteriaMet"])
        self.assertEqual(e["masksPP"]["mask"]["all"],10)
        d = e["diagnosticsOnlyAlternates"]["Bitstamp"]
        self.assertGreater(d["alternateGapPP"],0)
        self.assertEqual(d["primaryGapPP"],-10)
        self.assertEqual(len(d["missing"]),17)
        with self.assertRaises(ValueError):
            j.evaluate(self.rows,self.y,None,{self.rows["BTC"]["venue"]:{"BTC":10}})

    def test_masks(self):
        from argparse import Namespace
        rows = j.forecasts()
        options = Namespace(masks=j.HERE.parent/"source_stress/masks.csv", secondary=None)
        masks,_,pins = j.diagnostics(rows, options)
        self.assertEqual(pins["maskFile"],j.MASK_PIN)
        self.assertEqual(len(masks),39)
        self.assertTrue(all(set(x)==set(rows) for x in masks.values()))

    def test_malformed_ledger(self):
        with self.assertRaises(ValueError):
            j.ledger([],lambda _:"{}",self.rows)
        with self.assertRaises(ValueError):
            j.parse('{"id":1,"id":2}')


if __name__ == "__main__":
    unittest.main()
