import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { model, depth, patchNormal, groundMaterial, waterMaterial, uni, KIND, skyUni, skyMat, NOISE } from './look.js';
import { fx, fxU, puff, burn, boom, tick, clearFx } from './fx.js';
import { makeGrid, step, output, NAMES } from './grid.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], STILL = location.hash === '#still', calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const R = new T.WebGLRenderer({ canvas: $('#view'), powerPreference: 'high-performance', preserveDrawingBuffer: STILL });
R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap; R.toneMapping = T.AgXToneMapping;
const scene = new T.Scene(), cam = new T.PerspectiveCamera(36, 1, 2, 5000); scene.fog = new T.FogExp2('#999', .001);
const sun = new T.DirectionalLight('#fff', 3); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -.0004; sun.shadow.normalBias = .12; Object.assign(sun.shadow.camera, { left: -150, right: 150, top: 150, bottom: -150, near: 10, far: 900 }); scene.add(sun, sun.target);
const lamps = [...Array(6)].map(() => { const l = new T.PointLight('#ffb066', 0, 70, 2); scene.add(l); return l; }), fires = [...Array(3)].map(() => { const l = new T.PointLight('#ff6a1c', 0, 130, 2); scene.add(l); return l; });
const dome = new T.Mesh(new T.SphereGeometry(1, 32, 24), skyMat); dome.frustumCulled = false; dome.renderOrder = -5; scene.add(dome, fx);
const pm = new T.PMREMGenerator(R), envScene = new T.Scene(), dome2 = new T.Mesh(dome.geometry, skyMat); dome2.frustumCulled = false; dome2.scale.setScalar(50); envScene.add(dome2); let envRT;

// ---- picture chain: scene, contact shadows, glow, film tone
const comp = new EffectComposer(R, new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 }));
const ao = new GTAOPass(scene, cam, 4, 4); ao.updateGtaoMaterial({ radius: 3.2, distanceExponent: 1.2, thickness: 3, scale: 1.25, samples: 12, screenSpaceRadius: false }); patchNormal(ao.normalMaterial);
const hidden = () => [fx, dome, cables, ring, world?.trees].filter(Boolean), aoRender = ao.render.bind(ao); ao.render = (...a) => { const h = hidden().filter(o => o.visible); h.forEach(o => { o.visible = false; }); aoRender(...a); h.forEach(o => { o.visible = true; }); };
const bloom = new UnrealBloomPass(new T.Vector2(4, 4), .5, .55, 1.05);
comp.addPass(new RenderPass(scene, cam)); comp.addPass(ao); comp.addPass(bloom); comp.addPass(new OutputPass());
comp.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `varying vec2 u;uniform sampler2D tDiffuse;void main(){vec3 c=texture2D(tDiffuse,u).rgb;float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,1.1);c=clamp(c,0.,1.);c=mix(c,c*c*(3.-2.*c),.5);c+=mix(vec3(-.006,.002,.014),vec3(.014,.004,-.014),l);vec2 q=u-.5;c*=1.-dot(q,q)*.42;gl_FragColor=vec4(c,1.);}` }));

// ---- light for each country and hour: sun azimuth/elevation in degrees, colours, strength
const HOURS = {
  day: { el: 38, az: -128, sun: '#ffe9c8', i: 6.6, zen: '#2563a8', hor: '#b3cad6', gnd: '#5a5a48', env: .7, fog: '#9fb2ba', fd: .00075, ex: 1.18, lamp: .15, solar: 1, cloud: .55, stars: 0 },
  dusk: { el: 11, az: -152, sun: '#ffc496', i: 6.8, zen: '#30486e', hor: '#d8ac88', gnd: '#4c4036', env: .8, fog: '#b89a86', fd: .001, ex: 1.2, lamp: .7, solar: .45, cloud: .7, stars: 0 },
  night: { el: 34, az: 40, sun: '#8fb2ea', i: 1.15, zen: '#060d1c', hor: '#1f3350', gnd: '#0b1017', env: 1.3, fog: '#14213a', fd: .0014, ex: 1.35, lamp: 1, solar: .15, cloud: .5, stars: 1 },
};
const PLACE = {
  nl: { title: 'Netherlands', note: 'Windmills, tulips and canal houses, with strong wind and gas under the farmland.', tint: { hor: '#b4c4cb', cloud: .8, fd: .0001, i: -.6 }, dusk: {} , fuel: 'Gas drill site' },
  it: { title: 'Italy', note: 'A hill town, vineyards and a Greek temple, with superb sun and oil under the slopes.', tint: { hor: '#c3bfa8', fog: '#b8ad92', cloud: .35, sun: '#ffe2b4' }, fuel: 'Oil field' },
  fr: { title: 'France', note: 'A château, a Roman aqueduct and lavender. Shale gas lies under the hills.', tint: { cloud: .4, sun: '#ffe6bd' }, fuel: 'Fracking site' },
};
const C2 = (x, y, h = 0) => new T.Vector3(x, h, -y); // model plans are z-up; the scene is y-up
const ZUP = new T.Matrix4().makeRotationX(-Math.PI / 2), YUP = ZUP.clone().invert(), eu = new T.Euler(0, 0, 0, 'ZYX'), qu = new T.Quaternion(), one = new T.Vector3();
const placeM = ([x, y, z, rx, ry, rz, s], m = new T.Matrix4()) => { eu.set(rx, ry, rz, 'ZYX'); m.compose(new T.Vector3(x, y, z), qu.setFromEuler(eu), one.setScalar(s)); return m.premultiply(ZUP).multiply(YUP); };

