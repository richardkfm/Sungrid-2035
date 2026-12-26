// Moving parts of the models. Each vertex may belong to one part, and the shader turns that part around its pivot,
// so a tank with sixteen wheels is still drawn in one call. The parts are named in tools/model-kit/units.py and pieces.py.

/**
 * How the parts of one unit stand right now. The meaning depends on the model:
 * vehicles: metres driven on the left track or wheels, metres on the right track or the steering angle, pitch and roll
 *   of the hull on its springs, so that wheels and tracks can stay on the ground
 * their upper parts: not used, how far the gun is raised, recoil, where the camera looks
 * hauler bed: turn of the loading crane, how far it is unfolded, load, how far the tailgate is open
 * drone: angle of the rotors, their tilt, missiles left, where the camera looks
 * buildings: clock that runs while there is power, how busy they are (0 to 1) or which way a wind turbine faces,
 *   store, door or tilt of the panels. Their guns are like the upper parts of vehicles, but keep the clock.
 * birds: beat of the wings, how strong it is
 * infantry and workers: phase of the walk, how much of a walk it is, how far down on one knee, weapon raised or arms at work
 *   (above 1: kicked back by a shot)
 */
export type Pose = [x: number, y: number, z: number, w: number];
export const RESTING: Pose = [0, 0, 0, 0];

