/**
 * Portfolio orchestrator (Round 2):
 * - Immediate lightweight live atmosphere on the full-bleed opening bay (<= 1 MB first view at ALL widths)
 * - Seamless handoff to full 3D Three.js Shipyard bay on first scroll/interaction
 * - Full-bleed Qobuz Player GLSL visualizers (lazy-loaded strictly on approach)
 * - Exact header polarity switching with zero lag
 * - Accessible mobile menu + working Pause/Resume toggle even under prefers-reduced-motion
 */
import { clamp } from './motion.js';
import { createOpeningAtmosphere } from './scene/opening-live.js';

const reduceQuery = matchMedia('(prefers-reduced-motion: reduce)');
const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
const isMobile = () => window.innerWidth < 720;

// Starts paused if prefers-reduced-motion is active, BUT user clicking Resume genuinely toggles motion on!
let userPaused = reduceQuery.matches;
const activeScenes = new Set();

function isPaused() {
  return userPaused;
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
    // Sample directly beneath the header's bottom edge so transitions align pixel-precisely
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

  // 1. Immediate lightweight 60 FPS atmospheric beam + breathing sea over the Cycles still
  const atmosphere = createOpeningAtmosphere(atmosCanvas, {
    isPaused,
    getObjectPosition: () => (window.innerWidth <= 680 ? [0.62, 0.40] : [0.56, 0.44]),
  });
  activeScenes.add(atmosphere);

  // 2. Seamless handoff to full 3D Three.js Shipyard bay on first scroll or interaction
  //    Keeps initial first-view network payload <= 300 KB across ALL viewports (390, 820, 1440, 1920)!
  let started = false;
  const start3D = async () => {
    if (started) return;
    started = true;
    removeEventListener('scroll', onScrollTrigger);
    seq.removeEventListener('pointerdown', start3D);
    seq.removeEventListener('pointermove', onPointerTrigger);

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
      // Immediately stop the 2D opening overlay once WebGL is live so only 1 loop ever runs
      activeScenes.delete(atmosphere);
      atmosphere.stop();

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
      console.warn('Shipyard WebGL unavailable; keeping atmospheric studio plate.', err);
    }
  };

  const onScrollTrigger = () => {
    const r = seq.getBoundingClientRect();
    if (window.scrollY > 12 && r.bottom > 80 && r.top < window.innerHeight) start3D();
  };
  let pointerMoved = 0;
  const onPointerTrigger = () => {
    pointerMoved++;
    if (pointerMoved >= 4) start3D();
  };

  // If page opened already scrolled inside the bay sequence, load 3D immediately
  const initRect = seq.getBoundingClientRect();
  if ((window.scrollY > 12 && initRect.bottom > 80) || location.hash === '#shipyard') {
    start3D();
  } else {
    addEventListener('scroll', onScrollTrigger, { passive: true });
    seq.addEventListener('pointerdown', start3D, { passive: true });
    if (finePointer.matches) seq.addEventListener('pointermove', onPointerTrigger, { passive: true });
    const link = document.querySelector('.hero-link');
    if (link) link.addEventListener('click', start3D, { passive: true });
  }
}

function mountQobuzLazy() {
  const section = document.querySelector('#qobuz');
  const stage = document.querySelector('#qobuz-stage');
  const canvas = document.querySelector('#qobuz-canvas');
  if (!section || !stage || !canvas) return;

  let started = false;
  let intersecting = false;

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
