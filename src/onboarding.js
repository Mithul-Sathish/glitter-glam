// The first session starts in the studio. After the runway, players can
// style a customer, try items in the wardrobe or explore the menu freely.
// Events and optional guides live here, studio choices and rewards in firstlook.js.

import { G } from './game.js';
import { save, ext, persist, level, isOwned } from './save.js';
import { on, emit } from './events.js';
import { registerFeatureInit, registerPopupHold } from './features.js';
import { ITEMS, byId, isMythic, isCapsule, isPassItem } from './items.js';
import { textStyle, PALETTE } from './ui.js';
import { confetti, floatText, sparkleBurst, reducedMotion } from './effects.js';
import { Sfx } from './sound.js';
import { happytime } from './portal.js';
import { holdToasts } from './toast.js';
import { darken } from './util.js';

const DEFAULTS = { step: '', done: false, skipped: false, paid: false };

export function onboard() { return ext('onboard', DEFAULTS); }

/** A save with no real progress yet (a brand-new player). */
export function isFreshSave() {
  return (save.plays || 0) === 0 && (save.shows || 0) === 0 && (save.earned || 0) <= 120 && (save.owned || []).length <= 3;
}

/** Should the OnboardingScene run now (instead of the home screen)? */
export function needsOnboarding() {
  const o = save.onboard;
  if (o?.done) return false;
  // Earlier builds left the tutorial open until a purchase. Keep the
  // player's rewards and let them choose what to do next.
  if (o?.step === 'shop' || o?.paid) {
    finishOnboarding();
    return false;
  }
  if (!(o && o.step) && !isFreshSave()) {
    // an existing player from before onboarding existed: never show it
    const ob = onboard();
    ob.done = true;
    ob.step = 'done';
    persist();
    return false;
  }
  return true;
}

export function setStep(step) {
  const o = onboard();
  if (!o.t0) o.t0 = Date.now();
  o.step = step;
  if (step === 'runway') delete o.draft;
  persist();
  emit('onboard:step', { step });
}

export function finishOnboarding(skipped = false) {
  const o = onboard();
  if (o.done) return;
  delete o.draft;
  o.done = true;
  o.skipped = !!skipped;
  o.step = 'done';
  persist();
  emit('onboard:done', { skipped: !!skipped });
}

/** The first thing to buy: a cute accessory the player can afford right now. */
export function pickTarget() {
  const lv = level();
  const ok = (it) => it && !isMythic(it) && !isCapsule(it) && !isPassItem(it) && !isOwned(it.id) && it.lvl <= lv && it.price > 0 && it.price <= save.coins;
  const prefs = ['neck_heart', 'bag_purse_pink', 'hat_beret', 'hat_flower', 'neck_ribbon', 'hat_bow_pink', 'bag_tote_mint', 'shoes_sneaker'];
  for (const id of prefs) if (ok(byId[id])) return id;
  const pool = ITEMS.filter(ok).sort((a, b) => b.price - a.price);
  return pool.length ? pool[0].id : null;
}

// ------------------------------ guide visuals ------------------------------

/** A cartoon pointing hand; its fingertip is at (0, 0), pointing up. */
export function makeFinger(scale = 1) {
  const c = new PIXI.Container();
  const g = new PIXI.Graphics();
  const ol = 0xc2447c;
  // soft shadow
  g.beginFill(0x50104a, 0.22);
  g.drawRoundedRect(-8, 6, 20, 46, 10);
  g.drawRoundedRect(-20, 36, 44, 40, 16);
  g.endFill();
  g.lineStyle({ width: 3.5, color: ol, join: PIXI.LINE_JOIN.ROUND });
  g.beginFill(0xffffff);
  // index finger
  g.drawRoundedRect(-11, 0, 20, 48, 10);
  g.endFill();
  g.beginFill(0xffffff);
  // palm with folded fingers
  g.drawRoundedRect(-22, 30, 46, 42, 16);
  g.endFill();
  g.beginFill(0xffffff);
  // thumb
  g.drawEllipse(-22, 44, 9, 13);
  g.endFill();
  g.lineStyle(0);
  // knuckle creases
  g.lineStyle({ width: 2.5, color: ol, alpha: 0.6, cap: PIXI.LINE_CAP.ROUND });
  g.moveTo(9, 40); g.lineTo(22, 40);
  g.moveTo(9, 52); g.lineTo(22, 52);
  g.lineStyle(0);
  // nail shine
  g.beginFill(0xffd9ec);
  g.drawRoundedRect(-5, 5, 8, 10, 4);
  g.endFill();
  c.addChild(g);
  c.scale.set(scale);
  c.eventMode = 'none';
  return c;
}

