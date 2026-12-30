import test from 'node:test';
import assert from 'node:assert/strict';
import { bbox, clipConvex, ellipsePts } from '../src/charink.js';

const square = [[0, 0], [10, 0], [10, 10], [0, 10]];

test('clipping preserves interior vertices, including points on the boundary', () => {
  const inside = [[0, 4], [3, 0], [10, 9], [5, 10]];
  for (const receiver of [square, square.toReversed()]) {
    assert.equal(clipConvex(inside, receiver, undefined, bbox(inside)), inside);
    assert.deepEqual(clipConvex([[15, 0], [16, 2], [14, 8]], receiver), []);
  }
});

test('clipping handles entering and leaving on the closing edge without changing the source', () => {
  const outline = [[4, 3], [4, 7], [-2, 7], [-2, 3]];
  const expected = [[0, 3], [4, 3], [4, 7], [0, 7]];
  assert.deepEqual(clipConvex(outline, square), expected);
  assert.deepEqual(clipConvex(outline.toReversed(), square), [[0, 3], [0, 7], [4, 7], [4, 3]]);
  assert.deepEqual(outline, [[4, 3], [4, 7], [-2, 7], [-2, 3]]);
});

test('bounding-box shortcuts preserve exact intersections for curved and rotated outlines', () => {
  for (const x of [-9, 0, 5, 8, 14]) {
    const outline = ellipsePts(x, 4, 7, 3, 24, 0.4);
    const receiver = ellipsePts(5, 5, 4, 6, 32, -0.7);
    for (const clip of [receiver, receiver.toReversed()]) {
      assert.deepEqual(clipConvex(outline, clip, undefined, bbox(outline)), clipConvex(outline, clip));
    }
  }
});
