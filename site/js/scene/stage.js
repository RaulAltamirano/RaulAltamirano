/**
 * Owns the renderer, camera and frame loop.
 * Contract: createStage(canvas, options) -> { layerAt, setPointer, refresh, dispose }.
 */
import * as THREE from 'three';
import { RoomEnvironment } from '../../vendor/three/RoomEnvironment.js';
import { Spring, clamp, smoothstep } from '../motion.js';
import { poseAt } from '../timeline.js';
import { SLAB, createLayers } from './models.js';

const MAX_DPR = 2;
const MAX_FRAME = 0.05;       // seconds; a resumed tab must not jump
const SLOW_FRAME = 1 / 40;
const INTRO = 1.8;            // seconds the stack takes to open on load

function createLights(scene) {
  // Low and from the right: a slab lifted out of frame throws its shadow off the stack.
  const key = new THREE.DirectionalLight(0xffffff, 2.3);
  key.position.set(9, 10.5, 2.4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 5;
  key.shadow.normalBias = 0.025;
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 });
  scene.add(key, new THREE.HemisphereLight(0xffffff, 0x3a50ff, 0.7));
}

function createRequestLine(scene) {
  const at = (SLAB.size / 2) * 0.88;
  const line = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.022, 1, 10),
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
  );
  line.position.set(at, 0, -at);
  const pulse = new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 16), new THREE.MeshBasicMaterial({ color: 0xff5a3d }));
  pulse.position.copy(line.position);
  scene.add(line, pulse);

  return (top, bottom, time) => {
    line.scale.y = top - bottom;
    line.position.y = (top + bottom) / 2;
    const phase = (time * 0.5) % 2;
    pulse.position.y = top + (bottom - top) * smoothstep(phase < 1 ? phase : 2 - phase);
  };
}

export function createStage(canvas, { getProgress, getFocalPoint, reducedMotion }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.5;
  pmrem.dispose();
  createLights(scene);

  const layers = createLayers();
  scene.add(...layers.map((l) => l.group));
  const updateRequest = createRequestLine(scene);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ color: 0x050d5c, opacity: 0.34 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const camera = new THREE.PerspectiveCamera(22, 1, 1, 80);
  const raycaster = new THREE.Raycaster();
  const pointer = { x: 0, y: 0 };
  let hovered = -1;

  // Upper slabs answer faster than lower ones, so the stack trails like a physical object.
  const start = poseAt(0);
  const springs = {
    y: layers.map((_, i) => new Spring((1.5 - i) * 0.72, 7.5 - i * 0.8)),
    focus: layers.map(() => new Spring(0, 7)),
    hover: layers.map(() => new Spring(0, 12)),
    yaw: new Spring(start.yaw - 0.5, 4),
    pitch: new Spring(start.pitch, 4),
    span: new Spring(start.span, 5),
    look: new Spring(start.look, 5),
  };

  let width = 0;
  let height = 0;
  let dpr = Math.min(devicePixelRatio, MAX_DPR);
  let time = 0;

  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Move the optical centre instead of the model: perspective stays undistorted beside the text.
    const focal = getFocalPoint(width, height);
    camera.setViewOffset(width, height, (0.5 - focal.x) * width, (0.5 - focal.y) * height, width, height);
    camera.userData.room = focal.size;
  }

  function update(dt) {
    const pose = poseAt(getProgress());
    const follow = (spring, target) => (reducedMotion ? spring.snap(target) : spring.step(target, dt));
    const opening = reducedMotion ? 1 : smoothstep(time / INTRO);

    layers.forEach((layer, i) => {
      const target = pose.layers[i];
      const closed = (1.5 - i) * 0.72;
      const lift = follow(springs.hover[i], hovered === i ? 0.16 : 0);
      const y = follow(springs.y[i], closed + (target.y - closed) * opening);
      const breathe = reducedMotion ? 0 : Math.sin(time * 0.9 - i * 0.6) * 0.035;
      layer.group.position.y = y + lift + breathe;
      layer.group.visible = y < 7;
      layer.tick(time, follow(springs.focus[i], target.focus));
    });

    const heights = layers.map((l) => l.group.position.y);
    floor.position.y = heights.at(-1) - SLAB.height - 0.55;
    updateRequest(heights[0], heights.at(-1), time);

    const yaw = follow(springs.yaw, pose.yaw + pointer.x * 0.16);
    const pitch = follow(springs.pitch, clamp(pose.pitch - pointer.y * 0.08, 0.25, 1.2));
    const span = follow(springs.span, pose.span);
    const look = follow(springs.look, pose.look);
    // `span` world units must fit in the square of pixels the layout reserves for the scene.
    const distance = (span * (height / camera.userData.room)) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    camera.position.setFromSphericalCoords(distance, Math.PI / 2 - pitch, yaw);
    camera.position.y += look;
    camera.lookAt(0, look, 0);
  }

  // Frame loop: runs only while the canvas is on screen and the tab is visible.
  let frame = 0;
  let last = 0;
  let onScreen = true;
  let slowFrames = 0;

  function adaptQuality(dt) {
    slowFrames = dt > SLOW_FRAME ? slowFrames + 1 : Math.max(0, slowFrames - 1);
    if (slowFrames < 30 || dpr <= 1) return;
    slowFrames = 0;
    dpr = Math.max(1, dpr - 0.5);
    resize();
  }

  function draw(now) {
    frame = 0;
    const elapsed = last ? (now - last) / 1000 : 0;
    last = now;
    const dt = Math.min(elapsed, MAX_FRAME);
    if (!reducedMotion) {
      time += dt;
      adaptQuality(elapsed);
    }
    if (width && height) {
      update(dt);
      renderer.render(scene, camera);
    }
    if (!reducedMotion) schedule();
  }

  function schedule() {
    if (!frame && onScreen && !document.hidden) frame = requestAnimationFrame(draw);
  }

  function pauseOrResume() {
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
    schedule();
  }

  const listeners = new AbortController();
  document.addEventListener('visibilitychange', pauseOrResume, { signal: listeners.signal });
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault(), { signal: listeners.signal });
  canvas.addEventListener('webglcontextrestored', pauseOrResume, { signal: listeners.signal });
  const visibility = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    pauseOrResume();
  });
  visibility.observe(canvas);
  const sizing = new ResizeObserver(() => { resize(); schedule(); });
  sizing.observe(canvas);

  resize();
  // Compile shaders off the main path when the driver allows it, then show the first frame.
  const ready = renderer.compileAsync(scene, camera).then(schedule);

  return {
    ready,
    /** Index of the slab under a point given in 0..1 canvas coordinates, or -1. */
    layerAt(x, y) {
      raycaster.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), camera);
      const [hit] = raycaster.intersectObjects(layers.map((l) => l.group));
      if (!hit) return -1;
      return layers.findIndex((l) => l.group === hit.object.parent);
    },
    setPointer(x, y, layer) {
      hovered = layer;
      if (!reducedMotion) Object.assign(pointer, { x: x * 2 - 1, y: y * 2 - 1 });
      schedule();
    },
    refresh: schedule,
    dispose() {
      cancelAnimationFrame(frame);
      onScreen = false;
      listeners.abort();
      visibility.disconnect();
      sizing.disconnect();
      scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
      environment.dispose();
      renderer.dispose();
    },
  };
}
