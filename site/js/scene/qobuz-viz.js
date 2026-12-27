/**
 * Qobuz Player live visualizer exhibit.
 * Derived directly from the player's real shaders (mercury, velour fluted glass,
 * and topographic acoustic contours), re-voiced in warm obsidian, brushed silver,
 * graphite, and scarce burnished amber — zero blue, zero covers, zero audio output.
 */
import { Spring, clamp } from '../motion.js';

const VERT = `attribute vec2 p;
varying vec2 v;
void main() {
  v = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

// Mode 0: Mercury — liquid dark titanium-chrome surface with analytical studio softboxes & warm amber rim
const MERCURY_FRAG = `precision highp float;
varying vec2 v;
uniform vec2 uRes;
uniform float uTime;
uniform float uAngle;
uniform vec4 uSignal; // x: bass swell, y: mid energy, z: treble shimmer, w: beat pulse

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

float mercuryField(vec2 q, float t, vec4 sig) {
  float r = length(q);
  vec2 p = q * 1.15;
  vec2 warp = vec2(
    sin(p.y * 0.95 + t * 0.24) + 0.46 * cos(p.x * 0.82 - t * 0.18),
    cos(p.x * 0.90 - t * 0.21) + 0.46 * sin(p.y * 0.78 + t * 0.16)
  );
  p += warp * (0.40 + 0.10 * sig.x);

  vec2 warp2 = vec2(
    sin(p.y * 1.62 - t * 0.19 + p.x * 0.54),
    cos(p.x * 1.54 + t * 0.17 - p.y * 0.48)
  );
  p += warp2 * (0.16 + 0.05 * sig.y);

  float l1 = cos(p.x * 1.24 + t * 0.20) * cos(p.y * 1.12 - t * 0.16);
  float l2 = sin(p.x * 0.88 - p.y * 1.38 + t * 0.14) * 0.62;
  float l3 = cos((p.x + p.y) * 1.72 - t * 0.24 + l1 * 0.65) * 0.34;

  // Standing acoustic ripple radiating gently from center on synthetic bass pulse
  float ring = cos(r * 4.2 - t * 0.85) * exp(-r * 0.72) * (0.14 + 0.18 * sig.w);
  float centerDome = exp(-r * r * 0.85) * (0.36 + 0.16 * sig.x);
  return 0.48 * l1 + 0.34 * l2 + 0.22 * l3 + ring + centerDome;
}

vec3 studioDome(vec3 R, float ang, float shimmer) {
  float ca = cos(ang), sa = sin(ang);
  vec2 r = vec2(ca * R.x - sa * R.y, sa * R.x + ca * R.y);

  // Dark contrast horizon band — gives liquid chrome photographic studio depth
  float horizon = smoothstep(0.02, 0.24, abs(r.y + 0.08 * sin(r.x * 2.4)));

  // Primary silver-ivory overhead softbox
  float dy1 = (r.y - 0.40) / 0.17;
  float sb1 = exp(-(dy1 * dy1)) * smoothstep(-0.90, -0.10, r.x) * (1.0 - smoothstep(0.32, 0.92, r.x));
  float dy1c = (r.y - 0.42) / 0.055;
  float sb1Core = exp(-(dy1c * dy1c)) * smoothstep(-0.72, -0.10, r.x) * (1.0 - smoothstep(0.24, 0.78, r.x));

  // Secondary warm amber rim strip (lower right)
  float dy2 = (r.y + 0.44) / 0.18;
  float sb2 = exp(-(dy2 * dy2)) * smoothstep(-0.40, 0.22, r.x) * (1.0 - smoothstep(0.66, 1.0, r.x));

  vec3 baseEnv = mix(vec3(0.045, 0.042, 0.038), vec3(0.16, 0.15, 0.135), smoothstep(-0.65, 0.65, r.y));
  baseEnv *= (0.34 + 0.66 * horizon);

  vec3 silver = vec3(0.86, 0.84, 0.80);
  vec3 ivory  = vec3(0.98, 0.95, 0.90);
  vec3 amber  = vec3(0.92, 0.60, 0.26);

  return baseEnv
    + silver * sb1 * (0.76 + 0.16 * shimmer)
    + ivory  * sb1Core * (1.05 + 0.20 * shimmer)
    + amber  * sb2 * (0.64 + 0.22 * shimmer);
}

