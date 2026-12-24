// One shader for every model: colour, roughness, metal and glow come from the mesh, wear and dirt are computed.
// aMat = roughness, metalness, glow, pattern. iState = power, damage, heat, random seed (per building or unit).
import * as T from 'three';
export const uni = { uT: { value: 0 }, uGlow: { value: 1 }, uSunCol: { value: new T.Color() } };
export const KIND = { '': 0, panel: 1, pv: 2, brick: 3, tile: 4, timber: 5, camo: 6, leaf: 7, grain: 8, live: 9 };
export const NOISE = `
float h31(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){return vn(p)*.55+vn(p*2.13+7.1)*.29+vn(p*4.37+3.7)*.16;}
vec3 bumped(vec3 pos,vec3 n,float h,float s){vec3 a=dFdx(pos),b=dFdy(pos),r1=cross(b,n),r2=cross(n,a);float d=dot(a,r1);
return normalize(abs(d)*n-s*sign(d)*(dFdx(h)*r1+dFdy(h)*r2));}`;
const VDEC = `attribute vec4 aMat;attribute vec4 iState;uniform float uT;varying vec3 vP;varying vec4 vMat;varying vec4 vSt;
float hv(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}`;
const VPOS = `vec3 transformed=vec3(position);
#ifdef USE_INSTANCING
vP=position;vMat=aMat;vSt=iState;
if(abs(aMat.w-7.)<.1){float w=max(position.y-1.,0.)*.018;transformed.x+=sin(uT*1.3+instanceMatrix[3].x*.3+position.y*.4)*w;transformed.z+=cos(uT*1.1+instanceMatrix[3].z*.3)*w*.6;}
if(iState.y>0.){vec3 c=floor(position*.34)+iState.w;float h=hv(c),up=smoothstep(.4,4.,position.y);
transformed.y=mix(position.y,min(position.y,.4+position.y*(.05+.34*h*h)+h*1.6*up),iState.y);
transformed.xz+=(vec2(hv(c+3.1),hv(c+9.7))-.5)*4.2*up*iState.y;}
#endif`;
const patchV = s => { s.uniforms.uT = uni.uT; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VDEC).replace('#include <begin_vertex>', VPOS); };
export const model = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, shadowSide: T.DoubleSide });
model.onBeforeCompile = s => {
  patchV(s); s.uniforms.uGlow = uni.uGlow; s.uniforms.uSunCol = uni.uSunCol;
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform float uT,uGlow;uniform vec3 uSunCol;varying vec3 vP;varying vec4 vMat;varying vec4 vSt;${NOISE}
float ln(float c,float w){float a=abs(fract(c-.5)-.5),f=fwidth(c);return (1.-smoothstep(w,w+f*1.2,a))*(1.-smoothstep(.15,.6,f));}
bool K(float k){return abs(vMat.w-k)<.1;}`)
    .replace('#include <color_fragment>', `#include <color_fragment>
vec3 p=vP;float px=length(fwidth(p)),near=1.-smoothstep(.02,.22,px),n1=fbm(p*.7),n2=mix(.5,fbm(p*4.1),near),lamp=step(.01,vMat.z);
float vert=1.-abs(normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition))).y);
if(lamp<.5){diffuseColor.rgb*=mix(.7,1.26,n1*.55+n2*.45);
if(K(1.))diffuseColor.rgb*=1.-.3*max(ln((p.x+p.z)/2.4,.005),ln(p.y/1.5,.007));
if(K(2.)){float g=max(ln(p.x/2.1,.008),ln(p.z/1.7,.009));diffuseColor.rgb+=vec3(.05)*g+vec3(.012)*max(ln(p.x*5.7,.03),ln(p.z*5.7,.03));}
if(K(3.)){float r=floor(p.y/.22);diffuseColor.rgb*=1.-.45*max(ln(p.y/.22,.07),ln((p.x+p.z)/.55+mod(r,2.)*.5,.03));}
if(K(4.)){diffuseColor.rgb*=1.-.5*max(ln((p.x+p.z)/.4,.08),ln(p.y/.34,.1));diffuseColor.rgb*=.75+.5*h31(floor(vec3((p.x+p.z)/.4,p.y/.34,1.)));}
if(K(5.))diffuseColor.rgb*=mix(.45,1.2,vn(p*vec3(9.,.45,9.)))*(1.-.5*ln((p.x+p.z)/.24,.05));
if(K(6.)){float a=vn(p*1.1+3.),b=vn(p*1.5+11.);if(a>.55)diffuseColor.rgb=vec3(.05,.055,.036);else if(b>.62)diffuseColor.rgb=vec3(.2,.17,.115);}
if(K(8.))diffuseColor.rgb*=mix(.55,1.4,mix(.5,vn(p*9.),near));
if(!K(7.)&&!K(8.)&&!K(2.)){float st=smoothstep(.52,.8,vn(p*vec3(1.3,.13,1.3)))*.42;diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.34,.29,.24),st*(1.-vMat.y*.5));
float di=(1.-smoothstep(.1,2.4,p.y))*smoothstep(.3,.75,n1+n2*.4);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.1,.068),di*.6);}
}else diffuseColor.rgb*=.12;
float burn=vSt.y*smoothstep(.12,.5,n1+n2*.5);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.018,.016,.015)*(.6+n2),burn*.93);`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(mix(vMat.x+(n2-.5)*.34,.95,burn),.05,1.);')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vMat.y*(1.-burn);')
    .replace('#include <normal_fragment_maps>', `if(vSt.y>.4)normal=normalize(cross(dFdx(-vViewPosition),dFdy(-vViewPosition)));
