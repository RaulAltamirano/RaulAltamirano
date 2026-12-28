/**
 * Lightweight high-DPI atmospheric motion layer over the pixel-matched Cycles
 * plates:
 * - Desktop opening (`shipyard-hero.webp`, 1600x1000) until live WebGL mounts
 * - Portrait opening (`shipyard-portrait.webp`, 1080x1920) on <= 860 px
 * - Portrait Shipyard close-up (`shipyard-closeup-portrait.webp`, 1170x900) on <= 860 px
 *
 * Round 6 upgrades:
 * - Strict visibility gating excluding the fixed 64 px header (so ONLY ONE loop runs per section!)
 * - Soft tapered elliptical radial water-glint sprite (ZERO rectangular `fillRect` artifacts!)
 * - Richer, clearly legible Fresnel beam sweep, lantern breath, mist drift, and water shimmer at 60 FPS
 */

const PLATES = {
  desktop: { w: 1600, h: 1000, u: 0.6763, v: 0.3683 },
  portrait: { w: 1080, h: 1920, u: 0.5622, v: 0.3512 },
  closeup: { w: 1170, h: 900, u: 0.5141, v: 0.3116 },
};

function mapCoverPoint(u, v, plate, vw, vh, objX = 0.5, objY = 0.5) {
  const scale = Math.max(vw / plate.w, vh / plate.h);
  const rw = plate.w * scale;
  const rh = plate.h * scale;
  const ox = (vw - rw) * objX;
  const oy = (vh - rh) * objY;
  return { x: ox + u * rw, y: oy + v * rh, scale, ox, oy, rw, rh };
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
  g.filter = 'blur(22px)';
  const grad = g.createLinearGradient(24, cy, sw - 20, cy);
  grad.addColorStop(0.0, 'rgba(255, 232, 182, 0.78)');
  grad.addColorStop(0.24, 'rgba(238, 174, 88, 0.42)');
  grad.addColorStop(0.60, 'rgba(216, 148, 68, 0.14)');
  grad.addColorStop(1.0, 'rgba(216, 148, 68, 0)');
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(24, cy - 7);
  g.lineTo(sw - 18, 22);
  g.lineTo(sw - 18, sh - 22);
  g.lineTo(24, cy + 7);
  g.closePath();
  g.fill();
  g.restore();
  return c;
}

/** Pre-baked organic tapered elliptical glint (ZERO hard rectangular edges!). */
function createSoftGlintSprite() {
  const sw = 64;
  const sh = 16;
  const c = document.createElement('canvas');
  c.width = sw;
  c.height = sh;
  const g = c.getContext('2d');
  if (!g) return c;

  g.save();
  g.translate(sw * 0.5, sh * 0.5);
  g.scale(1.0, sh / sw);
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, sw * 0.5);
  grad.addColorStop(0.0, 'rgba(255, 232, 180, 0.92)');
  grad.addColorStop(0.45, 'rgba(242, 184, 102, 0.42)');
  grad.addColorStop(1.0, 'rgba(242, 184, 102, 0)');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(0, 0, sw * 0.5, 0, Math.PI * 2);
  g.fill();
  g.restore();
  return c;
}