void main() {
  vec2 aspect = vec2(uRes.x / max(uRes.y, 1.0), 1.0);
  vec2 q = (v - 0.5) * 2.0 * aspect;
  float r = length(q);

  float eps = 0.014;
  float hC = mercuryField(q, uTime, uSignal);
  float hX = mercuryField(q + vec2(eps, 0.0), uTime, uSignal);
  float hY = mercuryField(q + vec2(0.0, eps), uTime, uSignal);
  vec2 grad = vec2(hX - hC, hY - hC) / eps;

  float slope = 0.72 + 0.18 * uSignal.x;
  vec3 N = normalize(vec3(-grad * slope, 1.0));
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 R = reflect(-V, N);

  float ndv = max(N.z, 0.001);
  float schlick = 0.24 + 0.76 * pow(1.0 - ndv, 3.0);
  float cavity = 0.42 + 0.58 * smoothstep(-0.65, 0.55, hC);

  vec3 dome = studioDome(R, uAngle, uSignal.z);
  vec3 metalBase = vec3(0.045, 0.042, 0.039) * cavity;

  vec3 L1 = normalize(vec3(cos(uAngle) * 0.74, sin(uAngle) * 0.74, 0.66));
  vec3 H1 = normalize(L1 + V);
  float gleam = pow(max(dot(N, H1), 0.0), 58.0) * (0.48 + 0.34 * uSignal.z);

  vec3 col = mix(metalBase, dome, clamp(schlick * 1.04, 0.0, 1.0));
  col += vec3(0.98, 0.82, 0.58) * gleam;

  // Soft studio vignette
  float vig = 1.0 - 0.38 * smoothstep(0.65, 1.85, r);
  col = aces(col * vig * 1.08);
  col += (hash(gl_FragCoord.xy + fract(uTime) * 41.0) - 0.5) / 180.0;
  gl_FragColor = vec4(max(col, vec3(0.035, 0.033, 0.030)), 1.0);
}`;

// Mode 1: Velour — architectural fluted glass with cylindrical lens refraction & warm gallery curtains
const VELOUR_FRAG = `precision highp float;
varying vec2 v;
uniform vec2 uRes;
uniform float uTime;
uniform float uAngle;
uniform vec4 uSignal;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

vec2 lightCurtain(vec2 q, float t, float swell) {
  float w1 = sin(q.x * 1.45 + q.y * 0.68 - t * 0.28) * cos(q.y * 0.92 + t * 0.19);
  float w2 = sin(q.x * 2.38 - q.y * 1.15 + t * 0.22 + w1 * 0.75);
  float w3 = cos(q.x * 0.96 + q.y * 1.62 - t * 0.15 + w2 * 0.52);
  float glow = 0.5 + 0.28 * w1 + 0.17 * w2 + 0.10 * w3;
  float drift = (w1 * 0.55 + w2 * 0.35) * (0.16 + 0.06 * swell);
  return vec2(clamp(glow, 0.0, 1.0), drift);
}

