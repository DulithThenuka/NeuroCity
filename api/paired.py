"""Repeat an exported Colombo trial offline, preserving its road snapshot."""
import argparse
import csv
import json
from pathlib import Path

from .engine import Trial, compare


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("export", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--seeds", nargs="+", type=int)
    args = parser.parse_args()
    record = json.loads(args.export.read_text(encoding="utf8"))
    if record.get("engine") != "0.4.0":
        parser.error("Expected a NeuroCity 0.4.0 export")
    original = Trial.model_validate(record["request"])
    seeds = args.seeds or [original.seed]
    if len(set(seeds)) != len(seeds) or not all(0 <= i <= 99999 for i in seeds):
        parser.error("Use distinct seeds between 0 and 99999")
    fields = ["seed", "policy", "scheduled", "entered", "completed", "wait",
              "peak", "kg", "rescue", "snapshot", "trips"]
    with args.output.open("x", newline="", encoding="utf8") as f:
        writer = csv.DictWriter(f, fields)
        writer.writeheader()
        for seed in seeds:
            result = compare(original.model_copy(update={"seed": seed}))
            if result["snapshot"] != record["snapshot"]:
                raise ValueError("Road snapshot differs from export")
            if seed == original.seed and result["trips"] != record["trips"]:
                raise ValueError("Trip file differs from export")
            for policy in ("fixed", "adaptive"):
                metrics = result[policy]
                metrics.pop("frames")
                writer.writerow(dict(seed=seed, policy=policy, **metrics,
                                     scheduled=result["scheduled"],
                                     snapshot=result["snapshot"], trips=result["trips"]))
            f.flush()
            print("Completed pair", seed)


if __name__ == "__main__":
    main()
