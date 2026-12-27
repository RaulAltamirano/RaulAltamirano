/**
 * Minimal, zero-dependency glTF 2.0 binary (.glb) loader for Three.js.
 * Supports PBR metallic-roughness + ORM textures, EXT_texture_webp,
 * KHR_materials_emissive_strength, interleaved bufferViews, and node hierarchies.
 */
import * as THREE from 'three';

const COMPONENT_ARRAY = {
  5120: Int8Array,
  5121: Uint8Array,
  5122: Int16Array,
  5123: Uint16Array,
  5125: Uint32Array,
  5126: Float32Array,
};

const TYPE_SIZE = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16,
};

const FILTER_MAP = {
  9728: THREE.NearestFilter,
  9729: THREE.LinearFilter,
  9984: THREE.NearestMipmapNearestFilter,
  9985: THREE.LinearMipmapNearestFilter,
  9986: THREE.NearestMipmapLinearFilter,
  9987: THREE.LinearMipmapLinearFilter,
};

const WRAP_MAP = {
  33071: THREE.ClampToEdgeWrapping,
  33648: THREE.MirroredRepeatWrapping,
  10497: THREE.RepeatWrapping,
};

function parseGlbBuffer(buffer) {
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== 0x46546c67) {
    throw new Error('Not a valid GLB file');
  }
  const totalLen = view.getUint32(8, true);
  let offset = 12;
  let gltf = null;
  let bin = null;

  while (offset < totalLen) {
    const chunkLen = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    const chunkStart = offset + 8;
    if (chunkType === 0x4e4f534a) {
      const jsonBytes = new Uint8Array(buffer, chunkStart, chunkLen);
      gltf = JSON.parse(new TextDecoder().decode(jsonBytes));
    } else if (chunkType === 0x004e4942) {
      bin = buffer.slice(chunkStart, chunkStart + chunkLen);
    }
    offset = chunkStart + chunkLen;
  }
  if (!gltf || !bin) throw new Error('Incomplete GLB chunks');
  return { gltf, bin };
}

function readAccessor(gltf, bin, index) {
  const acc = gltf.accessors[index];
  const bv = gltf.bufferViews[acc.bufferView];
  const Typed = COMPONENT_ARRAY[acc.componentType];
  const itemSize = TYPE_SIZE[acc.type];
  const byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const elemBytes = Typed.BYTES_PER_ELEMENT;
  const stride = bv.byteStride || itemSize * elemBytes;

  let array;
  if (stride === itemSize * elemBytes) {
    array = new Typed(bin, byteOffset, acc.count * itemSize);
  } else {
    array = new Typed(acc.count * itemSize);
    const dv = new DataView(bin);
    for (let i = 0; i < acc.count; i++) {
      const base = byteOffset + i * stride;
      for (let j = 0; j < itemSize; j++) {
        const at = base + j * elemBytes;
        switch (acc.componentType) {
          case 5120: array[i * itemSize + j] = dv.getInt8(at); break;
          case 5121: array[i * itemSize + j] = dv.getUint8(at); break;
          case 5122: array[i * itemSize + j] = dv.getInt16(at, true); break;
          case 5123: array[i * itemSize + j] = dv.getUint16(at, true); break;
          case 5125: array[i * itemSize + j] = dv.getUint32(at, true); break;
          case 5126: array[i * itemSize + j] = dv.getFloat32(at, true); break;
        }
      }
    }
  }
  return new THREE.BufferAttribute(array, itemSize, Boolean(acc.normalized));
}

