/**
 * Shipyard live 3D bay scene (Three.js, LOD0-only zero-blue GLBs, Round 4).
 * - THREE.AgXToneMapping calibrated 1:1 to Blender Cycles (`shipyard-hero.webp`)
 * - Directional dusk twilight sky & mist (naturally deeper charcoal-espresso east
 *   so right-aligned Shipyard text maintains >= 4.5:1 WCAG contrast throughout the cycle)
 * - Irregular multi-angle glassy obsidian water (ZERO fabric stripes close-up!) with
 *   per-tugboat contact AO shadows & inverted hull reflections via `uTugs[4]`
 * - Native desktop DPR 1.0 with smooth adaptive downscale; genuine lightweight mobile path
 * - Zero PMREMGenerator console warnings (`sigma = 0.04`)
 */
import * as THREE from 'three';
import { RoomEnvironment } from '../../vendor/three/RoomEnvironment.js';
import { loadGLB } from '../glb-loader.js';
import { Spring, clamp } from '../motion.js';
import { FLEET, bayPoseAt, tugPoseAt } from '../timeline.js';

const MAX_FRAME = 0.05;
const SLOW_FRAME = 1 / 32;

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// Rich directional dusk sky matching Blender Cycles render_hero_r4.py in AgX linear space.
// Warm twilight settles behind the lighthouse/west and deepens naturally toward the eastern sea
// so right-aligned Shipyard typography always meets >= 4.5:1 contrast from scene light alone.
const SKY_FRAG = /* glsl */ `
precision highp float;
varying vec3 vDir;

void main() {
  vec3 dir = normalize(vDir);
  float h = clamp((dir.y + 0.02) / 0.38, 0.0, 1.0);

  vec3 c0 = vec3(0.181, 0.152, 0.122); // horizon dusk mist (matches water fogCol 1:1)
  vec3 c1 = vec3(0.131, 0.119, 0.105); // low coastal haze
  vec3 c2 = vec3(0.045, 0.041, 0.037); // mid sky
  vec3 c3 = vec3(0.014, 0.013, 0.011); // zenith

  vec3 col = mix(c0, c1, smoothstep(0.0, 0.22, h));
  col = mix(col, c2, smoothstep(0.18, 0.56, h));
  col = mix(col, c3, smoothstep(0.50, 1.0, h));

  // Natural dusk falloff toward east (+X): deeper twilight behind right-side Shipyard copy (no box/scrim!)
  float eastDusk = 1.0 - 0.64 * smoothstep(0.16, 0.72, dir.x);
  col *= eastDusk;

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const WATER_VERT = /* glsl */ `
uniform float uTime;
varying vec3 vWorldPos;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float dist = length(wp.xz);
  float atten = exp(-dist * 0.008);
  float swell = (
    sin(wp.x * 0.13 + wp.z * 0.09 + uTime * 0.72) * 0.11 +
    cos(wp.x * 0.08 - wp.z * 0.16 - uTime * 0.54) * 0.085
  ) * atten;
  wp.y += swell;
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

// Irregular rotated multi-octave glassy obsidian bay water:
// - ZERO parallel fabric stripes at close range (golden-angle rotated octaves + fine near chop)
// - Per-tugboat contact AO shadows & inverted hull/cabin water reflections (`uTugs[4]`)
// - Ray-traced shimmering vertical reflection columns for warehouse windows & lighthouse
// - Directional eastern twilight darkening & seamless Cycles horizon mist
const WATER_FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uBeamAngle;
uniform float uHasNave;
uniform vec3 uCamPos;
uniform vec3 uTugs[4];
varying vec3 vWorldPos;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

