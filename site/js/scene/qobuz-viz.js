/**
 * Qobuz Player full-bleed live visualizer exhibit.
 * Derived directly from the player's real shaders (Mercury, Velour fluted glass,
 * Topography contours), re-voiced in warm obsidian, brushed silver, graphite,
 * and scarce burnished amber — zero blue, zero covers, zero audio output.
 *
 * Fixes verified for Round 2:
 * - Mercury: C-infinity smooth radial potential (dot(q,q) + zero derivative at origin -> ZERO center pinch)
 * - Mercury: exact seamless periodic loop + smooth critically damped 2D pointer tilt
 * - Topography: back-ridge occlusion multiplied by fadeBack (-> ZERO loop jump) + smooth horizontal fade (-> ZERO vertical step cuts)
 */
import { Spring, clamp } from '../motion.js';

const VERT = `attribute vec2 p;
varying vec2 v;
void main() {
  v = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

// Mode 0: Mercury — pinch-free liquid titanium-chrome surface with seamless 24s loop & pointer tilt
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

// Smooth C-infinity sculptural liquid metal potential (zero singularity at origin, exact 24s seamless loop)
float mercuryField(vec2 q, float phase, vec2 ptr, vec4 sig) {
  // Commensurate integer harmonics of phase (0..TAU over 24s) guarantee a 100% seamless loop
  vec2 p = q * 1.08 + ptr * vec2(-0.28, 0.22);

  vec2 warp = vec2(
    sin(p.y * 0.92 + phase * 1.0) + 0.44 * cos(p.x * 0.78 - phase * 1.0),
    cos(p.x * 0.86 - phase * 1.0) + 0.44 * sin(p.y * 0.74 + phase * 1.0)
  );
  p += warp * (0.42 + 0.09 * sig.x);

  vec2 warp2 = vec2(
    sin(p.y * 1.48 - phase * 2.0 + p.x * 0.48),
    cos(p.x * 1.42 + phase * 1.0 - p.y * 0.46)
  );
  p += warp2 * (0.14 + 0.04 * sig.y);

  float l1 = cos(p.x * 1.16 + phase * 1.0) * cos(p.y * 1.06 - phase * 1.0);
  float l2 = sin(p.x * 0.84 - p.y * 1.30 + phase * 1.0) * 0.58;
  float l3 = cos((p.x + p.y) * 1.56 - phase * 2.0 + l1 * 0.58) * 0.30;

  // Smooth radial swell using r^2 (derivative wrt x,y is 0 at origin -> ZERO cone pinch!)
  vec2 c = q - ptr * vec2(0.32, -0.22);
  float r2 = dot(c, c);
  float swellWave = cos(r2 * 1.25 - phase * 2.0) * exp(-r2 * 0.55) * (0.16 + 0.14 * sig.w);
  float meniscus = exp(-r2 * 0.72) * (0.34 + 0.12 * sig.x);

  return 0.46 * l1 + 0.32 * l2 + 0.22 * l3 + swellWave + meniscus;
}

vec3 studioDome(vec3 R, float ang, float shimmer) {
  float ca = cos(ang), sa = sin(ang);
  vec2 r = vec2(ca * R.x - sa * R.y, sa * R.x + ca * R.y);

  float horizon = smoothstep(0.02, 0.24, abs(r.y + 0.07 * sin(r.x * 2.2)));

  // Soft silver-ivory studio softbox overhead
  float dy1 = (r.y - 0.40) / 0.18;
  float sb1 = exp(-(dy1 * dy1)) * smoothstep(-0.92, -0.10, r.x) * (1.0 - smoothstep(0.34, 0.94, r.x));
  float dy1c = (r.y - 0.42) / 0.06;
  float sb1Core = exp(-(dy1c * dy1c)) * smoothstep(-0.74, -0.10, r.x) * (1.0 - smoothstep(0.26, 0.78, r.x));

  // Warm burnished amber rim strip (lower right)
  float dy2 = (r.y + 0.44) / 0.19;
  float sb2 = exp(-(dy2 * dy2)) * smoothstep(-0.42, 0.20, r.x) * (1.0 - smoothstep(0.68, 1.0, r.x));

  vec3 baseEnv = mix(vec3(0.042, 0.040, 0.036), vec3(0.16, 0.15, 0.135), smoothstep(-0.65, 0.65, r.y));
  baseEnv *= (0.34 + 0.66 * horizon);

  vec3 silver = vec3(0.86, 0.84, 0.80);
  vec3 ivory  = vec3(0.98, 0.95, 0.89);
  vec3 amber  = vec3(0.92, 0.60, 0.26);

  return baseEnv
    + silver * sb1 * (0.76 + 0.14 * shimmer)
    + ivory  * sb1Core * (1.02 + 0.18 * shimmer)
    + amber  * sb2 * (0.64 + 0.20 * shimmer);
}

void main() {
  vec2 aspect = vec2(uRes.x / max(uRes.y, 1.0), 1.0);
  vec2 q = (v - 0.5) * 2.0 * aspect;
  float r = length(q);

  float phase = mod(uTime, 24.0) / 24.0 * TAU;
  float eps = 0.016;
  float hC = mercuryField(q, phase, uPointer, uSignal);
  float hX = mercuryField(q + vec2(eps, 0.0), phase, uPointer, uSignal);
  float hY = mercuryField(q + vec2(0.0, eps), phase, uPointer, uSignal);
  vec2 grad = vec2(hX - hC, hY - hC) / eps;

  // Subtle physical pool tilt reacting smoothly to pointer
  grad += vec2(uPointer.x * 0.14, -uPointer.y * 0.10);

  float slope = 0.68 + 0.14 * uSignal.x;
  vec3 N = normalize(vec3(-grad * slope, 1.0));
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 R = reflect(-V, N);

  float ndv = max(N.z, 0.001);
  float schlick = 0.24 + 0.76 * pow(1.0 - ndv, 3.0);
  float cavity = 0.42 + 0.58 * smoothstep(-0.65, 0.55, hC);

  float ang = 0.55 + 0.24 * sin(phase) + uPointer.x * 0.42;
  vec3 dome = studioDome(R, ang, uSignal.z);
  vec3 metalBase = vec3(0.044, 0.041, 0.038) * cavity;

  vec3 L1 = normalize(vec3(cos(ang) * 0.74, sin(ang) * 0.74, 0.66));
  vec3 H1 = normalize(L1 + V);
  float gleam = pow(max(dot(N, H1), 0.0), 54.0) * (0.44 + 0.30 * uSignal.z);

  vec3 col = mix(metalBase, dome, clamp(schlick * 1.04, 0.0, 1.0));
  col += vec3(0.98, 0.82, 0.58) * gleam;

  // Subtle studio vignette keeping left/bottom typography effortlessly readable
  float vig = 1.0 - 0.36 * smoothstep(0.65, 2.10, r);
  col = aces(col * vig * 1.06);
  col += (hash(gl_FragCoord.xy + fract(uTime) * 41.0) - 0.5) / 180.0;
  gl_FragColor = vec4(max(col, vec3(0.034, 0.032, 0.029)), 1.0);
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
  float w1 = sin(q.x * 1.45 + q.y * 0.68 - phase * 1.0) * cos(q.y * 0.92 + phase * 1.0);
  float w2 = sin(q.x * 2.38 - q.y * 1.15 + phase * 1.0 + w1 * 0.75);
  float w3 = cos(q.x * 0.96 + q.y * 1.62 - phase * 1.0 + w2 * 0.52);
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
  float c2 = cos(phaseX * TAU * 2.0);
  float s2 = sin(phaseX * TAU * 2.0);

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

  float vig = 1.0 - 0.42 * smoothstep(0.55, 1.95, length(q));
  col = aces(col * vig * 0.96);
  col += (hash(gl_FragCoord.xy + fract(uTime) * 37.0) - 0.5) / 180.0;
  gl_FragColor = vec4(max(col, vec3(0.032, 0.030, 0.027)), 1.0);
}`;

