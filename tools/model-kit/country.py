# landmarks and planting, run inside scene.py
if which == 'nl':
    ml = windmill().mesh('mill', .03); sl = sails().mesh('sail', 0)
    for i, (x, y, rz) in enumerate(((-132, -50, -.5), (-78, -98, -.35), (196, -50, -.4))): z = H(x, y); place(ml, x, y, z, rz); o = place(sl, x + 4.7 * math.sin(rz), y - 4.7 * math.cos(rz), z + 19.2, 0); o.rotation_euler = (0, .35 + i * .5, rz)
    tm = {c: [tulips(c, i).mesh('tul', 0) for i in range(2)] for c in ('tulR', 'tulY', 'tulP', 'tulO', 'tulW', 'tulV')}; order = ['tulR', 'tulR', 'tulY', 'tulY', 'tulP', 'tulP', 'tulO', 'tulW', 'tulV', 'tulY', 'tulR', 'tulO', 'tulP', 'tulW']
    for k in range(42):
        y0 = -80.5 - k * 1.25 - (k // 3) * .7
        for i in range(58):
            x = -168 + i * 3.4 + r.uniform(-.2, .2)
            if y0 < -147 or math.hypot(x + 78, y0 + 98) < 11: continue
            place(r.choice(tm[order[(k // 3) % len(order)]]), x, y0, H(x, y0), r.choice((0, pi)), r.uniform(.92, 1.08))
    hs = [canalhouse(i).mesh('gracht', .03) for i in range(10)]; x = 58
    for i in range(20): place(hs[(i * 7) % 10], x, -88, H(x, -88), 0 if False else pi); x += 7.4
    x = 64
    for i in range(7): place(hs[(i * 3 + 1) % 10], x, -112, H(x, -112), pi); x += 8.6
    place(kerk().mesh('kerk', .05), 146, -122, H(146, -122), pi); place(drawbridge().mesh('bridge', .03), 44, canal(44), 0, 0)
    cw = [cow(i).mesh('cow', .03) for i in range(4)]; [place(r.choice(cw), x, y, H(x, y), r.random() * 6.3) for x, y in [(-150 + r.gauss(0, 26), -8 + r.gauss(0, 13)) for _ in range(24)] + [(40 + r.gauss(0, 34), 165 + r.gauss(0, 9)) for _ in range(20)]]
if which == 'it':
    place(duomo().mesh('duomo', .05), -40, 226, H(-40, 226) - 2, .25); place(temple().mesh('temple', .05), -136, -26, H(-136, -26) + .6, -.55)
    vm = [vines(i).mesh('vine', 0) for i in range(3)]
    for k in range(34):
        for i in range(30):
            u, v = i * 3.7 - 55, k * 3.1 - 50; x, y = -176 + u * .94 - v * .34, 62 + u * .34 + v * .94
            if flat(x, y) < .75 and math.hypot(x + 128, y - 52) > 15 and -228 < x: place(r.choice(vm), x, y, H(x, y), .35 + r.choice((0, pi)), r.uniform(.9, 1.1))
    for w_, (x, y, rz) in zip(('ochre', 'rose', 'cream', 'ochre', 'rose', 'cream', 'ochre'), ((-8, 218, .1), (-58, 214, -.2), (-74, 226, .3), (12, 230, -.3), (-22, 206, .2), (30, 222, .1), (-90, 240, .2))): place(house(w_, 'tile', 9, 13, 8).mesh('h', .04), x, y, H(x, y) - 1.5, rz)
if which == 'fr':
    place(aqueduct().mesh('aqueduct', .05), -152, 118, H(-152, 118) - 2, .28); place(chateau().mesh('chateau', .05), 14, 158, H(14, 150) + 3.4, .06)
    vm = [vines(i).mesh('vine', 0) for i in range(3)]
    for k in range(16):
        for i in range(26):
            x, y = -44 + i * 3.7, 92 + k * 2.9
            if flat(x, y) < .7 and math.hypot(x - 14, y - 158) > 34: place(r.choice(vm), x, y, H(x, y), r.choice((0, pi)), r.uniform(.9, 1.1))
    cm = [tree('cypress', i).mesh('cy', 0) for i in range(2)]; [place(r.choice(cm), 14 + s * 9, y, H(14 + s * 9, y), r.random() * 6, .8) for s in (-1, 1) for y in range(96, 140, 7)]
