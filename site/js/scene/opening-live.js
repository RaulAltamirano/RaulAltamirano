/**
 * Lightweight immediate atmospheric motion layer over the pixel-matched
 * Cycles opening plate (`shipyard-hero.webp`), delivering a soft Gaussian
 * volumetric Fresnel sweep + lantern breath during first paint until the live
 * Three.js bay takes over automatically on idle (or staying active cleanly
 * under Save-Data / low-end devices).
 *
 * Round 3 fix: removed the clipped water ellipse completely so there is ZERO
 * dark oval edge behind the hero title.
 */

const IMG_W = 1600;
const IMG_H = 1000;
const LANTERN_U = 0.6763;
const LANTERN_V = 0.3683;

function mapCoverPoint(u, v, vw, vh, objX = 0.5, objY = 0.5) {
  const scale = Math.max(vw / IMG_W, vh / IMG_H);
  const rw = IMG_W * scale;
  const rh = IMG_H * scale;
  const ox = (vw - rw) * objX;
  const oy = (vh - rh) * objY;
  return { x: ox + u * rw, y: oy + v * rh, scale };
}

function createSoftBeamSprite() {
  const sw = 640;
  const sh = 260;
  const c = document.createElement('canvas');
  c.width = sw;
  c.height = sh;
  const g = c.getContext('2d');
  if (!g) return c;

  const cy = sh * 0.5;
  g.save();
  g.filter = 'blur(24px)';
  const grad = g.createLinearGradient(24, cy, sw - 20, cy);
  grad.addColorStop(0.0, 'rgba(255, 228, 174, 0.64)');
  grad.addColorStop(0.24, 'rgba(235, 170, 86, 0.34)');
  grad.addColorStop(0.62, 'rgba(216, 148, 68, 0.10)');
  grad.addColorStop(1.0, 'rgba(216, 148, 68, 0)');
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(26, cy - 6);
  g.lineTo(sw - 18, 28);
  g.lineTo(sw - 18, sh - 28);
  g.lineTo(26, cy + 6);
  g.closePath();
  g.fill();
  g.restore();
  return c;
}

export function createOpeningAtmosphere(canvas, { isPaused, getObjectPosition }) {
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return { refresh() {}, stop() {} };

  const beamSprite = createSoftBeamSprite();

  let w = 0;
  let h = 0;
  let time = 0;
  let frame = 0;
  let last = 0;
  let onScreen = true;
  let active = true;

  function resize() {
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    if (!cw || !ch) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    w = Math.max(1, Math.round(cw * dpr));
    h = Math.max(1, Math.round(ch * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }

  function renderFrame() {
    if (!w || !h) return;
    ctx.clearRect(0, 0, w, h);

    const [objX, objY] = getObjectPosition ? getObjectPosition() : [0.5, 0.5];
    const lp = mapCoverPoint(LANTERN_U, LANTERN_V, w, h, objX, objY);

    // Seamless 18-second full-phase Fresnel sweep across the misty sky
    const cycle = (time / 18.0) * Math.PI * 2;
    const sweep = Math.sin(cycle);
    const baseAngle = Math.PI + 0.05 + sweep * 0.24;
    const beamLen = Math.max(w, h) * 0.72;
    const beamH = beamLen * (260 / 640);

    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    // Primary ultra-soft Gaussian volumetric Fresnel beam
    ctx.save();
    ctx.translate(lp.x, lp.y);
    ctx.rotate(baseAngle);
    ctx.globalAlpha = 0.74 + 0.18 * Math.cos(cycle);
    ctx.drawImage(beamSprite, -beamLen * 0.04, -beamH * 0.5, beamLen, beamH);
    ctx.restore();

    // Counter-beam on the opposite side of the lens
    ctx.save();
    ctx.translate(lp.x, lp.y);
    ctx.rotate(baseAngle + Math.PI);
    ctx.globalAlpha = 0.36;
    ctx.drawImage(beamSprite, -beamLen * 0.03, -beamH * 0.38, beamLen * 0.65, beamH * 0.76);
    ctx.restore();

    // Warm breathing Fresnel lantern core halo
    const breath = 0.84 + 0.16 * Math.sin(cycle * 2.0);
    const haloR = 54 * lp.scale;
    const hGrad = ctx.createRadialGradient(lp.x, lp.y, 0, lp.x, lp.y, haloR);
    hGrad.addColorStop(0.0, `rgba(255, 240, 206, ${0.44 * breath})`);
    hGrad.addColorStop(0.40, `rgba(235, 168, 82, ${0.20 * breath})`);
    hGrad.addColorStop(1.0, 'rgba(235, 168, 82, 0)');
    ctx.fillStyle = hGrad;
    ctx.beginPath();
    ctx.arc(lp.x, lp.y, haloR, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function tick(now) {
    frame = 0;
    if (!active) return;
    const elapsed = last ? (now - last) / 1000 : 0;
    last = now;
    if (!isPaused()) time += Math.min(elapsed, 0.05);
    renderFrame();
    if (!isPaused() && onScreen && !document.hidden) {
      frame = requestAnimationFrame(tick);
    }
  }

  function sync() {
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
    if (!active || !onScreen || document.hidden) return;
    if (isPaused()) renderFrame();
    else frame = requestAnimationFrame(tick);
  }

  const ac = new AbortController();
  document.addEventListener('visibilitychange', sync, { signal: ac.signal });
  const io = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    sync();
  }, { threshold: 0.01 });
  io.observe(canvas);
  const ro = new ResizeObserver(() => { resize(); sync(); });
  ro.observe(canvas);

  resize();
  sync();

  return {
    refresh: sync,
    stop() {
      active = false;
      cancelAnimationFrame(frame);
      ac.abort();
      io.disconnect();
      ro.disconnect();
    },
  };
}
