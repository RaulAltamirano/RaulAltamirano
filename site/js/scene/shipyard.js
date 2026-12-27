/**
 * Shipyard live 3D bay scene (Three.js).
 * Graphite, silver, and warm amber coastal harbor — zero blue.
 * Renders only while visible on screen and tab is active; supports explicit pause & reduced motion.
 */
import * as THREE from 'three';
import { RoomEnvironment } from '../../vendor/three/RoomEnvironment.js';
import { loadGLB } from '../glb-loader.js';
import { Spring, clamp } from '../motion.js';

const MAX_FRAME = 0.05;
const SLOW_FRAME = 1 / 42;

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAG = /* glsl */ `
precision highp float;
varying vec3 vDir;
uniform float uTime;

void main() {
  float h = clamp(vDir.y, -0.1, 1.0);
  // Warm graphite zenith -> pewter silver mist -> subtle amber horizon band (zero blue)
  vec3 horizon = vec3(0.32, 0.25, 0.18);
  vec3 mist    = vec3(0.22, 0.205, 0.185);
  vec3 mid     = vec3(0.085, 0.080, 0.074);
  vec3 zenith  = vec3(0.030, 0.028, 0.026);

  vec3 col = mix(horizon, mist, smoothstep(-0.01, 0.09, h));
  col = mix(col, mid, smoothstep(0.08, 0.34, h));
  col = mix(col, zenith, smoothstep(0.30, 0.78, h));

  // Subtle warm atmospheric haze band along low western horizon
  float westGlow = pow(max(0.0, dot(normalize(vec2(vDir.x, vDir.z)), normalize(vec2(-0.72, -0.68)))), 3.0);
  col += vec3(0.16, 0.10, 0.045) * westGlow * exp(-abs(h - 0.03) * 14.0);

  gl_FragColor = vec4(col, 1.0);
}
`;