let world, cables, ring, grid, country = 'nl', hour = 'day', power = 0, powerGoal = 0, busy = 0, isl = [], shake = 0;
const PLANT = /^(cy|cypress|pine|olive|broad|poplar|bush|lavender|lv|tul|vine|tree)$/, pickMat = new T.MeshBasicMaterial(), cache = {}, loader = new GLTFLoader();
const NODE = { hq: 'hq', switchyard: 'hub', works: 'works', battery: 'battery', solar: 'solar', hydrogen: 'hydrogen', gasplant: 'gasplant', rig: 'fossil', pumpjack: 'fossil', pipeline: 'pipe', sail: 'sail', t: 'wind', r: 'wind' };

function bake(node, mats) { // one geometry per model, with the material written into each vertex
  const pos = [], nor = [], col = [], mat = [], idx = [], v = new T.Vector3(), nm = new T.Matrix3(); let off = 0; node.updateWorldMatrix(true, true);
  node.traverse(o => { if (!o.isMesh) return; const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, name = o.material.name, q = mats[name] || [.3, .3, .3, '', .8, 0, 0]; nm.getNormalMatrix(o.matrixWorld);
    const grain = ['gravel', 'sedum', 'soil', 'sand', 'asphalt', 'canvas'].includes(name), kind = name === 'live' ? 9 : grain ? 8 : KIND[q[3]] || 0;
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); pos.push(v.x, v.y, v.z); v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor.push(v.x, v.y, v.z); col.push(q[0], q[1], q[2]); mat.push(q[4], q[5], q[6], kind); }
    for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off); off += P.count; });
  return { pos, nor, col, mat, idx };
}
function geo(b) { const g = new T.BufferGeometry(), f = (n, a, k) => g.setAttribute(n, new T.Float32BufferAttribute(a, k)); f('position', b.pos, 3); f('normal', b.nor, 3); f('color', b.col, 3); f('aMat', b.mat, 4); g.setIndex(b.idx); return g; }
function inst(g, n, shadow = true) { const m = new T.InstancedMesh(g, model, n), st = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4); for (let i = 0; i < n; i++) st.setXYZW(i, 1, 0, 0, (i * 7.31) % 9); st.setUsage(T.DynamicDrawUsage); g.setAttribute('iState', st); m.customDepthMaterial = depth; m.castShadow = shadow; m.receiveShadow = true; return m; }

