import test from 'node:test';
import assert from 'node:assert/strict';
import { cacheCanvasPaths } from '../src/charpaths.js';

class Polygon {
  points = [0, 0, 4, 0, 4, 6];
  closeStroke = true;
}
class Graphics {
  worldAlpha = 0.5;
  tint = 0xffffff;
  _renderCanvas() { this.fallback = true; }
}
class MockPath {
  points = [];
  moveTo(x, y) { this.points.push(x, y); }
  lineTo(x, y) { this.points.push(x, y); }
  closePath() { this.closed = true; }
}
const white = {};
globalThis.PIXI = { Polygon, Graphics, Texture: { WHITE: white } };
globalThis.Path2D = MockPath;

test('one geometry shares its vector path while each character keeps its own opacity', () => {
  const fillStyle = { visible: true, color: 0x00cafe, texture: white, alpha: 0.8 };
  const geometry = { graphicsData: [{ shape: new Polygon(), holes: [], fillStyle, lineStyle: {} }] };
  const draws = [];
  const activeContext = { fill(path) { draws.push([path, this.globalAlpha, this.fillStyle]); } };
  const renderer = { canvasContext: { setContextTransform() {}, setBlendMode() {}, activeContext } };
  for (const worldAlpha of [0.5, 1]) {
    const model = Object.assign(new Graphics(), { geometry, worldAlpha });
    cacheCanvasPaths(model);
    model._renderCanvas(renderer);
  }
  assert.equal(draws[0][0], draws[1][0]);
  assert.deepEqual(draws[0][0].points, geometry.graphicsData[0].shape.points);
  assert.equal(draws[0][0].closed, true);
  assert.deepEqual(draws.map(d => d.slice(1)), [[0.4, '#00cafe'], [0.8, '#00cafe']]);
});

test('graphics with unsupported shapes or masks use Pixi’s Canvas renderer', () => {
  for (const options of [{ graphicsData: [{ shape: {} }] }, { graphicsData: [], isMask: true }]) {
    const g = Object.assign(new Graphics(), { geometry: options, isMask: options.isMask });
    cacheCanvasPaths(g);
    g._renderCanvas({});
    assert.equal(g.fallback, true);
  }
});
