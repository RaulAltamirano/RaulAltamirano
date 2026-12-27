/**
 * Shipyard live 3D bay scene (Three.js, LOD0-only zero-blue GLBs).
 * Unified Opening -> Shipyard scroll camera descent with:
 * - Antialiasing enabled + static-baked directional PCF shadows
 * - Organic domain-warped coastal water shader (graphite, silver, amber, zero stripes)
 * - Synchronized dual-beam Fresnel reflection + soft volumetric coastal haze
 * - Collision-free fleet choreography (verified by tests/motion.test.mjs)
 * - Strict visibility & tab gating for locked 60 FPS
 */
import * as THREE from 'three';
import { RoomEnvironment } from '../../vendor/three/RoomEnvironment.js';
import { loadGLB } from '../glb-loader.js';
import { Spring, clamp } from '../motion.js';
import { FLEET, bayPoseAt, tugPoseAt } from '../timeline.js';

const MAX_FRAME = 0.05;
const SLOW_FRAME = 1 / 42;

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// Matches Blender Cycles World shader (StudioBayWorld) in AgX tone space — zero blue
const SKY_FRAG = /* glsl */ `
precision highp float;
varying vec3 vDir;

void main() {
  float h = clamp(vDir.y, -0.04, 1.0);
  vec3 horizon = vec3(0.42, 0.37, 0.31);
  vec3 mist    = vec3(0.32, 0.30, 0.27);
  vec3 mid     = vec3(0.15, 0.14, 0.13);
  vec3 zenith  = vec3(0.055, 0.052, 0.048);

  vec3 col = mix(horizon, mist, smoothstep(-0.005, 0.075, h));
  col = mix(col, mid, smoothstep(0.065, 0.24, h));
  col = mix(col, zenith, smoothstep(0.22, 0.62, h));

  // Soft warm western horizon glow
  float west = pow(max(0.0, dot(normalize(vec2(vDir.x, vDir.z)), normalize(vec2(-0.68, -0.73)))), 2.6);
  col += vec3(0.10, 0.068, 0.036) * west * exp(-abs(h - 0.025) * 15.0);

  gl_FragColor = vec4(col, 1.0);
}
`;

