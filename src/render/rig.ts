// Moving parts of the models. Each vertex may belong to one part, and the shader turns that part around its pivot,
// so a tank with sixteen wheels is still drawn in one call. The parts are named in tools/model-kit/units.py and pieces.py.

/**
 * How the parts of one unit stand right now. The meaning depends on the model:
 * vehicles: metres driven on the left track or wheels, metres on the right track or the steering angle, recoil, not used
 * hauler bed: not used, not used, load, not used
 * drone: angle of the rotors, not used, missiles left, not used
 * buildings: clock that runs while there is power, not used, store or load or recoil, door or tilt of the panels
 * infantry: phase of the walk, how much of a walk it is, not used, weapon raised or arms at work
 */
export type Pose = [x: number, y: number, z: number, w: number];
export const RESTING: Pose = [0, 0, 0, 0];

/** Attributes and the function `pose`, for the vertex shaders of picture and shadow alike. */
export const RIG = /* glsl */ `
/** Pivot in the axes of the model. For tracks: how far along the loop. */
attribute vec3 aPivot;
/** Kind of motion, phase, reach in centimetres. */
attribute vec4 aMotion;
attribute vec4 iPose;
vec3 turnX(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c); }
vec3 turnZ(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c - v.y * s, v.x * s + v.y * c, v.z); }
vec3 turnY(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c + v.z * s, v.y, v.z * c - v.x * s); }
void pose(inout vec3 at, inout vec3 facing) {
  int kind = int(aMotion.x + 0.5);
  if (kind == 0) return;
  float reach = aMotion.z / 100.0;
  float phase = aMotion.y / 256.0 * 6.2832;
  vec3 arm = at - aPivot;
  if (kind == 1 || kind == 2) { // wheel, steered wheel
    float a = (kind == 1 && aMotion.y > 0.5 ? iPose.y : iPose.x) / reach;
    arm = turnX(arm, a); facing = turnX(facing, a);
    if (kind == 2) { arm = turnY(arm, iPose.y); facing = turnY(facing, iPose.y); }
    at = aPivot + arm;
  } else if (kind == 3) { // rotor
    float a = aMotion.y > 0.5 ? -iPose.x : iPose.x;
    at = aPivot + turnY(arm, a); facing = turnY(facing, a);
  } else if (kind == 4 || kind == 5) { // thigh, shin
    float walk = iPose.x + phase;
    float hip = -0.56 * sin(walk) * iPose.y;
    if (kind == 5) {
      float knee = (0.12 + 0.95 * max(0.0, cos(walk + 0.35))) * iPose.y;
      arm = turnX(arm, knee) - vec3(0.0, reach, 0.0);
      facing = turnX(facing, knee);
      at = aPivot + vec3(0.0, reach, 0.0) + turnX(arm, hip);
    } else at = aPivot + turnX(arm, hip);
    facing = turnX(facing, hip);
  } else if (kind == 6) { // arms: free ones swing against the legs, those with a weapon lower it
    float a = reach > 0.0
      ? 0.5 * sin(iPose.x + phase) * iPose.y - iPose.w * (0.55 + 0.16 * sin(uTime * 9.0 + phase))
      : radians(aMotion.y) * (1.0 - iPose.w) + 0.05 * sin(iPose.x * 2.0) * iPose.y + 0.02 * sin(uTime * 1.7 + float(gl_InstanceID));
    at = aPivot + turnX(arm, a); facing = turnX(facing, a);
  } else if (kind == 7) at.z -= reach * iPose.z; // recoil
  // Kind 8, tracks, only moves the links in the picture: see vLink in materials.ts.
  else if (kind == 9) at = aPivot + arm * vec3(min(1.0, iPose.z * 4.0), min(1.0, iPose.z * 1.1), min(1.0, iPose.z * 4.0)); // load
  else if (kind == 10 && iPose.z < aMotion.y - 0.5) at = aPivot; // a round that has been fired
  else if (kind >= 11) { // buildings: the phase byte is a speed in hundredths, or degrees for a nodding beam
    float a = iPose.x * aMotion.y / 100.0;
    if (kind == 11) { at = aPivot + turnY(arm, a); facing = turnY(facing, a); } // turns all the way round
    else if (kind == 12) at.x += reach * sin(a); // slides to and fro
    else if (kind == 13) { at = aPivot + turnY(arm, reach * sin(a)); facing = turnY(facing, reach * sin(a)); } // swings
    else if (kind == 14) at.y = aPivot.y + arm.y * (1.0 - 0.9 * iPose.w); // door that rolls up
    else if (kind == 15) { at = aPivot + turnX(arm, iPose.w); facing = turnX(facing, iPose.w); } // solar rows
    else if (kind == 16) { float n = radians(aMotion.y) * sin(iPose.x * 0.2); at = aPivot + turnX(arm, n); facing = turnX(facing, n); } // nods
    else if (kind == 17) at.y -= reach * sin(iPose.x * 0.2); // goes up and down with it
    else if (kind == 18) at.y = aPivot.y + arm.y * iPose.z; // how full the store is
    else if (kind == 19) { at = aPivot + turnZ(arm, a); facing = turnZ(facing, a); } // wind rotor, facing the front
  }
}`;

/** Rocking of a body on its springs, in radians: x is the pitch, z the roll. */
export interface Springs {
  x: number;
  z: number;
  speedX: number;
  speedZ: number;
}

/** One step of a damped spring towards level. Short steps keep it stable when frames are slow. */
export function settle(s: Springs, seconds: number, stiff = 160, damp = 9): void {
  for (let left = seconds; left > 1e-5; left -= 0.012) {
    const dt = Math.min(0.012, left);
    s.speedX += (-s.x * stiff - s.speedX * damp) * dt;
    s.speedZ += (-s.z * stiff - s.speedZ * damp) * dt;
    s.x += s.speedX * dt;
    s.z += s.speedZ * dt;
  }
}

/** How far a barrel is pushed back, 0 to 1: out at once, home slowly. */
export function recoil(sinceMs: number, homeMs: number): number {
  if (sinceMs < 0 || sinceMs > homeMs) return 0;
  return sinceMs < 45 ? sinceMs / 45 : (1 - (sinceMs - 45) / (homeMs - 45)) ** 2;
}

/** The clock of a building starts over here. All speeds in its model come out even. */
export const CLOCK = Math.PI * 200;

/** The same tilt of the hull, seen from a turret that is turned by `by`. */
export function tiltFor(pitch: number, roll: number, by: number): { pitch: number; roll: number } {
  const [c, s] = [Math.cos(by), Math.sin(by)];
  return { pitch: pitch * c - roll * s, roll: roll * c + pitch * s };
}
