#!/usr/bin/env python3
"""Copy the Spotify chart data (from the owner's lakehouse agent) into the site, adding a CSV per file.
Source: data-drop/spotify-gold-eda-data/ (checked 2026-12-04: aggregates only, see STATUS.md)
Target: site/public/data/spotify-gold-eda/  -> served at /data/spotify-gold-eda/"""
import csv, json, pathlib, shutil

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "data-drop/spotify-gold-eda-data"
OUT = ROOT / "site/public/data/spotify-gold-eda"
OUT.mkdir(parents=True, exist_ok=True)
for f in sorted(SRC.glob("[0-9]*.json")):
    rows = json.loads(f.read_text())
    (OUT / f.name).write_text(json.dumps(rows, separators=(",", ":"), ensure_ascii=False))
    cols = list(dict.fromkeys(k for r in rows for k in r))
    with open(OUT / f.with_suffix(".csv").name, "w", newline="") as fh:
        w = csv.DictWriter(fh, cols, lineterminator="\n"); w.writeheader(); w.writerows(rows)
for name in ("manifest.json", "definitions.json", "all-charts.parquet"):
    shutil.copy(SRC / name, OUT / name)
print(len(list(OUT.iterdir())), "files,", sum(p.stat().st_size for p in OUT.iterdir()) // 1024, "KB")
