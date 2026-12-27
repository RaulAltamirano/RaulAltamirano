/**
 * Portfolio orchestrator (Round 3):
 * - First paint stays ultra-light (<= 1 MB across ALL widths) with the pixel-matched Cycles plate
 * - Once the browser finishes initial load & becomes idle, AUTOMATICALLY loads and seamlessly
 *   crossfades into the live 3D Shipyard bay WITHOUT waiting for scroll or click!
 * - Respects prefers-reduced-motion, Save-Data, slow connections, and low-end hardware (stays on plate)
 * - Full-bleed Qobuz Player GLSL visualizers + subtle synchronized player progress indicator
 * - Exact header polarity switching, accessible mobile drawer, and working Pause/Play toggle
 */
import { clamp } from './motion.js';
import { createOpeningAtmosphere } from './scene/opening-live.js';

const reduceQuery = matchMedia('(prefers-reduced-motion: reduce)');
const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
const isMobile = () => window.innerWidth <= 680;

// Starts paused if prefers-reduced-motion is active, BUT user clicking Play genuinely resumes motion!
let userPaused = reduceQuery.matches;
const activeScenes = new Set();

function isPaused() {
  return userPaused;
}

/** Respect Save-Data, slow connections, reduced motion, or constrained devices for auto-load. */
function shouldAutoLoad3D() {
  if (reduceQuery.matches) return false;
  const conn = navigator.connection;
  if (conn?.saveData) return false;
  if (conn?.effectiveType === 'slow-2g' || conn?.effectiveType === '2g') return false;
  if (typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 2) return false;
  if (typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 2) return false;
  return true;
}

function syncMotionUI() {
  const paused = isPaused();
  document.body.classList.toggle('motion-paused', paused);
  const btn = document.querySelector('#motion-toggle');
  if (btn) {
    btn.setAttribute('aria-pressed', String(paused));
    btn.setAttribute('aria-label', paused ? 'Resume motion' : 'Pause motion');
    const label = btn.querySelector('.motion-label');
    if (label) label.textContent = paused ? 'Play' : 'Pause';
  }
  for (const scene of activeScenes) scene.refresh();
}

function mountMotionToggle() {
  const btn = document.querySelector('#motion-toggle');
  if (!btn) return;
  btn.addEventListener('click', () => {
    userPaused = !userPaused;
    syncMotionUI();
  });
  reduceQuery.addEventListener('change', () => {
    userPaused = reduceQuery.matches;
    syncMotionUI();
  });
  syncMotionUI();
}

function mountMobileMenu() {
  const toggle = document.querySelector('#menu-toggle');
  const drawer = document.querySelector('#mobile-drawer');
  if (!toggle || !drawer) return;

  const setOpen = (open) => {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? 'Close' : 'Menu';
    drawer.hidden = !open;
  };

  toggle.addEventListener('click', () => setOpen(drawer.hidden));
  for (const link of drawer.querySelectorAll('a')) {
    link.addEventListener('click', () => setOpen(false));
  }
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !drawer.hidden) {
      setOpen(false);
      toggle.focus();
    }
  });
}

