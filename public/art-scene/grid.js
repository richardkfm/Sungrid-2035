// The grid rule from the concept: every base building is a node, armoured ducts join neighbours.
// Buildings that can still reach each other form an "island", and each island must balance itself.
export const SHED_AT = 49.0, DARK_AT = 47.5, RESTART = 3;
export const NAMES = { hq: 'Headquarters', hub: 'Switchyard', works: 'Vehicle works', battery: 'Battery hall', solar: 'Solar field', wind: 'Dike turbines', hydrogen: 'Hydrogen plant', gasplant: 'Gas plant', laser1: 'Laser, west gate', laser2: 'Laser, south gate', laser3: 'Laser, east gate', fossil: 'Gas drill site', pipe: 'Fuel pipeline' };
export function makeGrid(country = 'nl') {
  const b = {
    hq: { firm: 6, loads: [{ n: 'Command and radar', mw: 6, pr: 0 }] },
    hub: {},
    works: { loads: [{ n: 'Production', mw: 24, pr: 3 }] },
    solar: { solar: country === 'nl' ? 26 : 44 },
    battery: { bank: { mw: 26, cap: 2400, charge: 1500 } },
    hydrogen: { firm: 20 },
    gasplant: { fuel: 40 },
    laser1: { loads: [{ n: 'Laser', mw: 12, pr: 1 }] }, laser2: { loads: [{ n: 'Laser', mw: 12, pr: 1 }] }, laser3: { loads: [{ n: 'Laser', mw: 12, pr: 1 }] },
  };
  const links = ['hub|hq', 'hub|works', 'hub|solar', 'hub|battery', 'hub|hydrogen', 'hub|laser1', 'hub|laser2', 'hydrogen|gasplant', 'gasplant|laser3'];
  if (country === 'nl') { b.wind = { firm: 22 }; links.push('hub|wind'); }
  const f = {}; for (const k in b) f[k] = 50;
  return { sun: 1, b, links, lost: new Set(), f, dark: {}, shed: new Set(), timer: {}, wait: {} };
}
// Fuel has to come from the outpost: all of it by pipeline, half of it if only the tanker trucks are left.
export const fuel = g => g.lost.has('fossil') ? 0 : g.lost.has('pipe') ? .5 : 1;
export const output = (g, id) => { const d = g.b[id]; return g.lost.has(id) || !d ? 0 : (d.firm || 0) + (d.solar || 0) * g.sun + fuel(g) * (d.fuel || 0); };
export function islands(g) {
  const left = new Set(Object.keys(g.b).filter(k => !g.lost.has(k))), out = [];
  while (left.size) {
    const q = [left.values().next().value], isl = []; left.delete(q[0]);
    while (q.length) { const d = q.pop(); isl.push(d); for (const l of g.links) { const [a, b] = l.split('|'), o = a === d ? b : b === d ? a : null; if (o && left.has(o)) { left.delete(o); q.push(o); } } }
    out.push(isl);
  }
  return out;
}
const loadsOf = (g, isl) => isl.flatMap(d => (g.b[d].loads || []).map(l => ({ ...l, at: d, id: d + ':' + l.n })));
const made = (g, isl) => isl.reduce((s, d) => s + output(g, d), 0);
const banksOf = (g, isl) => isl.map(d => g.b[d].bank).filter(Boolean);
const reachOf = (g, isl) => banksOf(g, isl).reduce((s, b) => { b.empty = b.charge <= 0 || (b.empty && b.charge < b.cap * .1); return s + (b.empty ? 0 : b.mw); }, 0);
// A battery that ran empty stays out until it is a tenth full, and only a quarter-full one may bring loads back.
export function step(g, dt) {
  return islands(g).flatMap(isl => {
    // Restart: an island must be able to carry its essential loads for RESTART seconds, so it cannot flicker.
    const essential = loadsOf(g, isl).filter(l => l.pr === 0).reduce((s, l) => s + l.mw, 0), able = made(g, isl) + reachOf(g, isl) >= Math.max(essential, 1);
    for (const d of isl) {
      g.wait[d] = g.dark[d] && able ? (g.wait[d] || 0) + dt : 0;
      if (g.wait[d] > RESTART) { g.dark[d] = false; g.f[d] = 49.2; g.wait[d] = 0; loadsOf(g, [d]).filter(l => l.pr > 0).forEach(l => g.shed.add(l.id)); }
    }
    const live = isl.filter(d => !g.dark[d]), dark = isl.filter(d => g.dark[d]);
    return [...(live.length ? [balance(g, live, dt)] : []), ...dark.map(d => balance(g, [d], dt))];
  });
}
function balance(g, isl, dt) {
  const key = [...isl].sort().join('+'), loads = loadsOf(g, isl), total = loads.reduce((s, l) => s + l.mw, 0);
  let dark = isl.every(d => g.dark[d]);
  const supply = dark ? 0 : made(g, isl), banks = banksOf(g, isl), reach = dark ? 0 : reachOf(g, isl), sum = () => loads.filter(l => !g.shed.has(l.id)).reduce((s, l) => s + l.mw, 0);
  let on = sum(), f = isl.reduce((s, d) => s + g.f[d], 0) / isl.length;
  const gap = supply + reach - on;
  f += (supply + reach <= 0 ? -3 : gap < -.01 ? .95 * gap / Math.max(on, 10) : (50 - f) * 1.4) * dt;
  g.timer[key] = (g.timer[key] || 0) + dt;
  if (!dark && f < SHED_AT && gap < 0 && g.timer[key] > .45) { const next = loads.filter(l => !g.shed.has(l.id)).sort((a, b) => b.pr - a.pr)[0]; if (next && next.pr > 0) { g.shed.add(next.id); g.timer[key] = 0; } }
  if (!dark && f > 49.7 && g.timer[key] > 1.2) { const back = loads.filter(l => g.shed.has(l.id)).sort((a, b) => a.pr - b.pr)[0]; const full = banks.every(b => b.charge > b.cap * .25); if (back && (full ? gap : supply - on) >= back.mw) { g.shed.delete(back.id); g.timer[key] = 0; } }
  if (dark || f < DARK_AT) { dark = true; f = 0; isl.forEach(d => { g.dark[d] = true; }); }
  isl.forEach(d => { g.f[d] = f; });
  on = dark ? 0 : sum(); const spare = supply - on;
  banks.forEach(b => { b.charge = Math.max(0, Math.min(b.cap, b.charge + Math.max(-b.mw, Math.min(20, dark ? 0 : spare)) * dt / banks.length)); });
  return { isl, key, f, dark, supply: dark ? 0 : supply, on, total, bank: dark || !banks.length ? 0 : spare < -.01 ? spare : 0, shed: loads.filter(l => g.shed.has(l.id)).map(l => l.at), charge: banks.length ? banks.reduce((s, b) => s + b.charge / b.cap, 0) / banks.length : null };
}
