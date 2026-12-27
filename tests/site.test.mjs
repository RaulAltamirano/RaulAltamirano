import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const ROOT = path.resolve(import.meta.dirname, '..');
const SITE = path.join(ROOT, 'site');

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function walkFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

function isBlueHex(hex) {
  let raw = hex.slice(1);
  if (raw.length === 3) raw = raw.split('').map((c) => c + c).join('');
  if (raw.length !== 6 && raw.length !== 8) return false;
  const r = parseInt(raw.slice(0, 2), 16);
  const g = parseInt(raw.slice(2, 4), 16);
  const b = parseInt(raw.slice(4, 6), 16);
  return b > r + 24 && b > g + 18;
}

test('site has no CDN dependencies and uses relative paths for /RaulAltamirano/', () => {
  const html = read('site/index.html');
  assert.doesNotMatch(html, /https?:\/\/(cdn|unpkg|jsdelivr|fonts\.googleapis|cdnjs)/i);

  const assetRefs = [...html.matchAll(/(?:href|src)="(\.\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(assetRefs.length >= 8, 'expected local relative asset references');
  for (const ref of assetRefs) {
    const target = path.join(SITE, ref);
    assert.ok(fs.existsSync(target), `missing referenced site asset: ${ref}`);
  }
  assert.doesNotMatch(html, /(?:href|src)="\/(?:assets|css|js|vendor)\//, 'root-absolute asset path breaks subpath deploy');
});

test('palette contains zero blue across CSS, favicon, theme-color, and hero SVGs', () => {
  const files = [
    'site/css/styles.css',
    'site/assets/icon.svg',
    'assets/hero.svg',
    'assets/hero-static.svg',
  ];
  for (const rel of files) {
    const text = read(rel);
    const hexes = text.match(/#[0-9a-fA-F]{3,8}\b/g) || [];
    const blues = hexes.filter(isBlueHex);
    assert.deepEqual(blues, [], `blue color(s) found in ${rel}: ${blues.join(', ')}`);
  }
  const html = read('site/index.html');
  const theme = html.match(/name="theme-color" content="(#[0-9a-fA-F]+)"/);
  assert.ok(theme, 'missing theme-color meta tag');
  assert.equal(isBlueHex(theme[1]), false, `theme-color must not be blue: ${theme[1]}`);
});

test('site stays within first-view (<= 1 MB) and total (<= 6 MB) byte budgets', () => {
  const firstViewFiles = [
    'site/index.html',
    'site/css/styles.css',
    'site/assets/schibsted-grotesk.woff2',
    'site/assets/shipyard-opening.webp',
    'site/assets/icon.svg',
    'site/js/main.js',
    'site/js/motion.js',
  ];
  const firstBytes = firstViewFiles.reduce((sum, f) => sum + fs.statSync(path.join(ROOT, f)).size, 0);
  assert.ok(firstBytes <= 1024 * 1024, `first-view payload too large: ${firstBytes} bytes`);

  const siteFiles = walkFiles(SITE).filter((f) => !f.endsWith('social.png') && !f.endsWith('package.json'));
  const totalBytes = siteFiles.reduce((sum, f) => sum + fs.statSync(f).size, 0);
  assert.ok(totalBytes <= 6 * 1024 * 1024, `total site payload too large: ${totalBytes} bytes`);
});

test('content, privacy, and disclaimer rules are honored in site and README', () => {
  const html = read('site/index.html');
  const readme = read('README.md');

  for (const doc of [html, readme]) {
    assert.match(doc, /Shipyard/);
    assert.match(doc, /in development/i);
    assert.match(doc, /Qobuz Player/);
    assert.match(doc, /unofficial, personal project/i);
    assert.match(doc, /SyntiIQ/);
    assert.match(doc, /Ritmo/);
    assert.match(doc, /War room/);
    assert.match(doc, /Rust/);
    assert.match(doc, /Svelte/);
    assert.match(doc, /altamirano\.developer@gmail\.com/);
    assert.match(doc, /leetcode\.com\/RaulAltamirano/);
    assert.match(doc, /codewars\.com\/users\/lPacman/);
    assert.match(doc, /linkedin\.com\/in\/ra%C3%BAl-altamirano-lozano-954281247/);

    // Forbidden private or disallowed references
    assert.doesNotMatch(doc, /ACME-|PERS-|qobuz-dl|~\/Music|download/i);
    assert.doesNotMatch(doc, /github\.com\/RaulAltamirano\/(shipyard|qobuz)/i);
  }
});

test('accessibility, reduced-motion, and no-JS semantics are present', () => {
  const html = read('site/index.html');
  const css = read('site/css/styles.css');

  assert.match(html, /<noscript>/);
  assert.match(html, /class="skip"/);
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  assert.match(html, /id="motion-toggle"[^>]*aria-pressed/);
  assert.match(html, /<header\b/);
  assert.match(html, /<nav\b[^>]*aria-label/);
  assert.match(html, /<main\b/);
  assert.match(html, /<footer\b/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});

test('README hero SVGs provide animated and static reduced-motion variants with no scripts', () => {
  const readme = read('README.md');
  const anim = read('assets/hero.svg');
  const stat = read('assets/hero-static.svg');

  assert.match(readme, /prefers-reduced-motion:\s*reduce[\s\S]*assets\/hero-static\.svg/);
  assert.match(readme, /assets\/hero\.svg/);
  assert.match(anim, /<animate/);
  assert.doesNotMatch(stat, /<animate/);
  assert.doesNotMatch(anim, /<script/i);
  assert.doesNotMatch(stat, /<script/i);
});

test('Shipyard GLB models are valid standard glTF 2.0 binaries without meshopt/Draco', () => {
  for (const name of ['faro.glb', 'nave_trabajo.glb', 'remolcador.glb']) {
    const buf = fs.readFileSync(path.join(SITE, 'assets/models', name));
    assert.equal(buf.toString('ascii', 0, 4), 'glTF', `${name} invalid GLB magic`);
    assert.equal(buf.readUInt32LE(4), 2, `${name} must be glTF version 2`);
    const jsonLen = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
    const exts = gltf.extensionsUsed || [];
    assert.equal(exts.includes('EXT_meshopt_compression'), false, `${name} still uses meshopt`);
    assert.equal(exts.includes('KHR_draco_mesh_compression'), false, `${name} uses Draco`);
  }
});
