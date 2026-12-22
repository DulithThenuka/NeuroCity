"""Full exploration of three actions per context, with one reward per episode."""

import json
import tempfile
from pathlib import Path
from xml.etree import ElementTree as ET

from .model import Scenario, demand, run


def train():
    rows = []
    with tempfile.TemporaryDirectory() as d:
        for incident in ("clear", "flood", "closure"):
            for load in (60, 110, 160):
                for action in (24, 33, 42):
                    for seed in (90001, 90002):
                        s = Scenario(incident=incident, demand=load, seed=seed)
                        cars = demand(s)
                        ET.ElementTree(cars).write(Path(d) / "cars.xml")
                        result = run(Path(d), action, s)
                        missed = len(cars.findall("vehicle")) - result["completed"]
                        rows.append(
                            dict(
                                **s.model_dump(),
                                action=action,
                                reward=-result["wait"] - 900 * missed,
                                peak=max(f["stopped"] for f in result["frames"])
                            )
                        )
    Path(__file__).with_name("training.json").write_text(json.dumps(rows, indent=2))


if __name__ == "__main__":
    train()
