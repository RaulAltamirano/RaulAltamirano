import { progressAt } from './timeline.js';

const reduceQuery = matchMedia('(prefers-reduced-motion: reduce)');
const root = document.documentElement;

/** Keeps the scroll offsets of the story's stops, re-measured only when layout changes. */
function trackStory(story) {
  const sections = [...story.querySelectorAll('[data-stop]')];
  let stops = [0, 1];
  const measure = () => {
    const top = story.getBoundingClientRect().top + scrollY;
    stops = [...sections.map((s) => top + s.offsetTop), top + story.offsetHeight - innerHeight * 0.25];
  };
  new ResizeObserver(measure).observe(story);
  measure();
  return { sections, progress: () => progressAt(scrollY, stops) };
}

/** Where the scene sits, so it never runs under the copy. `size` is in pixels. */
function focalPoint(width, height) {
  if (width >= 900) return { x: 0.7, y: 0.52, size: Math.min(width * 0.5, height * 0.88) };
  return { x: 0.5, y: 0.32, size: Math.min(width * 0.92, height * 0.5) };
}

async function mountScene() {
  const story = document.querySelector('.story');
  const canvas = story.querySelector('canvas');
  const { sections, progress } = trackStory(story);

  const { createStage } = await import('./scene/stage.js');
  const stage = createStage(canvas, {
    getProgress: progress,
    getFocalPoint: focalPoint,
    reducedMotion: reduceQuery.matches,
  });
  await stage.ready;
  root.classList.add('scene-ready');

  addEventListener('scroll', () => stage.refresh(), { passive: true });

  const locate = (event) => {
    const box = canvas.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;
    const overCopy = event.target.closest('a, button, .copy');
    return { x, y, layer: overCopy ? -1 : stage.layerAt(x, y) };
  };
  story.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse') return;
    const { x, y, layer } = locate(event);
    stage.setPointer(x, y, layer);
    story.style.cursor = layer < 0 ? '' : 'pointer';
  });
  story.addEventListener('pointerleave', () => stage.setPointer(0.5, 0.5, -1));
  story.addEventListener('click', (event) => {
    const { layer } = locate(event);
    if (layer >= 0) sections[layer + 1].scrollIntoView();
  });
}

/** Project stacks start closed and open as they arrive. Without JS they are simply open. */
function mountProjectStacks() {
  if (reduceQuery.matches) return;
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      target.classList.remove('closed');
      observer.unobserve(target);
    }
  }, { threshold: 0.45 });
  for (const stack of document.querySelectorAll('.build')) {
    stack.classList.add('closed');
    observer.observe(stack);
  }
}

function mountCopyButton() {
  const button = document.querySelector('#copy-email');
  const idle = button.textContent;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(button.dataset.value);
      button.textContent = 'Copied';
    } catch {
      button.textContent = 'Select the address to copy it';
    }
    setTimeout(() => { button.textContent = idle; }, 2000);
  });
}

mountProjectStacks();
mountCopyButton();
mountScene().catch((error) => {
  console.warn('3D scene unavailable, showing the static illustration.', error);
  root.classList.add('no-scene');
});