if(!K(2.)&&!K(7.)&&near>.01)normal=bumped(-vViewPosition,normal,fbm(p*7.)*(K(8.)?.09:.022),near);
if(K(7.))normal=normalize(normal+vec3(0,.35,.25));`)
    .replace('#include <emissivemap_fragment>', `if(lamp>.5){float g=vMat.z*.34*vSt.x*(1.-vSt.y);if(K(9.))g*=.35+1.5*pow(.5+.5*sin((p.x+p.z)*.55-uT*5.),6.);totalEmissiveRadiance+=vColor*g*uGlow;}
if(K(7.))totalEmissiveRadiance+=diffuseColor.rgb*uSunCol*vec3(.2,.26,.06);
totalEmissiveRadiance+=vec3(3.2,.55,.06)*vSt.z*smoothstep(.6,.86,fbm(p*1.7+vec3(0.,-uT*.12,0.)))*smoothstep(.2,1.4,p.y);`);
};
export const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide }); depth.onBeforeCompile = patchV;
export const patchNormal = m => { m.side = T.DoubleSide; m.onBeforeCompile = patchV; m.needsUpdate = true; };
export function groundMaterial(map) {
  const m = new T.MeshStandardMaterial({ map, roughness: .96 });
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;' + NOISE)
      .replace('#include <map_fragment>', `#include <map_fragment>
float px=length(fwidth(vG)),near=1.-smoothstep(.04,.45,px),a=vn(vG*3.1),b=vn(vG*11.),gd=a*.5+b*.5;diffuseColor.rgb*=mix(1.,mix(.62,1.42,gd),near)*mix(.86,1.14,vn(vG*.09));`)
      .replace('#include <normal_fragment_maps>', 'if(near>.01)normal=bumped(-vViewPosition,normal,(a*.6+b*.25)*.1,near);');
  };
  return m;
}
export function waterMaterial() {
  const m = new T.MeshStandardMaterial({ color: '#0b1512', roughness: .07 });
  m.onBeforeCompile = s => { s.uniforms.uT = uni.uT;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;uniform float uT;' + NOISE)
      .replace('#include <normal_fragment_maps>', 'float px=length(fwidth(vG)),k=1.-smoothstep(.1,1.4,px);if(k>.01)normal=bumped(-vViewPosition,normal,(vn(vec3(vG.xz*.9,uT*.7))+.5*vn(vec3(vG.xz*2.3+uT*.4,uT)))*.09,k);'); };
  return m;
}
export const skyUni = { zen: { value: new T.Color() }, hor: { value: new T.Color() }, gnd: { value: new T.Color() }, sunC: { value: new T.Color() }, dir: { value: new T.Vector3(0, 1, 0) }, cloud: { value: .5 }, stars: { value: 0 } };
export const skyMat = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: skyUni,
  vertexShader: 'varying vec3 d;void main(){d=position;vec4 q=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=q.xyww;}',
  fragmentShader: `varying vec3 d;uniform vec3 zen,hor,gnd,sunC,dir;uniform float cloud,stars;${NOISE.replace(/vec3 bumped[\s\S]*$/, '')}
void main(){vec3 r=normalize(d);float h=max(r.y,0.);vec3 c=mix(hor,zen,1.-pow(1.-h,3.2));float s=max(dot(r,dir),0.);
if(r.y>.0){vec2 q=r.xz/(r.y+.16);float f=fbm(vec3(q*1.7,1.))*.7+fbm(vec3(q*6.,4.))*.3;float cl=smoothstep(.62-cloud*.3,.86-cloud*.2,f)*smoothstep(0.,.14,r.y);c=mix(c,hor*1.05+sunC*(.05+.22*pow(s,5.)),cl*.8);
c+=stars*step(.9965,h31(floor(r*210.)))*(1.-cl)*.7;}
c+=sunC*(pow(s,900.)*5.+pow(s,40.)*.22+pow(s,6.)*.1);c=mix(c,gnd,smoothstep(.0,-.06,r.y));gl_FragColor=vec4(c,1.);}` });