void main() {
  vec2 aspect = vec2(uRes.x / max(uRes.y, 1.0), 1.0);
  vec2 q = (v - 0.5) * 2.0 * aspect;

  // Analytical anti-aliased architectural cylindrical ribs
  float freq = 14.5;
  float phaseX = q.x * freq + 0.18 * sin(uTime * 0.14) + uAngle * 0.35;
  float tau = 6.2831853;
  float c1 = cos(phaseX * tau);
  float s1 = sin(phaseX * tau);
  float c2 = cos(phaseX * tau * 2.0);
  float s2 = sin(phaseX * tau * 2.0);

  float nx = -0.66 * s1 - 0.22 * s2;
  float ny = 0.12 * cos(q.y * 2.3 - uTime * 0.18);
  vec3 N = normalize(vec3(nx * (0.78 + 0.14 * uSignal.x), ny * 0.45, 1.0));

  vec2 curtain = lightCurtain(q + vec2(N.x * 0.16, N.y * 0.10), uTime, uSignal.x);
  float ribHeight = 0.5 + 0.41 * c1 + 0.09 * c2;

  // Warm stone-graphite base illuminated by travelling burnished amber & ivory gallery curtains
  float bandA = exp(-pow(q.x * 0.65 - 0.35 * sin(uTime * 0.21) + curtain.y, 2.0) * 1.8);
  float bandB = exp(-pow(q.x * 0.58 + 0.45 * cos(uTime * 0.17) - curtain.y, 2.0) * 2.2);

  vec3 obsidian = vec3(0.032, 0.030, 0.027);
  vec3 silver   = vec3(0.30, 0.28, 0.25);
  vec3 amber    = vec3(0.86, 0.50, 0.18);
  vec3 ivory    = vec3(0.95, 0.90, 0.82);

  vec3 transmitted = mix(obsidian, silver, curtain.x * 0.58 + bandB * 0.26);
  transmitted = mix(transmitted, amber, bandA * (0.44 + 0.30 * uSignal.y));

  vec3 L1 = normalize(vec3(cos(uAngle) * 0.82, sin(uAngle) * 0.35, 0.56));
  vec3 L2 = normalize(vec3(-cos(uAngle) * 0.75, -0.28, 0.55));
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

  float vig = 1.0 - 0.42 * smoothstep(0.45, 1.65, length(q));
  col = aces(col * vig * 0.96);
  col += (hash(gl_FragCoord.xy + fract(uTime) * 37.0) - 0.5) / 180.0;
  gl_FragColor = vec4(max(col, vec3(0.035, 0.033, 0.030)), 1.0);
}`;

// Mode 2: Topography — 3D perspective acoustic ridge landscape with real occlusion
const TOPO_FRAG = `precision highp float;
varying vec2 v;
uniform vec2 uRes;
uniform float uTime;
uniform float uAngle;
uniform vec4 uSignal;

float ridgeHeight(float u, float rowId, float t, vec4 sig) {
  float env = pow(max(0.0, sin(3.14159265 * clamp(u, 0.0, 1.0))), 0.78);
  float away = abs(u - 0.5) * 2.0;
  float drift = t * 0.42 - rowId * 0.48;
  float m1 = 0.44 * exp(-pow((u - 0.50 + 0.09 * sin(drift * 0.75)) / 0.15, 2.0));
  float m2 = 0.30 * exp(-pow((u - 0.30 - 0.06 * cos(drift * 0.92)) / 0.12, 2.0));
  float m3 = 0.28 * exp(-pow((u - 0.70 + 0.06 * sin(drift * 1.08)) / 0.12, 2.0));
  float detail = 0.11 * sin(u * 21.0 + drift * 1.6) * cos(u * 13.0 - drift * 1.1);
  float harmonic = (0.72 + 0.34 * sig.x * (1.0 - away * away) + 0.22 * sig.y * sin(u * 9.0 + drift));
  return clamp((m1 + m2 + m3 + detail) * harmonic * env, 0.0, 1.0);
}