const WATER_VERT = /* glsl */ `
uniform float uTime;
varying vec3 vWorldPos;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float dist = length(wp.xz);
  float atten = exp(-dist * 0.009);
  float swell = (
    sin(wp.x * 0.14 + wp.z * 0.09 + uTime * 0.62) * 0.075 +
    cos(wp.x * 0.08 - wp.z * 0.17 - uTime * 0.48) * 0.055
  ) * atten;
  wp.y += swell;
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

// Organic domain-warped coastal water shader inspired by bayWater.ts (zero stripes, soft horizon mist)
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

// Analytical 2D value noise returning vec3(value, d/dx, d/dy) in ONE pass — 4x faster than finite differences!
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

// Fast 1-pass organic multi-octave wave value + gradient (zero parallel stripes!)
vec3 waterField(vec2 p, float t, float camDist) {
  vec2 w = vec2(
    sin(p.y * 0.14 + t * 0.25) * 1.4,
    cos(p.x * 0.12 - t * 0.21) * 1.4
  );
  vec2 pw = p + w;
  vec3 g1 = vnoiseGrad(vec2(pw.x * 0.18 + t * 0.16, pw.y * 0.38 - t * 0.22));
  vec3 g2 = vnoiseGrad(vec2(pw.x * 0.48 - t * 0.24, pw.y * 0.94 + t * 0.30) + vec2(3.7, 8.1));
  float val = g1.x * 0.62 + g2.x * 0.38;
  vec2 grad = g1.yz * vec2(0.18, 0.38) * 0.62
            + g2.yz * vec2(0.48, 0.94) * 0.38;
  // High-frequency micro-ripple octave only in foreground where sub-meter detail is visible
  if (camDist < 48.0) {
    float nearW = (1.0 - smoothstep(26.0, 48.0, camDist)) * 0.18;
    vec3 g3 = vnoiseGrad(vec2(pw.x * 1.35 + t * 0.44, pw.y * 2.25 - t * 0.48) + vec2(11.4, 2.9));
    val = mix(val, g3.x, nearW);
    grad = grad * (1.0 - nearW) + g3.yz * vec2(1.35, 2.25) * nearW;
  }
  return vec3(val, grad);
}

vec3 sampleSky(vec3 r) {
  float h = clamp(r.y, 0.0, 1.0);
  vec3 horizon = vec3(0.44, 0.38, 0.32);
  vec3 mist    = vec3(0.32, 0.30, 0.27);
  vec3 zenith  = vec3(0.065, 0.060, 0.054);
  vec3 c = mix(horizon, mist, smoothstep(0.0, 0.12, h));
  return mix(c, zenith, smoothstep(0.10, 0.58, h));
}

void main() {
  vec2 xz = vWorldPos.xz;
  float dist = length(xz);
  float camDist = length(uCamPos - vWorldPos);
  vec3 V = normalize(uCamPos - vWorldPos);

  // 1-pass analytical organic normal, smoothly attenuated with camera distance
  vec3 wf = waterField(xz, uTime, camDist);
  float h0 = wf.x;
  float slopeGain = 0.34 / (1.0 + camDist * 0.0085);
  vec3 N = normalize(vec3(-wf.y * slopeGain, 1.0, -wf.z * slopeGain));

  vec3 R = reflect(-V, N);
  R.y = max(R.y, 0.008);

  // Physical Fresnel + Beer-Lambert coastal contact darkening around lighthouse island & warehouse quay
  float ndv = max(dot(N, V), 0.001);
  float fresnel = 0.04 + 0.96 * pow(1.0 - ndv, 4.4);

  float dFaro = max(0.0, length(xz) - 11.4);
  float dNave = uHasNave > 0.5 ? max(0.0, length((xz - vec2(-23.0, 5.5)) * vec2(0.92, 1.05)) - 8.6) : 99.0;
  float coastD = min(dFaro, dNave);
  float contactAO = 0.42 + 0.58 * smoothstep(0.0, 4.2, coastD);

  vec3 deepObsidian = vec3(0.022, 0.021, 0.019);
  vec3 shallowStone = vec3(0.048, 0.044, 0.039);
  vec3 body = mix(deepObsidian, shallowStone, exp(-coastD * 0.28) * 0.48) * contactAO;

  vec3 col = mix(body, sampleSky(R) * 1.04, clamp(fresnel * 0.95, 0.0, 0.90));

  // Warm low key sun glints
  vec3 sunDir = normalize(vec3(-0.58, 0.24, -0.78));
  vec3 Hsun = normalize(sunDir + V);
  float ndh = max(dot(N, Hsun), 0.0);
  float sunSpec = pow(ndh, 64.0) * 0.52 + pow(ndh, 14.0) * 0.10;
  col += vec3(0.96, 0.78, 0.52) * sunSpec / (1.0 + camDist * 0.008);

  // Synchronized DUAL-BEAM reflection matching both opposing Fresnel beams!
  vec2 beamDir = vec2(cos(uBeamAngle), sin(uBeamAngle));
  vec2 toFrag = xz / max(dist, 0.001);
  float dualAlign = abs(dot(toFrag, beamDir));
  float beamPath = pow(dualAlign, 18.0) * smoothstep(7.0, 17.0, dist) * exp(-dist * 0.013);
  float rippleCatch = 0.50 + 0.50 * clamp(dot(N.xz, beamDir) * 6.5 + 0.5, 0.0, 1.0);
  col += vec3(1.0, 0.70, 0.30) * beamPath * rippleCatch * 0.44;

  // Warm amber lighthouse doorway & lantern shimmer down the dark water
  vec3 Lf = vec3(0.0, 14.5, 0.0) - vWorldPos;
  float spF = pow(max(dot(N, normalize(normalize(Lf) + V)), 0.0), 28.0) * 0.62 / (1.0 + dot(Lf, Lf) * 0.0022);
  col += vec3(1.0, 0.70, 0.32) * spF;

  // Warehouse glowing window shimmer — strictly gated by uHasNave so zero ghost glow if absent!
  if (uHasNave > 0.5) {
    vec3 Ln = vec3(-20.2, 3.6, 8.8) - vWorldPos;
    float spN = pow(max(dot(N, normalize(normalize(Ln) + V)), 0.0), 24.0) * 0.78 / (1.0 + dot(Ln, Ln) * 0.0038);
    col += vec3(1.0, 0.70, 0.32) * spN;
  }

  // Subtle organic silver contact meniscus right along the stone edges
  float foam = exp(-coastD * 1.15) * (0.45 + 0.55 * h0);
  col = mix(col, vec3(0.24, 0.22, 0.19), clamp(foam * 0.28, 0.0, 0.26));

  // Soft progressive atmospheric coastal haze dissolving horizon into sky (ZERO hard seam!)
  float fogT = 1.0 - exp(-pow(camDist * 0.0034, 1.55));
  vec3 fogCol = vec3(0.39, 0.345, 0.295);
  col = mix(col, fogCol, clamp(fogT, 0.0, 1.0));

  gl_FragColor = vec4(col, 1.0);
}
`;

const BEAM_VERT = /* glsl */ `
varying vec3 vNormal;
varying vec3 vViewDir;
varying float vAlong;

void main() {
  vAlong = clamp((position.y + 21.0) / 42.0, 0.0, 1.0);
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
  // Soft volumetric Gaussian-like edge falloff — zero hard geometric cone edges
  float ndv = abs(dot(normalize(vNormal), normalize(vViewDir)));
  float edge = pow(ndv, 3.2);
  float nearFade = smoothstep(1.0, 0.86, vAlong);
  float farFade = pow(smoothstep(0.0, 0.85, vAlong), 1.4);
  float alpha = edge * nearFade * farFade * 0.18;
  gl_FragColor = vec4(1.0, 0.74, 0.34, alpha);
}
`;