async function load(c) {
  if (cache[c]) return cache[c];
  const [glb, plan, map] = await Promise.all([loader.loadAsync(`./${c}.glb`), fetch(`./${c}.json`).then(r => r.json()), new T.TextureLoader().loadAsync(`./${c}.jpg`)]);
  const W = { group: new T.Group(), trees: new T.Group(), nodes: {}, rotors: [], sails: [], drones: null, tankers: null, pick: [], plan }, H = new Float32Array(plan.height), n = 200;
  W.height = (x, y) => { const u = T.MathUtils.clamp((x + 330) / 660 * (n - 1), 0, n - 1.001), v = T.MathUtils.clamp((y + 150) / 610 * (n - 1), 0, n - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j; return (H[j * n + i] * (1 - a) + H[j * n + i + 1] * a) * (1 - b) + (H[j * n + n + i] * (1 - a) + H[j * n + n + i + 1] * a) * b; };
  // ground, then mirrored copies so the horizon never ends
  map.colorSpace = T.SRGBColorSpace; map.anisotropy = 8; const gm = groundMaterial(map), tile = s => { const k = Math.floor((n - 1) / s) + 1, p = [], uv = [], ix = []; for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const a = Math.min(i * s, n - 1), b = Math.min(j * s, n - 1); p.push(-330 + 660 * a / (n - 1), H[b * n + a], -(-150 + 610 * b / (n - 1))); uv.push(a / (n - 1), b / (n - 1)); } for (let j = 0; j < k - 1; j++) for (let i = 0; i < k - 1; i++) { const a = j * k + i; ix.push(a, a + 1, a + k, a + 1, a + k + 1, a + k); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g; };
  const main = new T.Mesh(tile(1), gm); main.receiveShadow = true; main.castShadow = c !== 'nl'; W.group.add(main); W.ground = main; const low = tile(199 / 33 | 0 || 6);
  for (let i = -2; i <= 2; i++) for (let j = -1; j <= 3; j++) if (i || j) { const m = new T.Mesh(low, gm); const mx = i % 2 ? -1 : 1, mz = j % 2 ? -1 : 1; m.scale.set(mx, 1, mz); m.position.set(i * 660, -.05, mz === 1 ? -j * 610 : -(2 * (-150) + 610 * (j + 1))); W.group.add(m); }
  if (c === 'nl') { const w = new T.Mesh(new T.PlaneGeometry(3300, 34), waterMaterial()); w.rotation.x = -Math.PI / 2; w.position.set(0, -1.3, 66); w.receiveShadow = true; W.group.add(w); }
  const src = {}; glb.scene.traverse(o => { if (/^m\d+$/.test(o.name) && !src[o.name]) src[o.name] = o; });
  const still = { pos: [], nor: [], col: [], mat: [], idx: [] }; let trucks = 0;
  for (const it of plan.items) {
    const b = bake(src[it.m], plan.mats); let node = NODE[it.k];
    if (!node && it.k !== 'laser' && (it.at.length < 3 || /^(gracht|h|rock)$/.test(it.k)) && !PLANT.test(it.k)) { // scenery that appears once or twice is welded together
      for (const at of it.at) { const M = placeM(at), N = new T.Matrix3().getNormalMatrix(M), v = new T.Vector3(), o = still.pos.length / 3; for (let i = 0; i < b.pos.length; i += 3) { v.set(b.pos[i], b.pos[i + 1], b.pos[i + 2]).applyMatrix4(M); still.pos.push(v.x, v.y, v.z); v.set(b.nor[i], b.nor[i + 1], b.nor[i + 2]).applyMatrix3(N).normalize(); still.nor.push(v.x, v.y, v.z); } for (const k of ['col', 'mat']) for (const x of b[k]) still[k].push(x); for (const i of b.idx) still.idx.push(i + o); }
      continue;
    }
    if (PLANT.test(it.k)) { // plants: distant ones carry half the leaves
      const far = a => Math.hypot(a[0] - 20, a[1] - 40) > 135; for (const [list, half] of [[it.at.filter(a => !far(a)), 0], [it.at.filter(far), 1]]) { if (!list.length) continue; const idx = half ? b.idx.filter((_, i) => (i / 6 | 0) % 2) : b.idx, m = inst(geo({ ...b, idx }), list.length, !/bush|lv|tul|vine/.test(it.k)); list.forEach((a, i) => m.setMatrixAt(i, placeM(a))); W.trees.add(m); }
      continue;
    }
    const g = geo(b), m = inst(g, it.at.length); it.at.forEach((a, i) => m.setMatrixAt(i, placeM(a))); m.userData.at = it.at; W.group.add(m);
    if (it.k === 'laser') it.at.forEach((a, i) => { (W.nodes['laser' + (i + 1)] = W.nodes['laser' + (i + 1)] || []).push([m, i]); });
    else if (node) it.at.forEach((a, i) => { (W.nodes[node] = W.nodes[node] || []).push([m, i]); });
    if (it.k === 'sail') { m.frustumCulled = false; W.sails.push(m); } if (it.k === 'r') { m.frustumCulled = false; W.rotors.push(m); } if (it.k === 'drone') { m.frustumCulled = false; W.drones = m; }
    if (it.k === 'truck' && it.at.length === 3) { m.frustumCulled = false; W.tankers = m; trucks++; }
  }
  W.group.add(W.trees); const sm = inst(geo(still), 1); sm.setMatrixAt(0, new T.Matrix4()); W.group.add(sm);
  // where each building stands, for clicking, labels and fire
  W.box = {}; for (const id in W.nodes) { if (id === 'pipe' || id === 'sail') continue; const B = new T.Box3(), t = new T.Box3(), M = new T.Matrix4(); for (const [m, i] of W.nodes[id]) { if (W.rotors.includes(m) || (id === 'fossil' && m.count > 1)) continue; m.geometry.computeBoundingBox(); m.getMatrixAt(i, M); t.copy(m.geometry.boundingBox).applyMatrix4(M); if (id === 'wind') { t.expandByScalar(4); const p = new T.Mesh(new T.BoxGeometry(...t.getSize(one).toArray()), pickMat); t.getCenter(p.position); p.userData.id = id; p.updateMatrixWorld(); W.pick.push(p); } B.union(t); }
    W.box[id] = B; if (id !== 'wind') { const s = B.getSize(new T.Vector3()), p = new T.Mesh(new T.BoxGeometry(s.x, s.y, s.z), pickMat); B.getCenter(p.position); p.userData.id = id; p.updateMatrixWorld(); W.pick.push(p); } }
  { const B = W.box.pipe = new T.Box3(new T.Vector3(69, W.height(74, 64) - 1, -90), new T.Vector3(79, W.height(74, 64) + 5, -40)), p = new T.Mesh(new T.BoxGeometry(...B.getSize(new T.Vector3()).toArray()), pickMat); B.getCenter(p.position); p.userData.id = 'pipe'; p.updateMatrixWorld(); W.pick.push(p); }
  // underground cables, only seen in the power view
  const links = Object.fromEntries(plan.links.map(([k, p]) => [k, p])); if (c === 'nl') links.wind = [[-222, 181], [-150, 188], [-78, 195], [-30, 110], [-26, 60], [-18, 8], [-9, -3]];
  W.cables = new T.Group(); for (const k in links) { const p = links[k], pts = []; for (let i = 0; i < p.length - 1; i++) { const [a, b] = [p[i], p[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), s = Math.max(1, L / 2 | 0); for (let j = i ? 1 : 0; j <= s; j++) { const x = a[0] + (b[0] - a[0]) * j / s, y = a[1] + (b[1] - a[1]) * j / s; pts.push(C2(x, y, W.height(x, y) + .25)); } }
    const pos = [], uv = [], ix = []; let d = 0; pts.forEach((q, i) => { const t = pts[Math.min(i + 1, pts.length - 1)].clone().sub(pts[Math.max(i - 1, 0)]).setY(0).normalize(), w = k === 'wind' ? 2.2 : 1.7; if (i) d += q.distanceTo(pts[i - 1]); pos.push(q.x - t.z * w, q.y, q.z + t.x * w, q.x + t.z * w, q.y, q.z - t.x * w); uv.push(d, -1, d, 1); if (i) { const o = i * 2; ix.push(o - 2, o - 1, o, o - 1, o + 1, o); } });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
    const m = new T.Mesh(g, new T.ShaderMaterial({ side: T.DoubleSide, transparent: true, depthWrite: false, depthTest: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, uniforms: { uT: uni.uT, on: { value: 1 }, k: { value: 0 }, dir: { value: 1 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec2 u;uniform float uT,on,k,dir;void main(){float a=abs(u.y),core=1.-smoothstep(.16,.26,a),halo=pow(1.-a,2.);float p=pow(.5+.5*sin(u.x*.42-uT*5.*dir),8.);vec3 c=mix(vec3(.55,.05,.03)*(core+halo*.3),vec3(1.9,.86,.13)*(core*(.55+2.6*p)+halo*(.28+.5*p)),on);if(on<.5)c*=step(.45,fract(u.x*.22));float al=clamp(core+halo*.35,0.,1.)*k;gl_FragColor=vec4(c*k,al*.8);}` })); m.renderOrder = 6; m.userData.link = k; W.cables.add(m); }
  return cache[c] = W;
}
const linkEnds = k => { const [a, b] = k.split('-'); return b ? [a, b] : ['hub', a]; };

function light() {
  const h = { ...HOURS[hour] }, p = PLACE[country].tint; if (hour === 'day') { for (const k of ['hor', 'fog', 'sun']) if (p[k]) h[k] = p[k]; h.i += p.i || 0; } h.cloud = p.cloud ?? h.cloud; h.fd += p.fd || 0;
  const e = h.el * Math.PI / 180, a = h.az * Math.PI / 180, dir = new T.Vector3(Math.cos(e) * Math.cos(a), Math.sin(e), -Math.cos(e) * Math.sin(a)); light.dir = dir; light.h = h;
  sun.color.set(h.sun); skyUni.dir.value.copy(dir); skyUni.zen.value.set(h.zen); skyUni.hor.value.set(h.hor); skyUni.gnd.value.set(h.gnd); skyUni.sunC.value.set(h.sun).multiplyScalar(hour === 'night' ? .35 : 1); skyUni.cloud.value = h.cloud; skyUni.stars.value = h.stars; uni.uSunCol.value.set(h.sun).multiplyScalar(h.i * .16);
  scene.fog.color.set(h.fog); scene.fog.density = h.fd; R.toneMappingExposure = h.ex; bloom.strength = hour === 'night' ? .62 : .32; grid.sun = h.solar; envRT?.dispose(); envRT = pm.fromScene(envScene, .02, 1, 200); scene.environment = envRT.texture;
  fxU.lit.value.set(h.sun).multiplyScalar(h.i * .18); fxU.amb.value.set(h.hor).multiplyScalar(hour === 'night' ? .5 : .75);
}

// ---- camera
const VIEWS = { base: { x: 14, z: -16, d: 205, yaw: -.36, pitch: .47 }, site: { x: 104, z: -112, d: 125, yaw: -.35, pitch: .36 }, close: { x: 4, z: 14, d: 92, yaw: -.5, pitch: .33 } };
const LAND = { nl: { x: 22, z: 30, d: 205, yaw: -1.2, pitch: .19 }, it: { x: -30, z: -60, d: 225, yaw: -.82, pitch: .13 }, fr: { x: -30, z: -62, d: 235, yaw: -.52, pitch: .13 } };
const view = { ...LAND.nl }, goal = { ...view }, look = new T.Vector3();
function aim() { const y = world ? Math.max(0, world.height(view.x, -view.z)) : 0, h = Math.cos(view.pitch) * view.d; look.set(view.x, y + 4, view.z); cam.position.set(look.x + Math.sin(view.yaw) * h, look.y + Math.sin(view.pitch) * view.d, look.z + Math.cos(view.yaw) * h); if (world) cam.position.y = Math.max(cam.position.y, world.height(cam.position.x, -cam.position.z) + 5); if (shake > .01 && !calm) { cam.position.x += Math.sin(uni.uT.value * 61) * shake; cam.position.y += Math.sin(uni.uT.value * 73) * shake; } cam.lookAt(look); cam.updateMatrixWorld();
  sun.target.position.copy(look); sun.position.copy(look).addScaledVector(light.dir, 420); const s = Math.min(230, Math.max(90, view.d * .85)), c = sun.shadow.camera; if (Math.abs(c.right - s) > 6) { c.left = c.bottom = -s; c.right = c.top = s; c.updateProjectionMatrix(); } }

// ---- buildings: power, damage, fire
const st = {}; const reset = () => { for (const k in NAMES) st[k] = { p: 1, d: 0, dg: 0, heat: 0, age: 0 }; };
const has = id => world && world.box[id];
function destroy(id, instant) {
  if (!has(id) || grid.lost.has(id)) return; if (id === 'wind' || id === 'fossil' || id === 'pipe' || grid.b[id]) grid.lost.add(id);
  const s = st[id], at = spot(id); s.dg = 1; if (instant) { s.d = 1; s.heat = .8; s.age = 6; isl = step(grid, .001); return panel(); }
  s.delay = .75; for (let i = 0; i < 3; i++) for (let j = 0; j < 9; j++) { const k = j / 9; puff(3, at.x + 110 - 0 + i * 5, at.y + 95 - i * 6, at.z + 80, { vx: -110 / .72, vy: -95 / .72, vz: -80 / .72, s: .9 - k * .6, grow: 0, life: .75 - i * .03, age: -k * .05, drag: 0, al: 1 }); }
  if (id === 'fossil') say(`${name(id)} hit. The gas plant has no fuel.`); else if (id === 'pipe') say('Pipeline hit. Tanker trucks bring only half the fuel.'); else say(`${name(id)} destroyed.`); isl = step(grid, .001); panel();
}
function rebuild(id) { grid.lost.delete(id); const s = st[id]; s.dg = 0; s.heat = 0; delete s.delay; if (grid.b[id]) { grid.dark[id] = false; grid.f[id] = 49.2; } say(`${name(id)} rebuilt.`); isl = step(grid, .001); panel(); }
const toggle = id => grid.lost.has(id) ? rebuild(id) : destroy(id);
const spot = id => id === 'wind' ? C2(-6, 204, 2) : world.box[id].getCenter(new T.Vector3()).setY(world.box[id].min.y);
const name = id => id === 'fossil' ? PLACE[country].fuel : NAMES[id]; let sayT = 0; const say = t => { $('#say').textContent = t; sayT = 4; };

function tickWorld(dt) {
  const t = uni.uT.value; isl = step(grid, dt);
  const liveOf = {}; isl.forEach(i => i.isl.forEach(d => { liveOf[d] = !i.dark && !i.shed.includes(d) && (i.supply > 0 || i.bank < 0); })); liveOf.fossil = liveOf.pipe = !grid.lost.has('fossil'); if (grid.lost.has('pipe')) liveOf.pipe = false;
  let fi = 0; fires.forEach(l => { l.intensity = 0; });
  for (const id in world.box) { const s = st[id]; if (s.delay !== undefined) { s.delay -= dt; if (s.delay > 0) continue; delete s.delay; const a = spot(id), b = world.box[id].getSize(new T.Vector3()); boom(a.x, a.y + 2, a.z, 9 + Math.min(b.x, b.z, 40) * .35); shake = 1.1; s.heat = 1; s.age = 0; }
    s.d += T.MathUtils.clamp(s.dg - s.d, -dt * .6, dt * 1.7); const on = liveOf[id] && s.d < .1 ? 1 : 0; s.p += (on - s.p) * Math.min(1, dt * 5); if (!on && s.p > .05 && Math.random() < .25) s.p *= .4;
    if (s.heat > 0) { s.age += dt; s.heat = s.dg ? Math.max(.12, 1 - s.age / 30) : 0; if (id !== 'wind') { const b = world.box[id], c = spot(id), r = Math.min(b.max.x - b.min.x, b.max.z - b.min.z, 24) * .5; burn(c.x, c.y, c.z, r, s.heat, dt); if (fi < 3) { const l = fires[fi++]; l.position.set(c.x, c.y + 9, c.z); l.intensity = s.heat * (2600 + 700 * Math.sin(t * 17) * Math.sin(t * 7.3)); } } }
    for (const [m, i] of world.nodes[id]) { const a = m.geometry.attributes.iState; a.setX(i, s.p); a.setY(i, s.d); a.setZ(i, s.d * s.heat * .7); a.needsUpdate = true; } }
  world.cables.children.forEach(c => { const [a, b] = linkEnds(c.userData.link), u = c.material.uniforms, ok = !grid.lost.has(a) && !grid.lost.has(b) && has(a) && has(b); const same = ok && isl.find(i => i.isl.includes(a) && i.isl.includes(b)); c.visible = power > .02; u.on.value = same && !same.dark && (same.supply > 0 || same.bank < 0) ? 1 : 0; u.k.value = power; u.dir.value = ['solar', 'battery', 'hydrogen', 'wind'].includes(b) || c.userData.link === 'hydrogen-gasplant' ? -1 : 1; if (c.userData.link === 'battery-gasplant') c.visible = false; });
  // moving things
  const M = new T.Matrix4(); world.rotors.forEach((m, k) => { const up = 1 - st.wind.d; m.userData.at.forEach((a, i) => m.setMatrixAt(i, placeM([a[0], a[1], a[2] - 64 * (1 - up), a[3], a[4] + t * .85 * (st.wind.d ? 0 : 1) + k + i, a[5], a[6]], M))); m.instanceMatrix.needsUpdate = true; });
  world.sails.forEach(m => { m.userData.at.forEach((a, i) => m.setMatrixAt(i, placeM([a[0], a[1], a[2], a[3], a[4] + t * .55 + i, a[5], a[6]], M))); m.instanceMatrix.needsUpdate = true; });
  if (world.drones) { const m = world.drones; m.userData.at.forEach((a, i) => { const w = t * .22 + i * 1.3, r = 9 + i * 3; m.setMatrixAt(i, placeM([a[0] + Math.cos(w) * r - r, a[1] + Math.sin(w) * r, a[2] + Math.sin(t * .9 + i) * .8, .08, 0, w + Math.PI, a[6]], M)); }); m.instanceMatrix.needsUpdate = true; }
  if (world.tankers) { const m = world.tankers, rd = [[132, 104], [141, 62], [135, -18], [104, -36]], run = st.fossil.d < .1; tickWorld.s = (tickWorld.s || 0) + (run ? dt * 9 : 0); let L = 0; const seg = rd.slice(1).map((p, i) => { const l = Math.hypot(p[0] - rd[i][0], p[1] - rd[i][1]); L += l; return l; });
    for (let i = 0; i < m.count; i++) { let u = (tickWorld.s + i * L * .66) % (2 * L), back = u > L; if (back) u = 2 * L - u; let k = 0; while (k < 2 && u > seg[k]) u -= seg[k++]; const a = rd[k], b = rd[k + 1], f = u / seg[k], dx = (b[0] - a[0]) * (back ? -1 : 1), dy = (b[1] - a[1]) * (back ? -1 : 1), g = Math.hypot(dx, dy), x = a[0] + (b[0] - a[0]) * f - dy / g * -2.4, y = a[1] + (b[1] - a[1]) * f + dx / g * -2.4; m.setMatrixAt(i, placeM([x, y, world.height(x, y) + .1, 0, 0, Math.atan2(dy, dx) + Math.PI / 2, 1], M)); } m.instanceMatrix.needsUpdate = true; }
  // steam from the gas plant while it runs, a flare at the well while it pumps
  if (output(grid, 'gasplant') > 0 && Math.random() < dt * 5) puff(2, 111, 31.5, -23, { vx: 2.2, vy: 2.6, vz: -.8, s: 1.3, grow: 1.7, life: 7, al: .32, drag: .05 });
  if (st.fossil.d < .1 && Math.random() < dt * 22) { const f = world.plan.fossil; puff(1, f[0] + 15.5, f[2] + 19, -(f[1] + 17.4), { vx: 1, vy: 4.5, s: .9, grow: .5, life: .7, al: .9 }); }
  const night = light.h.lamp * (1 - power * .6); ['hq', 'hub', 'works', 'hydrogen', 'gasplant', 'fossil'].forEach((id, i) => { const c = spot(id); lamps[i].position.set(c.x + (id === 'works' ? 6 : 0), c.y + 11, c.z + (id === 'hub' ? 2 : 17)); lamps[i].intensity = 620 * night * night * st[id].p; });
  uni.uGlow.value = .35 + 1.0 * light.h.lamp; power += (powerGoal - power) * Math.min(1, dt * 5); const dim = 1 - .7 * power; sun.intensity = light.h.i * dim; scene.environmentIntensity = light.h.env * dim; dome.visible = true; skyUni.stars.value = light.h.stars; scene.fog.density = light.h.fd * dim;
  shake *= Math.exp(-dt * 4); tick(dt, cam); if (sayT > 0 && (sayT -= dt) <= 0) $('#say').textContent = PLACE[country].note;
}

// ---- side panel: who still shares power with whom
let last = ''; const fmt = n => Math.round(n);
function panel() {
  if (!world) return; const role = (id, i) => { if (grid.lost.has(id)) return ['Destroyed', 'bad']; if (id === 'fossil') return ['Pumping', 'ok']; if (id === 'pipe') return grid.lost.has('fossil') ? ['Empty', 'bad'] : ['Feeds the gas plant', '']; const b = grid.b[id]; if (i.dark) return ['No power', 'bad']; if (b.loads) { const l = b.loads[0]; if (i.shed.includes(id)) return ['Switched off', 'warn']; return [b.firm ? 'Own generator' : `Uses ${l.mw} MW`, '']; } if (b.bank) return [i.bank < 0 ? `Gives ${fmt(-i.bank)} MW` : 'Charging', i.bank < 0 ? 'warn' : 'ok']; if (id === 'hub') return ['Connects the base', '']; const o = output(grid, id); return o > 0 ? [`Makes ${fmt(o)} MW`, 'ok'] : ['No fuel', 'bad']; };
  const row = (id, i) => { const [t, c] = role(id, i); return `<button data-id="${id}" class="${c}" title="${grid.lost.has(id) ? 'Rebuild' : 'Destroy'}"><b>${name(id)}</b><span>${t}</span></button>`; };
  const groups = [...isl].filter(i => i.isl.some(has)).sort((a, b) => b.isl.length - a.isl.length), big = groups.filter(i => i.isl.length > 1), solo = groups.filter(i => i.isl.length === 1), gone = [...grid.lost].filter(has);
  const head = (i, n) => `<h2>${big.length > 1 ? 'Grid ' + n : 'Your grid'}<em class="${i.dark ? 'bad' : i.f < 49.6 ? 'warn' : ''}">${i.dark ? 'Blackout' : i.f.toFixed(1) + ' Hz'}</em></h2><p>${i.dark ? 'Nothing here can generate.' : `Making ${fmt(i.supply)} MW, using ${fmt(i.on)}${i.on < i.total ? ` of ${i.total}` : ''} MW`}</p>`;
  const html = big.map((i, k) => head(i, k + 1) + i.isl.filter(has).map(d => row(d, i)).join('')).join('') + (solo.length ? `<h2>${big.length ? 'Cut off' : 'Every building on its own'}</h2>` + solo.map(i => row(i.isl[0], i)).join('') : '') + (['fossil', 'pipe'].some(d => !grid.lost.has(d)) ? '<h2>Outside your walls</h2>' + ['fossil', 'pipe'].filter(d => !grid.lost.has(d)).map(d => row(d)).join('') : '') + (gone.length ? '<h2>Destroyed <button id="all">Rebuild all</button></h2>' + gone.map(d => row(d)).join('') : '');
  if (html !== last) { const f = document.activeElement?.dataset?.id; $('#list').innerHTML = last = html; if (f) $(`#list [data-id="${f}"]`)?.focus(); }
}
$('#list').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.id === 'all') [...grid.lost].forEach(rebuild); else toggle(b.dataset.id); });
$('#list').addEventListener('pointerover', e => { const b = e.target.closest('[data-id]'); mark(b && b.dataset.id); }); $('#list').addEventListener('pointerleave', () => mark(null));

ring = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(1, 1, 1)), new T.LineBasicMaterial({ color: '#ffd27a', transparent: true, opacity: .9, fog: false, toneMapped: false })); ring.visible = false; ring.renderOrder = 7; scene.add(ring);
let hot = null; function mark(id) { hot = id && has(id) ? id : null; ring.visible = !!hot; $('#tip').hidden = !hot; if (hot) { const b = world.box[hot]; b.getCenter(ring.position); b.getSize(ring.scale).addScalar(1); if (grid.lost.has(hot)) { ring.scale.y = 6; ring.position.y = b.min.y + 3; } $('#tip').innerHTML = `<b>${name(hot)}</b> ${grid.lost.has(hot) ? 'Click to rebuild' : 'Click to destroy'}`; } }

// ---- input
const cv = $('#view'), ray = new T.Raycaster(), ptr = new T.Vector2(), keys = new Set(), touches = new Map(); let drag = null;
const at = e => { const r = cv.getBoundingClientRect(); ray.setFromCamera(ptr.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), cam); return world ? ray.intersectObjects(world.pick, false)[0]?.object.userData.id : null; };
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); touches.set(e.pointerId, [e.clientX, e.clientY]); drag = { x: e.clientX, y: e.clientY, b: e.button, moved: 0 }; });
cv.addEventListener('pointermove', e => { if (!drag) { const id = at(e); if (id !== hot) mark(id); cv.style.cursor = id ? 'pointer' : 'grab'; $('#tip').style.transform = `translate(${Math.min(e.clientX + 16, innerWidth - 260)}px,${e.clientY + 18}px)`; return; }
  const old = touches.get(e.pointerId); if (!old) return; const dx = e.clientX - old[0], dy = e.clientY - old[1]; drag.moved += Math.abs(dx) + Math.abs(dy);
  if (touches.size === 2) { const o = [...touches].find(([k]) => k !== e.pointerId)[1], q = Math.hypot(old[0] - o[0], old[1] - o[1]) / Math.max(20, Math.hypot(e.clientX - o[0], e.clientY - o[1])); zoom(q); } else if (drag.b === 2 || e.shiftKey) { goal.yaw -= dx * .005; goal.pitch = T.MathUtils.clamp(goal.pitch + dy * .004, .16, 1.35); } else if (drag.moved > 5) pan(-dx, -dy); touches.set(e.pointerId, [e.clientX, e.clientY]); });
