#!/usr/bin/env python3
"""check.py <outdir>: numeric checks on the strips render.js wrote. Exit 1 on failure."""
import json, sys, numpy as np
from PIL import Image
out = sys.argv[1]; meta = json.load(open(f"{out}/meta.json")); cw, ch, M = meta["cw"], meta["ch"], meta["margin"]
bad = []
def cells(name, s):
    a = np.asarray(Image.open(f"{out}/strip-{name}.png").convert("RGBA")).astype(float) / 255
    a[..., :3] *= a[..., 3:]
    return [a[(i // s["cols"]) * ch:(i // s["cols"] + 1) * ch, (i % s["cols"]) * cw:(i % s["cols"] + 1) * cw] for i in range(s["n"])]
for name, s in meta["strips"].items():
    cs = cells(name, s)
    over = max(max(c[:M-1].max(), c[-M+1:].max(), c[:, :M-1].max(), c[:, -M+1:].max()) for c in cs)
    if over > .02: bad.append(f"{name}: paints outside EXTENT (alpha {over:.2f})")
    empty = [i for i, c in enumerate(cs) if (c[..., 3] > .9).sum() < 800]
    if empty: bad.append(f"{name}: nearly empty frames {empty[:6]}")
    if name.endswith(("extremes", "falcon_flying")): continue
    pairs = list(zip(cs, cs[1:])) + ([(cs[-1], cs[0])] if s["wraps"] else [])
    d = np.array([np.abs(a - b).mean(-1).sum() for a, b in pairs]); med = np.median(d); k = int(d.argmax())
    ratio = d.max() / max(med, 40)
    print(f"{name:10s} step median {med:7.1f}  max {d.max():7.1f} at {k:3d}  ratio {ratio:4.1f}")
    # A falcon's strike throws both wings down within a few frames, and is meant to. Preening it hardly moves
    # but for the nod that begins it.
    if ratio > (13 if name in ("falcon_swat", "falcon_slam", "falcon_groom", "goat_groom") else 6): bad.append(f"{name}: visible pop between frames {k} and {k+1} (x{ratio:.1f} the median step)")
print("ms", meta["ms"], "extent", meta["extent"])
if meta["ms"]["median"] > 1.2: bad.append(f"too slow: {meta['ms']['median']:.2f} ms median")
print("\n".join("FAIL " + b for b in bad) or "ALL OK"); sys.exit(bool(bad))
