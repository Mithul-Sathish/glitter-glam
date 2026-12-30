// Two trimmed panels meet over the cut. Draw their paths once, then move the
// panels, even on the Canvas renderer. No scene snapshots or full-screen masks.
import { drawHeart, drawSparkle } from './util.js';
import { tween, Ease } from './tween.js';
import { isNight } from './theme.js';
import { Sfx } from './sound.js';
import { reducedMotion } from './effects.js';

function panels(view, w, h) {
  const night = isNight();
  const gold = night ? 0xffc58b : 0xffdc86;
  const edge = night ? 0xb091ee : 0xfff0ed;
  const span = w / 2 + h * 0.09 + 8;
  const sides = [-1, 1].map(side => {
    const g = new PIXI.Graphics();
    g.scale.x = side;
    // The same slanted seam on both panels, overlapping by two pixels.
    function stripe(start, end, color, alpha = 1) {
      const d = side * h * 0.09;
      g.beginFill(color, alpha).drawPolygon([
        start + d, -1, end + d, -1, end - d, h + 1, start - d, h + 1,
      ]).endFill();
    }
    stripe(-1, span, night ? 0x432265 : 0xf2579b);
    stripe(0, 5, gold);
    stripe(5, 10, edge);
    stripe(10, 36, night ? 0x6d42a2 : 0xff89b7);
    stripe(36, 38, edge);
    stripe(46, 49, edge, 0.55);
    stripe(66, span * 0.58, 0xffffff, 0.075);
    stripe(span * 0.65, span * 0.78, 0xffffff, 0.075);
    g.beginFill(edge);
    for (let i = -Math.ceil(h / 72); i <= h / 72; i++) {
      drawSparkle(g, 23 - side * i * 36 * 0.18, h / 2 + i * 36, i % 2 ? 4 : 8);
    }
    g.endFill();
    view.addChild(g);
    return g;
  });
  const jewel = new PIXI.Graphics();
  for (const [r, color] of [[48, 0x922d70], [45, gold], [39, edge], [35, 0xe9217c], [29, 0xff74af]]) {
    jewel.beginFill(color);
    drawHeart(jewel, 0, -6, r);
    jewel.endFill();
  }
  jewel.beginFill(0xffffff);
  drawSparkle(jewel, -14, -15, 10);
  drawSparkle(jewel, 59, -22, 12);
  drawSparkle(jewel, -54, 21, 9);
  jewel.endFill();
  view.addChild(jewel);
  jewel.position.set(w / 2, h / 2);
  return closed => {
    sides[0].x = w / 2 - span * (1 - closed);
    sides[1].x = w - sides[0].x;
    jewel.scale.set(closed * (0.84 + Math.sin(closed * 2.6) * 0.4));
    jewel.alpha = Math.min(1, closed * 2);
    jewel.rotation = (closed - 1) * 0.45;
  };
}

export function curtain(stage, w, h, cut) {
  const view = new PIXI.Container();
  // Don't let a double tap buy something on the departing screen. The
  // incoming scene can already be used while the panels are parting.
  view.eventMode = 'static';
  view.hitArea = new PIXI.Rectangle(0, 0, w, h);
  stage.addChild(view);
  const quiet = reducedMotion();
  let draw;
  if (quiet) {
    view.addChild(new PIXI.Graphics().beginFill(isNight() ? 0x432265 : 0xffbfdf).drawRect(0, 0, w, h).endFill());
    draw = closed => { view.alpha = closed; };
  } else {
    draw = panels(view, w, h);
    Sfx.whoosh();
  }
  draw(0);
  tween(view, {}, quiet ? 70 : 135, {
    ease: Ease.sineInOut, onUpdate: draw,
    onDone() {
      view.eventMode = 'none';
      const opening = tween(view, {}, quiet ? 90 : 190, {
        ease: Ease.quadOut,
        onUpdate: p => draw(1 - p),
        onDone: () => view.destroy({ children: true }),
      });
      view.once('destroyed', () => opening.cancel());
      cut();
    },
  });
  return view;
}
