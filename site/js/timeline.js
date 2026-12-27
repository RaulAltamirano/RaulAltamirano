/**
 * Pure scroll choreography & collision-free harbor fleet math (Round 3).
 * No DOM or Three.js dependencies so it runs directly under `node --test`.
 *
 * Composition guarantees:
 * - Progress 0.0 matches Blender Cycles `shipyard-hero.webp` 1:1 with the left 35%
 *   kept completely open (calm misty sky & dark water) behind the hero title & lead.
 * - Progress 1.0 glides northeast past the warehouse so the warehouse exits left,
 *   leaving open dark water behind the Shipyard text while `tug-hero` & lighthouse frame right.
 * - On narrow viewports (<= 680 px), progress 1.0 lifts the tugboat & lighthouse into the
 *   upper half of the screen so the Shipyard text band below never covers the tugboat.
 */
import { clamp, lerp, smoothstep } from './motion.js';

/** Fixed harbor obstacles (2D XZ footprint in meters, Three.js coordinates). */
export const HARBOR_OBSTACLES = [
  { id: 'faro', x: 0, z: 0, radius: 13.0 },
  { id: 'nave', x: -21.5, z: 5.5, radius: 10.5 },
];

/**
 * 4 harbor tugboats with mathematically guaranteed clearance from obstacles
 * and from each other at every time t in [0, Infinity).
 */
export const FLEET = [
  // Hero foreground tugboat (scroll descent target)
  { id: 'tug-hero', mode: 'moored', x: -6.5, z: 20.5, yaw: 0.58, phase: 0.4, radius: 2.8 },
  // Eastern moored tugboat
  { id: 'tug-east', mode: 'moored', x: 14.5, z: 17.5, yaw: -0.78, phase: 1.9, radius: 2.8 },
  // Outer eastern patrol loop (strictly east of lighthouse & east moored boat)
  { id: 'tug-patrol-e', mode: 'patrol', cx: 21.0, cz: -3.5, rx: 3.6, rz: 7.5, speed: 0.14, phase: 0.9, radius: 2.8 },
  // Outer southern patrol loop (strictly south of moored boats)
  { id: 'tug-patrol-s', mode: 'patrol', cx: 3.5, cz: 29.5, rx: 11.0, rz: 2.6, speed: -0.11, phase: 1.35, radius: 2.8 },
];

/** Exact XZ position & heading of a tugboat at time `t` (seconds). */
export function tugPoseAt(spec, t) {
  if (spec.mode === 'patrol') {
    const a = spec.phase + t * spec.speed;
    const x = spec.cx + Math.cos(a) * spec.rx;
    const z = spec.cz + Math.sin(a) * spec.rz;
    const dx = -Math.sin(a) * spec.rx * spec.speed;
    const dz = Math.cos(a) * spec.rz * spec.speed;
    return {
      x,
      z,
      y: 0.04 + Math.sin(t * 1.15 + spec.phase) * 0.11,
      yaw: Math.atan2(dx, dz),
      roll: Math.sin(t * 0.92 + spec.phase) * 0.042 + (spec.speed > 0 ? -0.022 : 0.022),
      pitch: Math.cos(t * 1.08 + spec.phase) * 0.032,
    };
  }
  return {
    x: spec.x,
    z: spec.z,
    y: 0.04 + Math.sin(t * 1.02 + spec.phase) * 0.095,
    yaw: spec.yaw + Math.sin(t * 0.42 + spec.phase) * 0.035,
    roll: Math.sin(t * 0.84 + spec.phase) * 0.038,
    pitch: Math.cos(t * 0.96 + spec.phase) * 0.028,
  };
}

/**
 * Camera keyframes for the unified Opening -> Shipyard scroll descent (desktop).
 * Progress 0.0 matches the Cycles still (`shipyard-hero.webp`) 1:1.
 * Progress 1.0 looks northeast past the warehouse (warehouse exits frame left -> pure dark water
 * behind the Shipyard card, complete hero tugboat & lighthouse rising cleanly on the right).
 */
const BAY_KEYS = [
  { p: 0.0, cam: [-15.5, 21.5, 98.0], look: [-16.5, 10.6, 4.0], fov: 31.5 },
  { p: 0.48, cam: [-14.2, 12.2, 63.0], look: [-7.0, 7.6, 9.0], fov: 32.5 },
  { p: 1.0, cam: [-14.0, 5.0, 36.0], look: [0.4, 5.2, 12.5], fov: 31.5 },
];

/** Dedicated portrait framing (<= 680 px) so the tugboat & lighthouse sit cleanly ABOVE the text band. */
const NARROW_KEYS = [
  { p: 0.0, cam: [-2.5, 22.0, 106.0], look: [-1.2, 9.2, 4.0], fov: 39.0 },
  { p: 0.48, cam: [-9.0, 12.2, 66.0], look: [-3.2, 3.2, 11.5], fov: 40.5 },
  { p: 1.0, cam: [-13.5, 5.8, 43.0], look: [-4.2, -2.8, 17.0], fov: 42.0 },
];

/** Scroll position -> normalized progress across uneven stops, clamped at both ends. */
export function progressAt(scrollY, stops) {
  if (scrollY <= stops[0]) return 0;
  for (let i = 1; i < stops.length; i++) {
    if (scrollY < stops[i]) {
      return i - 1 + (scrollY - stops[i - 1]) / (stops[i] - stops[i - 1]);
    }
  }
  return stops.length - 1;
}

/** Progress (0..1) -> camera position, look target, and vertical FOV. */
export function bayPoseAt(progress, isNarrow = false) {
  const p = clamp(progress, 0, 1);
  const keys = isNarrow ? NARROW_KEYS : BAY_KEYS;
  let k0 = keys[0];
  let k1 = keys[1];
  if (p > keys[1].p) {
    k0 = keys[1];
    k1 = keys[2];
  }
  const span = Math.max(1e-5, k1.p - k0.p);
  const t = smoothstep((p - k0.p) / span);

  return {
    cam: [
      lerp(k0.cam[0], k1.cam[0], t),
      lerp(k0.cam[1], k1.cam[1], t),
      lerp(k0.cam[2], k1.cam[2], t),
    ],
    look: [
      lerp(k0.look[0], k1.look[0], t),
      lerp(k0.look[1], k1.look[1], t),
      lerp(k0.look[2], k1.look[2], t),
    ],
    fov: lerp(k0.fov, k1.fov, t),
  };
}
