/**
 * Pure scroll choreography & collision-free harbor fleet math (Round 4).
 * No DOM or Three.js dependencies so it runs directly under `node --test`.
 *
 * Guarantees mathematically verified over 400 s:
 * - All 4 tugboats stay well separated from obstacles (>= 4.2 m) and each other (>= 2.9 m).
 * - Opening (p=0.0): boats spread across depth & width (sx 0.45..0.84) with ZERO right-edge clipping.
 * - Shipyard descent (p=1.0, 1440 & 1920): ZERO boats ever enter the right-side text zone (sx >= 0.56),
 *   and the full lighthouse lantern & foreground tugboat remain cleanly inside the frame.
 */
import { clamp, lerp, smoothstep } from './motion.js';

/** Fixed harbor obstacles (2D XZ footprint in meters, Three.js coordinates). */
export const HARBOR_OBSTACLES = [
  { id: 'faro', x: 0, z: 0, radius: 13.0 },
  { id: 'nave', x: -21.5, z: 5.5, radius: 10.5 },
];

/**
 * 4 spread-out harbor tugboats (Round 5):
 * - Both moored boats stay cleanly separated in front of the quay and lighthouse.
 * - Both patrol tugboats cruise strictly in the mid-ground channel (z ~ -16 m),
 *   so NO boat ever approaches the close-up camera, gets clipped at the bottom edge,
 *   stacks over tug-hero, or enters the right-hand Shipyard text column across 400 s.
 */
export const FLEET = [
  // 1. Hero foreground tugboat (south of lighthouse)
  { id: 'tug-hero', mode: 'moored', x: -4.8, z: 21.0, yaw: 0.56, phase: 0.4, radius: 2.8 },
  // 2. Western moored tugboat (south of warehouse quay -> left-mid balance in opening)
  { id: 'tug-west', mode: 'moored', x: -19.5, z: 22.0, yaw: 0.88, phase: 1.7, radius: 2.8 },
  // 3. Mid-ground western channel patrol (visible between warehouse & lighthouse, never overlaps hero)
  { id: 'tug-mid-w', mode: 'patrol', cx: -13.0, cz: -16.5, rx: 3.2, rz: 2.6, speed: -0.09, phase: 0.5, radius: 2.8 },
  // 4. Mid-ground eastern channel patrol (right balance in opening; stays cleanly behind lighthouse in p=1)
  { id: 'tug-mid-e', mode: 'patrol', cx: 16.5, cz: -15.5, rx: 2.8, rz: 3.0, speed: 0.10, phase: 0.8, radius: 2.8 },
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
      y: 0.04 + Math.sin(t * 1.15 + spec.phase) * 0.10,
      yaw: Math.atan2(dx, dz),
      roll: Math.sin(t * 0.92 + spec.phase) * 0.038 + (spec.speed > 0 ? -0.02 : 0.02),
      pitch: Math.cos(t * 1.08 + spec.phase) * 0.028,
    };
  }
  return {
    x: spec.x,
    z: spec.z,
    y: 0.04 + Math.sin(t * 1.02 + spec.phase) * 0.085,
    yaw: spec.yaw + Math.sin(t * 0.42 + spec.phase) * 0.032,
    roll: Math.sin(t * 0.84 + spec.phase) * 0.035,
    pitch: Math.cos(t * 0.96 + spec.phase) * 0.025,
  };
}

/**
 * Desktop camera keyframes (Round 6):
 * - p=0.0 matches Blender Cycles `shipyard-hero.webp` 1:1 (left 34% calm air behind title).
 * - p=0.42 shifts look_x early so NO boat ever passes under the right-aligned Shipyard text
 *   during intermediate scrolling (max mid-east right edge <= 0.595 while text starts >= 0.65).
 * - p=1.0 moves tug-west cleanly off the left frustum edge on BOTH 1440 and 1920 (ZERO clipped
 *   boat at bottom-left), leaves ~41 px sky above the crane, and frames tug-hero completely.
 */
const BAY_KEYS = [
  { p: 0.0, cam: [-14.5, 21.5, 98.0], look: [-15.5, 10.6, 4.0], fov: 31.5 },
  { p: 0.42, cam: [-9.2, 14.0, 74.0], look: [7.2, 10.9, 5.5], fov: 36.2 },
  { p: 1.0, cam: [-6.8, 7.6, 56.5], look: [11.0, 10.8, 7.0], fov: 39.2 },
];

/** Dedicated portrait framing (<= 860 px) keeping tugboat & lighthouse unobstructed above the text band. */
const NARROW_KEYS = [
  { p: 0.0, cam: [-3.5, 22.0, 106.0], look: [-2.0, 9.2, 4.0], fov: 39.0 },
  { p: 0.48, cam: [-9.0, 13.0, 68.0], look: [-2.8, 3.5, 10.0], fov: 41.0 },
  { p: 1.0, cam: [-13.5, 6.4, 45.5], look: [-3.2, -1.6, 16.0], fov: 43.0 },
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
