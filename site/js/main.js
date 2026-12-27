/**
 * Portfolio orchestrator:
 * - Adaptive header polarity between limestone gallery & obsidian chambers
 * - Global Pause/Resume motion control synced with prefers-reduced-motion
 * - Lazy-loaded Shipyard 3D bay (Three.js + GLB) & Qobuz Player GLSL visualizers
 * - Accessible copy-email feedback
 */
import { clamp } from './motion.js';

const reduceQuery = matchMedia('(prefers-reduced-motion: reduce)');
const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
const isMobile = () => window.innerWidth < 720;

let userPaused = reduceQuery.matches;
const activeScenes = new Set();

function isPaused() {
  return userPaused || reduceQuery.matches;
}

function syncMotionUI() {
  const paused = isPaused();
  document.body.classList.toggle('motion-paused', paused);
  const btn = document.querySelector('#motion-toggle');
  if (btn) {
    btn.setAttribute('aria-pressed', String(paused));
    const label = btn.querySelector('.motion-label');
    if (label) label.textContent = paused ? 'Resume motion' : 'Pause motion';
  }
  for (const scene of activeScenes) scene.refresh();
}

function mountMotionToggle() {
  const btn = document.querySelector('#motion-toggle');
  if (!btn) return;
  btn.addEventListener('click', () => {
    userPaused = !isPaused();
    syncMotionUI();
  });
  reduceQuery.addEventListener('change', () => {
    userPaused = reduceQuery.matches;
    syncMotionUI();
  });
  syncMotionUI();
}

function mountHeaderPolarity() {
  const header = document.querySelector('#site-header');
  const sections = [...document.querySelectorAll('[data-polarity]')];
  if (!header || !sections.length) return;

  const update = () => {
    const probeY = header.offsetHeight * 0.65;
    let dark = false;
    for (const sec of sections) {
      const r = sec.getBoundingClientRect();
      if (r.top <= probeY && r.bottom > probeY) {
        dark = sec.dataset.polarity === 'dark';
        break;
      }
    }
    document.body.classList.toggle('in-dark', dark);
  };

  addEventListener('scroll', update, { passive: true });
  addEventListener('resize', update, { passive: true });
  update();
}

function mountShipyardLazy() {
  const frame = document.querySelector('#shipyard-stage');
  const canvas = document.querySelector('#shipyard-canvas');
  const section = document.querySelector('#shipyard');
  const statusEl = document.querySelector('#shipyard-status');
  if (!frame || !canvas || !section) return;

  let started = false;
  const start = async () => {
    if (started) return;
    started = true;
    try {
      const { createShipyardScene } = await import('./scene/shipyard.js');
      const getScrollProgress = () => {
        const rect = section.getBoundingClientRect();
        const span = rect.height + window.innerHeight;
        return clamp((window.innerHeight - rect.top) / Math.max(span, 1), 0, 1);
      };

      const bay = createShipyardScene(canvas, {
        getScrollProgress,
        isPaused,
        isMobile: isMobile(),
      });
      activeScenes.add(bay);
      await bay.ready;
      frame.classList.add('is-live');
      if (statusEl) {
        statusEl.textContent = isMobile()
          ? 'Live WebGL bay · Lightweight mobile view'
          : 'Live WebGL bay · Move pointer or scroll to orbit';
      }

      if (finePointer.matches) {
        frame.addEventListener('pointermove', (e) => {
          const box = frame.getBoundingClientRect();
          const nx = ((e.clientX - box.left) / box.width) * 2 - 1;
          const ny = ((e.clientY - box.top) / box.height) * 2 - 1;
          bay.setPointer(nx, ny);
        });
        frame.addEventListener('pointerleave', () => bay.setPointer(0, 0));
      }
      addEventListener('scroll', () => {
        if (isPaused()) bay.refresh();
      }, { passive: true });
    } catch (err) {
      console.warn('Shipyard WebGL unavailable; showing studio render.', err);
      if (statusEl) statusEl.textContent = 'Studio render · WebGL unavailable';
    }
  };

  let intersecting = false;
  const maybeStart = () => {
    if (!intersecting || started) return;
    // Keep initial first-view strictly lean (< 1 MB): wait until section is visibly entered or user scrolls
    const rect = section.getBoundingClientRect();
    if (window.scrollY < 24 && rect.top > window.innerHeight * 0.92) return;
    io.disconnect();
    removeEventListener('scroll', maybeStart);
    start();
  };

  const io = new IntersectionObserver(([entry]) => {
    intersecting = entry.isIntersecting;
    maybeStart();
  }, { rootMargin: '120px 0px' });
  io.observe(section);
  addEventListener('scroll', maybeStart, { passive: true });
}

function mountQobuzLazy() {
  const frame = document.querySelector('#qobuz-stage');
  const canvas = document.querySelector('#qobuz-canvas');
  const section = document.querySelector('#qobuz');
  if (!frame || !canvas || !section) return;

  let started = false;
  const start = async () => {
    if (started) return;
    started = true;
    try {
      const { createQobuzVisualizer } = await import('./scene/qobuz-viz.js');
      const viz = createQobuzVisualizer(canvas, {
        isPaused,
        isMobile: isMobile(),
      });
      activeScenes.add(viz);
      frame.classList.add('is-live');

      const buttons = [...frame.querySelectorAll('.viz-btn')];
      for (const btn of buttons) {
        btn.addEventListener('click', () => {
          const mode = btn.dataset.viz;
          viz.setMode(mode);
          for (const b of buttons) {
            const on = b === btn;
            b.classList.toggle('is-active', on);
            b.setAttribute('aria-pressed', String(on));
          }
        });
      }

      if (finePointer.matches) {
        frame.addEventListener('pointermove', (e) => {
          const box = frame.getBoundingClientRect();
          const nx = ((e.clientX - box.left) / box.width) * 2 - 1;
          viz.setPointer(nx);
        });
        frame.addEventListener('pointerleave', () => viz.setPointer(0));
      }
    } catch (err) {
      console.warn('Qobuz WebGL unavailable; showing studio render.', err);
      frame.classList.add('no-webgl');
      const hint = frame.querySelector('.stage-hint');
      if (hint) hint.textContent = 'Studio render · WebGL unavailable';
    }
  };

  let intersecting = false;
  const maybeStart = () => {
    if (!intersecting || started) return;
    // Keep initial first-view strictly lean (< 1 MB): wait until section is visibly entered or user scrolls
    const rect = section.getBoundingClientRect();
    if (window.scrollY < 24 && rect.top > window.innerHeight * 0.92) return;
    io.disconnect();
    removeEventListener('scroll', maybeStart);
    start();
  };

  const io = new IntersectionObserver(([entry]) => {
    intersecting = entry.isIntersecting;
    maybeStart();
  }, { rootMargin: '120px 0px' });
  io.observe(section);
  addEventListener('scroll', maybeStart, { passive: true });
}

function mountCopyEmail() {
  const btn = document.querySelector('#copy-email');
  if (!btn) return;
  const idle = btn.textContent;
  btn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(btn.dataset.value);
      btn.textContent = 'Copied';
    } catch {
      btn.textContent = 'Select the address above to copy';
    }
    setTimeout(() => { btn.textContent = idle; }, 2200);
  });
}

mountMotionToggle();
mountHeaderPolarity();
mountShipyardLazy();
mountQobuzLazy();
mountCopyEmail();
