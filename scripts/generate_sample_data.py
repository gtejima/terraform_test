#!/usr/bin/env python3
"""電流・電圧のサンプル測定データ (CSV) を data/ に 5 件生成する。

CSV 形式: timestamp,voltage_V,current_A
"""
import csv
import math
import random
from datetime import datetime, timedelta
from pathlib import Path

OUT_DIR = Path(__file__).resolve().parent.parent / "data"
POINTS = 60
STEP = timedelta(seconds=1)
START = datetime(2026, 12, 1, 9, 0, 0)

random.seed(42)


def noise(scale):
    return random.uniform(-scale, scale)


# name: (title, function(i) -> (voltage, current))
SCENARIOS = {
    "sample_01_dc_power_supply": lambda i: (12.0 + noise(0.05), 2.0 + noise(0.02)),
    "sample_02_battery_discharge": lambda i: (
        4.2 - 1.0 * (i / POINTS) ** 1.5 + noise(0.01),
        1.5 + noise(0.03),
    ),
    "sample_03_motor_startup": lambda i: (
        24.0 - 3.0 * math.exp(-i / 5) + noise(0.1),
        1.2 + 8.0 * math.exp(-i / 4) + noise(0.05),
    ),
    "sample_04_solar_panel": lambda i: (
        18.0 + 1.5 * math.sin(i / 10) + noise(0.2),
        max(0.0, 3.0 + 1.2 * math.sin(i / 8) + noise(0.15)),
    ),
    "sample_05_load_step": lambda i: (
        5.0 - (0.15 if 20 <= i < 40 else 0.0) + noise(0.02),
        (2.5 if 20 <= i < 40 else 0.5) + noise(0.03),
    ),
}


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for name, fn in SCENARIOS.items():
        path = OUT_DIR / f"{name}.csv"
        with path.open("w", newline="") as f:
            writer = csv.writer(f)
            writer.writerow(["timestamp", "voltage_V", "current_A"])
            for i in range(POINTS):
                v, a = fn(i)
                ts = (START + STEP * i).isoformat()
                writer.writerow([ts, f"{v:.3f}", f"{a:.3f}"])
        print(f"generated {path.relative_to(OUT_DIR.parent)}")


if __name__ == "__main__":
    main()
