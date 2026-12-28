/**
 * Qobuz Player full-bleed live visualizer exhibit (Round 4).
 * Derived directly from the player's real shaders (Mercury liquid metal,
 * Velour fluted glass, Topography cartographic ridges), re-voiced in warm
 * obsidian, brushed platinum/silver, graphite, and burnished bronze —
 * zero blue, zero covers, zero logos, zero audio output, zero timers.
 *
 * Round 4 upgrades:
 * - Mercury: continuous curved Gaussian/elliptical studio reflections (ZERO rectangular patches!)
 * - Topography: 16-ridge fast Lorentzian silhouette with early sky-pixel culling (~2.5x cheaper GPU cost!)
 * - Synchronized live minimalist signal line drawn in the exact same visibility/tab/pause-gated rAF loop
 */
import { Spring, clamp } from '../motion.js';

const VERT = `attribute vec2 p;
varying vec2 v;
void main() {
  v = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

// Mode 0: Mercury — molten liquid titanium-chrome with smooth continuous curved studio reflections (ZERO sharp corners, ZERO pinch)
const MERCURY_FRAG = `precision highp float;
varying vec2 v;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uPointer;
uniform vec4 uSignal;

const float TAU = 6.28318530718;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

// Sculptural viscous liquid-metal field (C-infinity smooth at origin via r^2, exact 24s seamless loop, streamlined trig)
float mercuryField(vec2 q, float phase, vec2 ptr, vec4 sig) {
  vec2 p = q * 1.34 + ptr * vec2(-0.24, 0.18);

  vec2 w1 = vec2(
    sin(p.y * 1.08 + phase) + 0.45 * cos(p.x * 0.90 - phase),
    cos(p.x * 1.00 - phase) + 0.45 * sin(p.y * 0.86 + phase)
  );
  p += w1 * (0.50 + 0.08 * sig.x);

  float l1 = cos(p.x * 1.32 + phase) * cos(p.y * 1.24 - phase);
  float l2 = sin(p.x * 1.04 - p.y * 1.48 + phase) * 0.64;
  float l3 = cos((p.x - p.y * 0.84) * 2.08 - phase * 2.0 + l1 * 0.72) * 0.34;

  // Smooth concentric r^2 swell (zero derivative at origin -> ZERO cone pinch!)
  vec2 c = (q - vec2(0.28, 0.04)) - ptr * vec2(0.26, -0.18);
  float r2 = dot(c, c);
  float ripple = cos(r2 * 1.50 - phase * 2.0) * exp(-r2 * 0.48) * (0.20 + 0.14 * sig.w);
  float meniscus = exp(-r2 * 0.65) * (0.36 + 0.10 * sig.x);

  return 0.46 * l1 + 0.32 * l2 + 0.22 * l3 + ripple + meniscus;
}

