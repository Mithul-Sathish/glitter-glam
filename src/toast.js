// Global toasts: small glossy pills that slide down under the HUD, stack up to
// three at a time and slide away by themselves. They live on the stage above
// every scene, so they survive scene switches (a toast shown on a results
// screen is still readable on the next screen).
//
//   toast(text, { icon, color, sub, bar, dur, sfx, onTap })
//     text   main line (short!)
//     icon   a makeIcon() kind from ui.js (default 'star')
//     color  pill colour (default purple)
//     sub    optional smaller second line
//     bar    optional progress bar { from, to } (0..1): animates from -> to
//     dur    ms on screen (default 2400)
//     sfx    an Sfx name to play when it appears (e.g. 'sparkle'), or null
//     onTap  optional: tapping the toast calls it (and dismisses the toast);
//            only on the home screen and game hub, elsewhere taps pass through
//
// Returns nothing; toasts are fire-and-forget.
// holdToasts(on) parks new toasts during a big reveal (see below).

import { G } from './game.js';
import { makeIcon, textStyle, PALETTE } from './ui.js';
import { tween, Ease, killTweensOf } from './tween.js';
import { Sfx } from './sound.js';
import { darken, lighten } from './util.js';
import { on } from './events.js';

const MAX_VISIBLE = 3;
const TOP = 66; // just under the HUD pills
const GAP = 6;
let layer = null;
const visible = [];
const queue = [];

function ensureLayer() {
  if (layer && !layer.destroyed && layer.parent) {
    // keep toasts above anything added to the stage after them
    const st = G.app.stage;
    if (st.children[st.children.length - 1] !== layer) st.addChild(layer);
    return layer;
  }
  layer = new PIXI.Container();
  layer.eventMode = 'passive';
  G.app.stage.addChild(layer);
  return layer;
}

function build(text, o) {
  const color = o.color ?? PALETTE.purple;
  const c = new PIXI.Container();
  const maxW = Math.min(420, G.W - 24);
  const title = new PIXI.Text(text, textStyle(17, 0xffffff, darken(color, 0.4), 4));
  title.anchor.set(0, 0.5);
  let sub = null;
  if (o.sub) {
    sub = new PIXI.Text(o.sub, { ...textStyle(12, lighten(color, 0.75), darken(color, 0.45), 3), fontWeight: '800' });
    sub.anchor.set(0, 0.5);
  }
  const iconR = 17;
  const textX = 14 + iconR * 2 + 8;
  const room = maxW - textX - 16;
  if (title.width > room) title.scale.set(room / title.width);
  if (sub && sub.width > room) sub.scale.set(room / sub.width);
  const hasBar = !!o.bar;
  const h = 44 + (sub ? 14 : 0) + (hasBar ? 10 : 0);
  const w = Math.min(maxW, Math.max(200, textX + Math.max(title.width, sub ? sub.width : 0, hasBar ? 150 : 0) + 18));

  const g = new PIXI.Graphics();
  g.beginFill(darken(color, 0.5), 0.45);
  g.drawRoundedRect(-w / 2 + 2, 4, w, h, 22);
  g.endFill();
  g.beginFill(color, 0.97);
  g.drawRoundedRect(-w / 2, 0, w, h, 22);
  g.endFill();
  g.beginFill(0xffffff, 0.22);
  g.drawRoundedRect(-w / 2 + 6, 4, w - 12, h * 0.4, 16);
  g.endFill();
  g.lineStyle({ width: 2.5, color: 0xffffff, alpha: 0.85 });
  g.drawRoundedRect(-w / 2, 0, w, h, 22);
  g.lineStyle(0);
  c.addChild(g);

  // icon in a white bubble
  const bub = new PIXI.Graphics();
  bub.beginFill(0xffffff, 0.95);
  bub.drawCircle(0, 0, iconR);
  bub.endFill();
  bub.position.set(-w / 2 + 14 + iconR, h / 2);
  c.addChild(bub);
  const ic = makeIcon(o.icon || 'star', iconR * 1.3);
  ic.position.copyFrom(bub.position);
  c.addChild(ic);
  tween(ic.scale, { x: 1.25, y: 1.25 }, 260, { ease: Ease.sineInOut, yoyo: true, delay: 200 });

  const tx = -w / 2 + textX;
  let y = sub || hasBar ? 15 : h / 2;
  title.position.set(tx, y);
  c.addChild(title);
  if (sub) { y += 18; sub.position.set(tx, y); c.addChild(sub); }
  if (hasBar) {
    const bw = w - textX - 18;
    const by = h - 16;
    const bg = new PIXI.Graphics();
    bg.beginFill(darken(color, 0.45), 0.8);
    bg.drawRoundedRect(tx, by, bw, 9, 4.5);
    bg.endFill();
    c.addChild(bg);
    const fill = new PIXI.Graphics();
    fill.beginFill(0xffd35c);
    fill.drawRoundedRect(0, 0, bw, 9, 4.5);
    fill.endFill();
    fill.position.set(tx, by);
    const from = Math.max(0.03, Math.min(1, o.bar.from || 0));
    const to = Math.max(0.03, Math.min(1, o.bar.to || 0));
    fill.scale.x = from;
    c.addChild(fill);
    tween(fill.scale, { x: to }, 700, { delay: 250, ease: Ease.cubicOut });
  }
  c.toastH = h + 4;
  if (o.onTap) {
    c.tapFn = o.onTap;
    c.on('pointertap', () => { if (!tappableHere()) return; try { o.onTap(); } catch (e) { /* ignore */ } dismiss(c); });
  }
  setTappable(c);
  return c;
}