function createBeamGroup() {
  const pivot = new THREE.Group();
  pivot.position.set(0, 17.46, 0);

  const geo = new THREE.CylinderGeometry(0.62, 5.2, 42, 36, 1, true);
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
    cone.rotation.z = dir * (Math.PI / 2 - 0.09);
    cone.position.set(dir * 23.6, -2.1, 0);
    pivot.add(cone);
  }
  return pivot;
}

export function createShipyardScene(canvas, { observeEl, getScrollProgress, isPaused }) {
  const isNarrow = () => window.innerWidth < 760;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.90;
  // Static-baked directional PCF shadows (computed once after GLB load -> 60 FPS with real architectural shadows!)
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.05).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.32;
  pmrem.dispose();

  // Matching coastal sky dome
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(620, 28, 16), skyMat);
  sky.renderOrder = 2;
  scene.add(sky);

  // Organic domain-warped graphite/silver/amber ocean
  const waterGeo = new THREE.PlaneGeometry(920, 920, 40, 40);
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

  // Calibrated Cycles-matched warm architectural lighting (ZERO blue, ZERO blown-out whites!)
  const hemi = new THREE.HemisphereLight(0xd8cfc2, 0x26211c, 0.58);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffdca8, 1.85);
  sun.position.set(-46, 22, -52);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.045;
  Object.assign(sun.shadow.camera, { left: -40, right: 34, top: 32, bottom: -26, near: 8, far: 150 });
  scene.add(sun);

  const rim = new THREE.DirectionalLight(0xe6ded2, 0.52);
  rim.position.set(34, 20, 28);
  scene.add(rim);

  const lanternLight = new THREE.PointLight(0xffaa44, 52, 36, 1.6);
  lanternLight.position.set(0, 17.46, 0);
  scene.add(lanternLight);

  // Soft warm additive core glow inside the glass lantern room (matches Cycles Fresnel warmth)
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = glowCanvas.height = 128;
  const gctx = glowCanvas.getContext('2d');
  if (gctx) {
    const gr = gctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0.0, 'rgba(255, 240, 200, 0.95)');
    gr.addColorStop(0.35, 'rgba(244, 176, 86, 0.45)');
    gr.addColorStop(1.0, 'rgba(244, 176, 86, 0)');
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
  lanternSprite.scale.set(5.4, 5.4, 1);
  lanternSprite.renderOrder = 4;
  scene.add(lanternSprite);

  const beamPivot = createBeamGroup();
  beamPivot.renderOrder = 3;
  scene.add(beamPivot);

  const initPose = bayPoseAt(0, isNarrow());
  const camera = new THREE.PerspectiveCamera(initPose.fov, 16 / 10, 0.8, 1000);

  // Critically damped springs for weighted scroll descent & gentle pointer parallax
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

    // Guard: ensure no LOD1 nodes are ever visible; static structures cast & receive baked architectural shadows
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

    const nave = naveRes.scene;
    nave.position.set(-23.0, 0, 5.5);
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

    // Boost warm tungsten window emissives to match Cycles dusk warmth
    for (const m of [...faroRes.materials, ...naveRes.materials, ...tugRes.materials]) {
      if (m.emissiveMap) m.emissiveIntensity = 2.6;
    }

    // Bake static shadows once after structures are mounted
    renderer.shadowMap.needsUpdate = true;
  })();

  let width = 0;
  let height = 0;
  let dpr = isNarrow() ? 0.85 : 0.80;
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

  function update(dt, paused) {
    if (!paused) time += dt;

    // Slow continuous Fresnel beacon rotation (1 revolution every 28s, seamless)
    const beamAngle = Math.PI + 0.08 + time * 0.22;
    beamPivot.rotation.y = -beamAngle;
    waterMat.uniforms.uTime.value = time;
    waterMat.uniforms.uBeamAngle.value = beamAngle;

    // Update collision-free fleet choreography
    for (let i = 0; i < tugNodes.length; i++) {
      const { mesh, spec } = tugNodes[i];
      const p = tugPoseAt(spec, time);
      mesh.position.set(p.x, p.y, p.z);
      mesh.rotation.set(p.pitch, p.yaw, p.roll);
    }

    // Weighted scroll descent from wide establishing bay -> intimate hero tugboat close-up
    const scrollP = clamp(getScrollProgress ? getScrollProgress() : 0, 0, 1);
    const pose = bayPoseAt(scrollP, isNarrow());

    // Gentle pointer parallax (fades gracefully on narrow touch viewports)
    const px = pointer.x * (3.2 - scrollP * 1.4);
    const py = -pointer.y * (1.4 - scrollP * 0.6);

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

  function adaptQuality(elapsed) {
    slowFrames = elapsed > SLOW_FRAME ? slowFrames + 1 : Math.max(0, slowFrames - 1);
    if (slowFrames < 28 || dpr <= 1.0) return;
    slowFrames = 0;
    dpr = Math.max(1.0, dpr - 0.2);
    resize();
  }

  function draw(now) {
    frame = 0;
    if (disposed) return;
    const elapsed = last ? (now - last) / 1000 : 0;
    last = now;
    const dt = Math.min(elapsed || 1 / 60, MAX_FRAME);
    const paused = isPaused();
    if (!paused) adaptQuality(elapsed);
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
