import test from 'node:test';
import assert from 'node:assert/strict';
import { sweepHit } from '../src/util.js';

test('a fast swipe collects even when both samples fall outside the target', () => {
  assert.ok(sweepHit(0, 100, 390, 100, 200, 102, 20));
  assert.ok(sweepHit(400, 400, 0, 0, 50, 50, 1));
  assert.ok(sweepHit(200, 40, 200, 740, 220, 500, 20));
  assert.ok(!sweepHit(200, 40, 200, 740, 221, 500, 20));
});

test('only the bounded gesture counts, including a stationary touch', () => {
  assert.ok(!sweepHit(20, 0, 35, 0, 0, 0, 19));
  assert.ok(!sweepHit(20, 0, 35, 0, 56, 0, 20));
  assert.ok(sweepHit(20, 0, 35, 0, 55, 0, 20));
  assert.ok(sweepHit(2, 2, 2, 2, 2, 2, 1));
  assert.ok(!sweepHit(2, 2, 2, 2, 5, 5, 1));
});
