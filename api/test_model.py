import unittest
import xml.etree.ElementTree as ET
from pydantic import ValidationError
from .model import Scenario, demand, route, compare, predict


class SimulationTests(unittest.TestCase):
    def test_limits(self):
        for spec in (dict(demand=181), dict(seed=-1), dict(incident="unknown")):
            with self.assertRaises(ValidationError):
                Scenario(**spec)

    def test_common_arrivals(self):
        def arrivals(incident):
            return [
                v.attrib for v in demand(Scenario(incident=incident)).findall("vehicle")
            ]

        self.assertEqual(arrivals("clear"), arrivals("closure"))

    def test_detour(self):
        self.assertEqual(route("A1", "C1", "clear"), ["A1", "B1", "C1"])
        for incident in ("closure", "flood"):
            self.assertEqual(len(route("A1", "C1", incident)), 5)
        routes = ET.tostring(demand(Scenario(incident="closure")))
        self.assertNotIn(b"A1B1", routes)
        self.assertNotIn(b"B1A1", routes)

    def test_prediction(self):
        self.assertEqual(predict(Scenario()), predict(Scenario(seed=87)))
        self.assertIn(predict(Scenario())["split"], (24, 33, 42))

    def test_sumo(self):
        result = compare(Scenario())
        for k in ("fixed", "adaptive", "learned"):
            self.assertEqual(result[k]["completed"], result["vehicles"])
            self.assertEqual(result[k]["frames"][60]["t"], 120)
            self.assertGreater(result[k]["wait"], 0)
