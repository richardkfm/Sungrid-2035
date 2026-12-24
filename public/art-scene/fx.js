// Fire, smoke, sparks and tracer rounds: one batch of camera-facing puffs.
import * as T from 'three';
import { NOISE } from './look.js';
const N = 1500, P = [], q = new T.PlaneGeometry(2, 2), g = new T.InstancedBufferGeometry(); g.index = q.index; g.attributes.position = q.attributes.position;
const a = new T.InstancedBufferAttribute(new Float32Array(N * 4), 4), b = new T.InstancedBufferAttribute(new Float32Array(N * 4), 4); [a, b].forEach(x => x.setUsage(T.DynamicDrawUsage)); g.setAttribute('a', a); g.setAttribute('b', b);
export const fxU = { lit: { value: new T.Color(1, 1, 1) }, amb: { value: new T.Color(.4, .4, .4) } };
export const fx = new T.Mesh(g, new T.ShaderMaterial({ uniforms: fxU, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
  vertexShader: 'attribute vec4 a,b;varying vec2 u;varying vec4 v;void main(){v=b;u=position.xy;float c=cos(b.y*6.),s=sin(b.y*6.);vec2 q=b.z>2.5?u:mat2(c,s,-s,c)*u;vec4 m=viewMatrix*vec4(a.xyz,1.);m.xy+=q*a.w;gl_Position=projectionMatrix*m;}',
  fragmentShader: `varying vec2 u;varying vec4 v;uniform vec3 lit,amb;${NOISE.replace(/vec3 bumped[\s\S]*$/, '')}
void main(){float r=length(u);if(r>1.)discard;float n=fbm(vec3(u*2.1,v.y*40.+v.w*1.2)),k=smoothstep(1.,.15,r+ (n-.5)*1.1);
if(v.z<.5){vec3 c=(amb+lit*(.5+.5*u.y)*.7)*mix(vec3(.05,.047,.045),vec3(.11,.105,.1),n);float al=k*v.x;gl_FragColor=vec4(c*al,al);}
else if(v.z<1.5){float al=k*v.x;vec3 c=mix(vec3(1.2,.16,.012),vec3(3.6,1.25,.18),smoothstep(.45,.95,k*n*1.7));gl_FragColor=vec4(c*al,al*.35);}
else if(v.z<2.5){float al=k*v.x;vec3 c=(amb+lit*.8)*.75;gl_FragColor=vec4(c*al,al);}
else{float al=pow(1.-r,2.)*v.x;gl_FragColor=vec4(vec3(5.,1.7,.35)*al,0.);}}` })); fx.frustumCulled = false; fx.renderOrder = 9;
const R = (x = 1) => (Math.random() - .5) * 2 * x;
export function puff(kind, x, y, z, o = {}) { if (P.length >= N) P.shift(); P.push({ kind, x, y, z, vx: 0, vy: 0, vz: 0, s: 1, grow: 1, life: 1, age: 0, al: 1, drag: .6, g: 0, seed: Math.random(), ...o }); }
export function burn(x, y, z, r, heat, dt) { // heat 1 = open flames, 0 = smoulder
  if (Math.random() < dt * (3 + 5 * heat)) puff(0, x + R(r * .6), y + 2, z + R(r * .6), { vx: 2.4 + R(.5), vy: 4.5 + 2.5 * heat, vz: -1.2, s: 2.2 + r * .16, grow: 1.9, life: 7 + Math.random() * 3, al: .3 + .32 * heat, drag: .08 });
  if (heat > .05 && Math.random() < dt * 26 * heat) puff(1, x + R(r * .8), y + Math.random() * 2, z + R(r * .8), { vx: .6, vy: 4 + Math.random() * 4, s: 1 + Math.random() * 1.9 * heat, grow: .4, life: .7 + Math.random() * .6, al: .75, drag: .3 });
}
export function boom(x, y, z, r) {
  for (let i = 0; i < 44; i++) { const w = Math.random() * 6.3, s = r * (.5 + Math.random()); puff(1, x + R(r * .4), y + 1 + Math.random() * 3, z + R(r * .4), { vx: Math.cos(w) * s, vy: s * (.4 + Math.random()), vz: Math.sin(w) * s, s: 1.6 + Math.random() * 2.6, grow: 4.5, life: .5 + Math.random() * .7, al: .95, drag: 2.4 }); }
  for (let i = 0; i < 26; i++) { const w = Math.random() * 6.3, s = r * (.3 + Math.random() * .8); puff(0, x + R(r * .6), y + 1, z + R(r * .6), { vx: Math.cos(w) * s, vy: 2 + Math.random() * 7, vz: Math.sin(w) * s, s: 2.5, grow: 3, life: 3 + Math.random() * 3, al: .6, drag: 1.4 }); }
  for (let i = 0; i < 60; i++) { const w = Math.random() * 6.3, s = 10 + Math.random() * 26; puff(3, x, y + 3, z, { vx: Math.cos(w) * s, vy: 8 + Math.random() * 26, vz: Math.sin(w) * s, s: .35 + Math.random() * .4, grow: -.1, life: .8 + Math.random() * 1.1, drag: .5, g: 24 }); }
}
export function tick(dt, cam) {
  for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; p.age += dt; if (p.age > p.life) { P.splice(i, 1); continue; } const d = Math.exp(-p.drag * dt); p.vx *= d; p.vy = p.vy * d - p.g * dt; p.vz *= d; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.s += p.grow * dt; }
  const c = cam.position, S = P.map(p => [p, (p.x - c.x) ** 2 + (p.y - c.y) ** 2 + (p.z - c.z) ** 2]).sort((m, n) => n[1] - m[1]);
  S.forEach(([p], i) => { const u = p.age / p.life, al = p.al * Math.min(1, u * 9) * (1 - u) ** (p.kind === 1 ? .6 : 1.1); a.setXYZW(i, p.x, p.y, p.z, Math.max(p.s, .05)); b.setXYZW(i, al, p.seed, p.kind, p.age); });
  g.instanceCount = S.length; a.needsUpdate = b.needsUpdate = true;
}
export const clearFx = () => { P.length = 0; };
