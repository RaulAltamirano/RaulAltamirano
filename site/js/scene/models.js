/** Geometry for the four slabs. Each builder returns { group, tick(time, focus) }. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from '../../vendor/three/RoundedBoxGeometry.js';
import { clamp, lerp, smoothstep } from '../motion.js';

export const SLAB = { size: 4, height: 0.34 };

const COLORS = {
  white: 0xf6f7ff, blue: 0x1a35e0, sky: 0x8fa4ff, coral: 0xff5a3d,
  coralDeep: 0xd93a20, yellow: 0xffc02e, yellowDeep: 0xf09a00, ink: 0x101a4d, inkSoft: 0x2a3a8f,
};

function createMaterials() {
  const solid = (color, extra) =>
    new THREE.MeshPhysicalMaterial({ color, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3, ...extra });
  const materials = Object.fromEntries(Object.entries(COLORS).map(([k, c]) => [k, solid(c)]));
  materials.light = new THREE.MeshBasicMaterial({ color: 0xffffff });
  return materials;
}

/** A layer plus the parts that rise from it when it comes into focus. */
class Layer {
  #parts = [];

  constructor(material) {
    this.group = new THREE.Group();
    const slab = new THREE.Mesh(
      new RoundedBoxGeometry(SLAB.size, SLAB.height, SLAB.size, 6, 0.13).translate(0, -SLAB.height / 2, 0),
      material,
    );
    this.#mount(slab);
  }

  #mount(mesh) {
    mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  #rise(mesh, x, z, y) {
    mesh.position.set(x, y, z);
    // Parts nearer the front corner move first: a stagger that reads as a wave.
    this.#parts.push({ mesh, delay: (4 - x - z) / 8 });
    return this.#mount(mesh);
  }

  box(material, [w, h, d], [x, z], { y = 0, radius = 0.06 } = {}) {
    const r = Math.min(radius, h / 2.01, w / 2.01, d / 2.01);
    const geometry = new RoundedBoxGeometry(w, h, d, 3, r).translate(0, h / 2, 0);
    return this.#rise(new THREE.Mesh(geometry, material), x, z, y);
  }

  cylinder(material, radius, h, [x, z], y = 0) {
    const bevel = Math.min(0.04, h / 3);
    const profile = [[0, 0], [radius, 0], [radius, h - bevel], [radius - bevel * 0.3, h - bevel * 0.3], [radius - bevel, h], [0, h]]
      .map(([px, py]) => new THREE.Vector2(px, py));
    return this.#rise(new THREE.Mesh(new THREE.LatheGeometry(profile, 48), material), x, z, y);
  }

  dot(material, radius, [x, y, z] = [0, 0, 0]) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 20, 14), material);
    mesh.position.set(x, y, z);
    this.group.add(mesh);
    return mesh;
  }

  pose(focus) {
    for (const { mesh, delay } of this.#parts) {
      const t = smoothstep(clamp(focus * 1.6 - delay * 0.6));
      mesh.scale.y = lerp(0.4, 1, t);
      mesh.position.y = (mesh.userData.y ??= mesh.position.y) * mesh.scale.y;
    }
  }
}

function interfaceLayer(m) {
  const layer = new Layer(m.white);
  layer.box(m.blue, [3.5, 0.1, 3.5], [0, 0]);                                    // screen
  layer.box(m.white, [3.3, 0.08, 0.36], [0, -1.47], { y: 0.1 });                 // title bar
  [m.coral, m.yellow, m.sky].forEach((c, i) => layer.cylinder(c, 0.075, 0.07, [-1.45 + i * 0.24, -1.47], 0.18));
  layer.box(m.sky, [0.72, 0.12, 2.72], [-1.29, 0.24], { y: 0.1 });               // sidebar
  for (let i = 0; i < 5; i++) layer.box(m.white, [0.46, 0.06, 0.12], [-1.29, -0.85 + i * 0.36], { y: 0.22 });
  layer.box(m.white, [2.36, 0.34, 1.16], [0.45, -0.55], { y: 0.1 });             // main card
  [0.32, 0.5, 0.4, 0.68, 0.82].forEach((h, i) =>                                 // chart
    layer.box(i === 4 ? m.coral : m.blue, [0.24, h, 0.24], [-0.36 + i * 0.4, -0.55], { y: 0.44 }));
  layer.box(m.white, [1.1, 0.24, 1.3], [-0.18, 0.93], { y: 0.1 });               // small cards
  layer.box(m.sky, [0.72, 0.08, 0.5], [-0.18, 0.68], { y: 0.34 });
  layer.box(m.blue, [0.72, 0.05, 0.1], [-0.18, 1.12], { y: 0.34 });
  layer.box(m.blue, [0.72, 0.05, 0.1], [-0.18, 1.32], { y: 0.34 });
  layer.box(m.yellow, [1.1, 0.24, 0.76], [1.08, 0.66], { y: 0.1 });
  const button = layer.box(m.coral, [1.1, 0.3, 0.4], [1.08, 1.38], { y: 0.1, radius: 0.12 });
  return {
    group: layer.group,
    tick(time, focus) {
      layer.pose(focus);
      // The call to action is pressed once every four seconds; the press sends the request.
      const press = Math.exp(-(((time % 4) - 0.4) ** 2) * 40);
      button.scale.y *= 1 - 0.45 * press * focus;
    },
  };
}

