"""Run a held-out pilot; redirect standard output to a CSV file."""

import csv
import sys
from .model import Scenario, compare


def benchmark():
    writer = csv.writer(sys.stdout, lineterminator="\n")
    policies = ["fixed", "adaptive", "learned"]
    writer.writerow(
        ["seed", "demand", "incident", "trips"]
        + [f"{p}_{v}" for p in policies for v in ("wait", "completed")]
    )
    for seed in range(42, 47):
        s = Scenario(seed=seed)
        result = compare(s)
        writer.writerow(
            [seed, s.demand, s.incident, result["vehicles"]]
            + [result[p][v] for p in policies for v in ("wait", "completed")]
        )


if __name__ == "__main__":
    benchmark()
