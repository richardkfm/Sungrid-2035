"""Noise and soft edges, used by every map."""
import numpy as np

TABLE = np.random.default_rng(12).random((256, 256)).astype('f4')
def vnoise(x, y):
    xi, yi = np.floor(x).astype(int), np.floor(y).astype(int); u, v = x - xi, y - yi; u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
    t = lambda a, b: TABLE[b & 255, a & 255]
    return (t(xi, yi) * (1 - u) + t(xi + 1, yi) * u) * (1 - v) + (t(xi, yi + 1) * (1 - u) + t(xi + 1, yi + 1) * u) * v
def fbm(x, y, f, octaves=4): return sum(vnoise(x * f * 2 ** o + o * 17.3, y * f * 2 ** o + o * 9.1) * .5 ** o for o in range(octaves)) / sum(.5 ** o for o in range(octaves))
def step(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def segment(x, y, a, b):
    (ax, ay), (bx, by) = a, b; d = (bx - ax) ** 2 + (by - ay) ** 2; t = np.clip(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / d, 0, 1)
    return np.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay))
