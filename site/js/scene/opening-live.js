/**
 * Immediate high-DPI atmospheric motion layer over the pixel-matched Cycles
 * plates (`shipyard-hero.webp` on desktop; dedicated 1080x1920 Retina
 * `shipyard-portrait.webp` on mobile/tablet <= 860 px):
 * - Smooth 18-second volumetric Gaussian Fresnel sweep + counter-beam aligned
 *   to the exact Blender-projected lantern UV in both aspect ratios
 * - Breathing lantern core halo
 * - On portrait mobile/tablet: subtle broken water-crest reflection glints and
 *   gentle drifting coastal mist at native device DPR (up to 3x) and 60 FPS,
 *   keeping the mobile bay razor-sharp and alive without pixelated mobile 3D
 */

const DESKTOP_PLATE = { w: 1600, h: 1000, u: 0.6763, v: 0.3683 };
const PORTRAIT_PLATE = { w: 1080, h: 1920, u: 0.5622, v: 0.3512 };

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
  g.filter = 'blur(24px)';
  const grad = g.createLinearGradient(24, cy, sw - 20, cy);
  grad.addColorStop(0.0, 'rgba(255, 228, 174, 0.62)');
  grad.addColorStop(0.24, 'rgba(235, 170, 86, 0.30)');
  grad.addColorStop(0.62, 'rgba(216, 148, 68, 0.08)');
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

export function createOpeningAtmosphere(canvas, { isPaused, isPortrait, getObjectPosition }) {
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
    // Full native phone DPR (up to 3x) on portrait so beam & water shimmer match the Retina plate!
    const maxDpr = isPortrait && isPortrait() ? 3 : 1.25;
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
    const plate = portrait ? PORTRAIT_PLATE : DESKTOP_PLATE;
    const [objX, objY] = getObjectPosition ? getObjectPosition() : [0.5, 0.5];
    const lp = mapCoverPoint(plate.u, plate.v, plate, w, h, objX, objY);

    // Seamless 18-second full-phase Fresnel sweep across the misty harbor sky
    const cycle = (time / 18.0) * Math.PI * 2;
    const sweep = Math.sin(cycle);
    const baseAngle = Math.PI + 0.04 + sweep * 0.25;
    const beamLen = (portrait ? Math.max(w, h) * 0.64 : Math.max(w, h) * 0.72);
    const beamH = beamLen * (260 / 640);

    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    // Primary ultra-soft Gaussian volumetric Fresnel beam
    ctx.save();
    ctx.translate(lp.x, lp.y);
    ctx.rotate(baseAngle);
    ctx.globalAlpha = 0.72 + 0.18 * Math.cos(cycle);
    ctx.drawImage(beamSprite, -beamLen * 0.04, -beamH * 0.5, beamLen, beamH);
    ctx.restore();

    // Counter-beam on the opposite side of the lens
    ctx.save();
    ctx.translate(lp.x, lp.y);
    ctx.rotate(baseAngle + Math.PI);
    ctx.globalAlpha = 0.34;
    ctx.drawImage(beamSprite, -beamLen * 0.03, -beamH * 0.38, beamLen * 0.62, beamH * 0.76);
    ctx.restore();

    // Warm breathing Fresnel lantern core halo
    const breath = 0.84 + 0.16 * Math.sin(cycle * 2.0);
    const haloR = (portrait ? 66 : 54) * lp.scale;
    const hGrad = ctx.createRadialGradient(lp.x, lp.y, 0, lp.x, lp.y, haloR);
    hGrad.addColorStop(0.0, `rgba(255, 240, 206, ${0.44 * breath})`);
    hGrad.addColorStop(0.40, `rgba(235, 168, 82, ${0.20 * breath})`);
    hGrad.addColorStop(1.0, 'rgba(235, 168, 82, 0)');
    ctx.fillStyle = hGrad;
    ctx.beginPath();
    ctx.arc(lp.x, lp.y, haloR, 0, Math.PI * 2);
    ctx.fill();

    // Portrait mode: delicate shimmering water-crest glints & drifting horizon mist (zero beige blotch!)
    if (portrait) {
      // Soft drifting mist ribbon gliding across the distant horizon
      const mistY = lp.oy + 0.40 * lp.rh;
      const mistShift = Math.sin(cycle * 0.5) * w * 0.08;
      const mGrad = ctx.createRadialGradient(
        w * 0.5 + mistShift, mistY, 0,
        w * 0.5 + mistShift, mistY, w * 0.65,
      );
      mGrad.addColorStop(0.0, 'rgba(224, 198, 164, 0.065)');
      mGrad.addColorStop(0.55, 'rgba(210, 184, 152, 0.025)');
      mGrad.addColorStop(1.0, 'rgba(210, 184, 152, 0)');
      ctx.fillStyle = mGrad;
      ctx.fillRect(0, mistY - h * 0.12, w, h * 0.24);

      // Fine broken golden reflection glints dancing on the water below lighthouse & warehouse
      const columns = [
        { u: 0.556, v0: 0.545, v1: 0.685, spread: 24, count: 14, tint: [255, 226, 170] },
        { u: 0.305, v0: 0.530, v1: 0.615, spread: 16, count: 7, tint: [248, 202, 130] },
      ];
      for (const col of columns) {
        const cx = lp.ox + col.u * lp.rw;
        for (let i = 0; i < col.count; i++) {
          const frac = i / Math.max(1, col.count - 1);
          const wy = lp.oy + (col.v0 + frac * (col.v1 - col.v0)) * lp.rh;
          const wave = Math.sin(time * (1.35 + (i % 4) * 0.28) + i * 2.13);
          const crest = Math.max(0, wave);
          const sparkle = crest * crest;
          if (sparkle < 0.08) continue;
          const dx = Math.cos(time * 0.85 + i * 1.7) * col.spread * (0.4 + 0.6 * frac) * lp.scale;
          const gw = (10 + (i % 3) * 8) * (0.7 + 0.5 * frac) * lp.scale;
          const gh = Math.max(1.2, 2.0 * lp.scale);
          const alpha = sparkle * (1.0 - frac * 0.55) * 0.26;
          ctx.fillStyle = `rgba(${col.tint[0]}, ${col.tint[1]}, ${col.tint[2]}, ${alpha.toFixed(3)})`;
          ctx.fillRect(cx + dx - gw * 0.5, wy, gw, gh);
        }
      }
    }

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