// Toasts slide in over whatever is on screen. During play, on results panels,
// in the Photo Booth... a tap meant for a button under a toast must reach that
// button, so toasts only take taps (and open their panel) on the calm hub
// screens. Everywhere else they are see-through to the pointer.
const TAP_SCENES = new Set(['MenuScene', 'GameHubScene']);
function tappableHere() {
  const sc = G.scene;
  return !!(sc && sc.constructor && TAP_SCENES.has(sc.constructor.name));
}
function setTappable(c) {
  const on = !!c.tapFn && tappableHere();
  c.eventMode = on ? 'static' : 'none';
  c.cursor = on ? 'pointer' : 'default';
}
try { on('scene:mounted', () => { for (const t of visible) if (!t.destroyed) setTappable(t); }); } catch (e) { /* ignore */ }

function layout() {
  let y = TOP;
  for (const t of visible) {
    killTweensOf(t.position);
    tween(t.position, { y }, 220, { ease: Ease.quadOut });
    y += t.toastH + GAP;
  }
}

function dismiss(t) {
  if (t.leaving) return;
  t.leaving = true;
  clearTimeout(t.timer);
  killTweensOf(t);
  tween(t, { alpha: 0 }, 220, {
    onDone: () => {
      const i = visible.indexOf(t);
      if (i >= 0) visible.splice(i, 1);
      if (!t.destroyed) t.destroy({ children: true });
      layout();
      pump();
    },
  });
  tween(t.position, { y: t.position.y - 20 }, 220);
}

function pump() {
  while (!held && visible.length < MAX_VISIBLE && queue.length) {
    const { text, o } = queue.shift();
    if (!G.app) return;
    const lay = ensureLayer();
    const t = build(text, o);
    let y = TOP;
    for (const v of visible) y += v.toastH + GAP;
    t.position.set(G.W / 2, y - 30);
    t.alpha = 0;
    t.scale.set(0.85);
    lay.addChild(t);
    visible.push(t);
    tween(t, { alpha: 1 }, 180);
    tween(t.position, { y }, 320, { ease: Ease.backOut });
    tween(t.scale, { x: 1, y: 1 }, 320, { ease: Ease.backOut });
    if (o.sfx && Sfx[o.sfx]) { try { Sfx[o.sfx](); } catch (e) { /* audio not ready */ } }
    t.timer = setTimeout(() => dismiss(t), o.dur || 2400);
  }
}

export function toast(text, opts = {}) {
  queue.push({ text: String(text), o: opts });
  // a burst of many toasts collapses: drop the oldest queued ones beyond 4
  while (queue.length > 4) queue.shift();
  pump();
}

/**
 * holdToasts(true) during a big moment that toasts must not cover (e.g. the
 * capsule reveal): visible toasts step aside and new ones wait in the queue
 * until holdToasts(false). A hold releases itself after maxMs as a safety net.
 */
let held = false;
let holdTimer = null;
export function holdToasts(on, maxMs = 20000) {
  clearTimeout(holdTimer);
  held = !!on;
  if (held) {
    for (const t of visible.slice()) dismiss(t);
    holdTimer = setTimeout(() => holdToasts(false), maxMs);
  } else pump();
}

/** Recentre visible toasts (call after a resize; harmless any time). */
export function relayoutToasts() {
  for (const t of visible) t.x = G.W / 2;
}

try { window.addEventListener('resize', () => setTimeout(relayoutToasts, 200)); } catch (e) { /* non-browser */ }