function apiLayer(m) {
  const layer = new Layer(m.coral);
  const nodes = [[-1.35, -1.35], [0, -1.45], [1.35, -1.35], [-1.45, 0.1], [1.45, 0.1], [-1.25, 1.4], [1.25, 1.4]];
  for (const [x, z] of nodes) {
    const track = layer.box(m.white, [Math.hypot(x, z), 0.05, 0.07], [x / 2, z / 2], { radius: 0.02 });
    track.rotation.y = -Math.atan2(z, x);
  }
  layer.box(m.coralDeep, [1.36, 0.16, 1.36], [0, 0], { radius: 0.08 });           // gateway
  layer.box(m.white, [1.04, 0.5, 1.04], [0, 0], { y: 0.16, radius: 0.14 });
  layer.box(m.ink, [0.62, 0.1, 0.62], [0, 0], { y: 0.66 });
  nodes.forEach(([x, z], i) => {
    layer.box(m.coralDeep, [0.72, 0.1, 0.72], [x, z]);
    layer.box(i % 3 === 0 ? m.yellow : m.white, [0.5, 0.26 + (i % 3) * 0.13, 0.5], [x, z], { y: 0.1, radius: 0.09 });
  });
  const pulses = nodes.map(() => layer.dot(m.light, 0.07));
  return {
    group: layer.group,
    tick(time, focus) {
      layer.pose(focus);
      pulses.forEach((pulse, i) => {
        const phase = (time * 0.45 + i * 0.37) % 2;
        const t = smoothstep(phase < 1 ? phase : 2 - phase);
        pulse.position.set(nodes[i][0] * t, 0.08, nodes[i][1] * t);
      });
    },
  };
}

function dataLayer(m) {
  const layer = new Layer(m.yellow);
  const database = ([x, z], radius, discs, body) => {
    layer.cylinder(m.yellowDeep, radius + 0.14, 0.07, [x, z]);
    for (let i = 0; i < discs; i++) {
      layer.cylinder(body, radius, 0.26, [x, z], 0.07 + i * 0.32);
      if (i < discs - 1) layer.cylinder(m.ink, radius - 0.06, 0.06, [x, z], 0.33 + i * 0.32);
    }
  };
  database([-0.85, -0.85], 0.78, 4, m.white);
  database([1.05, -1], 0.56, 3, m.blue);
  database([-1.05, 1.05], 0.56, 2, m.coral);
  layer.box(m.ink, [1.7, 0.1, 1.7], [0.85, 0.85], { radius: 0.05 });              // cache
  const cells = [];
  for (let i = 0; i < 16; i++) {
    const at = [0.28 + (i % 4) * 0.38, 0.28 + Math.floor(i / 4) * 0.38];
    cells.push(layer.box([5, 10, 3].includes(i) ? m.coral : m.white, [0.3, 0.2, 0.3], at, { y: 0.1, radius: 0.05 }));
  }
  return {
    group: layer.group,
    tick(time, focus) {
      layer.pose(focus);
      cells.forEach((cell, i) => {
        const wave = Math.sin(time * 1.8 - (i % 4) * 0.7 - Math.floor(i / 4) * 0.5);
        cell.scale.y *= 1 + 0.7 * focus * Math.max(0, wave);
      });
    },
  };
}

function infrastructureLayer(m) {
  const layer = new Layer(m.ink);
  const lamps = [];
  const container = (material, [x, z], y = 0) => {
    layer.box(material, [1.55, 0.52, 0.72], [x, z], { y, radius: 0.05 });
    for (let i = 0; i < 6; i++) layer.box(material, [0.09, 0.44, 0.78], [x - 0.6 + i * 0.24, z], { y: y + 0.04, radius: 0.03 });
    return [x + 0.7, y, z];
  };
  container(m.blue, [-0.95, -1.3]);
  container(m.white, [-0.95, -1.3], 0.54);
  container(m.yellow, [-0.95, -0.3]);
  container(m.coral, [-0.95, 0.7]);
  container(m.sky, [-0.95, 0.7], 0.54);
  for (let rack = 0; rack < 2; rack++) {
    const z = -1 + rack * 1.35;
    for (let unit = 0; unit < 4; unit++) {
      layer.box(unit % 2 ? m.inkSoft : m.white, [1.2, 0.24, 1.05], [1, z], { y: 0.02 + unit * 0.28, radius: 0.04 });
      for (let k = 0; k < 3; k++) {
        const lamp = layer.dot(m.light.clone(), 0.035);
        lamp.userData = { x: 1.6, y: 0.14 + unit * 0.28, z: z + 0.36 - k * 0.14, seed: rack * 5 + unit * 1.7 + k * 2.3, on: new THREE.Color(k ? 0x7dffb0 : 0xffc02e) };
        lamps.push(lamp);
      }
    }
  }
  layer.box(m.inkSoft, [3.3, 0.06, 0.34], [0, 1.55], { radius: 0.03 });           // pipeline
  const jobs = [0, 1, 2].map(() => layer.box(m.coral, [0.3, 0.2, 0.2], [0, 1.55], { y: 0.06 }));
  return {
    group: layer.group,
    tick(time, focus) {
      layer.pose(focus);
      const lift = lerp(0.4, 1, smoothstep(focus));
      for (const lamp of lamps) {
        const { x, y, z, seed, on } = lamp.userData;
        lamp.position.set(x, y * lift, z);
        lamp.material.color.copy(on).multiplyScalar(Math.sin(time * 3 + seed * 4) > -0.3 ? 1 : 0.25);
      }
      jobs.forEach((job, i) => {
        const t = (time * 0.16 + i / 3) % 1;
        job.position.x = lerp(-1.45, 1.45, t);
        job.scale.x = job.scale.z = smoothstep(Math.min(t, 1 - t) * 10) || 0.001;
      });
    },
  };
}

/** Top to bottom, in the same order as LAYERS in timeline.js. */
export function createLayers() {
  const m = createMaterials();
  return [interfaceLayer(m), apiLayer(m), dataLayer(m), infrastructureLayer(m)];
}
