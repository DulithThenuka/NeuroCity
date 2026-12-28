from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
import json
import numpy as np
from .test_engine import grid
from .residual import Advantage, Config, Residual, select, windows
from .engine import network, demand
from .neural import layout, Shadow
from .study import episode


class ResidualTests(unittest.TestCase):
    def test_ranges(self):
        self.assertEqual(Config(trial=grid()).total(), 22)
        with self.assertRaises(ValueError):
            Config(trial=grid(), test_start=55000)
        with self.assertRaises(ValueError):
            Config(trial=grid(), test_start=61000)

    def test_windows(self):
        self.assertEqual(windows(10, 3, 10, 30, 15, 1, 1, False), (2, 2))
        self.assertEqual(windows(7, 3, 10, 30, 15, 1, 1, True), (0, 0))
        self.assertEqual(windows(29, 1, 10, 30, 15, 1, 1, False), (0, 0))

    def test_legal_gain_and_restore(self):
        a = Advantage(24)
        x = np.ones(11)
        for _ in range(12):
            for i in range(3):
                a.update(x, i, i)
        a.fit()
        b = Advantage(0, json.loads(json.dumps(a.dump())))
        self.assertEqual(a.rng.random(), b.rng.random())
        self.assertEqual(b.choose(x, [True, True], 0), 2)
        self.assertEqual(b.choose(x, [True, False], 0), 1)
        self.assertEqual(b.choose(x, [True, True], 3), 0)
        self.assertEqual(b.choose(x, [True, True], -1), 0)

    def test_validation_fallback(self):
        r = dict(policy="Residual", stage="validation", repeat=1, epoch=1,
                 threshold=0., score=0., overrides=2, delta=0.)
        rows = [r, dict(r, stage="test", score=-8)]
        self.assertEqual(select(rows, 1, "Residual")[0]["threshold"], -1)
        r["score"] = -.1
        self.assertEqual(select(rows, 1, "Residual")[0]["threshold"], 0)

    def test_simulator(self):
        with TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
            f = Path(tmp)
            s = grid()
            net, _ = network(f, s)
            demand(f, net, s)
            top = layout(f)
            a = Advantage(12)
            shadow = Shadow(top, 1)
            base = episode(f, 42, "Actuated", controller=shadow)
            ctl = Residual(top, 1, a, 0, shadow.trace)
            episode(f, 42, "Residual", controller=ctl)
            r = ctl.finish()
            self.assertGreater(r["decisions"], 0)
            self.assertEqual(sum(a.samples), r["decisions"])
            self.assertEqual(sum(x[0] for x in r["sites"].values()), r["decisions"])
            ctl = Residual(top, 1, a, -1)
            test = episode(f, 42, "Residual", controller=ctl)
            self.assertEqual(ctl.finish()["overrides"], 0)
            for k in ["wait", "kg", "arrived"]:
                self.assertEqual(base[k], test[k])