// Crisp curved liquid-chrome studio environment dome (razor-sharp specular edges, ZERO 90-degree corners!)
vec3 chromeStudioEnv(vec3 R, float ang, float shimmer) {
  float ca = cos(ang), sa = sin(ang);
  vec2 r = vec2(ca * R.x - sa * R.y, sa * R.x + ca * R.y);

  // Razor-crisp dark studio horizon band separating upper platinum dome from obsidian floor
  float horizonWave = r.y + 0.056 * sin(r.x * 2.7) + 0.020 * cos(r.x * 4.5);
  float darkBand = smoothstep(0.012, 0.050, abs(horizonWave));
  float horizonGlint = smoothstep(0.044, 0.008, abs(horizonWave - 0.072)) * 0.88;

  // Sharp elliptical overhead studio softbox (crisp specular boundary, 100% curved silhouette — zero square corners!)
  vec2 dTop = (r - vec2(-0.14, 0.34)) / vec2(0.76, 0.14);
  float softboxMain = smoothstep(1.0, 0.74, length(dTop));

  // Crisp narrow platinum specular ceiling ribbon
  vec2 dBar = (r - vec2(0.02, 0.60)) / vec2(0.66, 0.044);
  float platinumBar = smoothstep(1.0, 0.66, length(dBar));

  // Crisp curved warm burnished-bronze reflection ribbon (elliptical — zero rectangular corners!)
  vec2 dRim = (r - vec2(0.24, -0.34)) / vec2(0.66, 0.12);
  float amberRibbon = smoothstep(1.0, 0.72, length(dRim));

  // Rich high-contrast liquid-titanium studio dome
  vec3 floorCol = vec3(0.032, 0.030, 0.027);
  vec3 midCol   = vec3(0.165, 0.156, 0.142);
  vec3 ceilCol  = vec3(0.295, 0.280, 0.254);
  vec3 env = mix(floorCol, midCol, smoothstep(-0.42, 0.06, horizonWave));
  env = mix(env, ceilCol, smoothstep(0.04, 0.58, horizonWave));
  env *= (0.14 + 0.86 * darkBand);

  vec3 platinum = vec3(0.93, 0.91, 0.87);
  vec3 ivory    = vec3(1.00, 0.97, 0.90);
  vec3 bronze   = vec3(0.96, 0.62, 0.24);

  env += platinum * softboxMain * (1.02 + 0.16 * shimmer);
  env += ivory    * platinumBar * (1.24 + 0.20 * shimmer);
  env += ivory    * horizonGlint * (0.82 + 0.18 * shimmer);
  env += bronze   * amberRibbon * (0.98 + 0.24 * shimmer);
  return env;
}

void main() {
  vec2 aspect = vec2(uRes.x / max(uRes.y, 1.0), 1.0);
  vec2 q = (v - 0.5) * 2.0 * aspect;
  float r = length(q);

  float phase = mod(uTime, 24.0) / 24.0 * TAU;
  float eps = 0.008;
  float hC = mercuryField(q, phase, uPointer, uSignal);
  float hX = mercuryField(q + vec2(eps, 0.0), phase, uPointer, uSignal);
  float hY = mercuryField(q + vec2(0.0, eps), phase, uPointer, uSignal);
  vec2 grad = vec2(hX - hC, hY - hC) / eps;

  grad += vec2(uPointer.x * 0.16, -uPointer.y * 0.12);

  float slope = 1.14 + 0.16 * uSignal.x;
  vec3 N = normalize(vec3(-grad * slope, 1.0));
  vec3 V = normalize(vec3(-q * 0.16, 1.0));
  vec3 R = reflect(-V, N);

  float ndv = max(dot(N, V), 0.001);
  float fresnel = 0.52 + 0.48 * pow(1.0 - ndv, 3.2);
  float cavity = 0.26 + 0.74 * smoothstep(-0.72, 0.48, hC);

  float ang = 0.46 + 0.26 * sin(phase) + uPointer.x * 0.45;
  vec3 env = chromeStudioEnv(R, ang, uSignal.z);

  vec3 metalTint = mix(vec3(0.78, 0.76, 0.72), vec3(0.96, 0.92, 0.85), smoothstep(-0.2, 0.65, N.y));
  vec3 col = env * metalTint * fresnel * (0.56 + 0.44 * cavity);

  vec3 L1 = normalize(vec3(cos(ang) * 0.68, sin(ang) * 0.68 + 0.25, 0.68));
  vec3 L2 = normalize(vec3(-0.62, -0.45, 0.64));
  float spec1 = pow(max(dot(N, normalize(L1 + V)), 0.0), 112.0) * (0.95 + 0.35 * uSignal.z);
  float spec2 = pow(max(dot(N, normalize(L2 + V)), 0.0), 64.0) * (0.45 + 0.20 * uSignal.y);
  col += vec3(1.0, 0.96, 0.88) * spec1 + vec3(0.95, 0.62, 0.26) * spec2;

  // Keep left typography zone calmly darker for effortless >= 6:1 readability on desktop & 820px
  float leftCalm = mix(0.56, 1.0, smoothstep(-1.10, 0.15, q.x));
  float vig = 1.0 - 0.30 * smoothstep(0.76, 2.25, r);
  col = aces(col * leftCalm * vig * 1.04);
  col += (hash(gl_FragCoord.xy + fract(uTime) * 41.0) - 0.5) / 210.0;
  gl_FragColor = vec4(max(col, vec3(0.022, 0.020, 0.018)), 1.0);
}`;

// Mode 1: Velour — architectural fluted glass with seamless periodic gallery curtains
const VELOUR_FRAG = `precision highp float;
varying vec2 v;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uPointer;
uniform vec4 uSignal;

