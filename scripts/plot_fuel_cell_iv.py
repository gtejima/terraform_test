#!/usr/bin/env python3
"""data/sample_06_fuel_cell_iv.csv を読み込み、燃料電池の IV カーブ (V vs I) を表示する。

電流を 0 A から 0.2 A 刻みで区切り、各ポイント ±0.05 A の範囲にあるデータの
電圧平均値をプロットし、標準偏差をエラーバーとして表示する。

使い方:
    python3 scripts/plot_fuel_cell_iv.py            # ウィンドウに表示
    python3 scripts/plot_fuel_cell_iv.py -o iv.png  # PNG に保存 (表示なし)
"""
import argparse
import csv
import statistics
from pathlib import Path

import matplotlib.pyplot as plt

DEFAULT_CSV = Path(__file__).resolve().parent.parent / "data" / "sample_06_fuel_cell_iv.csv"
BIN_STEP = 0.2       # 平均値を求める電流の刻み [A]
BIN_HALF_WIDTH = 0.05  # 各刻みの ±許容幅 [A] (0.2 A なら 0.15 ~ 0.25 A)


def load_iv(path: Path):
    currents, voltages = [], []
    with path.open(newline="") as f:
        for row in csv.DictReader(f):
            currents.append(float(row["current_A"]))
            voltages.append(float(row["voltage_V"]))
    return currents, voltages


def bin_average(currents, voltages, step=BIN_STEP, half_width=BIN_HALF_WIDTH):
    """step 刻みの電流値ごとに ±half_width 内の電圧の平均・標準偏差・点数を返す。"""
    n_bins = int(round(max(currents) / step)) + 1
    centers, means, stds, counts = [], [], [], []
    for k in range(n_bins):
        center = k * step
        vs = [v for i, v in zip(currents, voltages) if abs(i - center) <= half_width + 1e-9]
        if not vs:
            continue
        centers.append(center)
        means.append(statistics.fmean(vs))
        stds.append(statistics.stdev(vs) if len(vs) > 1 else 0.0)
        counts.append(len(vs))
    return centers, means, stds, counts


def main():
    parser = argparse.ArgumentParser(description="燃料電池 IV カーブを描画する")
    parser.add_argument("csv", nargs="?", type=Path, default=DEFAULT_CSV, help="入力 CSV")
    parser.add_argument("-o", "--output", type=Path, help="画像の保存先 (指定時は表示しない)")
    args = parser.parse_args()

    currents, voltages = load_iv(args.csv)
    centers, means, stds, counts = bin_average(currents, voltages)

    print(f"{'I[A]':>6} {'Vmean[V]':>9} {'Vstd[V]':>8} {'N':>4}")
    for c, m, s, n in zip(centers, means, stds, counts):
        print(f"{c:6.2f} {m:9.4f} {s:8.4f} {n:4d}")

    fig, ax = plt.subplots(figsize=(7, 5))
    ax.scatter(currents, voltages, s=6, color="lightgray", label="Raw data")
    ax.errorbar(
        centers, means, yerr=stds,
        fmt="o-", markersize=4, linewidth=1.5, capsize=3, color="tab:blue",
        label=f"Mean ± SD (±{BIN_HALF_WIDTH:g} A window)",
    )
    ax.set_xlabel("Current [A]")
    ax.set_ylabel("Voltage [V]")
    ax.set_title(f"Fuel Cell IV Curve - {args.csv.name}")
    ax.set_xticks(centers)  # 目盛りを平均値のプロット点 (0.2 A 刻み) に合わせる
    ax.set_xlim(left=0)
    ax.grid(True, linestyle="--", alpha=0.5)
    ax.legend()
    fig.tight_layout()

    if args.output:
        fig.savefig(args.output, dpi=150)
        print(f"saved {args.output}")
    else:
        plt.show()


if __name__ == "__main__":
    main()
