#!/usr/bin/env python3
"""Build media/sliceoflife/heat.json, the data of the photo heatmap on /sliceoflife (issue #281).

Runs on Pavel's Mac, by hand, when photos are added to /sliceoflife. It reads the GPS position of every photo
and video in the photo library (~/Pictures/Photos) from the Spotlight index, leaves out the private folders
listed in ~/Pictures/Photos/.heatmap-exclude (one folder per line; the list stays on the Mac), rounds each position to a 0.1-degree grid (about 10 km) and counts the files in each grid cell.
The output holds only grid cells and counts: no dates, no file names, no exact positions.

    python3 tools/sliceoflife_heat.py            # writes media/sliceoflife/heat.json
"""
import json
import subprocess
import sys
from collections import Counter
from pathlib import Path

LIBRARY = Path.home() / "Pictures" / "Photos"
EXCLUDE_FILE = LIBRARY / ".heatmap-exclude"
GRID = 0.1
OUT = Path(__file__).resolve().parent.parent / "media" / "sliceoflife" / "heat.json"


def excluded():
    if not EXCLUDE_FILE.exists():
        sys.exit(f"{EXCLUDE_FILE} is missing: it lists the private folders to leave out")
    lines = (l.strip() for l in EXCLUDE_FILE.read_text().splitlines())
    return [str(LIBRARY / l.rstrip("/")) + "/" for l in lines if l and not l.startswith("#")]


def library_files():
    out = subprocess.run(["mdfind", "-onlyin", str(LIBRARY), "kMDItemLatitude == *"],
                         capture_output=True, text=True, check=True).stdout
    skip = excluded()
    return [f for f in out.splitlines() if f and not any(f.startswith(x) for x in skip)]


def latlon(files):
    """Two raw values per file, in order: latitude, longitude ("(null)" when missing); [] if mdls failed."""
    r = subprocess.run(["mdls", "-name", "kMDItemLatitude", "-name", "kMDItemLongitude", "-raw", *files],
                       capture_output=True, text=True)
    return r.stdout.split("\0") if r.returncode == 0 else []


def positions(files, chunk=400):
    for i in range(0, len(files), chunk):
        part = files[i:i + chunk]
        out = latlon(part)
        if len(out) != 2 * len(part):          # mdls failed or a value went missing: pair them file by file
            out = [v for f in part for v in (latlon([f]) + ["(null)", "(null)"])[:2]]
        for k in range(0, 2 * len(part), 2):
            try:
                lat, lon = float(out[k]), float(out[k + 1])
            except ValueError:
                continue
            # Some files carry broken GPS values (three 2018 panoramas have latitudes over 90).
            if abs(lat) > 90 or abs(lon) > 180 or (abs(lat) < 1e-6 and abs(lon) < 1e-6):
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