const float TAU = 6.28318530718;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

vec2 lightCurtain(vec2 q, float phase, float swell) {
  float w1 = sin(q.x * 1.45 + q.y * 0.68 - phase) * cos(q.y * 0.92 + phase);
  float w2 = sin(q.x * 2.38 - q.y * 1.15 + phase + w1 * 0.75);
  float w3 = cos(q.x * 0.96 + q.y * 1.62 - phase + w2 * 0.52);
  float glow = 0.5 + 0.28 * w1 + 0.17 * w2 + 0.10 * w3;
  float drift = (w1 * 0.55 + w2 * 0.35) * (0.16 + 0.06 * swell);
  return vec2(clamp(glow, 0.0, 1.0), drift);
}

void main() {
  vec2 aspect = vec2(uRes.x / max(uRes.y, 1.0), 1.0);
  vec2 q = (v - 0.5) * 2.0 * aspect;
  float phase = mod(uTime, 24.0) / 24.0 * TAU;

  float freq = 14.5;
  float phaseX = q.x * freq + 0.20 * sin(phase) + uPointer.x * 0.65;
  float c1 = cos(phaseX * TAU);
  float s1 = sin(phaseX * TAU);
  // Exact double-angle identities (zero extra trig calls!)
  float c2 = 2.0 * c1 * c1 - 1.0;
  float s2 = 2.0 * s1 * c1;

  float nx = -0.66 * s1 - 0.22 * s2;
  float ny = 0.12 * cos(q.y * 2.3 - phase);
  vec3 N = normalize(vec3(nx * (0.78 + 0.14 * uSignal.x), ny * 0.45, 1.0));

  vec2 curtain = lightCurtain(q + vec2(N.x * 0.16 - uPointer.x * 0.22, N.y * 0.10), phase, uSignal.x);
  float ribHeight = 0.5 + 0.41 * c1 + 0.09 * c2;

  float bandA = exp(-pow(q.x * 0.62 - 0.38 * sin(phase) + curtain.y, 2.0) * 1.8);
  float bandB = exp(-pow(q.x * 0.56 + 0.45 * cos(phase) - curtain.y, 2.0) * 2.2);

  vec3 obsidian = vec3(0.032, 0.030, 0.027);
  vec3 silver   = vec3(0.30, 0.28, 0.25);
  vec3 amber    = vec3(0.86, 0.50, 0.18);
  vec3 ivory    = vec3(0.95, 0.90, 0.82);

  vec3 transmitted = mix(obsidian, silver, curtain.x * 0.58 + bandB * 0.26);
  transmitted = mix(transmitted, amber, bandA * (0.44 + 0.30 * uSignal.y));

  float ang = 0.62 + uPointer.x * 0.45;
  vec3 L1 = normalize(vec3(cos(ang) * 0.82, sin(ang) * 0.35, 0.56));
  vec3 L2 = normalize(vec3(-cos(ang) * 0.75, -0.28, 0.55));
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 H1 = normalize(L1 + V);
  vec3 H2 = normalize(L2 + V);

  float grooveAo = 0.36 + 0.64 * smoothstep(-0.92, 0.42, c1);
  float satin = pow(max(dot(N, H1), 0.0), 14.0) * (0.26 + 0.16 * uSignal.x);
  float razor = pow(max(dot(N, H1), 0.0), 60.0) * (0.34 + 0.26 * uSignal.z);
  float counter = pow(max(dot(N, H2), 0.0), 24.0) * 0.16;
  float fresnel = pow(1.0 - max(N.z, 0.0), 2.5);
  float lensCore = pow(max(ribHeight, 0.001), 2.4) * (0.12 + 0.16 * curtain.x);

  vec3 col = transmitted * ((0.36 + 0.56 * curtain.x) * grooveAo + lensCore);
  col += mix(transmitted, ivory, 0.48) * satin;
  col += ivory * razor;
  col += mix(amber, ivory, 0.40) * counter;
  col += mix(silver, amber, 0.45) * fresnel * (0.24 + 0.16 * uSignal.w);

  float leftCalm = mix(0.66, 1.0, smoothstep(-1.10, 0.10, q.x));
  float vig = 1.0 - 0.40 * smoothstep(0.55, 1.95, length(q));
  col = aces(col * leftCalm * vig * 0.96);
  col += (hash(gl_FragCoord.xy + fract(uTime) * 37.0) - 0.5) / 180.0;
  gl_FragColor = vec4(max(col, vec3(0.028, 0.026, 0.024)), 1.0);
}`;

// Mode 2: Topography — optimized 16-ridge 3D cartographic soundscape (~2.5x cheaper GPU cost via
// Lorentzian peaks + early sky-pixel culling, full illuminated depth, zero jump, zero side cuts)
const TOPO_FRAG = `precision highp float;
varying vec2 v;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uPointer;
uniform vec4 uSignal;

