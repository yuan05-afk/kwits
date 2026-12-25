"""Turns the renders of art/stalls.py into small files with soft edges.

    python art/pack.py <folder with renders> web/img
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

SRC, OUT = Path(sys.argv[1]), Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)
SIZE = 640


def load(name, mode):
    return np.asarray(Image.open(SRC / f"{name}.png").convert(mode)).astype(float) / 255


for shape in sorted(SRC.glob("*-shape.png")):
    name = shape.stem.removesuffix("-shape")
    stall = load(shape.stem, "L")
    n = stall.shape[0]
    y, x = np.mgrid[0:n, 0:n] / n
    # The pavement fades out in a soft oval, so the stall can stand on any dark page.
    far = np.sqrt(((x - .5) / .5) ** 2 + ((y - .8) / .2) ** 2)
    pool = np.clip(1 - far, 0, 1) ** 1.15
    pool = pool * pool * (3 - 2 * pool)
    for state, strength in (("on", 1), ("off", .55)):
        picture = load(f"{name}-{state}", "RGBA")
        picture[..., 3] = np.maximum(stall, pool * strength * picture[..., 3])
        image = Image.fromarray((picture * 255).round().astype("uint8"), "RGBA").resize((SIZE, SIZE), Image.LANCZOS)
        image.save(OUT / f"{name}-{state}.webp", quality=82, alpha_quality=80, method=6)
for cloth in sorted(SRC.glob("awning-*.png")):
    mask = Image.open(cloth).convert("L").resize((SIZE, SIZE), Image.LANCZOS)
    image = Image.new("RGBA", mask.size, (0, 0, 0, 0))
    image.putalpha(mask)
    image.save(OUT / f"{cloth.stem}.webp", lossless=False, quality=50, alpha_quality=70, method=6)
print(sum(1 for _ in OUT.glob("*.webp")), "files,", sum(f.stat().st_size for f in OUT.glob("*.webp")) // 1024, "KB")