export function createOpeningAtmosphere(
  canvas,
  { isPaused, isPortrait, plateKind = 'opening', getObjectPosition, onlyWhenPortrait = false },
) {
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return { refresh() {}, stop() {} };

  const beamSprite = createSoftBeamSprite();
  const glintSprite = createSoftGlintSprite();

  let w = 0;
  let h = 0;
  let time = plateKind === 'closeup' ? 4.5 : 0;
  let frame = 0;
  let last = 0;
  let onScreen = false;
  let active = true;

  function isActuallyVisible() {
    if (onlyWhenPortrait && !(isPortrait && isPortrait())) return false;
    const r = canvas.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const headerH = document.querySelector('#site-header')?.offsetHeight || 64;
    return r.bottom > headerH + 2 && r.top < window.innerHeight;
  }

  function resize() {
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    if (!cw || !ch) return;
    const portrait = Boolean(isPortrait && isPortrait());
    const maxDpr = portrait ? 2.5 : 1.25;
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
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

    const portrait = Boolean(isPortrait && isPortrait());
    if (onlyWhenPortrait && !portrait) return;

    const plate = plateKind === 'closeup'
      ? PLATES.closeup
      : (portrait ? PLATES.portrait : PLATES.desktop);
    const [objX, objY] = getObjectPosition ? getObjectPosition() : [0.5, 0.5];
    const lp = mapCoverPoint(plate.u, plate.v, plate, w, h, objX, objY);

    // Seamless 14-second sweeping Fresnel cycle (clearly visible, calm, hypnotic)
    const cycle = (time / 14.0) * Math.PI * 2;
    const sweep = Math.sin(cycle);
    const baseAngle = Math.PI + 0.03 + sweep * 0.36;
    const beamLen = plateKind === 'closeup'
      ? w * 0.72
      : (portrait ? Math.max(w, h) * 0.66 : Math.max(w, h) * 0.72);
    const beamH = beamLen * (260 / 640);

    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    // Primary ultra-soft Gaussian volumetric Fresnel beam
    ctx.save();
    ctx.translate(lp.x, lp.y);
    ctx.rotate(baseAngle);
    ctx.globalAlpha = 0.80 + 0.20 * Math.cos(cycle);
    ctx.drawImage(beamSprite, -beamLen * 0.04, -beamH * 0.5, beamLen, beamH);
    ctx.restore();

    // Counter-beam on the opposite side of the lens
    ctx.save();
    ctx.translate(lp.x, lp.y);
    ctx.rotate(baseAngle + Math.PI);
    ctx.globalAlpha = 0.48 + 0.14 * Math.sin(cycle);
    ctx.drawImage(beamSprite, -beamLen * 0.03, -beamH * 0.42, beamLen * 0.68, beamH * 0.84);
    ctx.restore();

    // Warm breathing Fresnel lantern core halo
    const breath = 0.82 + 0.18 * Math.sin(cycle * 2.0);
    const haloR = (plateKind === 'closeup' ? 88 : portrait ? 76 : 56) * lp.scale;
    const hGrad = ctx.createRadialGradient(lp.x, lp.y, 0, lp.x, lp.y, haloR);
    hGrad.addColorStop(0.0, `rgba(255, 242, 210, ${0.52 * breath})`);
    hGrad.addColorStop(0.42, `rgba(238, 172, 84, ${0.24 * breath})`);
    hGrad.addColorStop(1.0, 'rgba(238, 172, 84, 0)');
    ctx.fillStyle = hGrad;
    ctx.beginPath();
    ctx.arc(lp.x, lp.y, haloR, 0, Math.PI * 2);
    ctx.fill();

    // Portrait plates: soft drifting coastal mist + organic elliptical water-crest glints (ZERO rectangles!)
    if (portrait) {
      const mistV = plateKind === 'closeup' ? 0.57 : 0.40;
      const mistY = lp.oy + mistV * lp.rh;
      const mistShift = Math.sin(cycle * 0.5) * w * 0.10;
      ctx.save();
      ctx.translate(w * 0.5 + mistShift, mistY);
      ctx.scale(1, 0.26);
      const mistR = w * 0.72;
      const mGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, mistR);
      mGrad.addColorStop(0.0, 'rgba(228, 200, 166, 0.09)');
      mGrad.addColorStop(0.55, 'rgba(212, 184, 152, 0.03)');
      mGrad.addColorStop(1.0, 'rgba(212, 184, 152, 0)');
      ctx.fillStyle = mGrad;
      ctx.beginPath();
      ctx.arc(0, 0, mistR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const columns = plateKind === 'closeup'
        ? [
          { u: 0.515, v0: 0.76, v1: 0.94, spread: 34, count: 10 },
          { u: 0.155, v0: 0.80, v1: 0.96, spread: 26, count: 7 },
        ]
        : [
          { u: 0.556, v0: 0.54, v1: 0.69, spread: 28, count: 14 },
          { u: 0.305, v0: 0.525, v1: 0.62, spread: 18, count: 7 },
        ];

      for (const col of columns) {
        const cx = lp.ox + col.u * lp.rw;
        for (let i = 0; i < col.count; i++) {
          const frac = i / Math.max(1, col.count - 1);
          const wy = lp.oy + (col.v0 + frac * (col.v1 - col.v0)) * lp.rh;
          const wave = Math.sin(time * (1.45 + (i % 4) * 0.30) + i * 2.13);
          const crest = Math.max(0, wave);
          const sparkle = crest * crest;
          if (sparkle < 0.06) continue;
          const dx = Math.cos(time * 0.90 + i * 1.7) * col.spread * (0.4 + 0.6 * frac) * lp.scale;
          const gw = (22 + (i % 3) * 14) * (0.75 + 0.55 * frac) * lp.scale;
          const gh = Math.max(3.5, (5.5 + (i % 2) * 2.5) * lp.scale);
          ctx.globalAlpha = sparkle * (1.0 - frac * 0.45) * 0.42;
          ctx.drawImage(glintSprite, cx + dx - gw * 0.5, wy - gh * 0.5, gw, gh);
        }
      }
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  function tick(now) {
    frame = 0;
    if (!active) return;
    if (!isActuallyVisible()) {
      onScreen = false;
      return;
    }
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
    onScreen = active && isActuallyVisible();
    if (!onScreen || document.hidden) return;
    if (isPaused()) renderFrame();
    else frame = requestAnimationFrame(tick);
  }

  const ac = new AbortController();
  document.addEventListener('visibilitychange', sync, { signal: ac.signal });
  addEventListener('scroll', () => {
    const vis = active && isActuallyVisible();
    if (vis !== onScreen) sync();
  }, { passive: true, signal: ac.signal });

  const io = new IntersectionObserver(([entry]) => {
    onScreen = active && entry.isIntersecting && isActuallyVisible();
    sync();
  }, { rootMargin: '-65px 0px 0px 0px', threshold: 0.01 });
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