// Mode 2: Topography — seamless 3D acoustic ridge landscape (ZERO loop jump, ZERO vertical side cuts)
const TOPO_FRAG = `precision highp float;
varying vec2 v;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uPointer;
uniform vec4 uSignal;

float ridgeHeight(float u, float rowId, float t, vec4 sig) {
  float uc = clamp(u, 0.0, 1.0);
  float env = pow(max(0.0, sin(3.14159265 * uc)), 0.85);
  float away = abs(uc - 0.5) * 2.0;
  float drift = t * 0.32 - rowId * 0.44;
  float m1 = 0.42 * exp(-pow((uc - 0.52 + 0.09 * sin(drift * 0.72)) / 0.15, 2.0));
  float m2 = 0.28 * exp(-pow((uc - 0.30 - 0.06 * cos(drift * 0.90)) / 0.12, 2.0));
  float m3 = 0.26 * exp(-pow((uc - 0.72 + 0.06 * sin(drift * 1.05)) / 0.12, 2.0));
  float detail = 0.09 * sin(uc * 20.0 + drift * 1.4) * cos(uc * 12.0 - drift * 1.0);
  float harmonic = (0.74 + 0.30 * sig.x * (1.0 - away * away) + 0.18 * sig.y * sin(uc * 8.0 + drift));
  return clamp((m1 + m2 + m3 + detail) * harmonic * env, 0.0, 1.0);
}

void main() {
  vec2 uv = v;
  vec3 bg = vec3(0.042, 0.039, 0.036);
  vec3 col = bg;

  // Warm atmospheric horizon glow behind the ridge range
  float hGlow = exp(-pow((uv.y - 0.68) / 0.24, 2.0)) * exp(-pow((uv.x - 0.52) / 0.52, 2.0));
  col += vec3(0.22, 0.135, 0.060) * hGlow * (0.45 + 0.30 * uSignal.x);

  float hLine = exp(-pow((uv.y - 0.70) * uRes.y * 0.7, 2.0))
              * smoothstep(0.06, 0.20, uv.x) * (1.0 - smoothstep(0.80, 0.94, uv.x));
  col += vec3(0.55, 0.42, 0.28) * hLine * 0.22;

  const int RIDGES = 12;
  float rate = 0.32;
  float scrollPhase = fract(uTime * rate);
  float scrollBase = floor(uTime * rate);

  for (int i = RIDGES - 1; i >= 0; i--) {
    float fi = float(i);
    float z = (fi + scrollPhase) / float(RIDGES); // 0 = near front, 1 = far horizon
    float persp = pow(z, 0.86);
    float wScale = 1.0 - 0.22 * persp;
    float u = (uv.x - 0.5) / wScale + 0.5 + uPointer.x * 0.035 * (1.0 - z);

    // Smooth lateral envelope eliminates vertical step cuts completely!
    float sideEnv = smoothstep(0.0, 0.14, u) * (1.0 - smoothstep(0.86, 1.0, u));
    if (sideEnv <= 0.001) continue;

    float baseY = 0.10 + 0.59 * persp;
    float elevScale = 0.44 - 0.22 * persp;
    float rowId = scrollBase - fi;
    float hVal = ridgeHeight(u, rowId, uTime, uSignal);
    float yCurve = baseY + hVal * elevScale;

    // Both front emergence AND rear dissolution smoothly reach 0.0 -> ZERO periodic jump!
    float fadeFront = smoothstep(0.0, 0.14, z);
    float fadeBack  = 1.0 - smoothstep(0.68, 0.98, z);
    float alpha = fadeFront * fadeBack * sideEnv;
    if (alpha <= 0.001) continue;

    // Occlusion below ridge silhouette also fades with fadeBack & sideEnv (eliminates rear pop + side steps!)
    float underMask = smoothstep(yCurve + 0.0025, yCurve - 0.0025, uv.y);
    float slopeGrad = clamp((uv.y - baseY) / max(elevScale, 0.01), 0.0, 1.0);
    vec3 slopeTint = mix(bg, vec3(0.11, 0.095, 0.078), slopeGrad * (1.0 - z * 0.5));
    col = mix(col, slopeTint, underMask * 0.94 * alpha);

    float pxDist = abs(uv.y - yCurve) * uRes.y;
    float lineW = 1.05 + 0.70 * (1.0 - z);
    float crest = exp(-pow(pxDist / lineW, 2.0));

    vec3 farCol  = vec3(0.36, 0.33, 0.29);
    vec3 nearCol = vec3(0.86, 0.82, 0.75);
    vec3 peakCol = vec3(0.92, 0.62, 0.28);
    vec3 strokeCol = mix(nearCol, farCol, z);
    strokeCol = mix(strokeCol, peakCol, smoothstep(0.32, 0.76, hVal) * (1.0 - z * 0.42));

    col = mix(col, strokeCol, clamp(crest * alpha * 0.94, 0.0, 1.0));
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

export function createQobuzVisualizer(canvas, { isPaused, isMobile }) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL unavailable for Qobuz visualizer');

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
  let time = 3.0;
  let frame = 0;
  let last = 0;
  let onScreen = false;
  let disposed = false;

  const maxScale = isMobile ? 0.48 : 0.52;

  function resize() {
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    if (!cw || !ch) return;
    const scale = Math.min(window.devicePixelRatio || 1, maxScale);
    width = Math.max(1, Math.round(cw * scale));
    height = Math.max(1, Math.round(ch * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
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
  }

  function draw(now) {
    frame = 0;
    if (disposed) return;
    const elapsed = last ? (now - last) / 1000 : 0;
    last = now;
    const dt = Math.min(elapsed || 1 / 60, 0.05);
    const paused = isPaused();
    paint(dt, paused);
    if (!paused && onScreen && !document.hidden) {
      frame = requestAnimationFrame(draw);
    }
  }

  function syncLoop() {
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
    if (!onScreen || document.hidden) return;
    if (isPaused()) paint(0, true);
    else frame = requestAnimationFrame(draw);
  }

  const ac = new AbortController();
  document.addEventListener('visibilitychange', syncLoop, { signal: ac.signal });
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault(), { signal: ac.signal });
  canvas.addEventListener('webglcontextrestored', syncLoop, { signal: ac.signal });

  const io = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    syncLoop();
  }, { threshold: 0.01 });
  io.observe(canvas);

  const ro = new ResizeObserver(() => {
    resize();
    syncLoop();
  });
  ro.observe(canvas);

  resize();
  paint(0, true);

  return {
    setMode(nextMode) {
      if (!SHADERS[nextMode] || nextMode === mode) return;
      mode = nextMode;
      getProgram(mode);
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