/** Finger + ripple + optional label that taps toward a point. Call guide.pointAt(x, y, dir). */
export function makeGuide(text) {
  const c = new PIXI.Container();
  c.eventMode = 'none';
  const ripple = new PIXI.Graphics();
  ripple.lineStyle({ width: 4, color: 0xffffff, alpha: 0.9 });
  ripple.drawCircle(0, 0, 18);
  ripple.lineStyle(0);
  c.addChild(ripple);
  const hand = new PIXI.Container();
  const finger = makeFinger(0.9);
  hand.addChild(finger);
  c.addChild(hand);
  let label = null;
  const setText = (t) => {
    if (label && !label.destroyed) label.destroy({ children: true });
    label = null;
    if (!t) return;
    label = new PIXI.Container();
    const tx = new PIXI.Text(t, textStyle(16, 0xffffff, darken(PALETTE.pink, 0.35), 4));
    tx.anchor.set(0.5);
    const w = tx.width + 28;
    const bg = new PIXI.Graphics();
    bg.beginFill(darken(PALETTE.pink, 0.45), 0.35);
    bg.drawRoundedRect(-w / 2 + 2, -17 + 4, w, 34, 17);
    bg.endFill();
    bg.beginFill(PALETTE.pink);
    bg.drawRoundedRect(-w / 2, -17, w, 34, 17);
    bg.endFill();
    bg.lineStyle({ width: 2.5, color: 0xffffff });
    bg.drawRoundedRect(-w / 2, -17, w, 34, 17);
    bg.lineStyle(0);
    label.addChild(bg, tx);
    label.w = w;
    c.addChild(label);
  };
  setText(text);
  let t = 0;
  let dir = 'up';
  c.setText = setText;
  /** dir: 'up' = hand below the target pointing up; 'down' = hand above pointing down. */
  c.pointAt = (x, y, d = dir) => {
    dir = d;
    c.position.set(x, y);
    hand.rotation = d === 'down' ? Math.PI : d === 'left' ? -Math.PI / 2 : d === 'right' ? Math.PI / 2 : 0;
    if (label) {
      const off = d === 'down' ? -96 : 100;
      label.position.set(0, d === 'left' || d === 'right' ? 62 : off);
      // keep the label on screen
      const gx = x;
      const half = (label.w || 100) / 2;
      if (gx - half < 6) label.x = 6 + half - gx;
      else if (gx + half > G.W - 6) label.x = G.W - 6 - half - gx;
    }
  };
  c.tick = (ms) => {
    t += ms;
    const k = (t % 1100) / 1100;
    const press = k < 0.35 ? Math.sin((k / 0.35) * Math.PI) : 0;
    const off = 16 - press * 12;
    // hand sits "behind" the fingertip along its direction
    const v = { up: [0, 1], down: [0, -1], left: [1, 0], right: [-1, 0] }[dir];
    hand.position.set(v[0] * off, v[1] * off);
    ripple.alpha = k < 0.3 ? 0 : 1 - (k - 0.3) / 0.7;
    ripple.scale.set(0.5 + (k < 0.3 ? 0 : (k - 0.3) / 0.7) * 1.4);
    if (label) label.scale.set(1 + Math.sin(t / 260) * 0.04);
  };
  return c;
}

/** A glowing rounded outline that pulses around a rectangle (local coords of its parent). */
export function makeGlow(w, h, r = 18, color = 0xffd35c) {
  const g = new PIXI.Graphics();
  g.lineStyle({ width: 10, color, alpha: 0.35 });
  g.drawRoundedRect(-w / 2 - 6, -h / 2 - 6, w + 12, h + 12, r + 6);
  g.lineStyle({ width: 4, color: 0xffffff, alpha: 0.95 });
  g.drawRoundedRect(-w / 2 - 3, -h / 2 - 3, w + 6, h + 6, r + 3);
  g.lineStyle(0);
  g.eventMode = 'none';
  return g;
}

// ------------------------------ wardrobe guide ------------------------------

function findDeep(root, pred) {
  const stack = [root];
  while (stack.length) {
    const n = stack.pop();
    if (n !== root && pred(n)) return n;
    if (n.children) for (const ch of n.children) stack.push(ch);
  }
  return null;
}

