/**
 * Pure scroll choreography & collision-free harbor fleet math.
 * No DOM or Three.js dependencies so it runs directly under `node --test`.
 */
import { clamp, lerp, smoothstep } from './motion.js';

/** Fixed harbor obstacles (2D XZ footprint in meters, Three.js coordinates). */
export const HARBOR_OBSTACLES = [
  { id: 'faro', x: 0, z: 0, radius: 13.0 },
  { id: 'nave', x: -23.0, z: 5.5, radius: 10.5 },
];

/**
 * 4 harbor tugboats with mathematically guaranteed clearance from obstacles
 * and from each other at every time t in [0, Infinity).
 */
export const FLEET = [
  // Hero foreground tugboat (scroll descent target)
  { id: 'tug-hero', mode: 'moored', x: -8.5, z: 21.5, yaw: 0.62, phase: 0.4, radius: 2.8 },
  // Eastern moored tugboat
  { id: 'tug-east', mode: 'moored', x: 14.5, z: 17.5, yaw: -0.78, phase: 1.9, radius: 2.8 },
  // Outer eastern patrol loop (strictly east of lighthouse & east moored boat)
  { id: 'tug-patrol-e', mode: 'patrol', cx: 21.0, cz: -3.5, rx: 4.0, rz: 8.0, speed: 0.12, phase: 0.9, radius: 2.8 },
  // Outer southern patrol loop (strictly south of moored boats)
  { id: 'tug-patrol-s', mode: 'patrol', cx: 2.0, cz: 30.5, rx: 12.0, rz: 2.8, speed: -0.09, phase: 1.35, radius: 2.8 },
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
      y: 0.04 + Math.sin(t * 1.1 + spec.phase) * 0.06,
      yaw: Math.atan2(dx, dz),
      roll: Math.sin(t * 0.85 + spec.phase) * 0.022 + (spec.speed > 0 ? -0.015 : 0.015),
      pitch: Math.cos(t * 1.05 + spec.phase) * 0.018,
    };
  }
  return {
    x: spec.x,
    z: spec.z,
    y: 0.04 + Math.sin(t * 0.95 + spec.phase) * 0.055,
    yaw: spec.yaw,
    roll: Math.sin(t * 0.78 + spec.phase) * 0.022,
    pitch: Math.cos(t * 0.92 + spec.phase) * 0.016,
  };
}

/**
 * Camera keyframes for the unified Opening -> Shipyard scroll descent.
 * Progress 0.0 matches the Cycles still (`shipyard-hero.webp`) identically.
 * Progress 1.0 descends to an intimate low-angle close-up beside `tug-hero`
 * with the lighthouse rising behind it.
 */
const BAY_KEYS = [
  // 0.0: Wide establishing harbor panorama (matches Blender Cycles hero still 1:1)
  { p: 0.0, cam: [-5.0, 22.0, 86.0], look: [-9.5, 10.2, 4.0], fov: 32.0 },
  // 0.45: Mid-descent sweeping lower across the water toward the harbor basin
  { p: 0.45, cam: [-13.5, 12.6, 56.0], look: [-7.2, 8.2, 10.5], fov: 33.5 },
  // 1.0: Low-angle close-up gliding beside the complete foreground tugboat (`tug-hero`), framed cleanly right of text
  { p: 1.0, cam: [-20.8, 4.9, 37.5], look: [-8.4, 4.5, 16.6], fov: 35.0 },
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
  let k0 = BAY_KEYS[0];
  let k1 = BAY_KEYS[1];
  if (p > BAY_KEYS[1].p) {
    k0 = BAY_KEYS[1];
    k1 = BAY_KEYS[2];
  }
  const span = Math.max(1e-5, k1.p - k0.p);
  const t = smoothstep((p - k0.p) / span);

  const cam = [
    lerp(k0.cam[0], k1.cam[0], t),
    lerp(k0.cam[1], k1.cam[1], t),
    lerp(k0.cam[2], k1.cam[2], t),
  ];
  const look = [
    lerp(k0.look[0], k1.look[0], t),
    lerp(k0.look[1], k1.look[1], t),
    lerp(k0.look[2], k1.look[2], t),
  ];
  let fov = lerp(k0.fov, k1.fov, t);

  // On narrow portrait viewports, widen vertical FOV and center look target gently on the lighthouse & hero tug
  if (isNarrow) {
    look[0] = lerp(-1.5, -5.8, t);
    cam[2] += lerp(10.0, 5.5, t);
    fov += 8.0;
  }

  return { cam, look, fov };
}