void main() {
  vec2 uv = v;
  vec3 col = vec3(0.044, 0.041, 0.038);

  // Subtle warm amber horizon glow behind the ridge range
  float hGlow = exp(-pow((uv.y - 0.64) / 0.22, 2.0)) * exp(-pow((uv.x - 0.5) / 0.48, 2.0));
  col += vec3(0.24, 0.145, 0.065) * hGlow * (0.45 + 0.35 * uSignal.x);

  // Subtle horizon hairline
  float hLine = exp(-pow((uv.y - 0.67) * uRes.y * 0.7, 2.0)) * smoothstep(0.06, 0.18, uv.x) * (1.0 - smoothstep(0.82, 0.94, uv.x));
  col += vec3(0.55, 0.42, 0.28) * hLine * 0.24;

  // Painter's algorithm back-to-front across 15 acoustic ridges
  const int RIDGES = 15;
  float scrollPhase = fract(uTime * 0.38);
  float scrollBase = floor(uTime * 0.38);

  for (int i = RIDGES - 1; i >= 0; i--) {
    float fi = float(i);
    float z = (fi + scrollPhase) / float(RIDGES); // 0 = near, 1 = far horizon
    float persp = pow(z, 0.85);
    float wScale = 1.0 - 0.24 * persp;
    float u = (uv.x - 0.5) / wScale + 0.5 + 0.025 * sin(uAngle) * (1.0 - z);

    if (u < 0.0 || u > 1.0) continue;

    float baseY = 0.08 + 0.58 * persp;
    float elevScale = 0.46 - 0.22 * persp;
    float rowId = scrollBase - fi;
    float hVal = ridgeHeight(u, rowId, uTime, uSignal);
    float yCurve = baseY + hVal * elevScale;

    float fadeFront = smoothstep(0.0, 0.10, z);
    float fadeBack  = 1.0 - smoothstep(0.76, 1.0, z);
    float alpha = fadeFront * fadeBack;

    // Real occlusion below the ridge silhouette
    float underMask = smoothstep(yCurve + 0.0025, yCurve - 0.0025, uv.y);
    vec3 slopeTint = mix(vec3(0.044, 0.041, 0.038), vec3(0.11, 0.095, 0.078), clamp((uv.y - baseY) / max(elevScale, 0.01), 0.0, 1.0) * (1.0 - z * 0.5));
    col = mix(col, slopeTint, underMask * (0.94 * fadeFront));

    // Crisp cartographic contour crest line (bone-silver near, burnished amber on peaks, stone far)
    float pxDist = abs(uv.y - yCurve) * uRes.y;
    float lineW = 1.05 + 0.75 * (1.0 - z);
    float crest = exp(-pow(pxDist / lineW, 2.0));
    float sideFade = smoothstep(0.0, 0.08, u) * (1.0 - smoothstep(0.92, 1.0, u));

    vec3 farCol  = vec3(0.36, 0.33, 0.29);
    vec3 nearCol = vec3(0.84, 0.80, 0.73);
    vec3 peakCol = vec3(0.92, 0.62, 0.28);
    vec3 strokeCol = mix(nearCol, farCol, z);
    strokeCol = mix(strokeCol, peakCol, smoothstep(0.34, 0.78, hVal) * (1.0 - z * 0.45));

    col = mix(col, strokeCol, clamp(crest * sideFade * alpha * 0.92, 0.0, 1.0));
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
    uAngle: gl.getUniformLocation(prog, 'uAngle'),
    uSignal: gl.getUniformLocation(prog, 'uSignal'),
  };
}

/** Silent synthetic multi-band harmonic signal — smooth, musical, zero audio output. */
function syntheticSignal(t) {
  const bass = 0.5 + 0.34 * Math.sin(t * 0.72) + 0.16 * Math.sin(t * 1.44 + 0.9);
  const mid = 0.5 + 0.28 * Math.sin(t * 1.18 + 1.4) + 0.22 * Math.cos(t * 0.53);
  const treble = 0.45 + 0.32 * Math.sin(t * 1.95 + 2.1) + 0.20 * Math.cos(t * 2.84);
  const beatPhase = (t * 0.48) % 1;
  const pulse = Math.exp(-beatPhase * 5.2) * (0.65 + 0.35 * Math.sin(t * 0.31));
  return [clamp(bass), clamp(mid), clamp(treble), clamp(pulse)];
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

  const angleSpring = new Spring(0.65, 3.8);
  let targetAngle = 0.65;
  let width = 0;
  let height = 0;
  let time = 3.2;
  let frame = 0;
  let last = 0;
  let onScreen = false;
  let disposed = false;

  const maxScale = isMobile ? 0.85 : 1.15;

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
    const ang = paused ? angleSpring.snap(targetAngle) : angleSpring.step(targetAngle, dt);
    const sig = syntheticSignal(time);
    const p = getProgram(mode);
    gl.useProgram(p.prog);
    gl.uniform2f(p.uRes, width, height);
    gl.uniform1f(p.uTime, time);
    gl.uniform1f(p.uAngle, ang + time * 0.08);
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
    setPointer(nx) {
      targetAngle = 0.65 + clamp(nx, -1, 1) * 0.55;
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
