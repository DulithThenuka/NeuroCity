import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile
from io import BytesIO
import numpy as np
from fastapi import HTTPException

from . import lab
from .study import run
from .learning import Agent, inference, train_forecast, predict
from .test_engine import grid


class ResearchTests(unittest.TestCase):
    def test_learning_and_json_roundtrip(self):
        for policy in ("Q", "DQN"):
            agent = Agent(policy, 123)
            before = agent.dump()
            state = (0.5, 0.2, 0.4, 0.7)
            for i in range(90):
                agent.learn(state, i % 3, -1, None, 10)
            self.assertNotEqual(before, agent.dump())
            loaded = Agent(policy, 234, json.loads(json.dumps(agent.dump())))
            np.testing.assert_array_equal(agent.values(state), loaded.values(state))
            self.assertEqual(loaded.act(state, 0), agent.act(state, 0))

    def test_no_forecast_lookahead(self):
        q = list(range(300))
        w = train_forecast([q])
        x = predict(q, w)
        self.assertEqual(x[0][0], 50)
        q[21:] = [0] * 279
        self.assertEqual(x[0][1], predict(q, w)[0][1])

    def test_paired_inference(self):
        rows = [
            dict(seed=i, policy=p, wait=int(p in ("Fixed", "Actuated")), kg=12)
            for i in range(4)
            for p in ("Fixed", "Actuated", "Q", "DQN")
        ]
        stats = inference(rows)
        self.assertEqual(len(stats), 8)
        self.assertEqual(stats[0]["p"], 0.125)
        self.assertEqual(stats[0]["ci"], [-1, -1])
        self.assertEqual(stats[1]["p"], 1)
        self.assertEqual(stats[0]["adjusted"], 1)
        self.assertIsNone(inference(rows[:4])[0]["p"])

    def test_seed_separation(self):
        with self.assertRaises(HTTPException) as ctx:
            lab.submit(lab.Plan(trial=grid(), first=43))
        self.assertEqual(ctx.exception.status_code, 422)

    def test_end_to_end(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(lab, "root", Path(tmp)):
            key = "1" * 32
            folder = Path(tmp) / key
            folder.mkdir()
            spec = lab.Plan(trial=grid(), train=1, test=1).model_dump()
            lab.write(folder / "spec.json", spec)
            result = run(spec, folder, lambda *args: None)
            self.assertEqual(len({row["trips"] for row in result["rows"]}), 1)
            self.assertEqual(len(result["rows"]), 4)
            self.assertTrue(
                all(
                    sum(v[2] for v in r["heat"]) == sum(r["queue"])
                    for r in result["rows"]
                )
            )
            self.assertGreater(result["rows"][-1]["decisions"], 0)
            lab.write(folder / "result.json", result)
            self.assertEqual(lab.detail(key)["state"], "complete")
            with ZipFile(BytesIO(lab.dataset(key).body)) as z:
                self.assertIn("paired.csv", z.namelist())
                self.assertEqual(len(z.read("evaluation.csv").splitlines()), 5)
                model = json.loads(z.read("model.json"))
            rerun = run(spec, folder, lambda *args: None, model)
            self.assertEqual(result["rows"], rerun["rows"])
