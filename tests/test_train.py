import hashlib
import json
import unittest

import numpy as np

from lab import train


class ForecastTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = train.generate()
        cls.series = {u: [r["demand"] for r in rows] for u, rows in cls.data.items()}
        cls.pack = json.loads((train.ROOT / "site/lab.json").read_text(encoding="utf8"))
        cls.manifest = json.loads((train.ROOT / "evidence/manifest.json").read_text())
        cls.evaluation = json.loads((train.ROOT / "evidence/backtest-predictions.json").read_text(encoding="utf8"))

    def test_synthetic_integrity(self):
        self.assertEqual(self.data, train.generate())
        self.assertNotEqual(self.data, train.generate(train.SEED + 1))
        self.assertEqual(len(self.data), 4)
        for rows in self.data.values():
            self.assertEqual(len({r["month"] for r in rows}), 84)
            self.assertTrue(any(r["demand"] is None for r in rows))
            self.assertTrue(any(r["absence"] is None for r in rows))
            self.assertTrue(all(r["served"] <= r["installed_orders"] for r in rows))
            self.assertTrue(all(r["productive_hours"] <= r["paid_hours"] for r in rows))

    def test_disjoint_temporal_targets(self):
        splits = [self.evaluation[key] for key in ("validation", "calibration", "test")]
        for split in splits:
            for r in split:
                self.assertLess(r["origin"], r["target"])
                self.assertEqual(r["target"] - r["origin"], r["h"])
                self.assertEqual(r["actual"], self.series[r["unit"]][r["target"]])
        for before, after in zip(splits, splits[1:]):
            self.assertLess(max(r["target"] for r in before), min(r["target"] for r in after))

    def test_future_changes_leave_fit_and_features_intact(self):
        cutoff = 43
        changed = {u: x[:cutoff + 1] + [100_000] * (83 - cutoff) for u, x in self.series.items()}
        sample = train.fit(self.series, cutoff)
        self.assertEqual(sample, train.fit(changed, cutoff))
        for name, history in self.series.items():
            for h in (1, 12):
                self.assertEqual(train.inputs(history[:cutoff + 1], h), train.inputs(changed[name][:cutoff + 1], h))

    def test_metrics_and_zero_denominators(self):
        out = train.metrics([dict(pred=5, actual=3, scale=2), dict(pred=1, actual=2, scale=0)])
        self.assertAlmostEqual(out["wape"], .6)
        self.assertAlmostEqual(out["mae"], 1.5)
        self.assertAlmostEqual(out["rmse"], np.sqrt(2.5))
        self.assertAlmostEqual(out["mase"], 1)
        self.assertAlmostEqual(out["bias"], .5)
        self.assertIsNone(train.metrics([dict(pred=2, actual=0, scale=0)])["wape"])

    def test_selection_and_artifacts(self):
        scores = self.pack["selection"]
        winner = next(k for k in train.MODELS if scores[k] <= min(scores.values()) * 1.01)
        self.assertEqual(winner, self.pack["winner"])
        self.assertIn("seasonal", scores)
        self.assertEqual(set(train.MODELS), set(self.pack["models"]))
        for key, file in (("data_sha256", "data/aranduva.csv"), ("artifact_sha256", "site/lab.json")):
            self.assertEqual(hashlib.sha256((train.ROOT / file).read_bytes()).hexdigest(), self.manifest[key])

    def test_intervals_and_stress(self):
        for r in self.evaluation["intervals"]:
            self.assertLessEqual(0, r["i95"][0])
            self.assertLessEqual(r["i95"][0], r["i80"][0])
            self.assertLessEqual(r["i80"][0], r["i80"][1])
            self.assertLessEqual(r["i80"][1], r["i95"][1])
        monitor = self.pack["monitor"]
        self.assertTrue(monitor["productivity"]["productivity_alert"])
        self.assertFalse(monitor["observed"]["productivity_alert"])
        self.assertEqual(monitor["productivity"]["point"], monitor["observed"]["point"])
        self.assertLess(monitor["productivity"]["hours_bias"], monitor["observed"]["hours_bias"])


if __name__ == "__main__":
    unittest.main()
