"""Turns photos of the game into the line prints of the menus.

First `npm run build && node tools/prints/photos.ts`, then this file. It needs Python with
`pip install -r requirements.txt` and writes src/ui/prints/*.webp. Every line of a print is
as thick as the picture is dark there, and the sky stays empty, so a sun can stand behind it.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[1] / 'src/ui/prints'
INK, PAPER = (24, 26, 32), (233, 230, 223)
# name: ink, part of the photo (left, top, right, bottom), width, distance of two lines
PRINTS = {
    # The same part stands in TOWNS in src/render/camera.ts, so that the print lies exactly over the real town.
    'town': (INK, (0.18, 0.2, 0.82, 1), 1840, 9),
    'netherlands': (INK, (0.18, 0.2, 0.82, 1), 1840, 9),
    'consortium': (INK, (0, 0.12, 1, 0.95), 1600, 8),
    'assembly': (PAPER, (0, 0, 1, 1), 1440, 8),
    'consortium-netherlands': (INK, (0, 0.27, 1, 1), 1600, 8),
    'assembly-netherlands': (PAPER, (0, 0.17, 1, 1), 1440, 8),
}
THINNEST, THICKEST = 0.04, 0.93


def sky(photo):
    """1 where the colour of the top left corner reaches without a break, also around a blade or a sail."""
    away = np.abs(photo - photo[5, 5]).max(2)
    # Filling needs a copy: a picture made from an array cannot be written to.
    reached = Image.fromarray((away < 26).astype('uint8')).copy()
    ImageDraw.floodfill(reached, (5, 5), 2)
    return np.clip(1 - (away - 3) / 14, 0, 1) * (np.asarray(reached) == 2)


def lines(photo, part, width, pitch):
    high, wide = photo.shape[:2]
    left, top, right, bottom = [int(v * side) for v, side in zip(part, (wide, high, wide, high))]
    height = round(width * (bottom - top) / (right - left))
    cut = lambda values: Image.fromarray(values[top:bottom, left:right].astype('uint8')).resize((width, height), Image.LANCZOS)
    grey = cut(photo @ np.array([0.3, 0.59, 0.11]))
    around = np.asarray(grey.filter(ImageFilter.GaussianBlur(width / 22))) / 255
    grey = np.asarray(grey.filter(ImageFilter.UnsharpMask(6, 120, 0))) / 255
    # What stands out from its surroundings counts more than how bright the place is.
    light = 0.52 + (grey - around) * 2 + (around - 0.5) * 0.7
    dark = np.clip(1 - light, THINNEST, THICKEST) * (1 - np.asarray(cut(sky(photo) * 255)) / 255)
    from_middle = np.abs((np.arange(height)[:, None] / pitch) % 1 - 0.5) * 2
    return np.clip((dark - from_middle) * pitch / 2 + 0.5, 0, 1) * (dark > 0.02)


if __name__ == '__main__':
    OUT.mkdir(exist_ok=True)
    for name, (ink, part, width, pitch) in PRINTS.items():
        if not (HERE / f'out/{name}.png').exists(): # only some photos were taken anew
            continue
        photo = np.asarray(Image.open(HERE / f'out/{name}.png').convert('RGB')).astype(float)
        cover = lines(photo, part, width, pitch)
        image = np.zeros((*cover.shape, 4), 'uint8')
        image[..., :3] = ink
        # Eight steps are enough for a smooth edge and keep the file small.
        image[..., 3] = np.round(np.round(cover * 7) / 7 * 255)
        Image.fromarray(image).save(OUT / f'{name}.webp', lossless=True, quality=100, method=6)
        print(name, image.shape[1], image.shape[0], (OUT / f'{name}.webp').stat().st_size)