function guideWardrobe(scene) {
  const it = byId[scene.params.debutItem];
  if (!it || isOwned(it.id)) return;
  const layer = new PIXI.Container();
  layer.eventMode = 'none';
  const glow = makeGlow(10, 10);
  layer.addChild(glow);
  const guide = makeGuide('');
  layer.addChild(guide);
  layer.visible = false;
  scene.root.addChild(layer);
  let mode = '';
  let glowFor = null;
  const setMode = (m, text) => { if (mode !== m) { mode = m; guide.setText(text); } };

  const tick = () => {
    if (layer.destroyed || !scene.root || scene.root.destroyed || !scene.params.debutItem || scene.cat !== it.cat) {
      G.app.ticker.remove(tick);
      if (!layer.destroyed) layer.destroy({ children: true });
      return;
    }
    let target = null, text = '', m = '';
    if (scene.preview && scene.preview.id === it.id && scene.tryBar && !scene.tryBar.destroyed) {
      target = findDeep(scene.tryBar, (n) => n.label && n.label instanceof PIXI.Text);
      m = 'buy';
    } else {
      target = findDeep(scene.gridBox || scene.root, (n) => n.itemId === it.id);
      m = 'card'; text = 'Try it on!';
    }
    if (!target || target.destroyed || scene.modal || (scene.preview && m !== 'buy')) {
      layer.visible = false;
      return;
    }
    const p = G.pt(target.getGlobalPosition());
    // hide while the card is scrolled out of the grid
    if (m === 'card' && scene.gridArea) {
      const a = scene.gridArea;
      if (p.y < a.y + 20 || p.y > a.y + a.h - 20) { layer.visible = false; return; }
    }
    layer.visible = true;
    setMode(m, text);
    if (glowFor !== target) {
      glowFor = target;
      const b = target.getLocalBounds();
      glow.clear();
      const w = b.width, h = b.height, r = m === 'buy' ? h / 2 : 18;
      glow.lineStyle({ width: 10, color: 0xffd35c, alpha: 0.35 });
      glow.drawRoundedRect(-w / 2 - 6, -h / 2 - 6, w + 12, h + 12, r + 6);
      glow.lineStyle({ width: 4, color: 0xffffff, alpha: 0.95 });
      glow.drawRoundedRect(-w / 2 - 3, -h / 2 - 3, w + 6, h + 6, r + 3);
      glow.lineStyle(0);
      glow.pivot.set(-(b.x + w / 2), -(b.y + h / 2));
    }
    glow.position.set(p.x, p.y);
    glow.alpha = reducedMotion() ? 1 : 0.65 + 0.35 * Math.sin(performance.now() / 240);
    // The price button now says Buy. Keep its glow but leave the outfit
    // and category tabs clear if the player wants to keep browsing.
    guide.visible = m !== 'buy' && !reducedMotion();
    if (!guide.visible) return;
    guide.tick(G.app.ticker.deltaMS);
    const tb = target.getLocalBounds();
    // If the caption would cover the category tabs, keep just the glow.
    const dir = p.y + tb.y + tb.height * 0.75 + 128 > G.H ? 'down' : 'up';
    const tipY = dir === 'up' ? p.y + tb.y + tb.height * 0.75 : p.y + tb.y + tb.height * 0.2;
    if (dir === 'down' && tipY - 128 < scene.gridArea?.y) guide.visible = false;
    guide.pointAt(p.x, tipY, dir);
    if (scene.root.children[scene.root.children.length - 1] !== layer) scene.root.addChild(layer);
  };
  G.app.ticker.add(tick);
}

function celebrateFirstBuy(id) {
  const it = byId[id];
  const W = G.W, H = G.H;
  // the Glam XP / tier toasts for this purchase wait until the big moment has played
  holdToasts(true, 2600);
  Sfx.fanfare();
  confetti(W, 110);
  happytime();
  sparkleBurst(W / 2, H / 2, { n: 30, power: 1.6 });
  floatText(W / 2, H * 0.36, 'Your first style!', { size: 38, fill: 0xffe08a, dur: 2200, hold: 1300 });
  if (it) floatText(W / 2, H * 0.36 + 46, it.name + ' is yours ♥', { size: 22, fill: 0xffffff, dur: 2400, hold: 1500 });
}

// ------------------------------ wiring ------------------------------

// Keep the first return home clear, even after a styling request. After
// that, the first completed activity or a new session releases the hold.
// All manual buttons (including Daily) remain available throughout.
let quietHome = false, firstHome = null, played = false;
on('onboard:done', () => {
  quietHome = !save.plays && !save.shows;
  firstHome = null;
  played = false;
});
function completed() {
  played = true;
  if (firstHome) quietHome = false;
}
on('game:end', completed);
on('show:end', completed);
on('boutique:styled', completed);
on('menu:built', ({ scene }) => {
  if (quietHome) firstHome = scene.params;
});
on('scene:mounted', ({ scene }) => {
  // Rotation rebuilds the same home screen with its original params.
  if (firstHome && played && scene.params !== firstHome) {
    quietHome = false;
    firstHome = null;
  }
});
registerPopupHold(() => quietHome || !!(save.onboard && !save.onboard.done));

registerFeatureInit(() => {
  on('scene:mounted', ({ scene }) => {
    if (scene.params?.debutItem && scene.tabs) guideWardrobe(scene);
  });
  on('item:got', ({ id, source }) => {
    if (source !== 'shop' || !G.scene?.params?.debutItem) return;
    delete G.scene.params.debutItem;
    celebrateFirstBuy(id);
  });
  on('save:restored', () => {
    if (!isFreshSave() && !save.onboard?.done) finishOnboarding(true);
    quietHome = false;
    if (G.scene?.params) delete G.scene.params.debutItem;
  });
});