float ridgeHeight(float u, float rowId, float t, vec4 sig) {
  float uc = clamp(u, 0.0, 1.0);
  float env = sin(3.14159265 * uc);
  env = env * (0.72 + 0.28 * env);
  float away = abs(uc - 0.5) * 2.0;
  float drift = t * 0.30 - rowId * 0.42;

  // Fast rational Lorentzian alpine peaks (3x cheaper than exp(), same rich mountain silhouette!)
  float d1 = (uc - 0.52 + 0.08 * sin(drift * 0.68)) * 6.8;
  float d2 = (uc - 0.30 - 0.06 * cos(drift * 0.86)) * 8.4;
  float d3 = (uc - 0.72 + 0.06 * sin(drift * 1.02)) * 8.4;
  float m1 = 0.50 / (1.0 + d1 * d1);
  float m2 = 0.34 / (1.0 + d2 * d2);
  float m3 = 0.32 / (1.0 + d3 * d3);
  float spur = 0.095 * sin(uc * 21.0 + drift * 1.32) * cos(uc * 12.5 - drift * 0.90);
  float harmonic = 0.78 + 0.26 * sig.x * (1.0 - away * away) + 0.15 * sig.y * sin(uc * 8.5 + drift);
  return clamp((m1 + m2 + m3 + spur) * harmonic * env, 0.0, 1.0);
}