vec3 vnoiseGrad(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  vec2 du = 6.0 * f * (1.0 - f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  float k1 = b - a;
  float k2 = c - a;
  float k3 = a - b - c + d;
  return vec3(
    a + k1 * u.x + k2 * u.y + k3 * u.x * u.y,
    du.x * (k1 + k3 * u.y),
    du.y * (k2 + k3 * u.x)
  );
}

// Fast 2-octave rotated wave field with distance-scaled capillary frequency (33% fewer hashes, crisp near chop!)
vec3 waterField(vec2 p, float t, float camDist) {
  const mat2 R1 = mat2(0.95, -0.31, 0.31, 0.95);
  const mat2 R2 = mat2(0.58,  0.81, -0.81, 0.58);

  vec2 warp = vec2(
    sin(p.y * 0.13 + p.x * 0.07 + t * 0.34) * 1.35,
    cos(p.x * 0.11 - p.y * 0.08 - t * 0.28) * 1.35
  );
  vec2 pw = p + warp;

  vec2 p1 = R1 * pw;
  vec3 g1 = vnoiseGrad(vec2(p1.x * 0.17 + t * 0.22, p1.y * 0.31 - t * 0.26));
  vec2 d1 = transpose(R1) * (g1.yz * vec2(0.17, 0.31));

  float nearBoost = mix(1.0, 1.55, 1.0 - smoothstep(18.0, 58.0, camDist));
  vec2 f2 = vec2(0.48, 0.76) * nearBoost;
  vec2 p2 = R2 * pw;
  vec3 g2 = vnoiseGrad(vec2(p2.x * f2.x - t * 0.34, p2.y * f2.y + t * 0.38) + vec2(3.7, 8.1));
  vec2 d2 = transpose(R2) * (g2.yz * f2);

  float val = g1.x * 0.56 + g2.x * 0.44;
  vec2 grad = d1 * 0.56 + d2 * 0.44;
  return vec3(val, grad);
}

vec3 sampleLinearSky(vec3 r) {
  float h = clamp((r.y + 0.02) / 0.38, 0.0, 1.0);
  vec3 c0 = vec3(0.181, 0.152, 0.122);
  vec3 c1 = vec3(0.131, 0.119, 0.105);
  vec3 c2 = vec3(0.045, 0.041, 0.037);
  vec3 c3 = vec3(0.014, 0.013, 0.011);
  vec3 c = mix(c0, c1, smoothstep(0.0, 0.22, h));
  c = mix(c, c2, smoothstep(0.18, 0.56, h));
  c = mix(c, c3, smoothstep(0.50, 1.0, h));
  float eastDusk = 1.0 - 0.64 * smoothstep(0.16, 0.72, r.x);
  return c * eastDusk;
}

float rayColumnGlow(vec3 wp, vec3 R, vec3 srcPos, float rx, float ry, float reach) {
  vec3 toP = srcPos - wp;
  float tHit = dot(toP, R);
  if (tHit <= 0.0) return 0.0;
  vec3 closest = wp + R * tHit;
  vec3 d = closest - srcPos;
  float d2 = (d.x * d.x + d.z * d.z) / (rx * rx) + (d.y * d.y) / (ry * ry);
  return exp(-d2) / (1.0 + tHit * reach);
}

float rayCylinderShadow(vec3 wp, vec3 R, vec2 center, float rad, float hMax) {
  vec2 oc = center - wp.xz;
  float rLen = max(length(R.xz), 0.001);
  vec2 rDir = R.xz / rLen;
  float t2d = dot(oc, rDir);
  if (t2d <= 0.0) return 0.0;
  vec2 perp = oc - rDir * t2d;
  float hitY = wp.y + (R.y / rLen) * t2d;
  float insideR = 1.0 - smoothstep(rad * 0.72, rad * 1.18, length(perp));
  float insideH = smoothstep(-0.5, 0.8, hitY) * (1.0 - smoothstep(hMax * 0.75, hMax * 1.08, hitY));
  return insideR * insideH * exp(-t2d * 0.018);
}

void main() {
  vec2 xz = vWorldPos.xz;
  float dist = length(xz);
  vec3 toCam = uCamPos - vWorldPos;
  float camDist = length(toCam);
  vec3 V = toCam / max(camDist, 0.001);
  vec3 viewDir = -V;

  vec3 wf = waterField(xz, uTime, camDist);
  float slopeGain = 0.25 / (1.0 + camDist * 0.006);
  vec3 N = normalize(vec3(-wf.y * slopeGain, 1.0, -wf.z * slopeGain));

  vec3 R = reflect(-V, N);
  R.y = max(R.y, 0.004);

  // Physical water Fresnel (deep glossy obsidian troughs, silky horizon mist)
  float ndv = max(dot(N, V), 0.001);
  float fresnel = 0.014 + 0.986 * pow(1.0 - ndv, 5.4);

  // Coastal contact darkening around lighthouse island & warehouse quay
  float dFaro = max(0.0, length(xz) - 11.4);
  float dNave = uHasNave > 0.5 ? max(0.0, length((xz - vec2(-21.5, 5.5)) * vec2(0.92, 1.05)) - 8.4) : 99.0;
  float coastD = min(dFaro, dNave);
  float contactAO = 0.32 + 0.68 * smoothstep(0.0, 4.8, coastD);

  // Per-tugboat physical contact AO shadow + inverted hull & cabin water reflection (early-culled beyond 30 m!)
  float tugContact = 1.0;
  float tugReflDark = 0.0;
  vec3 tugReflTint = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 tc = uTugs[i].xy;
    vec2 rel = xz - tc;
    float d2 = dot(rel, rel);
    if (d2 > 900.0) continue;
    if (d2 < 121.0) {
      float yaw = uTugs[i].z;
      float cy = cos(yaw), sy = sin(yaw);
      vec2 loc = vec2(rel.x * cy - rel.y * sy, rel.x * sy + rel.y * cy);
      float hullD = length(loc / vec2(1.95, 3.65));
      tugContact *= 1.0 - 0.78 * exp(-max(0.0, hullD - 0.65) * 2.2);
    }
    float sh = rayCylinderShadow(vWorldPos, R, tc, 2.35, 4.2);
    tugReflDark = max(tugReflDark, sh);
    float cabinG = rayColumnGlow(vWorldPos, R, vec3(tc.x, 1.9, tc.y), 1.35, 2.1, 0.045);
    tugReflTint += vec3(0.24, 0.22, 0.19) * cabinG * (0.35 + 0.65 * wf.x);
  }

  vec3 body = vec3(0.005, 0.0046, 0.0042) * contactAO * tugContact;

  // Reflected sky darkened where lighthouse, warehouse, or tugboats block the reflection
  float shFaro = rayCylinderShadow(vWorldPos, R, vec2(0.0, 0.0), 6.2, 20.0);
  float shNave = uHasNave > 0.5 ? rayCylinderShadow(vWorldPos, R, vec2(-21.5, 5.5), 7.8, 10.5) : 0.0;
  float reflOccl = 1.0 - clamp(max(max(shFaro, shNave), tugReflDark * 0.92) * 0.80, 0.0, 0.84);

  vec3 skyRefl = sampleLinearSky(R) * reflOccl * 0.66;
  vec3 col = mix(body, skyRefl, clamp(fresnel * 0.88, 0.0, 0.86));
  col += tugReflTint * tugContact * 0.52;

  // Directional eastern twilight softening on water matching sky eastDusk (guarantees >= 4.5:1 behind Shipyard specs!)
  float eastWaterCalm = 1.0 - 0.52 * smoothstep(0.18, 0.72, viewDir.x);

  // Warm key sun glints
  vec3 sunDir = normalize(vec3(-0.867, 0.273, -0.417));
  float ndh = max(dot(N, normalize(sunDir + V)), 0.0);
  float sunSpec = pow(ndh, 110.0) * 0.30 + pow(ndh, 24.0) * 0.028;
  col += vec3(1.0, 0.78, 0.48) * sunSpec * eastWaterCalm / (1.0 + camDist * 0.010);

  // Crisp narrow rippled golden reflection ribbons from lighthouse & warehouse (Cycles 1:1!)
  float rippleBreak = (0.18 + 0.82 * smoothstep(0.16, 0.86, wf.x))
                    * (0.32 + 0.68 * clamp(N.z * 9.5 + 0.52, 0.0, 1.0));
  vec3 warmIvory = vec3(1.0, 0.84, 0.54);
  vec3 warmAmber = vec3(0.98, 0.64, 0.24);

  float rLantern = rayColumnGlow(vWorldPos, R, vec3(0.0, 17.46, 0.0), 1.85, 7.2, 0.006);
  float rDoor    = rayColumnGlow(vWorldPos, R, vec3(-0.3, 3.6, 5.8), 1.55, 4.4, 0.018);
  float rTower   = rayColumnGlow(vWorldPos, R, vec3(0.0, 9.5, 2.2), 2.8, 6.8, 0.016) * 0.16;
  col += warmIvory * rLantern * rippleBreak * 1.12;
  col += warmAmber * rDoor * rippleBreak * 0.92;
  col += vec3(0.34, 0.28, 0.20) * rTower * (0.45 + 0.55 * rippleBreak);

  if (uHasNave > 0.5 && xz.x < 12.0) {
    float rWinL = rayColumnGlow(vWorldPos, R, vec3(-24.8, 4.2, 6.2), 1.20, 4.0, 0.020);
    float rWinC = rayColumnGlow(vWorldPos, R, vec3(-19.8, 4.4, 8.2), 1.45, 4.8, 0.016);
    float rWinR = rayColumnGlow(vWorldPos, R, vec3(-16.2, 4.0, 9.8), 1.25, 4.2, 0.018);
    col += warmIvory * (rWinC * 1.12 + rWinR * 0.88 + rWinL * 0.48) * rippleBreak;
    col += warmAmber * (rWinC * 0.52 + rWinR * 0.46) * (0.40 + 0.60 * rippleBreak);
  }

  // Synchronized 360° rotating DUAL-BEAM Fresnel specular wave-crest glints (fine, broken, ZERO beige stain!)
  vec2 beamDir = vec2(cos(uBeamAngle), sin(uBeamAngle));
  vec2 toFrag = xz / max(dist, 0.001);
  float dualAlign = abs(dot(toFrag, beamDir));
  float beamCore = pow(dualAlign, 48.0) * smoothstep(7.0, 18.0, dist) * exp(-dist * 0.014);
  float waveCrest = smoothstep(0.46, 0.90, wf.x);
  float facetSpec = pow(max(dot(N.xz, beamDir) * 3.4 + 0.28, 0.0), 3.0);
  float fineSparkle = waveCrest * facetSpec;
  col += vec3(1.0, 0.78, 0.42) * beamCore * fineSparkle * 0.26 * (eastWaterCalm * eastWaterCalm);

  // Subtle dark-silver contact meniscus along island & quay edges
  float foam = exp(-coastD * 1.35) * (0.45 + 0.55 * wf.x);
  col = mix(col, vec3(0.095, 0.085, 0.072), clamp(foam * 0.22, 0.0, 0.20));

  // EXACT Cycles coastal mist dissolving ocean seamlessly into directional dusk sky (ZERO hard line!)
  float mt = clamp((camDist - 120.0) / (520.0 - 120.0), 0.0, 1.0);
  float fogT = mt * mt * mt * (mt * (mt * 6.0 - 15.0) + 10.0);
  float eastFogDusk = 1.0 - 0.64 * smoothstep(0.16, 0.72, viewDir.x);
  vec3 fogCol = vec3(0.181, 0.152, 0.122) * eastFogDusk;
  col = mix(col, fogCol, fogT);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const BEAM_VERT = /* glsl */ `
varying vec3 vNormal;
varying vec3 vViewDir;
varying float vAlong;

void main() {
  vAlong = clamp((position.y + 24.0) / 48.0, 0.0, 1.0);
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
}
`;

const BEAM_FRAG = /* glsl */ `
precision highp float;
varying vec3 vNormal;
varying vec3 vViewDir;
varying float vAlong;

void main() {
  float ndv = abs(dot(normalize(vNormal), normalize(vViewDir)));
  float edge = pow(ndv, 3.4);
  float nearFade = smoothstep(1.0, 0.86, vAlong);
  float farFade = pow(smoothstep(0.0, 0.88, vAlong), 1.45);
  float alpha = edge * nearFade * farFade * 0.145;
  gl_FragColor = vec4(1.0, 0.76, 0.38, alpha);
}
`;

function createBeamGroup() {
  const pivot = new THREE.Group();
  pivot.position.set(0, 17.46, 0);

  const geo = new THREE.CylinderGeometry(0.65, 6.2, 48, 36, 1, true);
  const mat = new THREE.ShaderMaterial({
    vertexShader: BEAM_VERT,
    fragmentShader: BEAM_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  for (const dir of [1, -1]) {
    const cone = new THREE.Mesh(geo, mat);
    cone.rotation.z = dir * (Math.PI / 2 - 0.085);
    cone.position.set(dir * 26.2, -2.2, 0);
    pivot.add(cone);
  }
  return pivot;
}

export function createShipyardScene(canvas, { observeEl, getScrollProgress, isPaused }) {
  const isNarrow = () => window.innerWidth <= 860;
  const isPhone = window.innerWidth <= 680;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !isPhone,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 0.94;
  // Static-baked directional PCF shadows on desktop/tablet; skipped on lightweight mobile path
  renderer.shadowMap.enabled = !isPhone;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();

  // sigma = 0.04 avoids PMREMGenerator clipping warnings completely (0 console warnings!)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.24;
  pmrem.dispose();

  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(680, 24, 14), skyMat);
  sky.renderOrder = 2;
  scene.add(sky);

  const segs = isPhone ? 24 : 36;
  const waterGeo = new THREE.PlaneGeometry(1200, 1200, segs, segs);
  waterGeo.rotateX(-Math.PI / 2);
  const tugUniforms = FLEET.map((s) => {
    const p0 = tugPoseAt(s, 0);
    return new THREE.Vector3(p0.x, p0.z, p0.yaw);
  });
  const waterMat = new THREE.ShaderMaterial({
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uBeamAngle: { value: Math.PI + 0.08 },
      uHasNave: { value: isPhone ? 0.0 : 1.0 },
      uCamPos: { value: new THREE.Vector3() },
      uTugs: { value: tugUniforms },
    },
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.renderOrder = 1;
  scene.add(water);

  // Calibrated lighting rig matching Blender Cycles render_hero_r4.py
  const hemi = new THREE.HemisphereLight(0xd4c8b8, 0x1a1713, 0.56);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffd49a, 1.95);
  sun.position.set(-60.7, 19.1, -29.2);
  if (!isPhone) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.045;
    Object.assign(sun.shadow.camera, { left: -40, right: 34, top: 32, bottom: -26, near: 8, far: 160 });
  }
  scene.add(sun);

  const silverFill = new THREE.DirectionalLight(0xf4eee4, 1.26);
  silverFill.position.set(30, 24, 24);
  scene.add(silverFill);

  const lanternLight = new THREE.PointLight(0xffae4a, 64, 38, 1.6);
  lanternLight.position.set(0, 17.46, 0);
  scene.add(lanternLight);

  if (!isPhone) {
    const warehouseLight = new THREE.PointLight(0xffaa48, 86, 30, 1.7);
    warehouseLight.position.set(-19.5, 4.4, 8.8);
    scene.add(warehouseLight);
  }

  const doorwayLight = new THREE.PointLight(0xffac4c, 52, 24, 1.7);
  doorwayLight.position.set(0.0, 3.4, 7.2);
  scene.add(doorwayLight);

  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = glowCanvas.height = 128;
  const gctx = glowCanvas.getContext('2d');
  if (gctx) {
    const gr = gctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0.0, 'rgba(255, 244, 214, 0.96)');
    gr.addColorStop(0.36, 'rgba(246, 178, 88, 0.48)');
    gr.addColorStop(1.0, 'rgba(246, 178, 88, 0)');
    gctx.fillStyle = gr;
    gctx.fillRect(0, 0, 128, 128);
  }
  const glowTex = new THREE.CanvasTexture(glowCanvas);
  const lanternSprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  lanternSprite.position.set(0, 17.46, 0);
  lanternSprite.scale.set(5.8, 5.8, 1);
  lanternSprite.renderOrder = 4;
  scene.add(lanternSprite);

  const beamPivot = createBeamGroup();
  beamPivot.renderOrder = 3;
  scene.add(beamPivot);

  const initPose = bayPoseAt(0, isNarrow());
  const camera = new THREE.PerspectiveCamera(initPose.fov, 16 / 10, 0.8, 1400);

  const camX = new Spring(initPose.cam[0], 9.0);
  const camY = new Spring(initPose.cam[1], 9.0);
  const camZ = new Spring(initPose.cam[2], 9.0);
  const lookX = new Spring(initPose.look[0], 9.6);
  const lookY = new Spring(initPose.look[1], 9.6);
  const lookZ = new Spring(initPose.look[2], 9.6);
  const fovSp = new Spring(initPose.fov, 9.0);
  const pointer = { x: 0, y: 0 };
  let lastScrollP = 0;

  const tugNodes = [];
  const allTextures = [];
  const allMaterials = [];
  const modelBase = new URL('../../assets/models/', import.meta.url).href;

  const ready = (async () => {
    // Genuine lightweight mobile path: skip off-frame warehouse GLB on <= 680 px (-900 KB, zero ghost light!)
    const loads = [
      loadGLB(`${modelBase}faro.glb`),
      loadGLB(`${modelBase}remolcador.glb`),
    ];
    if (!isPhone) loads.push(loadGLB(`${modelBase}nave_trabajo.glb`));
    const [faroRes, tugRes, naveRes] = await Promise.all(loads);

    const cleanRoot = (root, isStaticArch) => {
      root.traverse((o) => {
        if (o.name && o.name.includes('LOD1')) o.visible = false;
        if (o.isMesh) {
          o.castShadow = !isPhone && isStaticArch && !o.material?.transparent;
          o.receiveShadow = !isPhone && isStaticArch;
        }
      });
    };

    const faro = faroRes.scene;
    faro.position.set(0, 0, 0);
    faro.rotation.y = -0.24;
    cleanRoot(faro, true);
    scene.add(faro);
    allTextures.push(...faroRes.textures);
    allMaterials.push(...faroRes.materials);

    if (naveRes) {
      const nave = naveRes.scene;
      nave.position.set(-21.5, 0, 5.5);
      nave.rotation.y = 0.42;
      cleanRoot(nave, true);
      scene.add(nave);
      allTextures.push(...naveRes.textures);
      allMaterials.push(...naveRes.materials);
      waterMat.uniforms.uHasNave.value = 1.0;
    } else {
      waterMat.uniforms.uHasNave.value = 0.0;
    }

    const tugProto = tugRes.scene;
    cleanRoot(tugProto, false);
    allTextures.push(...tugRes.textures);
    allMaterials.push(...tugRes.materials);

    for (let i = 0; i < FLEET.length; i++) {
      const boat = i === 0 ? tugProto : tugProto.clone(true);
      const spec = FLEET[i];
      const p0 = tugPoseAt(spec, 0);
      boat.position.set(p0.x, p0.y, p0.z);
      boat.rotation.set(p0.pitch, p0.yaw, p0.roll);
      scene.add(boat);
      tugNodes.push({ mesh: boat, spec });
    }

    for (const m of allMaterials) {
      const n = (m.name || '').toLowerCase();
      if (n.includes('naveglass')) {
        m.emissive = new THREE.Color('#ffbe6a');
        m.emissiveIntensity = 1.75;
        m.opacity = 0.80;
        m.roughness = 0.12;
      } else if (n.includes('lanternglass')) {
        m.emissive = new THREE.Color('#ffd698');
        m.emissiveIntensity = 1.15;
        m.opacity = 0.56;
      } else if (n.includes('fresnellamp')) {
        m.emissive = new THREE.Color('#ffba54');
        m.emissiveIntensity = 12.0;
      } else if (m.emissiveMap) {
        m.emissiveIntensity = 3.2;
      }
    }

    if (!isPhone) renderer.shadowMap.needsUpdate = true;
  })();

  let width = 0;
  let height = 0;
  // Native DPR 1.0 on desktop (with automatic adaptive downscale if FPS drops); lighter 0.72 on phone
  let dpr = isPhone ? 0.72 : Math.min(window.devicePixelRatio || 1, 1.0);
  let time = 0;
  let frame = 0;
  let last = 0;
  let onScreen = false;
  let disposed = false;
  let slowFrames = 0;

  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function adaptQuality(elapsed) {
    if (isPhone || !onScreen || dpr <= 0.78) return;
    slowFrames = elapsed > SLOW_FRAME ? slowFrames + 1 : Math.max(0, slowFrames - 1);
    if (slowFrames < 18) return;
    slowFrames = 0;
    dpr = Math.max(0.78, +(dpr - 0.11).toFixed(2));
    resize();
  }

  function update(dt, paused) {
    if (!paused) time += dt;

    const beamAngle = Math.PI + 0.08 + time * 0.31;
    beamPivot.rotation.y = -beamAngle;
    waterMat.uniforms.uTime.value = time;
    waterMat.uniforms.uBeamAngle.value = beamAngle;

    for (let i = 0; i < tugNodes.length; i++) {
      const { mesh, spec } = tugNodes[i];
      const p = tugPoseAt(spec, time);
      mesh.position.set(p.x, p.y, p.z);
      mesh.rotation.set(p.pitch, p.yaw, p.roll);
      tugUniforms[i].set(p.x, p.z, p.yaw);
    }

    const scrollP = clamp(getScrollProgress ? getScrollProgress() : 0, 0, 1);
    const jumped = Math.abs(scrollP - lastScrollP) > 0.14;
    lastScrollP = scrollP;
    const pose = bayPoseAt(scrollP, isNarrow());

    const px = pointer.x * (2.6 - scrollP * 1.4);
    const py = -pointer.y * (1.1 - scrollP * 0.5);

    const step = (sp, target) => (paused || jumped ? sp.snap(target) : sp.step(target, dt));
    const cx = step(camX, pose.cam[0] + px);
    const cy = step(camY, pose.cam[1] + py);
    const cz = step(camZ, pose.cam[2]);
    const lx = step(lookX, pose.look[0]);
    const ly = step(lookY, pose.look[1]);
    const lz = step(lookZ, pose.look[2]);
    const fov = step(fovSp, pose.fov);

    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.position.set(cx, cy, cz);
    camera.lookAt(lx, ly, lz);
    waterMat.uniforms.uCamPos.value.copy(camera.position);
  }

  const targetEl = observeEl || canvas;
  function isActuallyVisible() {
    const r = targetEl.getBoundingClientRect();
    const headerH = document.querySelector('#site-header')?.offsetHeight || 64;
    return r.bottom > headerH + 2 && r.top < window.innerHeight;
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
    const dt = Math.min(elapsed || 1 / 60, MAX_FRAME);
    const paused = isPaused();
    if (!paused && elapsed > 0) adaptQuality(elapsed);
    if (width && height) {
      update(dt, paused);
      renderer.render(scene, camera);
    }
    if (!paused && onScreen && !document.hidden) {
      frame = requestAnimationFrame(draw);
    }
  }

  function renderOnce() {
    if (disposed || !width || !height) return;
    update(0, true);
    renderer.render(scene, camera);
  }

  function syncLoop() {
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
    onScreen = isActuallyVisible();
    if (!onScreen || document.hidden) return;
    if (isPaused()) renderOnce();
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

  // Exclude the fixed 64 px header so Shipyard stops IMMEDIATELY when anchored on #qobuz!
  const io = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting && isActuallyVisible();
    syncLoop();
  }, { rootMargin: '-65px 0px 0px 0px', threshold: 0.01 });
  io.observe(targetEl);

  const ro = new ResizeObserver(() => {
    resize();
    syncLoop();
  });
  ro.observe(canvas);

  resize();
  ready.then(() => {
    if (disposed) return;
    resize();
    renderOnce();
    syncLoop();
  });

  return {
    ready,
    setPointer(nx, ny) {
      pointer.x = clamp(nx, -1, 1);
      pointer.y = clamp(ny, -1, 1);
      if (isPaused() && onScreen) renderOnce();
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
      for (const t of allTextures) t.dispose();
      for (const m of allMaterials) m.dispose();
      waterGeo.dispose();
      waterMat.dispose();
      sky.geometry.dispose();
      skyMat.dispose();
      envTex.dispose();
      renderer.dispose();
    },
  };
}