/** Attributes and the function `pose`, for the vertex shaders of picture and shadow alike. */
export const RIG = /* glsl */ `
/** Pivot in the axes of the model. For tracks: how far along the loop. */
attribute vec3 aPivot;
/** Kind of motion, phase, reach and a second length in centimetres. */
attribute vec4 aMotion;
attribute vec4 iPose;
vec3 turnX(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c); }
vec3 turnZ(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c - v.y * s, v.x * s + v.y * c, v.z); }
vec3 turnY(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c + v.z * s, v.y, v.z * c - v.x * s); }

/** Wind that rolls over the country in waves, 0 to 1. */
float gust(vec2 at) { float w = sin(dot(at, vec2(0.052, 0.021)) - uTime * 1.05 + 1.3 * sin(at.y * 0.027 + uTime * 0.13)); return smoothstep(-0.2, 1.0, w); }

/** Share of a step for which a foot stands on the ground. */
const float STANCE = 0.4;
/** How far the hips are below standing upright. */
float hips() {
  float walk = iPose.y * (0.15 + 0.035 * cos(2.0 * iPose.x - 6.2832 * STANCE));
  return mix(walk + 0.012 * (1.0 + sin(uTime * 1.6 + iPose.x)), 0.62, iPose.z);
}
/** Lean and twist of the chest around the hips, which also carries head and arms. */
void chest(inout vec3 at, inout vec3 facing, float hip, float share) {
  float lean = share * (0.2 * iPose.y + 0.16 * iPose.z), twist = share * (-0.2 * cos(iPose.x) * iPose.y + 0.12 * min(1.0, iPose.w));
  vec3 arm = turnX(turnY(at - vec3(0.0, hip, 0.0), twist), lean);
  facing = turnX(turnY(facing, twist), lean);
  at = arm + vec3(0.0, hip - hips(), 0.0);
}
/** A leg bends so that its foot comes down where the ground is: hip and knee follow from where the ankle has to be. */
void leg(inout vec3 at, inout vec3 facing, int kind, float phase, float thigh, float shin) {
  float along = fract((iPose.x + phase) / 6.2832), air = max(0.0, (along - STANCE) / (1.0 - STANCE)), up = sin(3.1416 * air);
  // On the ground the foot goes back as fast as the body goes ahead. In the air it swings to the front.
  float stride = 0.61 * iPose.y, there = along < STANCE ? stride * (1.0 - 2.0 * along / STANCE) : stride * (2.0 * air * air * (3.0 - 2.0 * air) - 1.0);
  bool rear = phase > 1.0;
  vec2 foot = mix(vec2(0.42 * iPose.y * up, there), rear ? vec2(0.1, -0.62) : vec2(0.0, 0.45), iPose.z);
  float toes = mix(iPose.y * up * (1.1 - 1.5 * air), rear ? 1.0 : 0.0, iPose.z);
  float hip = aPivot.y - hips(), ankle = aPivot.y - thigh - shin;
  vec2 way = vec2(foot.x + ankle - hip, foot.y);
  float far = clamp(length(way), 0.2, thigh + shin - 0.004);
  way = normalize(way) * far;
  float upper = atan(-way.y, -way.x) - acos(clamp((thigh * thigh + far * far - shin * shin) / (2.0 * thigh * far), -1.0, 1.0));
  vec2 knee = -thigh * vec2(cos(upper), sin(upper));
  vec3 arm = at - aPivot;
  if (kind == 4) { arm = turnX(arm, upper); facing = turnX(facing, upper); }
  else if (kind == 5) {
    float lower = atan(knee.y - way.y, knee.x - way.x);
    arm = turnX(arm + vec3(0.0, thigh, 0.0), lower) + vec3(0.0, knee); facing = turnX(facing, lower);
  } else { arm = turnX(arm + vec3(0.0, thigh + shin, 0.0), toes) + vec3(0.0, way); facing = turnX(facing, toes); }
  at = vec3(aPivot.x, hip, 0.0) + arm;
}
/** The loading crane of a hauler: out to the side, down, up again and over the bed. All its parts share the pivot of the mast. */
void crane(inout vec3 at, inout vec3 facing, int kind, float boom, float fore) {
  float open = iPose.y, side = 0.5 + 0.5 * cos(iPose.x);
  float yaw = 1.45 * open * smoothstep(0.12, 0.8, side);
  float raise = open * (0.5 - 0.6 * smoothstep(0.8, 1.0, side) - 0.3 * smoothstep(0.2, 0.0, side)), hang = open * (1.5 + 0.12 * sin(iPose.x));
  vec3 arm = at - aPivot, elbow = turnX(vec3(0.0, 0.0, -boom), raise);
  if (kind == 26) { arm = turnX(arm, raise); facing = turnX(facing, raise); }
  else if (kind == 27) { arm = turnX(arm + vec3(0.0, 0.0, boom), hang) + elbow; facing = turnX(facing, hang); }
  else if (kind == 28) {
    // The claw hangs straight down. It closes in the scrap and opens over the bed.
    float grip = mix(0.7, mix(0.6, 1.5, smoothstep(0.25, -0.25, sin(iPose.x))), open);
    vec3 middle = vec3(0.24, 0.0, fore - boom);
    arm = (arm - middle) * vec3(grip, 1.0, grip) + vec3(middle.x, 0.0, 0.0) + elbow + turnX(vec3(0.0, 0.0, fore), hang);
  }
  at = aPivot + turnY(arm, yaw); facing = turnY(facing, yaw);
}

/** Chance that is the same every time, for the jobs of cranes and robots. The clock holds a whole number of rounds. */
vec3 job(float number, float round) { return fract(sin(mod(number, round) * vec3(12.99, 78.23, 37.72) + aPivot.x * 3.1 + aPivot.z * 1.7) * 43758.5); }
/** Goes from one job to the next and stays there for a while. part is the share of the time that is spent on this one. */
vec3 jobs(float round, float moving, out float part) {
  float t = iPose.x * round / 628.3185, now = floor(t);
  part = fract(t);
  return mix(job(now, round), job(now + 1.0, round), smoothstep(0.0, moving, part));
}
/** An arm with a turning foot, a shoulder and an elbow. Lengths over two metres make it a crane that fills the shredder. */
void robot(inout vec3 at, inout vec3 facing, int kind, float rest, float upper, float fore) {
  float part, yaw, shoulder, elbow, grip = 1.0, busy = iPose.y;
  if (upper > 2.0) {
    float t = iPose.x * 24.0 / 628.3185, there = mod(floor(t), 2.0);
    part = fract(t);
    // There and back: down to the piles, up, round to the shredder.
    float lift = smoothstep(0.0, 0.3, part), swing = smoothstep(0.12, 0.6, part), drop = smoothstep(0.55, 0.8, part);
    vec3 pile = vec3(-0.95 + 0.25 * sin(floor(t * 0.5) * 2.4), 0.95, 1.0), above = vec3(0.0, 0.5, 0.15), shredder = vec3(-2.75, 0.75, 0.05);
    vec3 from = there < 0.5 ? pile : shredder, to = there < 0.5 ? shredder : pile;
    if (there > 0.5 && part > 0.05) to.x = -0.95 + 0.25 * sin(mod(floor(t * 0.5) + 1.0, 12.0) * 2.4);
    yaw = mix(from.x, to.x, swing);
    shoulder = mix(mix(from.y, above.y, lift), to.y, drop); elbow = mix(mix(from.z, above.z, lift), to.z, drop);
    grip = mix(0.65, 1.35, there < 0.5 ? smoothstep(0.85, 0.95, part) : smoothstep(1.0, 0.9, part));
  } else {
    vec3 way = jobs(80.0, 0.45, part);
    yaw = rest + busy * (way.x - 0.5) * 1.5;
    // Small moves while it welds.
    shoulder = mix(-0.5, 0.05 + 0.6 * way.y, busy); elbow = mix(0.7, 0.1 + 0.6 * way.z + 0.03 * sin(iPose.x * 3.0) * step(0.45, part), busy);
  }
  vec3 arm = at - aPivot, joint = turnX(vec3(0.0, upper, 0.0), shoulder);
  if (kind == 31) { arm = turnX(arm, shoulder); facing = turnX(facing, shoulder); }
  else if (kind == 32) { arm = turnX(arm - vec3(0.0, upper, 0.0), elbow) + joint; facing = turnX(facing, elbow); }
  else if (kind == 33) arm = (arm - vec3(0.0, upper, fore)) * vec3(grip, 1.0, grip) + joint + turnX(vec3(0.0, 0.0, fore), elbow);
  at = aPivot + turnY(arm, yaw); facing = turnY(facing, yaw);
}
/** The other machines of buildings that have more than one motion. far is a length over the whole range of the byte in decimetres. */
void machine(inout vec3 at, inout vec3 facing, int kind, float phase, float reach, float far) {
  vec3 arm = at - aPivot;
  float part;
  if (kind == 34 || kind == 35) { // trolley of a portal crane, and the hook below it
    at.x += far * (2.0 * jobs(40.0, 0.5, part).x - 1.0) * iPose.y;
    if (kind == 35 && arm.y < -0.1) at.y -= reach * iPose.y * smoothstep(0.5, 0.7, part) * smoothstep(1.0, 0.85, part);
  } else if (kind == 36) { // target that pops up
    float t = iPose.x * 80.0 / 628.3185 + phase, up = smoothstep(0.0, 0.12, fract(t));
    float a = 1.5 * (1.0 - iPose.y * mix(step(0.45, job(floor(t), 80.0).x), step(0.45, job(floor(t) + 1.0, 80.0).x), up));
    at = aPivot + turnX(arm, -a); facing = turnX(facing, -a);
  } else if (kind == 37) { // dish that points somewhere else now and then
    float a = 2.4 * jobs(24.0, 0.3, part).x - 1.2; at = aPivot + turnY(arm, a); facing = turnY(facing, a);
  } else if (kind == 38) { // flag
    float d = abs(arm.x), way = 0.4 * sin(uTime * 0.37 + aPivot.x), roll = d * 3.2 - uTime * 6.0 + aPivot.x;
    arm.z += min(d, 0.8) * 0.24 * sin(roll); arm.y -= 0.05 * d * d * (1.0 + 0.5 * sin(uTime * 1.1));
    facing = turnY(turnY(facing, -0.6 * cos(roll) * min(d, 0.8) * sign(arm.x)), way); at = aPivot + turnY(arm, way);
  } else if (kind == 39) { float a = iPose.x * aMotion.y / 100.0; at = aPivot + turnX(arm, a); facing = turnX(facing, a); } // shaft from side to side
  else if (kind == 40) { float a = -reach * iPose.y; at = aPivot + turnZ(arm, a); facing = turnZ(facing, a); } // louvre
  else if (kind == 41) { float a = -reach * (1.0 - iPose.y); at = aPivot + turnX(arm, a); facing = turnX(facing, a); } // disconnector
  else if (kind == 42) { // on a belt, or a bubble that rises
    float from = aMotion.y / 10.0, s = mod(from + iPose.x * far * 7.0 / 628.3185, far);
    arm *= smoothstep(0.0, 0.25, s) * smoothstep(far, far - 0.25, s);
    at = aPivot + arm + (reach > 0.5 ? vec3(0.0, s - from, 0.0) : vec3(s - from, 0.0, 0.0));
  } else if (kind == 44) { // wing of a bird: the outer half follows the inner one
    float way = aMotion.y > 0.5 ? 1.0 : -1.0, a = way * (0.1 + 0.62 * iPose.y * sin(iPose.x));
    arm.y += 0.55 * iPose.y * max(0.0, abs(arm.x) - 0.5) * sin(iPose.x - 1.1);
    at = aPivot + turnZ(arm, a); facing = turnZ(facing, a);
  } else { at = turnY(at, iPose.y); facing = turnY(facing, iPose.y); } // machine house of a wind turbine
}

void pose(inout vec3 at, inout vec3 facing) {
  int kind = int(aMotion.x + 0.5);
  if (kind == 0) return;
  float reach = aMotion.z / 100.0, extra = aMotion.w / 100.0;
  float phase = aMotion.y / 256.0 * 6.2832;
  vec3 arm = at - aPivot;
  if (kind == 1 || kind == 2) { // wheel, steered wheel
    float a = (kind == 1 && aMotion.y > 0.5 ? iPose.y : iPose.x) / reach;
    arm = turnX(arm, a); facing = turnX(facing, a);
    if (kind == 2) { arm = turnY(arm, iPose.y); facing = turnY(facing, iPose.y); }
    at = aPivot + arm;
    // The hull rocks, the wheel stays on the ground, and it rides over small stones.
    at.y += clamp(aPivot.z * iPose.z - aPivot.x * iPose.w, -0.2, 0.2) + 0.022 * sin(iPose.x * 1.9 + aPivot.z * 2.3 + aPivot.x);
  } else if (kind == 8) at.y += clamp(at.z * iPose.z - at.x * iPose.w, -0.2, 0.2); // tracks: the links move in the picture, see vLink in materials.ts
  else if (kind == 3) { // rotor. Those of a drone tilt, too.
    float a = aMotion.y > 0.5 ? -iPose.x : iPose.x;
    float tilt = extra > 0.0 ? iPose.y : 0.0;
    at = aPivot + turnX(turnY(arm, a), tilt); facing = turnX(turnY(facing, a), tilt);
  } else if (kind == 4 || kind == 5 || kind == 20) leg(at, facing, kind, phase, reach, extra); // thigh, shin, foot
  else if (kind == 21) chest(at, facing, aPivot.y, aMotion.y / 100.0);
  else if (kind == 22) { // head: straight ahead when aiming, otherwise it looks around
    float calm = (1.0 - min(1.0, iPose.w)) * (1.0 - 0.7 * iPose.y);
    float a = calm * 0.75 * sin(uTime * 0.7 + iPose.x * 1.7) * sin(uTime * 0.31 + iPose.x), nod = -0.12 * iPose.y - 0.1 * iPose.z;
    at = aPivot + turnX(turnY(arm, a), nod); facing = turnX(turnY(facing, a), nod);
    chest(at, facing, extra, 1.0);
  } else if (kind == 6) { // arms: free ones swing against the legs, those with a weapon lower it
    float raised = min(1.0, iPose.w), kick = max(0.0, iPose.w - 1.0);
    float a = reach > 0.0
      ? 0.6 * cos(iPose.x + phase) * iPose.y - raised * (0.55 + 0.16 * sin(uTime * 9.0 + phase))
      : radians(aMotion.y) * (1.0 - raised) + 0.07 * sin(iPose.x * 2.0) * iPose.y + 0.02 * sin(uTime * 1.7 + iPose.x) - 0.35 * kick - 0.16 * iPose.z * raised;
    arm.z -= 0.3 * kick;
    at = aPivot + turnX(arm, a); facing = turnX(facing, a);
    chest(at, facing, extra, 1.0);
  } else if (kind == 7) { // gun: raised around its bearing, and pushed back along the barrel
    arm.z -= reach * iPose.z;
    at = aPivot + turnX(arm, -iPose.y); facing = turnX(facing, -iPose.y);
  } else if (kind == 9) at = aPivot + arm * vec3(min(1.0, iPose.z * 4.0), min(1.0, iPose.z * 1.1), min(1.0, iPose.z * 4.0)); // load
  else if (kind == 10) { if (iPose.z < aMotion.y - 0.5) at = aPivot; } // a round that has been fired
  else if (kind == 23) { at = aPivot + turnY(arm, iPose.w); facing = turnY(facing, iPose.w); } // camera that looks around
  else if (kind == 24) { // antenna: its tip lags behind the hull, or shakes with a shot
    float high = arm.y / reach, bend = high * high * reach;
    vec2 pull = aMotion.y > 0.5 ? vec2(-5.0 * iPose.w, 5.0 * iPose.z) : vec2(0.0, 0.16 * iPose.z * sin(uTime * 34.0));
    at.xz += bend * (pull + 0.025 * vec2(sin(uTime * 5.3 + aPivot.x * 9.0), sin(uTime * 4.1)));
  } else if (kind >= 25 && kind <= 28) crane(at, facing, kind, reach, extra);
  else if (kind == 29) { at = aPivot + turnX(arm, iPose.w); facing = turnX(facing, iPose.w); } // tailgate
  else if (kind >= 30 && kind <= 33) robot(at, facing, kind, phase, reach * 10.0, extra * 10.0);
  else if (kind >= 34) machine(at, facing, kind, phase, reach, extra * 10.0);
  else { // buildings: the phase byte is a speed in hundredths, or degrees for a nodding beam
    float a = iPose.x * aMotion.y / 100.0;
    if (kind == 11) { at = aPivot + turnY(arm, a); facing = turnY(facing, a); } // turns all the way round
    else if (kind == 12) at.x += reach * sin(a); // slides to and fro
    else if (kind == 13) { at = aPivot + turnY(arm, reach * sin(a)); facing = turnY(facing, reach * sin(a)); } // swings
    else if (kind == 14) at.y = aPivot.y + arm.y * (1.0 - 0.9 * iPose.w); // door that rolls up
    else if (kind == 15) { // solar rows, and the robot that cleans them
      float t = abs(fract(iPose.x * 5.0 / 628.3185 + aMotion.y / 256.0) * 2.0 - 1.0);
      arm.x += extra * 10.0 * (2.0 * smoothstep(0.04, 0.96, t) - 1.0);
      at = aPivot + turnX(arm, iPose.w); facing = turnX(facing, iPose.w);
    }
    else if (kind == 16) { float n = radians(aMotion.y) * sin(iPose.x * 0.2); at = aPivot + turnX(arm, n); facing = turnX(facing, n); } // nods
    else if (kind == 17) { // goes up and down, or down slowly with the drill and up again quickly
      float t = fract(iPose.x * 6.0 / 628.3185);
      at.y -= reach * (extra > 0.0 ? 2.0 * min(t / 0.85, 1.0 - smoothstep(0.85, 1.0, t)) - 1.0 : sin(iPose.x * 0.2 + phase));
    }
    else if (kind == 18) at.y = aPivot.y + arm.y * iPose.z; // how full the store is
    else if (kind == 19) { at = aPivot + turnZ(arm, a); facing = turnZ(facing, a); machine(at, facing, 43, 0.0, 0.0, 0.0); } // wind rotor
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

/** Something that follows a goal without jumps: where it is and how fast it moves. */
export interface Follower {
  at: number;
  speed: number;
}

/**
 * Moves towards a goal that itself moves at `pace`. It starts gently, keeps up with the goal, and never shoots past
 * one that stops. `rate` is how quickly it reacts, per second. Exact for any length of frame.
 */
export function follow(f: Follower, goal: number, pace: number, rate: number, seconds: number): void {
  const aim = goal + pace / rate;
  const gap = f.at - aim;
  const push = f.speed + rate * gap;
  const fade = Math.exp(-rate * seconds);
  f.at = aim + (gap + push * seconds) * fade;
  f.speed = (f.speed - rate * push * seconds) * fade;
}

/** The same for an angle, which takes the short way round. */
export function followTurn(f: Follower, goal: number, rate: number, seconds: number): void {
  follow(f, f.at + Math.atan2(Math.sin(goal - f.at), Math.cos(goal - f.at)), 0, rate, seconds);
}

/** A share of the way that brings the same result however long the frames are. */
export const ease = (seconds: number, rate: number): number => 1 - Math.exp(-seconds * rate);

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
