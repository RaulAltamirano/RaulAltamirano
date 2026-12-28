/**
 * Portfolio orchestrator (Round 4):
 * - First paint stays ultra-light (<= 1 MB across ALL widths) with the pixel-matched Cycles plate
 * - Automatically loads and crossfades into the live 3D Shipyard bay on idle after load
 * - Respects prefers-reduced-motion, Save-Data, slow connections, and low-end devices — AND
 *   clicking Play under reduced motion genuinely starts the live 3D scene!
 * - Sets body.bay-3d-live only when live 3D is active so static fallbacks keep Shipyard copy
 *   over a clean dark left background with >= 8:1 contrast
 * - Full-bleed Qobuz Player GLSL visualizers + live synced signal strip (ZERO setInterval timers!)
 */
import { clamp } from './motion.js';
import { createOpeningAtmosphere } from './scene/opening-live.js';

const reduceQuery = matchMedia('(prefers-reduced-motion: reduce)');
const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
const isMobile = () => window.innerWidth <= 680;
const isPortraitBay = () => window.innerWidth <= 860;

let userPaused = reduceQuery.matches;
const activeScenes = new Set();
const onResumeCallbacks = new Set();

function isPaused() {
  return userPaused;
}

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
  if (!paused) {
    for (const cb of onResumeCallbacks) cb();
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

  const atmosphere = createOpeningAtmosphere(atmosCanvas, {
    isPaused,
    isPortrait: isPortraitBay,
    plateKind: 'opening',
    getObjectPosition: () => (isPortraitBay() ? [0.5, 0.42] : [0.5, 0.5]),
  });
  activeScenes.add(atmosphere);

  // Portrait Shipyard close-up shares the same lightweight native-DPR atmospheric motion on <= 860 px!
  const portraitShipyardCanvas = document.querySelector('#shipyard-portrait-canvas');
  if (portraitShipyardCanvas) {
    const closeupAtmos = createOpeningAtmosphere(portraitShipyardCanvas, {
      isPaused,
      isPortrait: isPortraitBay,
      plateKind: 'closeup',
      onlyWhenPortrait: true,
      getObjectPosition: () => [0.5, 0.5],
    });
    activeScenes.add(closeupAtmos);
  }

  let started = false;
  const start3D = async () => {
    // On portrait mobile/tablet (<= 860 px), keep the razor-sharp Retina Cycles portrait plate +
    // native-DPR atmospheric light/water shimmer at 60 FPS instead of heavy/blocky mobile WebGL!
    if (started || isPortraitBay()) return;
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
      document.body.classList.add('bay-3d-live');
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

  // If the visitor explicitly clicks Play on desktop (even under prefers-reduced-motion: reduce), boot live 3D!
  onResumeCallbacks.add(() => {
    if (!started && !isPortraitBay()) start3D();
  });

  // If a narrow window is widened past 860 px on desktop, upgrade cleanly to live 3D
  addEventListener('resize', () => {
    if (!started && !isPortraitBay() && shouldAutoLoad3D() && !isPaused()) start3D();
  }, { passive: true });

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
      setTimeout(() => {
        if ('requestIdleCallback' in window) {
          requestIdleCallback(kick, { timeout: 900 });
        } else {
          kick();
        }
      }, 700);
    };
    if (document.readyState === 'complete') afterLoad();
    else addEventListener('load', afterLoad, { once: true });
  };

  const initRect = seq.getBoundingClientRect();
  if ((window.scrollY > 12 && initRect.bottom > 80) || location.hash === '#shipyard') {
    if (shouldAutoLoad3D()) start3D();
  } else {
    scheduleIdleUpgrade();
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
  const signalCanvas = document.querySelector('#qobuz-signal');
  const activeNameEl = document.querySelector('#viz-active-name');
  const consoleEl = section?.querySelector('.viz-console');
  if (!section || !stage || !canvas) return;

  const buttons = [...section.querySelectorAll('.viz-btn')];
  let desiredMode = 'mercury';
  let vizInstance = null;
  let started = false;
  let intersecting = false;

  const applyButtonUI = (mode) => {
    desiredMode = mode;
    for (const b of buttons) {
      const on = b.dataset.viz === mode;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
      if (on && activeNameEl) activeNameEl.textContent = b.textContent.trim();
    }
    if (vizInstance) vizInstance.setMode(mode);
  };

  const start = async () => {
    if (started) return;
    started = true;
    io.disconnect();
    removeEventListener('scroll', maybeStart);
    try {
      const { createQobuzVisualizer } = await import('./scene/qobuz-viz.js');
      const viz = createQobuzVisualizer(canvas, {
        signalCanvas,
        isPaused,
        isMobile: isMobile(),
      });
      vizInstance = viz;
      viz.setMode(desiredMode);
      activeScenes.add(viz);
      stage.classList.add('is-live');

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

  // Wire visualizer controls SYNCHRONOUSLY at startup so the VERY FIRST Tab + Enter/Space or click
  // always updates UI immediately AND boots WebGL if not yet hydrated!
  for (const btn of buttons) {
    btn.addEventListener('click', () => {
      applyButtonUI(btn.dataset.viz);
      if (!started) start();
    });
  }
  if (consoleEl) {
    consoleEl.addEventListener('focusin', () => {
      if (!started) start();
    });
  }

  const maybeStart = () => {
    if (!intersecting || started) return;
    if (window.scrollY < 24 && section.getBoundingClientRect().top > window.innerHeight * 0.95) return;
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
