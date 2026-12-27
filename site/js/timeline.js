/**
 * The scroll story as data. Progress runs 0..5:
 *   0 hero (exploded) · 1-4 one layer in focus · 5 stack closed again.
 * Everything here is pure; the stage only reads the numbers.
 */
import { clamp, lerp, smoothstep } from './motion.js';

export const LAYERS = ['interface', 'api', 'data', 'infrastructure'];

const LAST = LAYERS.length + 1;
const RAD = Math.PI / 180;

/** Fraction of each stop spent holding still, so text is read against a calm scene. */
const HOLD = 0.22;

/** `span` is how many world units fill the scene's area; `look` is the height it aims at. */
const CAMERA = [
  { yaw: 45, pitch: 27, span: 7.3, look: 0 },
  { yaw: 30, pitch: 40, span: 6.6, look: -0.75 },
  { yaw: 58, pitch: 42, span: 6.4, look: -0.45 },
  { yaw: 34, pitch: 34, span: 6.4, look: 0 },
  { yaw: 56, pitch: 38, span: 6.2, look: 0.2 },
  { yaw: 45, pitch: 30, span: 7.2, look: 0 },
];

function layerHeight(layer, stop) {
  if (stop === 0) return (1.5 - layer) * 1.42;
  if (stop === LAST) return (1.5 - layer) * 0.72;
  const depth = layer - (stop - 1);
  if (depth === 0) return 0;
  return depth < 0 ? 7.5 - depth : -0.3 - depth * 1.05;
}

/** Scroll position -> progress, given the scroll offset at which each stop is reached. */
export function progressAt(scrollY, stops) {
  if (scrollY <= stops[0]) return 0;
  for (let i = 1; i < stops.length; i++) {
    if (scrollY < stops[i]) {
      return i - 1 + (scrollY - stops[i - 1]) / (stops[i] - stops[i - 1]);
    }
  }
  return stops.length - 1;
}

/** Progress -> the full pose of the scene. */
export function poseAt(progress) {
  const p = clamp(progress, 0, LAST);
  const from = Math.min(Math.floor(p), LAST - 1);
  const t = smoothstep((p - from - HOLD) / (1 - 2 * HOLD));
  const mix = (read) => lerp(read(from), read(from + 1), t);

  return {
    yaw: mix((s) => CAMERA[s].yaw) * RAD,
    pitch: mix((s) => CAMERA[s].pitch) * RAD,
    span: mix((s) => CAMERA[s].span),
    look: mix((s) => CAMERA[s].look),
    layers: LAYERS.map((_, i) => ({
      y: mix((s) => layerHeight(i, s)),
      focus: mix((s) => (s === i + 1 ? 1 : 0)),
    })),
  };
}
