import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from .engine import Trial, compare, network


def grid(**kw):
    roads = []
    for i in range(4):
        for transpose in (False, True):
            points = [(i, j) if transpose else (j, i) for j in range(4)]
            roads.append(
                dict(
                    id=len(roads) + 1,
                    nodes=[1 + x + 4 * y for x, y in points],
                    points=[(120 * x - 180, 120 * y - 180) for x, y in points],
                    one=False,
                    lanes=1,
                    speed=12,
                )
            )
    return Trial(roads=roads, signals=[6, 7, 10, 11], **kw)


class Engine(unittest.TestCase):
    def test_pair(self):
        result = compare(grid())
        self.assertGreaterEqual(result["lights"], 4)
        self.assertEqual(result["scheduled"], 301)
        for mode in ["fixed", "adaptive"]:
            run = result[mode]
            self.assertEqual(len(run["frames"]), 300)
            self.assertGreater(run["kg"], 0)
            self.assertGreater(run["completed"], 0)
            self.assertGreater(run["peak"], 0)
            self.assertLessEqual(run["completed"], run["entered"])
            self.assertIsNotNone(run["rescue"])
            self.assertTrue(
                all(
                    abs(x) < 200 and abs(y) < 200
                    for f in run["frames"]
                    for _, x, y, _, _ in f["cars"]
                )
            )
        self.assertEqual(result, compare(grid()))

    def test_events(self):
        with TemporaryDirectory() as folder:
            for event in ["closure", "crash"]:
                net, _ = network(Path(folder), grid(event=event, way=3))
                speeds = [
                    e.getSpeed() for e in net.getEdges() if e.getID().startswith("w3_")
                ]
                if event == "closure":
                    self.assertFalse(speeds)
                else:
                    self.assertEqual(set(speeds), {2.78})