async function decodeImages(gltf, bin) {
  const images = gltf.images || [];
  return Promise.all(images.map(async (imgDef) => {
    const bv = gltf.bufferViews[imgDef.bufferView];
    const slice = bin.slice(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
    const blob = new Blob([slice], { type: imgDef.mimeType || 'image/webp' });
    if (typeof createImageBitmap === 'function') {
      return createImageBitmap(blob, { imageOrientation: 'none' });
    }
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }));
}

function makeTexture(gltf, decodedImages, texInfo, colorSpace, cache) {
  if (!texInfo) return null;
  const key = `${texInfo.index}:${colorSpace}`;
  if (cache.has(key)) return cache.get(key);

  const texDef = gltf.textures[texInfo.index];
  const imgIdx = texDef.extensions?.EXT_texture_webp?.source ?? texDef.source;
  const bitmap = decodedImages[imgIdx];
  const tex = new THREE.Texture(bitmap);
  tex.flipY = false;
  tex.colorSpace = colorSpace;

  const sampler = texDef.sampler !== undefined ? gltf.samplers?.[texDef.sampler] : null;
  tex.magFilter = FILTER_MAP[sampler?.magFilter] || THREE.LinearFilter;
  tex.minFilter = FILTER_MAP[sampler?.minFilter] || THREE.LinearMipmapLinearFilter;
  tex.wrapS = WRAP_MAP[sampler?.wrapS] || THREE.RepeatWrapping;
  tex.wrapT = WRAP_MAP[sampler?.wrapT] || THREE.RepeatWrapping;
  tex.anisotropy = 2;
  tex.needsUpdate = true;

  cache.set(key, tex);
  return tex;
}

function buildMaterials(gltf, decodedImages, texCache) {
  const mats = gltf.materials || [];
  return mats.map((m) => {
    const pbr = m.pbrMetallicRoughness || {};
    const params = {
      name: m.name || '',
      roughness: pbr.roughnessFactor ?? 1.0,
      metalness: pbr.metallicFactor ?? 1.0,
      side: m.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    };

    if (pbr.baseColorFactor) {
      const [r, g, b, a] = pbr.baseColorFactor;
      params.color = new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);
      if (a < 1) params.opacity = a;
    } else {
      params.color = new THREE.Color(0xffffff);
    }

    const baseTex = makeTexture(gltf, decodedImages, pbr.baseColorTexture, THREE.SRGBColorSpace, texCache);
    if (baseTex) params.map = baseTex;

    const mrTex = makeTexture(gltf, decodedImages, pbr.metallicRoughnessTexture, THREE.NoColorSpace, texCache);
    if (mrTex) {
      params.metalnessMap = mrTex;
      params.roughnessMap = mrTex;
    }

    const occTex = makeTexture(gltf, decodedImages, m.occlusionTexture, THREE.NoColorSpace, texCache);
    if (occTex) {
      params.aoMap = occTex;
      params.aoMapIntensity = m.occlusionTexture.strength ?? 0.65;
    }

    const normTex = makeTexture(gltf, decodedImages, m.normalTexture, THREE.NoColorSpace, texCache);
    if (normTex) {
      params.normalMap = normTex;
      const s = m.normalTexture.scale ?? 1.0;
      params.normalScale = new THREE.Vector2(s, s);
    }

    if (m.emissiveFactor) {
      const [er, eg, eb] = m.emissiveFactor;
      params.emissive = new THREE.Color().setRGB(er, eg, eb, THREE.LinearSRGBColorSpace);
    }
    const emTex = makeTexture(gltf, decodedImages, m.emissiveTexture, THREE.SRGBColorSpace, texCache);
    if (emTex) {
      params.emissiveMap = emTex;
      if (!params.emissive) params.emissive = new THREE.Color(0xffffff);
    }
    const emStrength = m.extensions?.KHR_materials_emissive_strength?.emissiveStrength;
    if (emStrength !== undefined) {
      params.emissiveIntensity = Math.min(emStrength, 4.0);
    } else if (emTex) {
      params.emissiveIntensity = 1.6;
    }

    if (m.alphaMode === 'BLEND') {
      params.transparent = true;
      params.depthWrite = false;
    } else if (m.alphaMode === 'MASK') {
      params.alphaTest = m.alphaCutoff ?? 0.5;
    }

    return new THREE.MeshStandardMaterial(params);
  });
}

function buildMesh(gltf, bin, meshIndex, materials, defaultMat) {
  const meshDef = gltf.meshes[meshIndex];
  const group = new THREE.Group();
  group.name = meshDef.name || `Mesh_${meshIndex}`;

  for (const prim of meshDef.primitives) {
    const geo = new THREE.BufferGeometry();
    const attrs = prim.attributes;
    if (attrs.POSITION !== undefined) geo.setAttribute('position', readAccessor(gltf, bin, attrs.POSITION));
    if (attrs.NORMAL !== undefined) geo.setAttribute('normal', readAccessor(gltf, bin, attrs.NORMAL));
    if (attrs.TEXCOORD_0 !== undefined) {
      const uv = readAccessor(gltf, bin, attrs.TEXCOORD_0);
      geo.setAttribute('uv', uv);
      // Duplicate UV channel to uv1 for aoMap support
      geo.setAttribute('uv1', uv);
    }
    if (attrs.TEXCOORD_1 !== undefined) geo.setAttribute('uv1', readAccessor(gltf, bin, attrs.TEXCOORD_1));
    if (prim.indices !== undefined) geo.setIndex(readAccessor(gltf, bin, prim.indices));
    if (!attrs.NORMAL) geo.computeVertexNormals();

    const mat = prim.material !== undefined ? materials[prim.material] : defaultMat;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = !mat.transparent;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group.children.length === 1 ? group.children[0] : group;
}

function buildNode(gltf, bin, nodeIndex, materials, defaultMat) {
  const def = gltf.nodes[nodeIndex];
  const obj = def.mesh !== undefined
    ? buildMesh(gltf, bin, def.mesh, materials, defaultMat)
    : new THREE.Group();
  obj.name = def.name || `Node_${nodeIndex}`;

  if (def.matrix) {
    const m = new THREE.Matrix4().fromArray(def.matrix);
    m.decompose(obj.position, obj.quaternion, obj.scale);
  } else {
    if (def.translation) obj.position.fromArray(def.translation);
    if (def.rotation) obj.quaternion.fromArray(def.rotation);
    if (def.scale) obj.scale.fromArray(def.scale);
  }

  for (const childIdx of def.children || []) {
    obj.add(buildNode(gltf, bin, childIdx, materials, defaultMat));
  }
  return obj;
}

export async function loadGLB(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Failed to fetch ${url}: ${response.status}`);
  const buffer = await response.arrayBuffer();
  const { gltf, bin } = parseGlbBuffer(buffer);
  const decodedImages = await decodeImages(gltf, bin);
  const texCache = new Map();
  const materials = buildMaterials(gltf, decodedImages, texCache);
  const defaultMat = new THREE.MeshStandardMaterial({ color: 0xb8b0a2, roughness: 0.7 });

  const root = new THREE.Group();
  const sceneIdx = gltf.scene ?? 0;
  const sceneDef = gltf.scenes?.[sceneIdx];
  for (const nodeIdx of sceneDef?.nodes || []) {
    root.add(buildNode(gltf, bin, nodeIdx, materials, defaultMat));
  }
  return { scene: root, materials, textures: [...texCache.values()] };
}
