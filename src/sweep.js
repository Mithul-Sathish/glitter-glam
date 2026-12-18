// A swipe tests the entire path between input samples, even on a slow frame.
import { on } from './events.js';
import { registerFeatureInit } from './features.js';
import { tween, killTweensOf } from './tween.js';

export { sweepHit } from './util.js';

function attach({ scene }) {
  if (!scene.sweep || !(scene.rw || scene.playLayer)) return;
  const { root, W, H } = scene;
  root.eventMode = 'static';
  root.hitArea = new PIXI.Rectangle(0, 0, W, H);
  const trail = new PIXI.Container();
  trail.eventMode = 'none';
  root.addChild(trail);
  let pointer = null, start, slot = 0;
  const reset = () => { pointer = null; };
  root.on('pointerdown', e => {
    if (!scene.running || scene.leaving || pointer !== null || e.button > 0) return;
    start = root.toLocal(e.global);
    if (start.y < 62) return; // HUD and exits
    pointer = e.pointerId;
  });
  const move = e => {
    if (pointer !== e.pointerId || !scene.running || scene.leaving) return;
    const end = root.toLocal(e.global);
    if (Math.hypot(end.x - start.x, end.y - start.y) < 5) return;
    scene.sweep(start.x, start.y, end.x, end.y);
    // Recycle a short, translucent ribbon. Ordinary taps allocate no segments.
    const g = trail.children[slot] || trail.addChild(new PIXI.Graphics());
    slot = (slot + 1) % 10;
    killTweensOf(g);
    g.clear();
    for (const [width, color] of [[9, 0xff83c9], [4, 0xfff1ad]]) {
      g.lineStyle({ width, color, cap: 'round' }).moveTo(start.x, start.y).lineTo(end.x, end.y);
    }
    g.alpha = 0.85;
    tween(g, { alpha: 0 }, 180);
    start = end;
  };
  root.on('pointermove', move);
  // A drag ending over Skip or Close didn't start on that button.
  // Handle release before the button's pointerup handler can exit the round.
  root.on('pointerupcapture', e => {
    if (e.pointerId !== pointer) return;
    move(e);
    reset();
    if (root.toLocal(e.global).y < 62) e.stopPropagation();
  });
  for (const type of ['pointerupoutside', 'pointercancel', 'pointerleave']) {
    root.on(type, e => { if (pointer === e.pointerId) reset(); });
  }
  window.addEventListener('blur', reset);
  window.addEventListener('pointercancel', reset);
  root.once('destroyed', () => {
    window.removeEventListener('blur', reset);
    window.removeEventListener('pointercancel', reset);
  });
}

registerFeatureInit(() => on('scene:mounted', attach));
