/**
 * Shipyard live 3D bay scene (Three.js, LOD0-only zero-blue GLBs, Round 3).
 * Calibrated 1:1 to Blender Cycles (`shipyard-hero.webp`) in linear AgX space:
 * - THREE.AgXToneMapping across sky, water, mist, and PBR meshes (seamless handoff!)
 * - Soft coastal mist dissolving ocean into sky (ZERO hard horizon line)
 * - Glassy dark obsidian ocean with ray-traced shimmering vertical reflection
 *   columns of the warm warehouse windows, lighthouse doorway, and Fresnel lantern
 * - Continuous 360° rotating dual Fresnel beam sweeping both mist and water
 * - Antialiasing + baked directional PCF shadows + warm quay point lights
 * - Collision-free fleet choreography with visible wave swell & boat heave/roll
 */
import * as THREE from 'three';
import { RoomEnvironment } from '../../vendor/three/RoomEnvironment.js';
import { loadGLB } from '../glb-loader.js';
import { Spring, clamp } from '../motion.js';
import { FLEET, bayPoseAt, tugPoseAt } from '../timeline.js';

const MAX_FRAME = 0.05;

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// Exact linear match to Blender Cycles StudioBayWorld B-spline sky (AgX - Medium High Contrast calibrated)
const SKY_FRAG = /* glsl */ `
precision highp float;
varying vec3 vDir;

void main() {
  float h = clamp((vDir.y + 0.02) / 0.38, 0.0, 1.0);
  vec3 c0 = vec3(0.242, 0.205, 0.165); // warm horizon mist (matches water fogCol 1:1)
  vec3 c1 = vec3(0.178, 0.162, 0.142); // low coastal haze
  vec3 c2 = vec3(0.056, 0.052, 0.047); // mid sky
  vec3 c3 = vec3(0.014, 0.013, 0.012); // zenith

  vec3 col = mix(c0, c1, smoothstep(0.0, 0.22, h));
  col = mix(col, c2, smoothstep(0.18, 0.56, h));
  col = mix(col, c3, smoothstep(0.50, 1.0, h));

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
  // Slow visible ocean swell breathing across the harbor basin
  float swell = (
    sin(wp.x * 0.13 + wp.z * 0.09 + uTime * 0.72) * 0.12 +
    cos(wp.x * 0.08 - wp.z * 0.16 - uTime * 0.54) * 0.09
  ) * atten;
  wp.y += swell;
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

// Glassy dark obsidian bay water calibrated to Blender Cycles in linear AgX space:
// - Organic anisotropic ripples (no fabric / no parallel stripes)
// - True 3D reflected-ray shimmering light columns from warehouse windows, doorway & lantern
// - Reflected dark tower/warehouse silhouettes + coastal AO
// - Synchronized 360° dual Fresnel beam reflection + exact Cycles horizon mist
const WATER_FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uBeamAngle;
uniform float uHasNave;
uniform vec3 uCamPos;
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

// Anisotropic glassy bay ripples (gentle domain warp -> liquid dark water, zero fabric weave!)
vec3 waterField(vec2 p, float t, float camDist) {
  vec2 w = vec2(
    sin(p.y * 0.11 + t * 0.34) * 1.5,
    cos(p.x * 0.09 - t * 0.28) * 1.5
  );
  vec2 pw = p + w;
  vec3 g1 = vnoiseGrad(vec2(pw.x * 0.14 + t * 0.22, pw.y * 0.36 - t * 0.28));
  vec3 g2 = vnoiseGrad(vec2(pw.x * 0.44 - t * 0.32, pw.y * 1.12 + t * 0.38) + vec2(3.7, 8.1));
  float val = g1.x * 0.62 + g2.x * 0.38;
  vec2 grad = g1.yz * vec2(0.14, 0.36) * 0.62
            + g2.yz * vec2(0.44, 1.12) * 0.38;
  if (camDist < 58.0) {
    float nearW = (1.0 - smoothstep(30.0, 58.0, camDist)) * 0.20;
    vec3 g3 = vnoiseGrad(vec2(pw.x * 1.45 + t * 0.54, pw.y * 2.85 - t * 0.62) + vec2(11.4, 2.9));
    val = mix(val, g3.x, nearW);
    grad = grad * (1.0 - nearW) + g3.yz * vec2(1.45, 2.85) * nearW;
  }
  return vec3(val, grad);
}

vec3 sampleLinearSky(vec3 r) {
  float h = clamp((r.y + 0.02) / 0.38, 0.0, 1.0);
  vec3 c0 = vec3(0.242, 0.205, 0.165);
  vec3 c1 = vec3(0.178, 0.162, 0.142);
  vec3 c2 = vec3(0.056, 0.052, 0.047);
  vec3 c3 = vec3(0.014, 0.013, 0.012);
  vec3 c = mix(c0, c1, smoothstep(0.0, 0.22, h));
  c = mix(c, c2, smoothstep(0.18, 0.56, h));
  return mix(c, c3, smoothstep(0.50, 1.0, h));
}

// True 3D ray-traced reflection of a warm emissive bay source onto rippled obsidian water!
// Produces authentic long vertical shimmering golden columns that break across moving wavelets.
float rayColumnGlow(vec3 wp, vec3 R, vec3 srcPos, float rx, float ry, float reach) {
  vec3 toP = srcPos - wp;
  float tHit = dot(toP, R);
  if (tHit <= 0.0) return 0.0;
  vec3 closest = wp + R * tHit;
  vec3 d = closest - srcPos;
  // Slightly wider vertical tolerance simulates micro-roughness vertical shimmer streak!
  float d2 = (d.x * d.x + d.z * d.z) / (rx * rx) + (d.y * d.y) / (ry * ry);
  return exp(-d2) / (1.0 + tHit * reach);
}

// Approximate reflected silhouette occlusion of lighthouse cylinder & warehouse mass on glassy water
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
  float camDist = length(uCamPos - vWorldPos);
  vec3 V = normalize(uCamPos - vWorldPos);

  vec3 wf = waterField(xz, uTime, camDist);
  // Subtle glassy wave slopes matching Cycles GraphiteSeaMat (roughness 0.115, bump 0.34)
  float slopeGain = 0.24 / (1.0 + camDist * 0.0055);
  vec3 N = normalize(vec3(-wf.y * slopeGain, 1.0, -wf.z * slopeGain));

  vec3 R = reflect(-V, N);
  R.y = max(R.y, 0.004);

  // Physical water Fresnel matching Cycles deep glossy obsidian foreground & silky mist mid-ground
  float ndv = max(dot(N, V), 0.001);
  float fresnel = 0.014 + 0.986 * pow(1.0 - ndv, 5.4);

  // Coastal contact darkening around lighthouse island & warehouse quay
  float dFaro = max(0.0, length(xz) - 11.4);
  float dNave = uHasNave > 0.5 ? max(0.0, length((xz - vec2(-21.5, 5.5)) * vec2(0.92, 1.05)) - 8.4) : 99.0;
  float coastD = min(dFaro, dNave);
  float contactAO = 0.34 + 0.66 * smoothstep(0.0, 4.8, coastD);

  // Deep obsidian-graphite water body matching Cycles Base Color
  vec3 body = vec3(0.006, 0.0056, 0.0052) * contactAO;

  // Reflected sky darkened naturally where lighthouse tower / warehouse block the sky reflection
  float shFaro = rayCylinderShadow(vWorldPos, R, vec2(0.0, 0.0), 6.2, 20.0);
  float shNave = uHasNave > 0.5 ? rayCylinderShadow(vWorldPos, R, vec2(-21.5, 5.5), 7.8, 10.5) : 0.0;
  float reflOccl = 1.0 - clamp(max(shFaro, shNave) * 0.78, 0.0, 0.78);

  vec3 skyRefl = sampleLinearSky(R) * reflOccl * 0.66;
  vec3 col = mix(body, skyRefl, clamp(fresnel * 0.88, 0.0, 0.86));

  // Warm key sun glints matching exact Blender KeySun direction
  vec3 sunDir = normalize(vec3(-0.867, 0.273, -0.417));
  float ndh = max(dot(N, normalize(sunDir + V)), 0.0);
  float sunSpec = pow(ndh, 110.0) * 0.32 + pow(ndh, 24.0) * 0.032;
  col += vec3(1.0, 0.78, 0.48) * sunSpec / (1.0 + camDist * 0.010);

  // Crisp narrow rippled golden reflection ribbons from lighthouse & warehouse (Cycles 1:1 — zero blurry puddles!)
  float rippleBreak = (0.18 + 0.82 * smoothstep(0.16, 0.86, wf.x))
                    * (0.32 + 0.68 * clamp(N.z * 9.5 + 0.52, 0.0, 1.0));
  vec3 warmIvory = vec3(1.0, 0.84, 0.54);
  vec3 warmAmber = vec3(0.98, 0.64, 0.24);

  // Lighthouse Fresnel lantern & doorway reflection ribbons cascading down the dark rippled water
  float rLantern = rayColumnGlow(vWorldPos, R, vec3(0.0, 17.46, 0.0), 1.85, 7.2, 0.006);
  float rDoor    = rayColumnGlow(vWorldPos, R, vec3(-0.3, 3.6, 5.8), 1.55, 4.4, 0.018);
  float rTower   = rayColumnGlow(vWorldPos, R, vec3(0.0, 9.5, 2.2), 2.8, 6.8, 0.016) * 0.16;
  col += warmIvory * rLantern * rippleBreak * 1.15;
  col += warmAmber * rDoor * rippleBreak * 0.95;
  col += vec3(0.36, 0.30, 0.22) * rTower * (0.45 + 0.55 * rippleBreak);

  // Warehouse warm glowing window bays reflection ribbons (3 crisp shimmering ribbons matching Cycles!)
  if (uHasNave > 0.5) {
    float rWinL = rayColumnGlow(vWorldPos, R, vec3(-24.8, 4.2, 6.2), 1.20, 4.0, 0.020);
    float rWinC = rayColumnGlow(vWorldPos, R, vec3(-19.8, 4.4, 8.2), 1.45, 4.8, 0.016);
    float rWinR = rayColumnGlow(vWorldPos, R, vec3(-16.2, 4.0, 9.8), 1.25, 4.2, 0.018);
    col += warmIvory * (rWinC * 1.12 + rWinR * 0.88 + rWinL * 0.48) * rippleBreak;
    col += warmAmber * (rWinC * 0.52 + rWinR * 0.46) * (0.40 + 0.60 * rippleBreak);
  }

  // Synchronized 360° rotating DUAL-BEAM Fresnel reflection sweeping across the water!
  vec2 beamDir = vec2(cos(uBeamAngle), sin(uBeamAngle));
  vec2 toFrag = xz / max(dist, 0.001);
  float dualAlign = abs(dot(toFrag, beamDir));
  float beamPath = pow(dualAlign, 16.0) * smoothstep(6.0, 16.0, dist) * exp(-dist * 0.012);
  float rippleCatch = 0.35 + 0.65 * clamp(dot(N.xz, beamDir) * 8.5 + 0.5, 0.0, 1.0);
  col += vec3(1.0, 0.70, 0.30) * beamPath * rippleCatch * 0.38;

  // Subtle dark-silver contact meniscus right along the stone edges
  float foam = exp(-coastD * 1.35) * (0.45 + 0.55 * wf.x);
  col = mix(col, vec3(0.11, 0.098, 0.082), clamp(foam * 0.22, 0.0, 0.20));

  // EXACT Cycles coastal mist dissolving ocean seamlessly into sky (SMOOTHERSTEP 125m..540m -> ZERO hard line!)
  float mt = clamp((camDist - 125.0) / (540.0 - 125.0), 0.0, 1.0);
  float fogT = mt * mt * mt * (mt * (mt * 6.0 - 15.0) + 10.0);
  vec3 fogCol = vec3(0.242, 0.205, 0.165);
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
  // Ultra-soft volumetric coastal mist beam (zero geometric edges)
  float ndv = abs(dot(normalize(vNormal), normalize(vViewDir)));
  float edge = pow(ndv, 3.0);
  float nearFade = smoothstep(1.0, 0.86, vAlong);
  float farFade = pow(smoothstep(0.0, 0.88, vAlong), 1.35);
  float alpha = edge * nearFade * farFade * 0.17;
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

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Exact same AgX tone curve as Blender Cycles!
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 0.94;
  // Static-baked directional PCF shadows (computed once after GLB load -> high FPS + crisp shadows!)
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.05).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.24;
  pmrem.dispose();

  // Exact AgX misty coastal sky dome
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(680, 24, 14), skyMat);
  sky.renderOrder = 2;
  scene.add(sky);

  // Glassy obsidian ocean with real slow swell & ray-traced warm bay reflections
  const waterGeo = new THREE.PlaneGeometry(1200, 1200, 36, 36);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.ShaderMaterial({
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uBeamAngle: { value: Math.PI + 0.08 },
      uHasNave: { value: 1.0 },
      uCamPos: { value: new THREE.Vector3() },
    },
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.renderOrder = 1;
  scene.add(water);

  // Lighting rig calibrated 1:1 to Blender Cycles render_hero_r3.py:
  // 1. Subtle warm coastal hemisphere sky/ground ambient
  const hemi = new THREE.HemisphereLight(0xd4c8b8, 0x1a1713, 0.56);
  scene.add(hemi);

  // 2. KeySun matching Blender's exact direction (-60.7, 19.1, -29.2)
  const sun = new THREE.DirectionalLight(0xffd49a, 1.95);
  sun.position.set(-60.7, 19.1, -29.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.045;
  Object.assign(sun.shadow.camera, { left: -40, right: 34, top: 32, bottom: -26, near: 8, far: 160 });
  scene.add(sun);

  // 3. Silver studio key/fill from right-front matching Blender SilverSoftbox (30, 24, 24)
  const silverFill = new THREE.DirectionalLight(0xf4eee4, 1.28);
  silverFill.position.set(30, 24, 24);
  scene.add(silverFill);

  // 4. Warm Fresnel lantern point light inside glass room
  const lanternLight = new THREE.PointLight(0xffae4a, 64, 38, 1.6);
  lanternLight.position.set(0, 17.46, 0);
  scene.add(lanternLight);

  // 5. Warm tungsten quay point lights matching Cycles QuayLamp0/1/2 (illuminates warehouse façade & lighthouse door!)
  const warehouseLight = new THREE.PointLight(0xffaa48, 86, 30, 1.7);
  warehouseLight.position.set(-19.5, 4.4, 8.8);
  scene.add(warehouseLight);

  const doorwayLight = new THREE.PointLight(0xffac4c, 52, 24, 1.7);
  doorwayLight.position.set(0.0, 3.4, 7.2);
  scene.add(doorwayLight);

  // Warm additive Fresnel glow inside the glass lantern room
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

  const camX = new Spring(initPose.cam[0], 4.2);
  const camY = new Spring(initPose.cam[1], 4.2);
  const camZ = new Spring(initPose.cam[2], 4.2);
  const lookX = new Spring(initPose.look[0], 4.4);
  const lookY = new Spring(initPose.look[1], 4.4);
  const lookZ = new Spring(initPose.look[2], 4.4);
  const fovSp = new Spring(initPose.fov, 4.2);
  const pointer = { x: 0, y: 0 };

  const tugNodes = [];
  const allTextures = [];
  const allMaterials = [];
  const modelBase = new URL('../../assets/models/', import.meta.url).href;

  const ready = (async () => {
    const [faroRes, naveRes, tugRes] = await Promise.all([
      loadGLB(`${modelBase}faro.glb`),
      loadGLB(`${modelBase}nave_trabajo.glb`),
      loadGLB(`${modelBase}remolcador.glb`),
    ]);

    const cleanRoot = (root, isStaticArch) => {
      root.traverse((o) => {
        if (o.name && o.name.includes('LOD1')) o.visible = false;
        if (o.isMesh) {
          o.castShadow = isStaticArch && !o.material?.transparent;
          o.receiveShadow = isStaticArch;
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

    // Exact shared world coordinates with render_hero_r3.py!
    const nave = naveRes.scene;
    nave.position.set(-21.5, 0, 5.5);
    nave.rotation.y = 0.42;
    cleanRoot(nave, true);
    scene.add(nave);
    allTextures.push(...naveRes.textures);
    allMaterials.push(...naveRes.materials);
    waterMat.uniforms.uHasNave.value = 1.0;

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

    // Match Cycles warm glowing windows, lantern glass, and tungsten interiors 1:1!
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

    renderer.shadowMap.needsUpdate = true;
  })();

  let width = 0;
  let height = 0;
  let dpr = isNarrow() ? 0.85 : 0.82;
  let time = 0;
  let frame = 0;
  let last = 0;
  let onScreen = false;
  let disposed = false;

  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (!width || !height) return;
    dpr = isNarrow() ? 0.85 : 0.82;
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function update(dt, paused) {
    if (!paused) time += dt;

    // Continuous 360° Fresnel rotation (~20s per full revolution -> visibly hypnotic sweep!)
    const beamAngle = Math.PI + 0.08 + time * 0.31;
    beamPivot.rotation.y = -beamAngle;
    waterMat.uniforms.uTime.value = time;
    waterMat.uniforms.uBeamAngle.value = beamAngle;

    // Collision-free fleet bobbing & patrolling
    for (let i = 0; i < tugNodes.length; i++) {
      const { mesh, spec } = tugNodes[i];
      const p = tugPoseAt(spec, time);
      mesh.position.set(p.x, p.y, p.z);
      mesh.rotation.set(p.pitch, p.yaw, p.roll);
    }

    const scrollP = clamp(getScrollProgress ? getScrollProgress() : 0, 0, 1);
    const pose = bayPoseAt(scrollP, isNarrow());

    const px = pointer.x * (3.0 - scrollP * 1.4);
    const py = -pointer.y * (1.2 - scrollP * 0.5);

    const step = (sp, target) => (paused ? sp.snap(target) : sp.step(target, dt));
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

  function draw(now) {
    frame = 0;
    if (disposed) return;
    const elapsed = last ? (now - last) / 1000 : 0;
    last = now;
    const dt = Math.min(elapsed || 1 / 60, MAX_FRAME);
    const paused = isPaused();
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
    if (!onScreen || document.hidden) return;
    if (isPaused()) renderOnce();
    else frame = requestAnimationFrame(draw);
  }

  const ac = new AbortController();
  document.addEventListener('visibilitychange', syncLoop, { signal: ac.signal });
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault(), { signal: ac.signal });
  canvas.addEventListener('webglcontextrestored', syncLoop, { signal: ac.signal });

  const io = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    syncLoop();
  }, { threshold: 0.02 });
  io.observe(observeEl || canvas);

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
