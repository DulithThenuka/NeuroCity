from pathlib import Path
from tempfile import TemporaryDirectory
from collections import Counter
import unittest, json
from unittest.mock import Mock, patch
import numpy as np
from .signals import Controller, PPO, pressure, tc
from .test_engine import grid
from .hybrid import Config, run
from . import lab, hybrid_api


class HybridTests(unittest.TestCase):
    def test_ranges(self):
        self.assertEqual(
            Config(
                trial=grid(),
                train=100,
                repeats=3,
                test=50,
                train_start=21000,
                test_start=31000,
            ).total(),
            900,
        )
        with self.assertRaises(ValueError):
            Config(trial=grid(), test_start=11003)
        with self.assertRaises(ValueError):
            Config(trial=grid(), test_start=6000)

    def test_actor_checkpoint_and_critic(self):
        x = np.array([1.0, 0.2, 0, 0, 0.1, 0.2, 0, 0, 0, 0])
        a = PPO(6)
        p = a.prob(x)
        a.update([[(x, i % 2, p, float(i % 2), 8)] for i in range(32)])
        self.assertGreater(a.prob(x), p)
        self.assertGreater(a.critic[0], 0)
        b = PPO(77, json.loads(json.dumps(a.dump())))
        self.assertEqual(a.prob(x), b.prob(x))
        self.assertEqual(a.rng.random(), b.rng.random())

    def test_green_only_spill_and_gate(self):
        m = [(0, "a", "b"), (1, "c", "d")]
        self.assertEqual(pressure(m, "Gr", Counter(a=4, b=3)), 1)

        def action(policy, color, counts, stops):
            c = Mock()
            s = {
                tc.TL_RED_YELLOW_GREEN_STATE: color,
                tc.TL_CURRENT_PHASE: 0,
                tc.TL_NEXT_SWITCH: 6,
            }
            c.trafficlight.getAllSubscriptionResults.return_value = {"k": s}
            a = PPO(1)
            a.actor[0] = 10
            ctl = Controller(
                (dict(b=5, d=5), {"k": m}, {"k": [("Gr", 9), ("rG", 9)]}),
                policy,
                a,
                False,
                1,
            )
            for t in range(5):
                ctl.step(c, t, counts, stops, Counter())
            return ctl.finish()

        self.assertEqual(
            action("Pressure", "Gr", Counter(a=4), Counter(a=4))["seconds"], 3
        )
        self.assertEqual(
            action("Hybrid", "yr", Counter(a=4), Counter(a=4))["overrides"], 0
        )
        self.assertEqual(
            action("Ungated", "Gr", Counter(a=4, b=4), Counter(b=1))["blocked"], 1
        )
        self.assertEqual(action("Hybrid", "Gr", Counter(a=1), Counter())["gated"], 1)
        self.assertEqual(
            action("Ungated", "Gr", Counter(a=1), Counter())["overrides"], 1
        )

    def test_paired_resume(self):
        cfg = Config(trial=grid(), train=1)

        def simulate(folder, seed, name, controller=None):
            if controller and controller.train:
                controller.agent.actor[0] += 1
            return dict(
                policy=name,
                seed=seed,
                heat=[],
                queue=[],
                wait=seed % 10,
                arrived=1,
                scheduled=2,
                entered=2,
                kg=1,
                burden=2,
                decisions=0,
                overrides=0,
                peak=3,
            )

        def stop(n, *args):
            if n == 6:
                raise InterruptedError

        with TemporaryDirectory() as d, patch(
            "api.hybrid.episode", side_effect=simulate
        ) as sim, patch.object(hybrid_api, "root", Path(d)):
            folder = Path(d) / ("a" * 32)
            folder.mkdir()

            # Emulate an eligible decision without running the policy here.
            def finish(c):
                return dict(
                    decisions=1, overrides=0, gated=0, blocked=0, seconds=0, loss=None
                )

            with patch.object(Controller, "finish", finish):
                with self.assertRaises(InterruptedError):
                    run(cfg, folder, stop)
                weights = lab.read(folder / "checkpoint.json")["models"]
                result = run(cfg, folder, lambda *a: None)
            self.assertEqual(sim.call_count, cfg.total())
            self.assertEqual(weights, lab.read(folder / "model.json")["models"])
            self.assertEqual(len(result["stats"]), 15)
            self.assertTrue(all(s["n"] == 3 for s in result["stats"]))
            self.assertEqual(len(result["paired"]), 18)
            for seed in range(17000, 17003):
                self.assertEqual(
                    len({r["trips"] for r in result["records"] if r["seed"] == seed}), 1
                )
            lab.write(folder / "result.json", result)
            lab.write(folder / "spec.json", cfg.model_dump())
            lab.write(folder / "status.json", dict(state="complete"))
            self.assertIn(b"seed-means.csv", hybrid_api.export(folder.name).body)

    def test_sumo_policy(self):
        from .engine import network, demand
        from .signals import topology
        from .study import episode

        with TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
            f = Path(tmp)
            trial = grid()
            net, _ = network(f, trial)
            demand(f, net, trial)
            a = PPO(3)
            c = Controller(topology(f), "Hybrid", a, True, 1)
            result = episode(f, 42, "Hybrid", controller=c)
            metrics = c.finish()
            self.assertGreater(result["kg"], 0)
            self.assertGreater(metrics["decisions"], 0)
            self.assertGreater(metrics["loss"], 0)
