// How light becomes the colours of the screen. The ready-made film curve of three.js pulls bright colours towards grey.
import * as THREE from 'three';

const PLACEHOLDER = 'vec3 CustomToneMapping( vec3 color ) { return color; }';

/** Keeps the hue: more contrast around middle grey, and a soft shoulder instead of a hard edge at white. */
const CURVE = /* glsl */ `
vec3 CustomToneMapping( vec3 color ) {
  color = max( color * toneMappingExposure, 0.0 );
  color = mix( vec3( dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ) ), color, 0.96 );
  color = 0.18 * pow( color / 0.18, vec3( 1.14 ) );
  const float shoulder = 0.55;
  float peak = max( color.r, max( color.g, color.b ) );
  if ( peak > shoulder ) {
    float bent = shoulder + ( 1.0 - shoulder ) * ( 1.0 - exp( ( shoulder - peak ) / ( 1.0 - shoulder ) ) );
    // Very bright light, such as a muzzle flash, turns a little whiter.
    color = mix( color * bent / peak, vec3( bent ), 0.25 * ( 1.0 - exp( ( bent - peak ) * 0.6 ) ) );
  }
  return clamp( color, 0.0, 1.0 );
}`;

/** Has to run before the first material is compiled. */
export function useOwnTones(renderer: THREE.WebGLRenderer): void {
  const chunk = THREE.ShaderChunk.tonemapping_pars_fragment;
  if (chunk.includes(PLACEHOLDER)) THREE.ShaderChunk.tonemapping_pars_fragment = chunk.replace(PLACEHOLDER, CURVE);
  else if (!chunk.includes(CURVE)) throw new Error('three.js has moved its place for an own tone curve');
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.toneMappingExposure = 0.86;
}