const WATER_VERT = /* glsl */ `
uniform float uTime;
varying vec3 vWorldPos;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  // Gentle multi-directional swell near the harbor, fading far away
  float dist = length(wp.xz);
  float atten = exp(-dist * 0.008);
  float swell = (
    sin(wp.x * 0.16 + wp.z * 0.11 + uTime * 0.65) * 0.09 +
    cos(wp.x * 0.11 - wp.z * 0.21 - uTime * 0.52) * 0.06
  ) * atten;
  wp.y += swell;
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const WATER_FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uBeamAngle;
uniform vec3 uCamPos;
varying vec3 vWorldPos;

vec2 waveGrad(vec2 p, float t) {
  vec2 d1 = vec2(0.82, 0.57);
  vec2 d2 = vec2(-0.48, 0.88);
  vec2 d3 = vec2(0.94, -0.34);
  vec2 d4 = vec2(-0.76, -0.65);
  return d1 * cos(dot(p, d1) * 0.52 + t * 0.95) * 0.044
       + d2 * cos(dot(p, d2) * 0.98 - t * 1.18) * 0.036
       + d3 * cos(dot(p, d3) * 1.85 + t * 1.48) * 0.024
       + d4 * cos(dot(p, d4) * 3.30 - t * 1.92) * 0.014;
}

vec3 sampleSky(vec3 r) {
  float h = clamp(r.y, 0.0, 1.0);
  vec3 horizon = vec3(0.36, 0.28, 0.20);
  vec3 mist    = vec3(0.23, 0.215, 0.195);
  vec3 zenith  = vec3(0.042, 0.039, 0.036);
  vec3 c = mix(horizon, mist, smoothstep(0.0, 0.14, h));
  return mix(c, zenith, smoothstep(0.12, 0.65, h));
}

void main() {
  vec2 xz = vWorldPos.xz;
  float dist = length(xz);
  vec3 V = normalize(uCamPos - vWorldPos);

  float rippleAtten = 1.0 / (1.0 + dist * 0.014);
  vec2 grad = waveGrad(xz, uTime) * (0.45 + 0.55 * rippleAtten);
  vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));

  vec3 R = reflect(-V, N);
  R.y = max(R.y, 0.01);

  float ndv = max(dot(N, V), 0.001);
  float fresnel = 0.04 + 0.96 * pow(1.0 - ndv, 4.0);

  vec3 deepGraphite = vec3(0.024, 0.022, 0.020);
  vec3 shallowStone = vec3(0.055, 0.050, 0.044);
  float coastProx = exp(-max(0.0, dist - 11.5) * 0.22);
  vec3 waterBody = mix(deepGraphite, shallowStone, coastProx * 0.55);

  vec3 col = mix(waterBody, sampleSky(R) * 1.15, clamp(fresnel * 1.05, 0.0, 0.94));

  // Warm low key sun specular glints across ripples
  vec3 H = normalize(vec3(-0.62, 0.24, -0.74) + V);
  float ndh = max(dot(N, H), 0.0);
  float sunSpec = pow(ndh, 64.0) * 0.78 + pow(ndh, 16.0) * 0.14;
  col += vec3(0.95, 0.74, 0.46) * sunSpec * rippleAtten;

  // Dynamic warm amber reflection of the sweeping Fresnel lighthouse beam
  vec2 beamDir = vec2(cos(uBeamAngle), sin(uBeamAngle));
  vec2 toFrag = xz / max(dist, 0.001);
  float align = max(0.0, dot(toFrag, beamDir));
  float beamCone = pow(align, 14.0) * smoothstep(8.0, 18.0, dist) * exp(-dist * 0.014);
  float waveCatch = 0.55 + 0.45 * clamp(dot(N.xz, -beamDir) * 8.0 + 0.5, 0.0, 1.0);
  col += vec3(1.0, 0.68, 0.28) * beamCone * waveCatch * 0.54;

  // Warm tungsten reflections from lighthouse lantern & western warehouse quay
  vec3 L0 = vec3(0.0, 17.6, 0.0) - vWorldPos;
  float d0 = dot(L0, L0);
  float sp0 = pow(max(dot(N, normalize(normalize(L0) + V)), 0.0), 32.0) * 0.65 / (1.0 + d0 * 0.0032);

  vec3 L1 = vec3(-18.5, 3.8, 4.5) - vWorldPos;
  float d1 = dot(L1, L1);
  float sp1 = pow(max(dot(N, normalize(normalize(L1) + V)), 0.0), 32.0) * 0.85 / (1.0 + d1 * 0.0030);

  col += vec3(1.0, 0.68, 0.30) * (sp0 + sp1);

  // Subtle silver shoreline foam ring around lighthouse rocky plinth
  float foamBand = exp(-pow((dist - 12.6) / 1.15, 2.0)) * (0.45 + 0.55 * sin(xz.x * 0.55 + xz.y * 0.45 + uTime * 0.7));
  col = mix(col, vec3(0.28, 0.26, 0.23), clamp(foamBand * 0.22, 0.0, 0.25));

  // Seamless atmospheric mist fog matching SKY_FRAG horizon
  float fogT = 1.0 - exp(-pow(dist * 0.0042, 1.65));
  col = mix(col, vec3(0.27, 0.23, 0.185), clamp(fogT, 0.0, 1.0));

  gl_FragColor = vec4(col, 1.0);
}
`;

const BEAM_VERT = /* glsl */ `
varying vec3 vNormal;
varying vec3 vViewDir;
varying float vAlong;

void main() {
  vAlong = clamp((position.y + 18.0) / 36.0, 0.0, 1.0); // 1 near lantern, 0 at far tip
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
  float edge = pow(abs(dot(normalize(vNormal), normalize(vViewDir))), 2.1);
  float nearFade = smoothstep(1.0, 0.84, vAlong);
  float farFade = smoothstep(0.0, 0.78, vAlong);
  float alpha = edge * nearFade * farFade * 0.20;
  gl_FragColor = vec4(1.0, 0.72, 0.30, alpha);
}
`;

function createBeamGroup() {
  const pivot = new THREE.Group();
  pivot.position.set(0, 17.5, 0);

  // Dual opposing Fresnel beams (classic rotating lighthouse optics)
  const geo = new THREE.CylinderGeometry(0.55, 4.4, 36, 32, 1, true);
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
    cone.rotation.z = dir * (Math.PI / 2 - 0.10);
    cone.position.set(dir * 20.6, -2.0, 0);
    pivot.add(cone);
  }
  return pivot;
}

