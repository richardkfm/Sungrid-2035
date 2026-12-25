"""Paints the close-up surfaces of the game: grass, earth, rock, concrete and metal.

    python surfaces.py         (needs numpy and Pillow)

Every layer is a seamless square of colour around a middle grey, so it can tint any ground or paint below it.
Light from the side of the game's sun is painted in. Alpha is the height, which decides where layers meet.
Layers from top to bottom: dry grass, green grass, earth with stones, rock, concrete, sheet metal.
"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'game', 'surfaces.webp')
SIDE, FINE = 512, 1024
rng = np.random.default_rng(35)


def noise(cells, octaves=4, fade=.5, stretch=(1, 1)):
    """Seamless cloud noise from 0 to 1."""
    total = np.zeros((FINE, FINE))
    for o in range(octaves):
        across, down = cells * stretch[0] * 2 ** o, cells * stretch[1] * 2 ** o
        grid = rng.random((down, across))
        x, y = np.arange(FINE) * across / FINE, np.arange(FINE) * down / FINE
        xi, yi = x.astype(int), y.astype(int)
        u, v = x - xi, (y - yi)[:, None]
        u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
        at = lambda j, i: grid[np.ix_(j % down, i % across)]
        total += ((at(yi, xi) * (1 - u) + at(yi, xi + 1) * u) * (1 - v) + (at(yi + 1, xi) * (1 - u) + at(yi + 1, xi + 1) * u) * v) * fade ** o
    return (total - total.min()) / np.ptp(total)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def stones(count):
    """Distance to the nearest and second nearest of scattered points, and which one it is. Seamless."""
    points = rng.random((count, 2)) * FINE
    first, second, which = np.full((FINE, FINE), 1e9), np.full((FINE, FINE), 1e9), np.zeros((FINE, FINE), int)
    reach = int(FINE / count ** .5 * 2.6)
    for k, (px, py) in enumerate(points):
        xs, ys = np.arange(int(px) - reach, int(px) + reach + 1), np.arange(int(py) - reach, int(py) + reach + 1)
        d = np.hypot(xs[None] - px, ys[:, None] - py)
        spot = np.ix_(ys % FINE, xs % FINE)
        a, b, w = first[spot], second[spot], which[spot]
        second[spot] = np.where(d < a, a, np.minimum(b, d))
        which[spot] = np.where(d < a, k, w)
        first[spot] = np.minimum(a, d)
    return first, second, which


def paint_blades(ground, blades, colours, length):
    """Blades of grass from the oldest at the bottom to the newest on top."""
    picture = Image.fromarray((np.clip(ground, 0, 1) * 255).astype('uint8'))
    heights = Image.new('L', (FINE, FINE), 40)
    pen, relief = ImageDraw.Draw(picture), ImageDraw.Draw(heights)
    tufts = rng.random((420, 3))
    for i in range(blades):
        age = i / blades
        if rng.random() < .7:
            tx, ty, lean = tufts[rng.integers(len(tufts))]
            x, y = tx * FINE + rng.normal(0, 17), ty * FINE + rng.normal(0, 17)
            angle = np.arctan2(y - ty * FINE, x - tx * FINE) + rng.normal(0, .5)
        else:
            x, y = rng.random(2) * FINE
            angle = rng.random() * 6.283
        size = length * rng.uniform(.5, 1.25)
        bend = angle + rng.normal(0, .45)
        middle = (x + np.cos(angle) * size * .5, y + np.sin(angle) * size * .5)
        tip = (middle[0] + np.cos(bend) * size * .5, middle[1] + np.sin(bend) * size * .5)
        tone = np.array(colours[rng.integers(len(colours))]) * (.55 + .5 * age) * rng.uniform(.8, 1.2)
        low, high = (tuple(int(min(255, c * 255 * k)) for c in tone) for k in (.72, 1.12))
        level = int(60 + 150 * age)
        # Drawn again beyond each edge it crosses, so the square repeats without a seam.
        for ox in (-FINE, 0, FINE):
            for oy in (-FINE, 0, FINE):
                if not (-60 < x + ox < FINE + 60 and -60 < y + oy < FINE + 60):
                    continue
                move = lambda p: (p[0] + ox, p[1] + oy)
                pen.line([move((x, y)), move(middle)], low, 4)
                pen.line([move(middle), move(tip)], high, 3)
                relief.line([move((x, y)), move(middle)], level, 4)
                relief.line([move(middle), move(tip)], min(255, level + 45), 3)
    return np.asarray(picture) / 255, np.asarray(heights) / 255


def rgb(*c):
    return np.array(c, float)


def tint(value, dark, light):
    return dark + (light - dark) * value[..., None]


def dry_grass():
    ground = tint(noise(8), rgb(.30, .24, .15), rgb(.44, .36, .23))
    return paint_blades(ground, 15000, [(.80, .69, .44), (.74, .61, .37), (.86, .77, .55), (.60, .57, .32), (.68, .52, .31)], 34)


def green_grass():
    ground = tint(noise(8), rgb(.20, .20, .12), rgb(.30, .30, .18))
    return paint_blades(ground, 17000, [(.48, .53, .32), (.43, .49, .28), (.55, .58, .36), (.62, .59, .38), (.38, .44, .27)], 30)


def earth():
    lumps, fine = noise(6, 6, .6), noise(64, 3, .7)
    height = .3 * lumps + .15 * fine
    colour = tint(lumps * .6 + fine * .4, rgb(.36, .28, .20), rgb(.66, .55, .42))
    for count, size, share in ((3000, 9, .4), (420, 15, .22)):
        near, _, which = stones(count)
        radius = size * (.35 + .75 * rng.random(count))[which] * (rng.random(count) < share)[which]
        dome = np.sqrt(np.clip(1 - (near / np.maximum(radius, .1)) ** 2, 0, 1))
        shadow = smooth(1.7, .9, near / np.maximum(radius, .1)) * (radius > 0)
        colour *= (1 - .35 * shadow * (dome == 0))[..., None]
        grey = (.44 + .28 * rng.random(count))[which]
        body = (dome > 0)[..., None]
        colour = np.where(body, grey[..., None] * rgb(1, .91, .78) * (.78 + .2 * dome + .12 * fine)[..., None], colour)
        height = np.maximum(height, np.where(dome > 0, .3 + .6 * dome * size / 20, 0))
    return colour, height


def rock():
    warp, grain = noise(4, 5), noise(40, 4, .7)
    ledges = noise(3, 6, .55, (1, 4)) + .12 * warp
    # Ridges where the noise turns round: broken edges and cracks without a pattern.
    ridges = 1 - np.abs(noise(7, 5, .55) - .5) * 2
    cracks = smooth(.90, .985, ridges) * smooth(.35, .6, warp)
    height = .6 * ledges + .25 * grain + .25 * np.abs(noise(9, 4) - .5) - .3 * cracks
    colour = tint(np.clip(ledges * .5 + grain * .5, 0, 1), rgb(.44, .39, .32), rgb(.84, .78, .68)) * (1 - .5 * cracks)[..., None]
    lichen = smooth(.62, .78, noise(7)) * smooth(.4, .6, grain)
    return colour * (1 - lichen[..., None] * (1 - rgb(.84, .87, .72))), height


def seams(step, width):
    """1 on straight lines every `step` pixels, in both directions."""
    at = np.minimum(np.arange(FINE) % step, step - np.arange(FINE) % step)
    line = smooth(width, 0, at)
    return np.maximum(line[None], line[:, None])


def concrete():
    stain, cloud, grain = noise(4, 5, .6), noise(9), rng.random((FINE, FINE))
    grain = np.asarray(Image.fromarray((grain * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(1.2))) / 255
    joint = seams(FINE // 2, 7)
    near, second, _ = stones(26)
    crack = smooth(3.2, 0, second - near + 22 * np.abs(noise(24) - .5)) * smooth(.5, .7, cloud)
    value = .52 + .20 * (stain - .5) + .5 * (grain - .5) + .10 * (cloud - .5)
    colour = tint(value, rgb(.30, .30, .29), rgb(.72, .70, .67)) * (1 - .42 * joint - .4 * crack)[..., None]
    colour *= 1 - .22 * smooth(.62, .8, stain)[..., None] * rgb(.7, .9, 1.2)
    return colour, .7 + .25 * (grain - .5) - .4 * joint - .3 * crack


def metal():
    rows = np.arange(FINE) % 64 / 64
    rib = (smooth(.05, .16, rows) * smooth(.52, .41, rows))[None] * np.ones((FINE, 1))
    streak, spots = noise(24, 3, .6, (1, 1)), noise(12, 5, .65)
    runs = noise(4, 5, .6, (8, 1))
    lap = smooth(6, 0, np.abs(np.arange(FINE) - FINE // 2))[:, None]
    value = .55 + .16 * (runs - .5) + .10 * (streak - .5)
    colour = tint(value + .10 * (rib - .5), rgb(.34, .35, .36), rgb(.74, .75, .75)) * (1 - .3 * lap)[..., None]
    worn = smooth(.66, .8, spots) * smooth(.45, .7, runs)
    return colour * (1 - worn[..., None] * (1 - rgb(.72, .58, .46))), .2 + .6 * rib - .15 * lap


def finish(colour, height, steep, even):
    """Down to the final size, lit from the upper left like the game, with colour pulled to a middle grey."""
    h = np.asarray(Image.fromarray(height.astype('f4')).resize((SIDE, SIDE), Image.BOX))
    dx, dy = np.roll(h, -1, 1) - np.roll(h, 1, 1), np.roll(h, -1, 0) - np.roll(h, 1, 0)
    light = np.clip(1 + steep * (.83 * dx - .56 * dy), .45, 1.6)[..., None]
    small = np.asarray(Image.fromarray((np.clip(colour, 0, 1) * 255).astype('uint8')).resize((SIDE, SIDE), Image.BOX)) / 255 * light
    if even:
        # Large light and dark patches would show as a grid when the square repeats across a whole valley.
        grey = small @ rgb(.3, .59, .11)
        wide = np.asarray(Image.fromarray(np.tile(grey, (3, 3)).astype('f4')).resize((30, 30), Image.BOX).resize((SIDE * 3, SIDE * 3), Image.BICUBIC))
        small = small * (grey.mean() / wide[SIDE:SIDE * 2, SIDE:SIDE * 2, None]) ** .85
    # Most of the hue goes too: the picture of the map already says how brown or green a place is.
    mean = small.mean((0, 1))
    small = np.clip(small / (.8 * mean + .2 * mean @ rgb(.3, .59, .11)) * .5, 0, 1)
    low, high = np.percentile(h, (1, 99))
    return (np.dstack([small, .1 + .9 * np.clip((h - low) / (high - low), 0, 1)]) * 255 + .5).astype('uint8')


if __name__ == '__main__':
    layers = [(dry_grass, .5, True), (green_grass, .5, True), (earth, 1.6, True), (rock, 3.5, True), (concrete, .8, False), (metal, .8, False)]
    sheet = np.concatenate([finish(*make(), steep, even) for make, steep, even in layers])
    Image.fromarray(sheet).save(OUT, quality=80, alpha_quality=50, method=6, exact=True)
    print('bytes', os.path.getsize(OUT))