const up = e => { if (drag && drag.moved < 6 && drag.b === 0 && e.type === 'pointerup') { const id = at(e); if (id) { toggle(id); mark(null); } } touches.delete(e.pointerId); if (!touches.size) drag = null; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
const zoom = q => { goal.d = T.MathUtils.clamp(goal.d * q, 45, 380); }, pan = (dx, dy) => { const k = goal.d * .00125, s = Math.sin(goal.yaw), c = Math.cos(goal.yaw); goal.x = T.MathUtils.clamp(goal.x + (dx * c + dy * s) * k, -190, 190); goal.z = T.MathUtils.clamp(goal.z + (-dx * s + dy * c) * k, -230, 90); };
cv.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(Math.sign(e.deltaY) * Math.min(120, Math.abs(e.deltaY)) * .0013)); }, { passive: false });
addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey || e.altKey) return; const k = e.key.toLowerCase(); if (k === 'g' && !e.repeat) setPower(!powerGoal); keys.add(k); }); addEventListener('keyup', e => keys.delete(e.key.toLowerCase())); addEventListener('blur', () => keys.clear());

const press = (sel, key, v) => $$(sel).forEach(b => b.setAttribute('aria-pressed', b.dataset[key] === v));
function setPower(v) { powerGoal = v ? 1 : 0; $('#power').setAttribute('aria-pressed', !!v); }
function setHour(h) { hour = h; light(); press('[data-hour]', 'hour', h); }
async function setCountry(c) {
  const n = ++busy; press('[data-c]', 'c', c); $('#load').hidden = false; $('#load').textContent = `Loading ${PLACE[c].title}`; let W; try { W = await load(c); } catch (e) { $('#load').textContent = 'The models could not be loaded. Reload the page to try again.'; throw e; } if (n !== busy) return;
  if (world && world !== W) { const old = world, oc = country; scene.remove(old.group, old.cables); [old.group, old.cables].forEach(g => g.traverse(o => { o.geometry?.dispose(); if (o.material && o.material !== model) { o.material.map?.dispose(); o.material.dispose(); } if (o.isInstancedMesh) o.dispose(); })); delete cache[oc]; } country = c; world = W; cables = W.cables; scene.add(W.group, W.cables); grid = makeGrid(c); grid.b.solar.solar = c === 'nl' ? 26 : 44; reset(); clearFx(); mark(null); light(); isl = step(grid, .016); $('#say').textContent = PLACE[c].note; last = ''; panel(); $('#load').hidden = true;
}
$$('[data-c]').forEach(b => b.onclick = () => setCountry(b.dataset.c)); $$('[data-hour]').forEach(b => b.onclick = () => setHour(b.dataset.hour)); $$('[data-view]').forEach(b => b.onclick = () => Object.assign(goal, b.dataset.view === 'land' ? LAND[country] : VIEWS[b.dataset.view])); $('#power').onclick = () => setPower(!powerGoal);

