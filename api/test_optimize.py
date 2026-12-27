import json
import unittest
from tempfile import TemporaryDirectory
from pathlib import Path
import numpy as np
from .test_engine import grid
from .optimize import Config, run
from .dueling import Dueling, CONFIGS, double_target
from . import lab


class Optimization(unittest.TestCase):
    def test_budget_and_overlap(self):
        self.assertEqual(
            Config(
                trial=grid(), train=50, validation=10, test=30, candidates=3
            ).total(),
            350,
        )
        with self.assertRaises(ValueError):
            Config(trial=grid(), test_start=43)

    def test_online_selects_target_values(self):
        q = double_target(
            np.array([2, 2]),
            np.array([0.5, 0]),
            np.array([[3, 4], [5, 1]]),
            np.array([[12, 6], [8, 7]]),
        )
        np.testing.assert_array_equal(q, [5, 2])

    def test_replay_restore(self):
        a = Dueling(1, CONFIGS[0])
        x = [0.3] * 10
        for i in range(80):
            a.learn(x, i % 4, i * 0.02, x, 10)
        self.assertGreater(np.ptp(a.priorities[:80]), 0)
        a.adapt(20)
        b = Dueling(2, CONFIGS[0], json.loads(json.dumps(a.dump())))
        for agent in (a, b):
            for i in range(12):
                agent.learn(x, agent.act(x, agent.eps), 0.1, None, 8)
        self.assertEqual(json.dumps(a.dump()), json.dumps(b.dump()))

    def test_resume_paired_sumo(self):
        cfg = Config(trial=grid(), train=2, validation=1, test=1)

        def pause(i, *args):
            if i == 2:
                raise InterruptedError()

        with TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
            path = Path(tmp)
            with self.assertRaises(InterruptedError):
                run(cfg, path, pause)
            ck = lab.read(path / "checkpoint.json")
            progress = []
            result = run(cfg, path, lambda i, *args: progress.append(i))
            self.assertEqual(progress, list(range(2, cfg.total())))
            self.assertEqual(ck["records"], result["records"][:2])
            last = result["records"][-4:]
            self.assertEqual(len({r["trips"] for r in last}), 1)
            self.assertTrue(all(r["epsilon"] == 0 for r in last))
            self.assertEqual(last[-1]["candidate"], result["ranking"][0]["name"])
            self.assertEqual(len(result["stats"]), 12)
            with self.assertRaisesRegex(ValueError, "mismatch"):
                run(Config(trial=grid(), train=3), path, pause)