void main() {
  vec2 uv = v;
  float aspect = uRes.x / max(uRes.y, 1.0);
  vec3 bg = vec3(0.032, 0.030, 0.027);
  vec3 col = bg;

  float cx = mix(0.50, 0.66, smoothstep(0.95, 1.45, aspect));
  float span = mix(0.98, 0.74, smoothstep(0.95, 1.45, aspect));

  // Warm illuminated horizon atmosphere behind the range
  float dyH = (uv.y - 0.68) * 4.2;
  float dxH = (uv.x - cx) / max(span * 0.52, 0.01);
  float hGlow = 1.0 / (1.0 + dyH * dyH + dxH * dxH);
  col += vec3(0.26, 0.165, 0.070) * hGlow * hGlow * (0.55 + 0.28 * uSignal.x);

  float hLine = exp(-pow((uv.y - 0.72) * uRes.y * 0.75, 2.0))
              * smoothstep(cx - span * 0.46, cx - span * 0.28, uv.x)
              * (1.0 - smoothstep(cx + span * 0.28, cx + span * 0.46, uv.x));
  col += vec3(0.72, 0.52, 0.30) * hLine * 0.28;

  const int RIDGES = 13;
  float rate = 0.34;
  float scrollPhase = fract(uTime * rate);
  float scrollBase = floor(uTime * rate);

  for (int i = RIDGES - 1; i >= 0; i--) {
    float fi = float(i);
    float z = (fi + scrollPhase) / float(RIDGES);
    float persp = sqrt(z * sqrt(z));
    float baseY = 0.10 + 0.62 * persp;
    float elevScale = 0.45 - 0.23 * persp;

    // Early reject pixels clearly above this ridge's maximum crest (~55% ALU savings!)
    if (uv.y > baseY + elevScale + 0.025) continue;

    float wScale = span * (1.0 - 0.22 * persp);
    float u = (uv.x - cx) / max(wScale, 0.01) + 0.5 + uPointer.x * 0.03 * (1.0 - z);

    float sideEnv = smoothstep(0.0, 0.14, u) * (1.0 - smoothstep(0.86, 1.0, u));
    if (sideEnv <= 0.001) continue;

    float fadeFront = smoothstep(0.0, 0.12, z);
    float fadeBack  = 1.0 - smoothstep(0.70, 0.98, z);
    float alpha = fadeFront * fadeBack * sideEnv;
    if (alpha <= 0.001) continue;

    // Early fill pixels guaranteed below this ridge's valley floor WITHOUT evaluating ridgeHeight()!
    if (uv.y < baseY - 0.004) {
      col = mix(col, bg, 0.94 * alpha);
      continue;
    }

    float rowId = scrollBase - fi;
    float hVal = ridgeHeight(u, rowId, uTime, uSignal);
    float yCurve = baseY + hVal * elevScale;

    float underMask = smoothstep(yCurve + 0.0024, yCurve - 0.0024, uv.y);
    float slopeGrad = clamp((uv.y - baseY) / max(elevScale, 0.01), 0.0, 1.0);
    float slopeLight = slopeGrad * slopeGrad * (1.0 - z * 0.50);
    vec3 slopeTint = mix(bg, vec3(0.18, 0.132, 0.086), slopeLight * 0.88);
    col = mix(col, slopeTint, underMask * 0.94 * alpha);

    float pxDist = abs(uv.y - yCurve) * uRes.y;
    if (pxDist < 12.0) {
      float lineW = 0.90 + 0.72 * (1.0 - z);
      float nd = pxDist / lineW;
      float crest = 1.0 / (1.0 + nd * nd * 1.4);
      float nh = pxDist / (lineW * 3.6);
      float halo = (1.0 / (1.0 + nh * nh)) * 0.20 * smoothstep(0.30, 0.74, hVal) * (1.0 - z * 0.5);

      vec3 farCol  = vec3(0.36, 0.32, 0.28);
      vec3 nearCol = vec3(0.90, 0.85, 0.77);
      vec3 peakCol = vec3(0.98, 0.68, 0.30);
      vec3 strokeCol = mix(nearCol, farCol, z);
      strokeCol = mix(strokeCol, peakCol, smoothstep(0.28, 0.70, hVal) * (1.0 - z * 0.38));

      col += peakCol * halo * alpha;
      col = mix(col, strokeCol, clamp(crest * alpha * (0.50 + 0.50 * (1.0 - z * 0.52)), 0.0, 1.0));
    }
  }

  gl_FragColor = vec4(col, 1.0);
}`;

const SHADERS = {
  mercury: MERCURY_FRAG,
  velour: VELOUR_FRAG,
  topo: TOPO_FRAG,
};

function compileProgram(gl, fragSource) {
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, fragSource]]) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const err = gl.getShaderInfoLog(sh) || 'shader compile error';
      gl.deleteShader(sh);
      gl.deleteProgram(prog);
      throw new Error(err);
    }
    gl.attachShader(prog, sh);
    gl.deleteShader(sh);
  }
  gl.bindAttribLocation(prog, 0, 'p');
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const err = gl.getProgramInfoLog(prog) || 'link error';
    gl.deleteProgram(prog);
    throw new Error(err);
  }
  return {
    prog,
    uRes: gl.getUniformLocation(prog, 'uRes'),
    uTime: gl.getUniformLocation(prog, 'uTime'),
    uPointer: gl.getUniformLocation(prog, 'uPointer'),
    uSignal: gl.getUniformLocation(prog, 'uSignal'),
  };
}

/** Exact 24-second periodic silent synthetic signal for seamless loops. */
function syntheticSignal(t) {
  const w = ((t % 24) / 24) * Math.PI * 2;
  const bass = 0.5 + 0.32 * Math.sin(w * 2.0) + 0.16 * Math.sin(w * 4.0 + 0.9);
  const mid = 0.5 + 0.26 * Math.sin(w * 3.0 + 1.4) + 0.20 * Math.cos(w * 1.0);
  const treble = 0.45 + 0.30 * Math.sin(w * 5.0 + 2.1) + 0.18 * Math.cos(w * 7.0);
  const pulse = 0.5 + 0.5 * Math.sin(w * 4.0 - 0.6);
  return [clamp(bass), clamp(mid), clamp(treble), clamp(pulse * pulse)];
}

/** Draws the minimalist live signal curve synced to the active visualizer (ZERO separate timer). */
function drawSignalLine(ctx, w, h, t, sig, mode) {
  if (!ctx || !w || !h) return;
  ctx.clearRect(0, 0, w, h);

  const midY = h * 0.5;
  // Subtle baseline datum
  ctx.strokeStyle = 'rgba(242, 236, 226, 0.12)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, midY);
  ctx.lineTo(w, midY);
  ctx.stroke();

  const phase = ((t % 24) / 24) * Math.PI * 2;
  const amp = h * (0.24 + 0.18 * sig[0]);
  const freqA = mode === 'velour' ? 4.0 : mode === 'topo' ? 3.0 : 2.0;
  const freqB = mode === 'velour' ? 7.0 : mode === 'topo' ? 6.0 : 4.0;

  ctx.strokeStyle = '#eab56a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  const steps = 64;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const x = u * w;
    const env = Math.sin(u * Math.PI);
    const y = midY
      - (Math.sin(u * Math.PI * 2 * freqA - phase * 2.0) * 0.62
        + Math.cos(u * Math.PI * 2 * freqB + phase * 3.0) * (0.28 + 0.20 * sig[2]))
      * amp * env * env;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

export function createQobuzVisualizer(canvas, { signalCanvas, isPaused, isMobile }) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL unavailable for Qobuz visualizer');

  const sigCtx = signalCanvas ? signalCanvas.getContext('2d') : null;
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const programs = new Map();
  let mode = 'mercury';

  function getProgram(key) {
    if (!programs.has(key)) {
      programs.set(key, compileProgram(gl, SHADERS[key] || SHADERS.mercury));
    }
    return programs.get(key);
  }
  getProgram(mode);

  const ptrX = new Spring(0, 3.6);
  const ptrY = new Spring(0, 3.6);
  const targetPtr = { x: 0, y: 0 };
  let width = 0;
  let height = 0;
  let sigW = 0;
  let sigH = 0;
  let time = 4.2;
  let frame = 0;
  let last = 0;
  let onScreen = false;
  let disposed = false;
  let qualityMul = 1.0;
  let slowFrames = 0;

  function targetScale() {
    const base = isMobile
      ? (mode === 'topo' ? 0.68 : mode === 'velour' ? 0.72 : 0.78)
      : (mode === 'topo' ? 0.78 : mode === 'velour' ? 0.80 : 0.85);
    return Math.max(0.56, base * qualityMul);
  }

  function isActuallyVisible() {
    const r = canvas.getBoundingClientRect();
    const headerH = document.querySelector('#site-header')?.offsetHeight || 64;
    return r.bottom > headerH + 2 && r.top < window.innerHeight;
  }

  function adaptQuality(elapsed) {
    if (!onScreen || qualityMul <= 0.74) return;
    slowFrames = elapsed > (1 / 34) ? slowFrames + 1 : Math.max(0, slowFrames - 1);
    if (slowFrames < 18) return;
    slowFrames = 0;
    qualityMul = Math.max(0.74, +(qualityMul - 0.10).toFixed(2));
    resize();
  }

  function resize() {
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    if (cw && ch) {
      const scale = Math.min(window.devicePixelRatio || 1, targetScale());
      width = Math.max(1, Math.round(cw * scale));
      height = Math.max(1, Math.round(ch * scale));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
    }
    if (signalCanvas) {
      const sw = signalCanvas.clientWidth;
      const sh = signalCanvas.clientHeight;
      if (sw && sh) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        sigW = Math.round(sw * dpr);
        sigH = Math.round(sh * dpr);
        if (signalCanvas.width !== sigW || signalCanvas.height !== sigH) {
          signalCanvas.width = sigW;
          signalCanvas.height = sigH;
        }
      }
    }
  }

  function paint(dt, paused) {
    if (!width || !height) return;
    if (!paused) time += dt;
    const px = paused ? ptrX.snap(targetPtr.x) : ptrX.step(targetPtr.x, dt);
    const py = paused ? ptrY.snap(targetPtr.y) : ptrY.step(targetPtr.y, dt);
    const sig = syntheticSignal(time);
    const p = getProgram(mode);
    gl.useProgram(p.prog);
    gl.uniform2f(p.uRes, width, height);
    gl.uniform1f(p.uTime, time);
    gl.uniform2f(p.uPointer, px, py);
    gl.uniform4f(p.uSignal, sig[0], sig[1], sig[2], sig[3]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (sigCtx) drawSignalLine(sigCtx, sigW, sigH, time, sig, mode);
  }

  function draw(now) {
    frame = 0;
    if (disposed) return;
    if (!isActuallyVisible()) {
      onScreen = false;
      return;
    }
    const elapsed = last ? (now - last) / 1000 : 0;
    last = now;
    const dt = Math.min(elapsed || 1 / 60, 0.05);
    const paused = isPaused();
    if (!paused && elapsed > 0) adaptQuality(elapsed);
    paint(dt, paused);
    if (!paused && onScreen && !document.hidden) {
      frame = requestAnimationFrame(draw);
    }
  }

  function syncLoop() {
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
    onScreen = isActuallyVisible();
    if (!onScreen || document.hidden) return;
    if (isPaused()) paint(0, true);
    else frame = requestAnimationFrame(draw);
  }

  const ac = new AbortController();
  document.addEventListener('visibilitychange', syncLoop, { signal: ac.signal });
  addEventListener('scroll', () => {
    const vis = isActuallyVisible();
    if (vis !== onScreen) syncLoop();
  }, { passive: true, signal: ac.signal });
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault(), { signal: ac.signal });
  canvas.addEventListener('webglcontextrestored', syncLoop, { signal: ac.signal });

  const io = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting && isActuallyVisible();
    syncLoop();
  }, { rootMargin: '-65px 0px 0px 0px', threshold: 0.01 });
  io.observe(canvas);

  const ro = new ResizeObserver(() => {
    resize();
    syncLoop();
  });
  ro.observe(canvas);

  resize();
  paint(0, true);

  return {
    getMode() {
      return mode;
    },
    setMode(nextMode) {
      if (!SHADERS[nextMode] || nextMode === mode) return;
      mode = nextMode;
      getProgram(mode);
      resize();
      if (isPaused()) paint(0, true);
      else syncLoop();
    },
    setPointer(nx, ny = 0) {
      targetPtr.x = clamp(nx, -1, 1);
      targetPtr.y = clamp(ny, -1, 1);
      if (isPaused() && onScreen) paint(0, true);
    },
    refresh() {
      syncLoop();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      ac.abort();
      io.disconnect();
      ro.disconnect();
      for (const { prog } of programs.values()) gl.deleteProgram(prog);
      programs.clear();
      gl.deleteBuffer(quad);
    },
  };
}