export function createShipyardScene(canvas, { getScrollProgress, isPaused, isMobile }) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = false;

  const scene = new THREE.Scene();

  // Warm neutral studio environment map (replaces cool default reflections)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.42;
  pmrem.dispose();

  // Sky dome
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    uniforms: { uTime: { value: 0 } },
    side: THREE.BackSide,
    depthWrite: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(520, 24, 14), skyMat);
  sky.renderOrder = 2;
  scene.add(sky);

  // Coastal graphite-silver-amber water plane (normals are analytical in fragment shader)
  const waterGeo = new THREE.PlaneGeometry(760, 760, isMobile ? 24 : 36, isMobile ? 24 : 36);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.ShaderMaterial({
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uBeamAngle: { value: 0.4 },
      uCamPos: { value: new THREE.Vector3() },
    },
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.renderOrder = 1;
  scene.add(water);

  // Warm cinematic lights — ZERO BLUE!
  const hemi = new THREE.HemisphereLight(0xd9d2c5, 0x2a2520, 0.75);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffdfb0, 2.35);
  sun.position.set(-42, 22, -48);
  scene.add(sun);

  const rim = new THREE.DirectionalLight(0xeae4da, 0.85);
  rim.position.set(34, 18, 28);
  scene.add(rim);

  const lanternLight = new THREE.PointLight(0xffaa44, 58, 38, 1.6);
  lanternLight.position.set(0, 17.6, 0);
  scene.add(lanternLight);

  const beamPivot = createBeamGroup();
  beamPivot.renderOrder = 3;
  scene.add(beamPivot);

  const camera = new THREE.PerspectiveCamera(36, 16 / 10, 0.8, 900);

  // Orbit springs (smooth, weighty, frame-rate independent)
  const yawSpring = new Spring(0.24, 3.2);
  const pitchSpring = new Spring(0.24, 3.2);
  const distSpring = new Spring(64, 3.0);
  const pointer = { x: 0, y: 0 };

  const tugFleet = [];
  const loadedRoots = [];
  const allTextures = [];
  const allMaterials = [];

  const modelBase = new URL('../../assets/models/', import.meta.url).href;

  const ready = (async () => {
    const [faroRes, tugRes, naveRes] = await Promise.all([
      loadGLB(`${modelBase}faro.glb`),
      loadGLB(`${modelBase}remolcador.glb`),
      isMobile ? Promise.resolve(null) : loadGLB(`${modelBase}nave_trabajo.glb`),
    ]);

    const faro = faroRes.scene;
    faro.position.set(0, 0, 0);
    faro.rotation.y = 0.24;
    scene.add(faro);
    loadedRoots.push(faro);
    allTextures.push(...faroRes.textures);
    allMaterials.push(...faroRes.materials);

    if (naveRes) {
      const nave = naveRes.scene;
      nave.position.set(-21.2, 0, 4.6);
      nave.rotation.y = -0.38;
      scene.add(nave);
      loadedRoots.push(nave);
      allTextures.push(...naveRes.textures);
      allMaterials.push(...naveRes.materials);
    }

    const tugProto = tugRes.scene;
    allTextures.push(...tugRes.textures);
    allMaterials.push(...tugRes.materials);

    // 2 moored + 2 gently patrolling around the harbor (3 total on mobile)
    const fleetSpecs = [
      { mode: 'patrol', rx: 16.5, rz: 14.5, cx: 1.5, cz: 3.5, speed: 0.085, phase: 0.72 },
      { mode: 'patrol', rx: 22.0, rz: 18.0, cx: -2.0, cz: 5.5, speed: -0.062, phase: 2.35 },
      { mode: 'moored', x: -8.2, z: 18.4, yaw: 0.72, phase: 0.4 },
      { mode: 'moored', x: 12.4, z: 14.8, yaw: -0.82, phase: 1.9 },
    ];
    const count = isMobile ? 3 : fleetSpecs.length;
    for (let i = 0; i < count; i++) {
      const boat = i === 0 ? tugProto : tugProto.clone(true);
      boat.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = false;
          o.receiveShadow = false;
        }
      });
      const spec = fleetSpecs[i];
      if (spec.mode === 'moored') {
        boat.position.set(spec.x, 0.05, spec.z);
        boat.rotation.y = spec.yaw;
      }
      scene.add(boat);
      loadedRoots.push(boat);
      tugFleet.push({ mesh: boat, ...spec });
    }
    if (renderer.shadowMap.enabled) {
      renderer.shadowMap.needsUpdate = true;
    }
  })();

  let width = 0;
  let height = 0;
  let dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.1 : 1.5);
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

    // Slow seamless Fresnel beacon rotation (1 revolution every ~24s)
    const beamAngle = 0.55 + time * 0.26;
    beamPivot.rotation.y = -beamAngle;
    waterMat.uniforms.uTime.value = time;
    waterMat.uniforms.uBeamAngle.value = beamAngle;
    skyMat.uniforms.uTime.value = time;

    // Gentle weighted maritime bobbing and slow patrol paths
    for (let i = 0; i < tugFleet.length; i++) {
      const t = tugFleet[i];
      if (t.mode === 'patrol') {
        const a = t.phase + time * t.speed;
        const x = t.cx + Math.cos(a) * t.rx;
        const z = t.cz + Math.sin(a) * t.rz;
        const dx = -Math.sin(a) * t.rx * t.speed;
        const dz = Math.cos(a) * t.rz * t.speed;
        t.mesh.position.set(x, 0.06 + Math.sin(time * 1.15 + t.phase) * 0.08, z);
        t.mesh.rotation.y = Math.atan2(dx, dz);
        t.mesh.rotation.z = Math.sin(time * 0.9 + t.phase) * 0.025 + (t.speed > 0 ? -0.02 : 0.02);
        t.mesh.rotation.x = Math.cos(time * 1.1 + t.phase) * 0.022;
      } else {
        t.mesh.position.y = 0.05 + Math.sin(time * 1.05 + t.phase) * 0.07;
        t.mesh.rotation.z = Math.sin(time * 0.85 + t.phase) * 0.026;
        t.mesh.rotation.x = Math.cos(time * 0.98 + t.phase) * 0.02;
      }
    }

    // Scroll progress (0..1 across Shipyard section) drives calm architectural orbit
    const scrollP = clamp(getScrollProgress ? getScrollProgress() : 0.5, 0, 1);
    const targetYaw = (scrollP - 0.5) * 0.62 + 0.18 + pointer.x * 0.14;
    const targetPitch = clamp(0.25 + (scrollP - 0.5) * 0.06 - pointer.y * 0.06, 0.16, 0.42);
    const targetDist = (isMobile ? 74 : 62) - Math.sin(scrollP * Math.PI) * 5.0;

    const yaw = paused ? yawSpring.snap(targetYaw) : yawSpring.step(targetYaw, dt);
    const pitch = paused ? pitchSpring.snap(targetPitch) : pitchSpring.step(targetPitch, dt);
    const dist = paused ? distSpring.snap(targetDist) : distSpring.step(targetDist, dt);

    const lookX = isMobile ? -1.0 : -4.2;
    const lookY = 10.6;
    const lookZ = 1.5;

    camera.position.set(
      lookX + Math.sin(yaw) * Math.cos(pitch) * dist,
      lookY + Math.sin(pitch) * dist,
      lookZ + Math.cos(yaw) * Math.cos(pitch) * dist,
    );
    camera.lookAt(lookX, lookY, lookZ);
    waterMat.uniforms.uCamPos.value.copy(camera.position);
  }

  function adaptQuality(elapsed) {
    slowFrames = elapsed > SLOW_FRAME ? slowFrames + 1 : Math.max(0, slowFrames - 1);
    if (slowFrames < 28 || dpr <= 1) return;
    slowFrames = 0;
    dpr = Math.max(1, dpr - 0.25);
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

  function schedule() {
    if (disposed) return;
    if (!frame && onScreen && !document.hidden) {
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
    else schedule();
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
