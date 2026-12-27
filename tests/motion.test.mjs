import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Spring } from '../site/js/motion.js';
import { FLEET, HARBOR_OBSTACLES, bayPoseAt, progressAt, tugPoseAt } from '../site/js/timeline.js';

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

test('bay camera descent is continuous without jumps and descends toward the foreground tugboat', () => {
  const start = bayPoseAt(0);
  const end = bayPoseAt(1);
  assert.ok(start.cam[1] > end.cam[1] + 10, 'camera should descend significantly from opening panorama to tugboat');
  assert.ok(start.cam[2] > end.cam[2] + 35, 'camera should glide much closer to the foreground tugboat');

  let prev = start;
  for (let p = 0.01; p <= 1.0001; p += 0.01) {
    const cur = bayPoseAt(p);
    const stepDist = Math.hypot(
      cur.cam[0] - prev.cam[0],
      cur.cam[1] - prev.cam[1],
      cur.cam[2] - prev.cam[2],
    );
    assert.ok(stepDist < 1.5, `camera jumped (${stepDist.toFixed(2)}m) at progress ${p.toFixed(2)}`);
    prev = cur;
  }
});

test('harbor tugboat fleet never collides with obstacles or with other tugboats at any time', () => {
  // Verify over a 400-second window covering many full revolutions of both patrol boats
  for (let t = 0; t <= 400; t += 0.4) {
    const poses = FLEET.map((spec) => ({ spec, pose: tugPoseAt(spec, t) }));
    for (let i = 0; i < poses.length; i++) {
      const a = poses[i];
      for (const obs of HARBOR_OBSTACLES) {
        const d = Math.hypot(a.pose.x - obs.x, a.pose.z - obs.z);
        const minClear = obs.radius + a.spec.radius;
        assert.ok(d > minClear, `${a.spec.id} collided with ${obs.id} at t=${t.toFixed(1)} (d=${d.toFixed(2)} <= ${minClear})`);
      }
      for (let j = i + 1; j < poses.length; j++) {
        const b = poses[j];
        const d = Math.hypot(a.pose.x - b.pose.x, a.pose.z - b.pose.z);
        const minClear = a.spec.radius + b.spec.radius + 1.0;
        assert.ok(d > minClear, `${a.spec.id} collided with ${b.spec.id} at t=${t.toFixed(1)} (d=${d.toFixed(2)} <= ${minClear})`);
      }
    }
  }
});
