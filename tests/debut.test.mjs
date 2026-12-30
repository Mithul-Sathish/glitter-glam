import test from 'node:test';
import assert from 'node:assert/strict';
import { debutPath, debutScores } from '../src/debut.js';
import { sweepHit } from '../src/util.js';

test('all five debut stars have separate phone-size tap targets and fit a single swipe both ways', () => {
  for (const [w, h] of [[320, 480], [320, 568], [390, 844], [412, 915], [768, 1024], [720, 1280]]) {
    for (const [width, height] of [[w, h], [h, w]]) {
      const { nodes, radius } = debutPath(width, height, height > width * 0.95);
      assert.equal(nodes.length, 5);
      assert.ok(radius >= 22);
      const [first, last] = [nodes[0], nodes.at(-1)];
      for (const { x, y } of nodes) {
        assert.ok(x >= radius && x + radius <= width);
        assert.ok(y >= 62 + radius && y + radius <= height);
        assert.equal(nodes.filter(p => Math.hypot(x - p.x, y - p.y) < radius * 2).length, 1);
        assert.ok(sweepHit(first.x, first.y, last.x, last.y, x, y, radius));
        assert.ok(sweepHit(last.x, last.y, first.x, first.y, x, y, radius));
      }
    }
  }
});

test('each star adds 0.2 to the debut average, with a perfect score for all five', () => {
  for (let stars = 0; stars <= 5; stars++) {
    const scores = debutScores(stars);
    assert.equal(scores.length, 3);
    assert.ok(scores.every(score => score >= 9 && score <= 10));
    assert.equal(Math.round(scores.reduce((a, b) => a + b) * 10 / 3), 90 + 2 * stars);
  }
  assert.deepEqual(debutScores(5), [10, 10, 10]);
});
