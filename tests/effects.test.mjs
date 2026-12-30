import test from 'node:test';
import assert from 'node:assert/strict';
import { updateTweens } from '../src/tween.js';
import { setSoundEnabled } from '../src/sound.js';

// Exercise effect lifespan and callbacks without needing a browser renderer.
class Container {
  children = [];
  addChild(g) { this.children.push(g); }
  removeChild(g) { this.children.splice(this.children.indexOf(g), 1); }
  removeChildren() { return this.children.splice(0); }
}
class Graphics {
  scale = { set() {} };
  destroy() { this.destroyed = true; }
  beginFill() {}
  endFill() {}
  drawRect() {}
  drawCircle() {}
  drawPolygon() {}
  moveTo() {}
  bezierCurveTo() {}
  closePath() {}
}
const motion = { matches: false };
globalThis.matchMedia = () => motion;
globalThis.PIXI = { Container, Graphics };
setSoundEnabled(false);
const { fxLayer, clearEffects, confetti, coinFly, updateEffects } = await import('../src/effects.js');

test('a quick replay clears flights and never calls the previous HUD', () => {
  const landed = [];
  coinFly(12, 30, 22, 10, 6, i => landed.push(i));
  updateTweens(540);
  assert.deepEqual(landed, [0]);
  clearEffects();
  updateTweens(2000);
  assert.equal(fxLayer.children.length, 0);
  assert.deepEqual(landed, [0]);
});

test('victory particles are bounded, recycled at scene changes and expire', () => {
  confetti(320, 500);
  const drawn = new Set(fxLayer.children);
  assert.ok(drawn.size > 0 && drawn.size <= 100);
  clearEffects();
  confetti(320, 500);
  assert.ok(fxLayer.children.every(g => drawn.has(g) && !g.destroyed));
  updateEffects(4000);
  assert.equal(fxLayer.children.length, 0);
});

test('reduced motion skips flights and confetti but preserves arrival callbacks', () => {
  motion.matches = true;
  const landed = [];
  coinFly(12, 30, 22, 10, 4, i => landed.push(i));
  confetti(320);
  assert.deepEqual(landed, [0, 1, 2, 3]);
  assert.equal(fxLayer.children.length, 0);
  motion.matches = false;
});
