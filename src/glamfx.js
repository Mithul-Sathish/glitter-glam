// Try-on flourish. A single set of paths per preview layer keeps rapid
// changes cheap and makes each tap replace the previous animation.
import { registerFeatureInit } from './features.js';
import { on } from './events.js';
import { byId } from './items.js';
import { reducedMotion } from './effects.js';
import { drawSparkle, lighten } from './util.js';
import { tween, Ease } from './tween.js';

const wraps = new WeakMap();

function makeWrap(layer) {
  // A sibling keeps both the model bounds and the four-model cache intact.
  const group = new PIXI.Container();
  group.eventMode = 'none';
  layer.parent.addChildAt(group, layer.parent.getChildIndex(layer) + 1);
  const bands = [-1, 1].map(side => {
    const band = new PIXI.Graphics();
    band.beginFill(0xffffff, 0.85)
      .moveTo(-116, 0).bezierCurveTo(-77, 27, 90, 21, 116, -16)
      .bezierCurveTo(114, 13, 85, 19, 59, 23)
      .bezierCurveTo(-9, 34, -91, 24, -116, 0).endFill();
    band.scale.x = side;
    const thread = new PIXI.Graphics();
    thread.lineStyle(3, 0xffffff).moveTo(-86, 24)
      .bezierCurveTo(-19, 44, 100, 24, 112, 5);
    thread.beginFill(0xffffff);
    drawSparkle(thread, 111, 0, 22);
    thread.endFill();
    band.addChild(thread);
    group.addChild(band);
    return band;
  });
  const glints = Array.from({ length: 12 }, (_, i) => {
    const g = new PIXI.Graphics();
    g.lineStyle(3, 0xffffff).beginFill(0xffffff);
    drawSparkle(g, 0, 0, i % 3 === 0 ? 25 : 15);
    g.endFill();
    group.addChild(g);
    return g;
  });
  const wrap = { group, bands, glints };
  wraps.set(layer, wrap);
  return wrap;
}

function transform({ model, height, id }) {
  if (reducedMotion()) return;
  const layer = model.parent;
  const wrap = wraps.get(layer) || makeWrap(layer);
  const { group, bands, glints } = wrap;
  wrap.animation?.cancel();
  group.visible = false;
  group.scale.set(height / 560);
  const tint = lighten(byId[id]?.p.c1 ?? 0xff4798, 0.15);
  bands[0].tint = tint;
  bands[1].tint = 0xffce54;
  glints.forEach((g, i) => { g.tint = i % 2 ? 0xffbe38 : tint; });

  // The scene sets the model's foot position just after previewLook returns.
  // Keep the arcs below her chin, then finish with glints in the margins.
  wrap.animation = tween(group, {}, 530, {
    ease: Ease.linear,
    onUpdate(p) {
      if (group.destroyed || model.destroyed) return;
      if (!group.visible) {
        group.visible = true;
        layer.parent.toLocal(model.position, layer, group.position);
      }
      bands.forEach((band, i) => {
        const t = Math.max(0, Math.min(1, (p - i * 0.1) / 0.68));
        band.alpha = Math.sin(t * Math.PI);
        band.y = -40 - 251 * Ease.quadOut(t);
        band.rotation = (i ? 1 : -1) * (0.42 - 0.52 * t);
        band.scale.x = (i ? 1 : -1) * (0.65 + 0.54 * t);
      });
      glints.forEach((g, i) => {
        const t = Math.max(0, Math.min(1, (p - i * 0.035) / 0.61));
        const side = i % 2 ? 1 : -1;
        g.x = side * (70 + (i * 31 % 52) + 48 * t);
        g.y = -33 - i * 29 - 96 * t;
        g.rotation = (t - 0.5) * 1.25;
        g.scale.set(Math.sin(t * Math.PI));
      });
    },
    onDone: () => { group.visible = false; wrap.animation = null; },
  });
}

registerFeatureInit(() => on('look:change', transform));
