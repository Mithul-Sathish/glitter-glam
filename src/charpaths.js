// Pixi v7's Canvas fallback replays every vertex via lineTo on each frame.
// Only character polygons are immutable after construction. Store their
// vector paths with the shared geometry, never a scaled bitmap or a model.
// Other shapes, custom styles and masks keep the normal Pixi rendering path.
const paths = new WeakMap();
const css = color => '#' + color.toString(16).padStart(6, '0');

function compile(data) {
  const entries = [];
  for (const { shape, fillStyle: f, lineStyle: l, holes, matrix } of data) {
    if (!(shape instanceof PIXI.Polygon) || matrix || holes.length ||
        (f.visible && f.texture !== PIXI.Texture.WHITE) ||
        (l.visible && (l.texture !== PIXI.Texture.WHITE || l.alignment !== 0.5))) return null;
    const p = shape.points;
    if (p.length < 4) continue;
    const path = new Path2D();
    path.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) path.lineTo(p[i], p[i + 1]);
    if (shape.closeStroke) path.closePath();
    entries.push({ path, fill: f.visible && css(f.color), line: l.visible && css(l.color), f, l });
  }
  return entries;
}

function renderPaths(renderer) {
  const geometry = this.geometry;
  let entries = paths.get(geometry);
  if (entries === undefined) {
    entries = compile(geometry.graphicsData);
    paths.set(geometry, entries);
  }
  if (!entries || this.tint !== 0xffffff || this.isMask) {
    PIXI.Graphics.prototype._renderCanvas.call(this, renderer);
    return;
  }
  const canvas = renderer.canvasContext, ctx = canvas.activeContext;
  canvas.setContextTransform(this.worldTransform);
  canvas.setBlendMode(this.blendMode);
  for (const { path, fill, line, f, l } of entries) {
    if (fill) {
      ctx.globalAlpha = this.worldAlpha * f.alpha;
      ctx.fillStyle = fill;
      ctx.fill(path);
    }
    if (line) {
      ctx.globalAlpha = this.worldAlpha * l.alpha;
      ctx.strokeStyle = line;
      ctx.lineWidth = l.width;
      ctx.lineJoin = l.join;
      ctx.lineCap = l.cap;
      ctx.miterLimit = l.miterLimit;
      ctx.stroke(path);
    }
  }
}

export function cacheCanvasPaths(graphics) {
  // Per-object hook only. WebGL still uses the original geometry batches.
  if (typeof Path2D === 'function') graphics._renderCanvas = renderPaths;
}
