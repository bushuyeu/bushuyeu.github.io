#!/usr/bin/env python3
"""Build media/sliceoflife/heat.json, the data of the photo heatmap on /sliceoflife (issue #281).

Runs on Pavel's Mac, by hand, when photos are added to /sliceoflife. It reads the GPS position of every photo
and video in the photo library (~/Pictures/Photos) from the Spotlight index, leaves out the private folder
(`nudes/`), rounds each position to a 0.1-degree grid (about 10 km) and counts the files in each grid cell.
The output holds only grid cells and counts: no dates, no file names, no exact positions.

    python3 tools/sliceoflife_heat.py            # writes media/sliceoflife/heat.json
"""
import json
import subprocess
import sys
from collections import Counter
from pathlib import Path

LIBRARY = Path.home() / "Pictures" / "Photos"
EXCLUDE = ("/nudes/",)
GRID = 0.1
OUT = Path(__file__).resolve().parent.parent / "media" / "sliceoflife" / "heat.json"


def library_files():
    out = subprocess.run(["mdfind", "-onlyin", str(LIBRARY), "kMDItemLatitude == *"],
                         capture_output=True, text=True, check=True).stdout
    return [f for f in out.splitlines() if f and not any(x in f for x in EXCLUDE)]


def positions(files, chunk=400):
    for i in range(0, len(files), chunk):
        part = files[i:i + chunk]
        out = subprocess.run(["mdls", "-name", "kMDItemLatitude", "-name", "kMDItemLongitude", "-raw", *part],
                             capture_output=True, text=True).stdout.split("\0")
        for k in range(0, len(out) - 1, 2):
            try:
                lat, lon = float(out[k]), float(out[k + 1])
            except ValueError:
                continue
            if abs(lat) < 1e-6 and abs(lon) < 1e-6:
                continue
            yield lat, lon


def main():
    files = library_files()
    cells = Counter((round(lon / GRID) * GRID, round(lat / GRID) * GRID) for lat, lon in positions(files))
    data = {"grid": GRID, "cells": [[round(lon, 1), round(lat, 1), n] for (lon, lat), n in sorted(cells.items())]}
    OUT.write_text(json.dumps(data, separators=(",", ":")) + "\n")
    print(f"{len(files)} files with GPS, {sum(cells.values())} positions, {len(cells)} cells -> {OUT}", file=sys.stderr)


if __name__ == "__main__":
    main()
