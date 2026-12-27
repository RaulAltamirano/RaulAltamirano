import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Spring } from '../site/js/motion.js';
import { LAYERS, poseAt, progressAt } from '../site/js/timeline.js';

const run = (fps, seconds) => {
  const spring = new Spring(0, 6);
  for (let i = 0; i < fps * seconds; i++) spring.step(1, 1 / fps);
  return spring.value;
};

test('a spring lands in the same place at 30, 60 and 144 Hz', () => {
  assert.ok(Math.abs(run(30, 0.5) - run(60, 0.5)) < 1e-9);
  assert.ok(Math.abs(run(60, 0.5) - run(144, 0.5)) < 1e-9);
});

test('a spring survives a very long frame without overshooting', () => {
  const value = new Spring(0, 6).step(1, 10);
  assert.ok(value > 0.99 && value <= 1);
});

test('progress follows uneven stops and clamps at both ends', () => {
  const stops = [0, 100, 400];
  assert.equal(progressAt(-20, stops), 0);
  assert.equal(progressAt(50, stops), 0.5);
  assert.equal(progressAt(250, stops), 1.5);
  assert.equal(progressAt(9999, stops), 2);
});

test('each stop puts exactly its own layer in focus, centred', () => {
  LAYERS.forEach((_, i) => {
    const { layers } = poseAt(i + 1);
    assert.deepEqual(layers.map((l) => l.focus), LAYERS.map((_, j) => Number(i === j)));
    assert.equal(layers[i].y, 0);
  });
});

test('layers never cross, and the pose has no jumps', () => {
  let previous = poseAt(0);
  for (let p = 0; p <= 5; p += 0.01) {
    const pose = poseAt(p);
    for (let i = 1; i < LAYERS.length; i++) {
      assert.ok(pose.layers[i - 1].y - pose.layers[i].y > 0.6, `layers ${i - 1}/${i} touch at ${p}`);
    }
    pose.layers.forEach((l, i) => assert.ok(Math.abs(l.y - previous.layers[i].y) < 0.35));
    previous = pose;
  }
});
