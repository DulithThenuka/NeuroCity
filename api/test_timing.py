from tempfile import TemporaryDirectory
from pathlib import Path
import unittest
from .test_engine import grid
from .timing import bounds, forecast, complete, Config, run, tc


class TimingTests(unittest.TestCase):
    def test_limits(self):
        self.assertEqual(bounds(2,3,5,50),(2,0))
        self.assertEqual(bounds(5,3,5,8),(0,2))
        self.assertEqual(bounds(7,1,5,8),(0,0))

    def test_arrivals(self):
        cars = {i:{tc.VAR_LANE_ID:"A",tc.VAR_LANEPOSITION:p,tc.VAR_SPEED:v}
                for i,(p,v) in enumerate([(60,10),(59,10),(100,0)])}
        self.assertEqual(forecast(cars,{"A":100}),{"A":1})

    def test_measured_duration(self):
        e = dict(start=10,requested=6)
        complete(e,18)
        self.assertEqual((e["actual"],e["error"],e["outcome"]),(8,2,"different"))

    def test_paired_resume(self):
        cfg = Config(trial=grid(),seeds=1)
        with TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
            def stop(n,*args):
                if n==1:
                    raise InterruptedError()
            with self.assertRaises(InterruptedError):
                run(cfg,Path(tmp),stop)
            seen = []
            rows=run(cfg,Path(tmp),lambda n,*args:seen.append(n))["records"]
            self.assertEqual(seen,[1,2])
            self.assertEqual(len({r["trips"] for r in rows}),1)
            self.assertEqual(rows[0]["requests"],0)
            self.assertGreater(rows[1]["requests"],0)
            for row in rows:
                for site in row["sites"].values():
                    self.assertEqual(site["checks"],sum(site[k] for k in
                       ["no_queue","late","minimum","approaching","cut"]))
                for e in row["events"]:
                    self.assertTrue(e["minimum"]<=e["requested"]<=e["maximum"])
                    self.assertEqual(e["change"]>0,row["policy"]=="Extend")
                    self.assertTrue(e["actual"] is None or e["actual"]>0)