// ---- size, and automatic quality for weaker graphics chips
let level = 0; function size() { const w = innerWidth, h = innerHeight, pr = STILL ? 1 : Math.min(devicePixelRatio, [1.5, 1.25, 1, .8][level]); R.setPixelRatio(pr); R.setSize(w, h, false); comp.setPixelRatio(pr); comp.setSize(w, h); cam.aspect = w / h; cam.fov = w / h < 1 ? 58 : 36; cam.updateProjectionMatrix(); }
function lower() { if (level >= 3) return; level++; ao.enabled = level < 2; bloom.enabled = level < 3; if (level === 2) { sun.shadow.mapSize.set(2048, 2048); sun.shadow.map?.dispose(); sun.shadow.map = null; } size(); }
addEventListener('resize', size); size();
const times = []; let prev = 0, ui = 0;
function frame(now) { requestAnimationFrame(frame); if (!world) { prev = now; return; } const raw = Math.max(0, (now - prev) / 1000), dt = Math.min(.05, raw); prev = now; uni.uT.value += dt;
  const m = 90 * dt * goal.d / 60; if (keys.has('w') || keys.has('arrowup')) pan(0, -m * 6); if (keys.has('s') || keys.has('arrowdown')) pan(0, m * 6); if (keys.has('a') || keys.has('arrowleft')) pan(-m * 6, 0); if (keys.has('d') || keys.has('arrowright')) pan(m * 6, 0); if (keys.has('q')) goal.yaw -= dt * 1.2; if (keys.has('e')) goal.yaw += dt * 1.2;
  const k = 1 - Math.exp(-dt * 7); for (const n in goal) view[n] += (goal[n] - view[n]) * k; tickWorld(dt); aim(); if ((ui += dt) > .2) { ui = 0; panel(); }
  comp.render(dt); if (document.visibilityState === 'visible' && raw < .5) { times.push(raw); if (times.length === 70) { const s = times.sort((a, b) => a - b)[35]; times.length = 0; if (s > .027) lower(); } } window.__fps = level; }
if (STILL) window.still = async o => { await setCountry(o.c || 'nl'); setHour(o.hour || 'day'); Object.assign(view, o.shot === 'land' ? LAND[country] : VIEWS[o.shot || 'base'], o.view || {}); Object.assign(goal, view); setPower(o.power); if (o.power) power = 1; aim(); (o.kill || []).forEach(k => destroy(k, true)); const hit = o.hit || []; for (let i = 0; i < (o.steps || 240); i++) { uni.uT.value += 1 / 30; if (hit.length && i === (o.steps || 240) - (o.hitAt || 40)) hit.forEach(h => destroy(h)); tickWorld(1 / 30); } aim(); panel(); const t = performance.now(); comp.render(.016); R.getContext().finish(); R.info.autoReset = false; R.info.reset(); comp.render(.016); return { ms: Math.round(performance.now() - t), calls: R.info.render.calls, tris: R.info.render.triangles, isl: isl.map(i => i.isl.join('+') + (i.dark ? ' DARK' : ' ' + i.f.toFixed(1))) }; };
else { await setCountry('nl'); setHour('day'); requestAnimationFrame(frame); }
