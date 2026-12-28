import unittest, json
from pathlib import Path
from tempfile import TemporaryDirectory
from collections import Counter
from unittest.mock import Mock, patch
import numpy as np
from .test_engine import grid
from .neural import Neural, Recovery, Shadow, deploy, tc, layout
from .recovery import run, rank, Config
from .engine import demand, network
from .study import episode
from . import lab


class PolicyTests(unittest.TestCase):
    def test_split(self):
        self.assertEqual(
            Config(trial=grid(), train=100, repeats=3, validation=10, test=50).total(),
            930,
        )
        with self.assertRaises(ValueError):
            Config(trial=grid(), valid_start=41001)
        with self.assertRaises(ValueError):
            Config(trial=grid(), test_start=31000)

    def test_neural_update_and_restore(self):
        a = Neural(43)
        x = np.ones(10)
        m = np.array([True, True, False])
        _, p, _, v = a.forward(x, m)
        self.assertEqual(p[2], 0)
        before = a.dump()
        a.train([[(x, m, i % 2, p, v, i % 2, 10)] for i in range(64)])
        self.assertGreater(a.forward(x, m)[1][1], p[1])
        self.assertNotEqual(a.beta, before["beta"])
        self.assertNotEqual(a.dump()["weights"][4], before["weights"][4])
        b = Neural(0, json.loads(json.dumps(a.dump())))
        self.assertEqual(b.rng.random(), a.rng.random())
        np.testing.assert_array_equal(a.forward(x, m)[1], b.forward(x, m)[1])
        self.assertEqual(deploy([0.49, 0.51, 0], 0.56), 0)
        self.assertEqual(deploy([0.49, 0.51, 0], 0.42), 1)

    def test_phase_limits(self):
        top = (
            {"b": 5, "d": 5},
            {"k": [(0, "a", "b"), (1, "c", "d")]},
            {"k": [(6, 11)]},
            {"k": ["a", "c"]},
        )

        def simulate(a, age, color="Gr", spill=False):
            nn = Neural(0)
            nn.w[3][a] = 15
            ctl = Recovery(top, 1, nn, 0.5)
            c = Mock()
            c.trafficlight.getSpentDuration.return_value = age
            c.trafficlight.getAllSubscriptionResults.return_value = {
                "k": {
                    tc.TL_RED_YELLOW_GREEN_STATE: color,
                    tc.TL_CURRENT_PHASE: 0,
                    tc.TL_NEXT_SWITCH: 10,
                }
            }
            counts = Counter(a=2, c=3, b=5 if spill else 0)
            ctl.step(c, 5, counts, counts, Counter())
            return ctl.finish()

        self.assertEqual(simulate(2, 4)["removed"], 2)
        self.assertEqual(simulate(2, 2)["removed"], 0)
        self.assertEqual(simulate(1, 6)["added"], 1)
        self.assertEqual(simulate(1, 6, spill=True)["added"], 0)
        self.assertEqual(simulate(1, 6, "yr")["decisions"], 0)

    def test_selection_ignores_test(self):
        r = dict(
            stage="validation",
            policy="Neural",
            repeat=1,
            score=1,
            delta=1,
            epoch=2,
            threshold=0.56,
            overrides=0,
        )
        self.assertEqual(
            rank([r, dict(r, epoch=1, stage="test", score=-99)], 1)[0]["epoch"], 2
        )

    def test_resume_after_baseline(self):
        cfg = Config(trial=grid())

        def stub(f, seed, policy, controller):
            if isinstance(controller, Recovery):
                if controller.baseline is not None:
                    self.assertEqual(controller.baseline, [{"z": seed}])
                    controller.agent.w[0][0, 0] += 1
                controller.probs.append(np.array([0.5, 0.5, 0]))
                controller.holds = 1
            elif controller:
                controller.trace = [{"z": seed}]
            return dict(
                heat=[],
                queue=[],
                seed=seed,
                policy=policy,
                wait=2,
                arrived=1,
                kg=3,
                burden=2,
                decisions=0,
                overrides=0,
            )

        def stop(i, *args):
            if i == 1:
                raise InterruptedError()

        with TemporaryDirectory(ignore_cleanup_errors=True) as tmp, patch(
            "api.recovery.episode", side_effect=stub
        ) as mock:
            out = Path(tmp)
            with self.assertRaises(InterruptedError):
                run(cfg, out, stop)
            result = run(cfg, out, lambda *a: None)
            self.assertEqual(mock.call_count, 22)
            self.assertEqual(len(result["stats"]), 3)
            self.assertTrue(all(r["n"] == 4 for r in result["stats"]))
            self.assertEqual(
                lab.read(out / "model.json")["selected"]["1"]["agent"],
                lab.read(out / "checkpoint.json")["snap"]["1-1"],
            )

    def test_sumo_shadow(self):
        with TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
            f = Path(tmp)
            s = grid()
            net, _ = network(f, s)
            demand(f, net, s)
            top = layout(f)
            shadow = Shadow(top, 1)
            b = episode(f, 42, "Actuated", controller=shadow)
            self.assertEqual(len(shadow.trace), 300)
            nn = Neural(0)
            c = Recovery(top, 1, nn, 1)
            r = episode(f, 42, "Neural", controller=c)
            self.assertEqual(b["wait"], r["wait"])
            self.assertGreater(c.finish()["decisions"], 0)
            c = Recovery(top, 1, nn, 0, shadow.trace)
            episode(f, 42, "Neural", controller=c)
            self.assertTrue(np.isfinite(c.finish()["loss"]))
