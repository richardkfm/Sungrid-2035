"""Paints the close-up surfaces of the game: grass, earth, rock, concrete and metal.

    python surfaces.py         (needs numpy and Pillow)

Every layer is a seamless square of colour around a middle grey, so it can tint any ground or paint below it.
Light from the side of the game's sun is painted in. Alpha is the height, which decides where layers meet.
Layers from top to bottom: dry grass, green grass, earth with stones, rock, concrete, sheet metal, cladding,
asphalt, solar cells, vehicle paint, bare patches with weeds, armour, cloth, meadow and stony ground from high above.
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


def lines(pen, count, length, tone, width=1, wander=0.):
    """Scattered thin lines. Drawn again beyond each edge, so the square repeats without a seam."""
    for _ in range(count):
        x, y = rng.random(2) * FINE
        angle, points = rng.random() * 6.283, [(x, y)]
        for _ in range(8 if wander else 1):
            angle += rng.normal(0, wander) if wander else 0
            step = length * rng.uniform(.4, 1.3) / (8 if wander else 1)
            points.append((points[-1][0] + np.cos(angle) * step, points[-1][1] + np.sin(angle) * step))
        strength = int(tone * rng.uniform(.4, 1))
        for ox in (-FINE, 0, FINE):
            for oy in (-FINE, 0, FINE):
                pen.line([(a + ox, b + oy) for a, b in points], strength, width)


def drawn(paint, blur=.8):
    picture = Image.new('L', (FINE, FINE), 0)
    paint(ImageDraw.Draw(picture))
    return np.asarray(picture.filter(ImageFilter.GaussianBlur(blur))) / 255


def cladding():
    """9.6 m of wall: eight sheets side by side, two on top of each other, with screws and rain marks."""
    x, y = np.arange(FINE), np.arange(FINE)
    beside = np.minimum(x % 128, 128 - x % 128)[None] * np.ones((FINE, 1))
    above = np.minimum(y % 512, 512 - y % 512)[:, None] * np.ones((1, FINE))
    joint = np.maximum(smooth(4.5, 1.5, beside), smooth(5, 2, above))
    edge = np.maximum(smooth(9, 5, beside) * (1 - smooth(4.5, 3, beside)), smooth(10, 6, above) * (1 - smooth(5, 3, above)))
    screws = drawn(lambda pen: [pen.ellipse((i - 2.5, j - 2.5, i + 2.5, j + 2.5), fill=255) for i in range(12, FINE, 26) for k in (0, 512) for j in (k + 13, k + 499)], .6)
    sheet = (rng.random((2, 8)) - .5)[(y // 512)[:, None], (x // 128)[None]]
    # Rain runs down from each joint and fades on its way.
    down = (y % 512 / 512)[:, None]
    runs = smooth(.5, .85, noise(2, 3, .6, (20, 1))) * (1 - down) ** 1.4
    dust = smooth(.45, .95, down) * (.4 + .6 * noise(10, 4)) + .35 * smooth(24, 4, beside) * noise(16, 3)
    value = .60 + .07 * sheet + .05 * (noise(5, 4) - .5) + .10 * edge
    colour = tint(value, rgb(.30, .31, .32), rgb(.80, .80, .80)) * (1 - .62 * joint - .30 * screws - .26 * runs)[..., None]
    colour *= 1 - (.24 * dust)[..., None] * rgb(.75, 1, 1.35)
    return colour, .6 - .5 * joint + .15 * edge + .2 * screws


def asphalt():
    """12 m of yard: crushed stone in tar, sealed cracks, a repaired trench, tyre marks and oil."""
    chips, _, which = stones(9000)
    chip = smooth(6.5, 2.5, chips) * (.25 + .75 * rng.random(9000))[which]
    cloud, worn = noise(5, 5, .6), noise(11, 4)
    seal = drawn(lambda pen: lines(pen, 9, 520, 255, 7, .5), 1.2)
    crack = drawn(lambda pen: lines(pen, 34, 190, 230, 2, .7), .6)
    x, y = np.arange(FINE)[None], np.arange(FINE)[:, None]
    trench = smooth(3, -3, np.abs(x - 300 + 3 * (worn - .5)) - 46) * np.ones((FINE, 1))
    rim = smooth(5, 1, np.abs(np.abs(x - 300) - 46)) * np.ones((FINE, 1))
    tracks = sum(smooth(34, 8, np.abs(y - at + 60 * (np.sin(x / FINE * 6.283) * .5))) for at in (610, 760)) * smooth(.3, .7, worn)
    oil = smooth(.70, .84, noise(7, 4, .45))
    value = .44 + .26 * (cloud - .5) + .17 * (chip - .2)
    colour = tint(value, rgb(.22, .22, .23), rgb(.80, .79, .76))
    colour *= (1 - .22 * trench - .30 * rim - .20 * tracks - .55 * seal - .5 * crack - .34 * oil)[..., None]
    dust = smooth(.55, .8, noise(6, 4))[..., None]
    return colour * (1 + .30 * dust * rgb(1.15, 1, .75)), .4 + .14 * chip - .3 * crack + .15 * seal


def solar_cells():
    """2.4 m of solar glass: twelve by twelve cells with their fine wires, a little dust and dried drops."""
    step = FINE / 12
    x, y = (np.arange(FINE) % step)[None], (np.arange(FINE) % step)[:, None]
    ax, ay = np.minimum(x, step - x), np.minimum(y, step - y)
    gap = np.maximum(smooth(3.4, 1.4, np.minimum(ax, ay)), smooth(13, 10, ax + ay))
    wires = smooth(1.9, .5, np.abs(x % (step / 4) - step / 8)) * np.ones((FINE, 1))
    cell = np.array(rng.random((12, 12)))[(np.arange(FINE) // step).astype(int)[:, None], (np.arange(FINE) // step).astype(int)[None]]
    dust, drops = noise(5, 5, .6), smooth(5, 2, np.abs(stones(260)[0] - 9))
    value = .34 + .12 * (cell - .5)
    colour = tint(value * np.ones((FINE, FINE)), rgb(.20, .24, .36), rgb(.70, .80, 1))
    colour = colour + (.34 * gap + .20 * wires * (1 - gap))[..., None] * rgb(.9, .95, 1)
    return colour + (.13 * smooth(.45, .85, dust) + .05 * drops)[..., None] * rgb(1, .9, .72), .5 * np.ones((FINE, FINE)) - .2 * gap


def paint():
    """4 m of painted armour: plates with bolts, scratches, chipped spots and dust in the corners."""
    def plates(pen):
        for a, b, c, d in ((0, 0, 0, 1024), (0, 0, 620, 0), (620, 0, 620, 420), (0, 420, 1024, 420), (330, 420, 330, 1024), (330, 730, 1024, 730), (780, 730, 780, 1024)):
            pen.line((a, b, c, d), 255, 6)
    plate = drawn(plates, 1)
    bolts = drawn(lambda pen: [pen.ellipse((i - 5, j - 5, i + 5, j + 5), fill=255) for i, j in [(k, 438) for k in range(30, FINE, 90)] + [(348, k) for k in range(470, FINE, 90)] + [(602, k) for k in range(30, 400, 90)]], .8)
    scratch = drawn(lambda pen: lines(pen, 150, 95, 255, 1), .5)
    grain, cloud, spots = noise(90, 2, .6), noise(6, 5, .6), noise(26, 4, .6)
    near = np.asarray(Image.fromarray((plate * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(14))) / 255
    chips = smooth(.80, .86, spots + .8 * near)
    value = .50 + .16 * (cloud - .5) + .12 * (grain - .5)
    colour = tint(value, rgb(.30, .30, .30), rgb(.74, .74, .74)) * (1 - .55 * plate - .3 * chips)[..., None]
    colour += (.20 * scratch + .12 * bolts)[..., None]
    dust = (smooth(.5, .85, cloud) * .5 + near * 1.3)[..., None]
    return colour * (1 + .22 * dust * rgb(1.2, 1, .65)), .5 - .4 * plate + .3 * bolts - .1 * chips


def scrub():
    """Bare ground between the grass: cracked soil, small stones, weeds and a few flowers."""
    colour, height = earth()
    near, second, _ = stones(170)
    crack = smooth(5, 0, second - near + 10 * np.abs(noise(30) - .5)) * smooth(.4, .6, noise(5, 4))
    colour, height = colour * (1 - .45 * crack)[..., None], height - .2 * crack
    picture = Image.fromarray((np.clip(colour, 0, 1) * 255).astype('uint8'))
    relief = Image.fromarray((np.clip(height, 0, 1) * 200).astype('uint8'))
    pen, up = ImageDraw.Draw(picture), ImageDraw.Draw(relief)
    for _ in range(190):
        x, y, size, flower = *(rng.random(2) * FINE), rng.uniform(9, 26), rng.random()
        leaf = np.array((.42, .45, .28)) * rng.uniform(.7, 1.25)
        leaves = [(a + rng.normal(0, .2), size * rng.uniform(.6, 1.1), rng.uniform(.75, 1.2)) for a in np.linspace(0, 6.283, rng.integers(7, 13), endpoint=False)]
        for ox in (-FINE, 0, FINE):
            for oy in (-FINE, 0, FINE):
                for a, long, k in leaves:
                    end = (x + ox + np.cos(a) * long, y + oy + np.sin(a) * long)
                    pen.line([(x + ox, y + oy), end], tuple(int(min(255, c * 255 * k)) for c in leaf), 4)
                    up.line([(x + ox, y + oy), end], 235, 4)
                if flower < .3:
                    tone = ((235, 205, 90), (225, 120, 70), (225, 220, 210))[int(flower * 10)]
                    for a, long, _ in leaves[::3]:
                        cx, cy = x + ox + np.cos(a) * long * .6, y + oy + np.sin(a) * long * .6
                        pen.ellipse((cx - 3, cy - 3, cx + 3, cy + 3), fill=tone)
    return np.asarray(picture) / 255, np.asarray(relief) / 255


def armour():
    """3 m of armour: welded plates, a rough strip to walk on, lids with bolts, small signs, chips and dried mud."""
    x, y = np.arange(FINE)[None], np.arange(FINE)[:, None]
    seams_at = ((0, 0, 0, 1024), (0, 0, 1024, 0), (0, 350, 660, 350), (660, 0, 660, 1024), (260, 350, 260, 1024), (660, 610, 1024, 610))
    weld = drawn(lambda pen: [pen.ellipse((a + (c - a) * t - 6, b + (d - b) * t - 6, a + (c - a) * t + 6, b + (d - b) * t + 6), fill=255) for a, b, c, d in seams_at for t in np.arange(0, 1, 9 / (abs(c - a) + abs(d - b)))], .9)
    gap = drawn(lambda pen: [pen.line(q, 255, 17) for q in seams_at], 2.5)
    lids = ((60, 60, 230, 200), (330, 480, 590, 640), (740, 90, 940, 260), (720, 700, 860, 940))
    lid = drawn(lambda pen: [pen.rounded_rectangle(q, 14, outline=255, width=5) for q in lids], .8)
    bolt = drawn(lambda pen: [pen.ellipse((i - 5, j - 5, i + 5, j + 5), fill=255) for a, b, c, d in lids for i in (a + 17, (a + c) / 2, c - 17) for j in (b + 17, d - 17)], .8)
    grip = smooth(.45, .6, noise(150, 1)) * smooth(3, -3, np.abs(x - 460) - 150) * smooth(3, -3, np.abs(y - 830) - 130)
    sign = drawn(lambda pen: [pen.rectangle((a, b, a + w, b + 5), fill=255) for a, b, w in ((80, 230, 60), (80, 241, 42), (345, 660, 80), (345, 671, 52), (750, 280, 46), (900, 640, 70), (900, 651, 38))], .5)
    grain, cloud, spots = noise(110, 2, .6), noise(5, 5, .6), noise(30, 4, .6)
    near = np.asarray(Image.fromarray((np.maximum(gap, lid) * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(12))) / 255
    chip = smooth(.86, .90, spots + .55 * near)
    rim = smooth(.82, .86, spots + .55 * near) - chip
    scratch = drawn(lambda pen: lines(pen, 130, 80, 255, 1), .5)
    runs = smooth(.55, .85, noise(2, 3, .6, (26, 1))) * near
    mud = smooth(.58, .75, noise(9, 5, .62))
    value = .50 + .14 * (cloud - .5) + .16 * (grain - .5)
    colour = tint(value, rgb(.30, .30, .30), rgb(.74, .74, .74)) * (1 - .42 * gap - .55 * lid - .38 * chip - .28 * grip - .25 * runs)[..., None]
    colour += (.17 * weld + .14 * bolt + .13 * scratch + .16 * rim + .34 * sign)[..., None]
    return colour * (1 + (.24 * mud + .16 * near)[..., None] * rgb(1.3, 1, .5)), .5 - .3 * gap + .4 * weld - .3 * lid + .35 * bolt + .2 * grip - .1 * chip


def cloth():
    """1 m of field uniform: woven thread, folds, stitched seams with a pocket, and a faint pattern of small squares."""
    x, y = np.arange(FINE)[None], np.arange(FINE)[:, None]
    weave = (np.sin(x * 6.283 / 16) * np.sin(y * 6.283 / 16) > 0).astype(float)
    folds = 1 - np.abs(noise(4, 3, .5, (1, 2)) - .5) * 2
    cell = lambda q: q[8::32, 8::32].repeat(32, 0).repeat(32, 1)
    first, second = cell(noise(9, 3)), cell(noise(7, 3))
    stitch = drawn(lambda pen: [pen.line((a + (c - a) * t, b + (d - b) * t, a + (c - a) * (t + .012), b + (d - b) * (t + .012)), 255, 5) for a, b, c, d in ((0, 512, 1024, 512), (512, 0, 512, 1024), (110, 110, 400, 110), (110, 110, 110, 420), (400, 110, 400, 420), (110, 420, 400, 420), (110, 200, 400, 200)) for t in np.arange(0, 1, .02)], .8)
    value = .52 + .07 * (weave - .5) + .34 * (folds - .6)
    colour = tint(value, rgb(.26, .26, .25), rgb(.78, .77, .73))
    colour *= (1 - .42 * smooth(.56, .58, first) + .30 * smooth(.62, .64, second))[..., None]
    return colour * (1 - .35 * stitch)[..., None], .45 + .4 * folds - .2 * stitch


def shade(height, slope):
    """Where something higher towards the sun, at the lower left, keeps the light away."""
    far = [np.roll(height, (-k, k), (0, 1)) - k * slope for k in range(1, int(.9 / slope), 2)]
    return smooth(0, .1, np.max(far, axis=0) - height)


def mounds(count, size, share, ragged):
    """Scattered lumps with torn edges: how high they are, and a number from 0 to 1 for each."""
    near, _, which = stones(count)
    radius = size * (.45 + .75 * rng.random(count))[which] * (rng.random(count) < share)[which]
    dome = np.sqrt(np.clip(1 - (near * (1 + ragged) / np.maximum(radius, .1)) ** 2, 0, 1)) * (radius > 0)
    return dome * radius / size, rng.random(count)[which]


def meadow():
    """46 m of meadow from high above: tufts drawn as stars of blades, low clumps, bare spots and a few stones."""
    cloud, grain = noise(14, 4, .6), noise(170, 2, .7)
    bare = smooth(.60, .68, noise(16, 5, .6))
    colour = tint(.50 + .14 * (cloud - .5) + .24 * (grain - .5) + .08 * bare, rgb(.10, .11, .05), rgb(.92, .86, .62))
    picture = Image.fromarray((np.clip(colour, 0, 1) * 255).astype('uint8'))
    relief = Image.fromarray((26 * grain).astype('uint8'))
    pen, up = ImageDraw.Draw(picture), ImageDraw.Draw(relief)
    clumps = rng.random((260, 2)) * FINE
    for i in range(7800):
        # Most tufts stand together, the rest anywhere.
        x, y = (clumps[rng.integers(len(clumps))] + rng.normal(0, 19, 2)) % FINE if rng.random() < .55 else rng.random(2) * FINE
        if bare[int(y), int(x)] > rng.random():
            continue
        size, tone, count = rng.uniform(4, 8) * (1.7 if rng.random() < .10 else 1), rng.uniform(.34, .66), rng.integers(6, 10)
        leaves = [(a + rng.normal(0, .3), size * rng.uniform(.6, 1.15)) for a in np.linspace(0, 6.283, count, endpoint=False)]
        for ox in (-FINE, 0, FINE):
            for oy in (-FINE, 0, FINE):
                if not (-20 < x + ox < FINE + 20 and -20 < y + oy < FINE + 20):
                    continue
                for a, long in leaves:
                    # The side towards the sun, at the lower left, is the bright one.
                    k = tone * (1 - .22 * np.cos(a + .8)) + .04
                    end = (x + ox + np.cos(a) * long, y + oy + np.sin(a) * long)
                    pen.line([(x + ox, y + oy), end], tuple(int(255 * k * c) for c in (1, .97, .70)), 3)
                    up.line([(x + ox, y + oy), end], int(95 + 11 * size), 3)
    colour, height = np.asarray(picture) / 255, np.asarray(relief) / 255
    stone, tone = mounds(1500, 6, .07, .2)
    colour = np.where((stone > .05)[..., None], tint(.55 + .25 * tone, rgb(0, 0, 0), rgb(1, .96, .88)), colour)
    height = np.maximum(height, .4 * stone)
    return colour * (1 - .42 * shade(height, .06))[..., None], height


def stony():
    """40 m of bare ground from high above: gravel, larger stones, dry cracks and low weeds."""
    cloud, torn, grain = noise(12, 5, .6), (noise(70, 3, .7) - .5) * 1.5, noise(190, 2, .7)
    near, second, _ = stones(420)
    crack = smooth(4, 0, second - near + 9 * np.abs(torn)) * smooth(.45, .65, noise(8, 3))
    height, value = .10 * grain + .10 * cloud, .52 + .24 * (cloud - .5) + .24 * (grain - .5) - .16 * crack
    colour = tint(value, rgb(.12, .09, .06), rgb(.95, .84, .68))
    for count, size, share, high in ((5200, 5, .25, .2), (700, 10, .14, .4)):
        stone, tone = mounds(count, size, share, .4 * torn)
        colour = np.where((stone > .05)[..., None], tint(.46 + .22 * tone + .1 * stone, rgb(0, 0, 0), rgb(1, .92, .80)), colour)
        height = np.maximum(height, high * stone)
    weed, tone = mounds(900, 10, .22, torn)
    colour = np.where((weed > .05)[..., None], tint(.4 + .3 * tone, rgb(0, 0, 0), rgb(.80, .84, .50)), colour)
    height = np.maximum(height, .3 * weed)
    return colour * (1 - .45 * shade(height, .035))[..., None], height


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
    layers = [(dry_grass, .5, True), (green_grass, .5, True), (earth, 1.6, True), (rock, 3.5, True), (concrete, .8, False), (metal, .8, False),
              (cladding, .5, False), (asphalt, .9, False), (solar_cells, .3, False), (paint, .7, False), (scrub, 1.4, True),
              (armour, .8, False), (cloth, 1.2, False), (meadow, .5, True), (stony, 1.2, True)]
    sheet = np.concatenate([finish(*make(), steep, even) for make, steep, even in layers])
    Image.fromarray(sheet).save(OUT, quality=80, alpha_quality=50, method=6, exact=True)
    print('bytes', os.path.getsize(OUT))