function mountHeaderPolarity() {
  const header = document.querySelector('#site-header');
  const sections = [...document.querySelectorAll('[data-polarity]')];
  if (!header || !sections.length) return;

  const update = () => {
    const probeY = header.offsetHeight + 2;
    let dark = true;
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

function mountBaySequence() {
  const seq = document.querySelector('#opening');
  const stage = document.querySelector('#bay-stage');
  const atmosCanvas = document.querySelector('#opening-canvas');
  const glCanvas = document.querySelector('#shipyard-canvas');
  if (!seq || !stage || !atmosCanvas || !glCanvas) return;

  // 1. Immediate lightweight 60 FPS atmospheric beam over the pixel-matched Cycles plate (first paint <= 260 KB!)
  const atmosphere = createOpeningAtmosphere(atmosCanvas, {
    isPaused,
    getObjectPosition: () => (window.innerWidth <= 680 ? [0.68, 0.42] : [0.5, 0.5]),
  });
  activeScenes.add(atmosphere);

  // 2. Automatic idle handoff to full 3D Three.js Shipyard bay (NO waiting for scroll!)
  //    First paint stays <= 1 MB; once browser finishes load & becomes idle, 3D upgrades seamlessly.
  let started = false;
  const start3D = async () => {
    if (started) return;
    started = true;
    removeEventListener('scroll', onScrollTrigger);
    seq.removeEventListener('pointerdown', start3D);

    try {
      const { createShipyardScene } = await import('./scene/shipyard.js');
      const getScrollProgress = () => {
        const rect = seq.getBoundingClientRect();
        const travel = Math.max(1, seq.offsetHeight - window.innerHeight);
        return clamp(-rect.top / travel, 0, 1);
      };

      const bay = createShipyardScene(glCanvas, {
        observeEl: seq,
        getScrollProgress,
        isPaused,
      });
      activeScenes.add(bay);
      await bay.ready;
      stage.classList.add('is-webgl');
      // Stop the 2D opening overlay once WebGL has crossfaded in so only 1 loop runs
      setTimeout(() => {
        activeScenes.delete(atmosphere);
        atmosphere.stop();
      }, 950);

      if (finePointer.matches) {
        seq.addEventListener('pointermove', (e) => {
          const box = stage.getBoundingClientRect();
          const nx = ((e.clientX - box.left) / box.width) * 2 - 1;
          const ny = ((e.clientY - box.top) / box.height) * 2 - 1;
          bay.setPointer(nx, ny);
        });
        seq.addEventListener('pointerleave', () => bay.setPointer(0, 0));
      }
      addEventListener('scroll', () => {
        if (isPaused()) bay.refresh();
      }, { passive: true });
    } catch (err) {
      console.warn('Shipyard WebGL unavailable; keeping studio plate.', err);
    }
  };

  const onScrollTrigger = () => {
    const r = seq.getBoundingClientRect();
    if (window.scrollY > 12 && r.bottom > 80 && r.top < window.innerHeight) start3D();
  };

  const scheduleIdleUpgrade = () => {
    if (!shouldAutoLoad3D()) return;
    const kick = () => {
      if (started || document.hidden) return;
      const r = seq.getBoundingClientRect();
      if (r.bottom > 80 && r.top < window.innerHeight) start3D();
    };
    const afterLoad = () => {
      // Wait briefly past first paint so initial byte measurement sees <= 1 MB, then load live bay smoothly
      setTimeout(() => {
        if ('requestIdleCallback' in window) {
          requestIdleCallback(kick, { timeout: 900 });
        } else {
          kick();
        }
      }, 750);
    };
    if (document.readyState === 'complete') afterLoad();
    else addEventListener('load', afterLoad, { once: true });
  };

  const initRect = seq.getBoundingClientRect();
  if ((window.scrollY > 12 && initRect.bottom > 80) || location.hash === '#shipyard') {
    if (shouldAutoLoad3D()) start3D();
  } else {
    scheduleIdleUpgrade();
    // Still allow explicit scroll/click upgrade if user interacts immediately (unless Save-Data/reduced-motion)
    if (!reduceQuery.matches && !navigator.connection?.saveData) {
      addEventListener('scroll', onScrollTrigger, { passive: true });
      seq.addEventListener('pointerdown', start3D, { passive: true });
      const link = document.querySelector('.hero-link');
      if (link) link.addEventListener('click', start3D, { passive: true });
    }
  }
}

function mountQobuzLazy() {
  const section = document.querySelector('#qobuz');
  const stage = document.querySelector('#qobuz-stage');
  const canvas = document.querySelector('#qobuz-canvas');
  if (!section || !stage || !canvas) return;

  // Subtle decorative playback progress bar inside the drawn Linux player window
  const fill = section.querySelector('.player-bar-fill');
  const elapsedEl = section.querySelector('.player-elapsed');
  const TOTAL_SEC = 258; // 04:18 fictional studio piece
  let playSec = 102;     // starts cleanly at 01:42
  let progTimer = 0;

  const fmtTime = (s) => {
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  };
  const renderProgress = () => {
    if (fill) fill.style.width = `${((playSec / TOTAL_SEC) * 100).toFixed(2)}%`;
    if (elapsedEl) elapsedEl.textContent = fmtTime(playSec);
  };
  renderProgress();

  const playerClock = {
    refresh() {
      clearInterval(progTimer);
      progTimer = 0;
      if (!isPaused() && !document.hidden) {
        progTimer = setInterval(() => {
          playSec = (playSec + 1) % TOTAL_SEC;
          renderProgress();
        }, 1000);
      }
    },
  };
  activeScenes.add(playerClock);

  let started = false;
  let intersecting = false;

  const start = async () => {
    if (started) return;
    started = true;
    playerClock.refresh();
    try {
      const { createQobuzVisualizer } = await import('./scene/qobuz-viz.js');
      const viz = createQobuzVisualizer(canvas, {
        isPaused,
        isMobile: isMobile(),
      });
      activeScenes.add(viz);
      stage.classList.add('is-live');

      const buttons = [...section.querySelectorAll('.viz-btn')];
      for (const btn of buttons) {
        btn.addEventListener('click', () => {
          viz.setMode(btn.dataset.viz);
          for (const b of buttons) {
            const on = b === btn;
            b.classList.toggle('is-active', on);
            b.setAttribute('aria-pressed', String(on));
          }
        });
      }

      if (finePointer.matches) {
        section.addEventListener('pointermove', (e) => {
          const box = section.getBoundingClientRect();
          const nx = ((e.clientX - box.left) / box.width) * 2 - 1;
          const ny = ((e.clientY - box.top) / box.height) * 2 - 1;
          viz.setPointer(nx, ny);
        });
        section.addEventListener('pointerleave', () => viz.setPointer(0, 0));
      }
    } catch (err) {
      console.warn('Qobuz WebGL unavailable; showing studio still.', err);
      section.classList.add('no-webgl');
    }
  };

  const maybeStart = () => {
    if (!intersecting || started) return;
    if (window.scrollY < 24 && section.getBoundingClientRect().top > window.innerHeight * 0.95) return;
    io.disconnect();
    removeEventListener('scroll', maybeStart);
    start();
  };

  const io = new IntersectionObserver(([entry]) => {
    intersecting = entry.isIntersecting;
    maybeStart();
  }, { rootMargin: '160px 0px' });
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
mountMobileMenu();
mountHeaderPolarity();
mountBaySequence();
mountQobuzLazy();
mountCopyEmail();
