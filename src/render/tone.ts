// How light becomes the colours of the screen. The ready-made film curve of three.js pulls bright colours towards grey.
import * as THREE from 'three';

const PLACEHOLDER = 'vec3 CustomToneMapping( vec3 color ) { return color; }';

/** three.js hands every material one number for its tone curve. The brightness never changes, so that number says how far the power view is on, 0 to 1. */
const EXPOSURE = 0.86;

/**
 * Keeps the hue: more contrast around middle grey, and a soft shoulder instead of a hard edge at white.
 * In the power view the whole valley turns into shades of dark violet. What has no tone curve keeps its colour: cables, frames and health bars.
 */
const CURVE = /* glsl */ `
vec3 CustomToneMapping( vec3 color ) {
  color = max( color * ${EXPOSURE}, 0.0 );
  color = mix( vec3( dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ) ), color, 0.96 );
  color = 0.18 * pow( color / 0.18, vec3( 1.14 ) );
  const float shoulder = 0.55;
  float peak = max( color.r, max( color.g, color.b ) );
  if ( peak > shoulder ) {
    float bent = shoulder + ( 1.0 - shoulder ) * ( 1.0 - exp( ( shoulder - peak ) / ( 1.0 - shoulder ) ) );
    // Very bright light, such as a muzzle flash, turns a little whiter.
    color = mix( color * bent / peak, vec3( bent ), 0.25 * ( 1.0 - exp( ( bent - peak ) * 0.6 ) ) );
  }
  color = clamp( color, 0.0, 1.0 );
  // Zero in all other views, where a graphics card skips this.
  if ( toneMappingExposure <= 0.0 ) return color;
  float tone = pow( dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ), 0.6 );
  vec3 violet = vec3( 0.0033, 0.0027, 0.0070 );
  violet = mix( violet, vec3( 0.0086, 0.0056, 0.0212 ), smoothstep( 0.00, 0.30, tone ) );
  violet = mix( violet, vec3( 0.0252, 0.0168, 0.0802 ), smoothstep( 0.30, 0.58, tone ) );
  violet = mix( violet, vec3( 0.1248, 0.0865, 0.3515 ), smoothstep( 0.58, 0.82, tone ) );
  violet = mix( violet, vec3( 0.5841, 0.5089, 0.8714 ), smoothstep( 0.82, 1.00, tone ) );
  return mix( color, violet, toneMappingExposure );
}`;

/** Has to run before the first material is compiled. */
export function useOwnTones(renderer: THREE.WebGLRenderer): void {
  const chunk = THREE.ShaderChunk.tonemapping_pars_fragment;
  if (chunk.includes(PLACEHOLDER)) THREE.ShaderChunk.tonemapping_pars_fragment = chunk.replace(PLACEHOLDER, CURVE);
  else if (!chunk.includes(CURVE)) throw new Error('three.js has moved its place for an own tone curve');
  renderer.toneMapping = THREE.CustomToneMapping;
  showPower(renderer, 0);
}

/** `share`: 0 is daylight, 1 the power view. */
export function showPower(renderer: THREE.WebGLRenderer, share: number): void {
  renderer.toneMappingExposure = share < 0.01 ? 0 : share;
}
