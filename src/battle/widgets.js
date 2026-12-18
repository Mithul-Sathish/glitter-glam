// Small drawing helpers shared by the Style Battle screens.

import { G } from '../game.js';
import { characterAtHeight } from '../character.js';
import { makeIcon, textStyle, PALETTE, staticBackdrop } from '../ui.js';
import { tween, Ease, killTweensOf } from '../tween.js';
import { Sfx } from '../sound.js';
import { sparkleBurst } from '../effects.js';
import { starPoints, mixColor, darken, rand } from '../util.js';

export const DEFAULT_BG = [0x3a1466, 0xc0509a];

/** Tiny figures in the lobby and final votes. On Canvas, draw each rival
 * once instead of replaying thousands of paths per frame. Keep the player
 * and WebGL figures live. The booth and card animations still run normally. */
export function gridFigure(player, height) {
  const { eq, skin, look } = player.avatar;
  const ch = characterAtHeight(eq, skin, height, { look });
  const renderer = G.app.renderer;
  if (player.isMe || renderer.type !== PIXI.RENDERER_TYPE.CANVAS) return ch;

  // Render at 2x display size. Pad the fixed character frame for accessories
  // and keep the origin between the feet for the entrance animation.
  const wrap = new PIXI.Container();
  wrap.addChild(ch);
  const w = Math.ceil(height * 0.6), h = Math.ceil(height);
  const region = new PIXI.Rectangle(-w / 2, 4 - h, w, h);
  let texture;
  try {
    texture = renderer.generateTexture(wrap, { region, resolution: 2 });
  } catch {
    wrap.removeChild(ch);
    wrap.destroy();
    return ch;
  }
  wrap.destroy({ children: true });
  const sprite = new PIXI.Sprite(texture);
  sprite.anchor.set(0.5, 1 - 4 / h);
  sprite.once('destroyed', () => texture.destroy(true));
  return sprite;
}

/** Theme-tinted stage backdrop: gradient, glitter dots, soft spotlight cones. */
export function drawStageBg(W, H, theme, { dark = 0.35, cones = true } = {}) {
  const c = new PIXI.Container();
  const [top, bot] = theme ? theme.bg : DEFAULT_BG;
  const g = new PIXI.Graphics();
  const bands = 26;
  for (let i = 0; i < bands; i++) {
    const t = i / (bands - 1);
    g.beginFill(mixColor(mixColor(top, 0x1a0a24, dark), mixColor(bot, 0x1a0a24, dark * 0.6), t));
    g.drawRect(0, (H / bands) * i - 1, W, H / bands + 2);
    g.endFill();
  }
  for (let i = 0; i < 46; i++) {
    g.beginFill(0xffffff, rand(0.08, 0.4));
    g.drawCircle(rand(0, W), rand(0, H * 0.7), rand(1, 2.8));
    g.endFill();
  }
  c.addChild(g);
  if (cones) {
    const k = new PIXI.Graphics();
    for (const x of [W * 0.18, W * 0.5, W * 0.82]) {
      k.beginFill(0xfff3c0, 0.07);
      k.drawPolygon([x - 22, 0, x + 22, 0, x + W * 0.22, H, x - W * 0.22, H]);
      k.endFill();
    }
    c.addChild(k);
  }
  return staticBackdrop(c, W, H);
}

/** A row of 5 stars showing value 0..5 (partial stars fill left to right). */
export function starMeter(size = 22, gap = 4, { empty = 0x000000, emptyAlpha = 0.22, fill = 0xffd35c } = {}) {
  const c = new PIXI.Container();
  const stars = [];
  for (let i = 0; i < 5; i++) {
    const s = new PIXI.Container();
    const bg = new PIXI.Graphics();
    bg.beginFill(empty, emptyAlpha);
    bg.drawPolygon(starPoints(0, 0, 5, size / 2, size / 4.2));
    bg.endFill();
    s.addChild(bg);
    const fg = new PIXI.Graphics();
    fg.beginFill(fill);
    fg.drawPolygon(starPoints(0, 0, 5, size / 2, size / 4.2));
    fg.endFill();
    fg.beginFill(0xffffff, 0.6);
    fg.drawCircle(-size * 0.12, -size * 0.14, size * 0.08);
    fg.endFill();
    const m = new PIXI.Graphics();
    s.addChild(fg);
    s.addChild(m);
    fg.mask = m;
    s.x = i * (size + gap);
    s.meta = { fg, m };
    c.addChild(s);
    stars.push(s);
  }
  c.pivot.x = (4 * (size + gap)) / 2;
  c.value = 0;
  c.set = (v) => {
    c.value = v;
    stars.forEach((s, i) => {
      const f = Math.max(0, Math.min(1, v - i));
      s.meta.m.clear();
      if (f > 0) {
        s.meta.m.beginFill(0xffffff);
        s.meta.m.drawRect(-size / 2, -size / 2, size * f, size);
        s.meta.m.endFill();
      }
    });
  };
  c.stars = stars;
  c.set(0);
  return c;
}

/**
 * Tappable 1..5 star rating. onRate(stars) fires once per tap; lock() freezes it.
 */
export function starRating(size, onRate) {
  const c = new PIXI.Container();
  const gap = size * 0.18;
  const meter = starMeter(size, gap, { empty: 0xffffff, emptyAlpha: 0.35 });
  c.addChild(meter);
  let locked = false;
  meter.stars.forEach((s, i) => {
    s.eventMode = 'static';
    s.cursor = 'pointer';
    s.hitArea = new PIXI.Circle(0, 0, size * 0.62);
    s.on('pointerover', () => { if (!locked) preview(i + 1); });
    s.on('pointerout', () => { if (!locked) meter.set(c.value || 0); });
    s.on('pointertap', () => {
      if (locked) return;
      c.value = i + 1;
      meter.set(i + 1);
      for (let k = 0; k <= i; k++) {
        const st = meter.stars[k];
        killTweensOf(st.scale);
        st.scale.set(0.6);
        tween(st.scale, { x: 1, y: 1 }, 360, { delay: k * 45, ease: Ease.backOut });
      }
      Sfx.star(i);
      const gp = G.pt(s.getGlobalPosition());
      sparkleBurst(gp.x, gp.y, { n: 6 + i * 3, power: 0.7 + i * 0.12 });
      if (onRate) onRate(i + 1, meter.stars.map((st) => G.pt(st.getGlobalPosition())));
    });
  });
  const preview = (n) => meter.set(n);
  c.value = 0;
  c.set = (v) => { c.value = v; meter.set(v); };
  c.lock = () => { locked = true; meter.stars.forEach((s) => { s.eventMode = 'none'; }); };
  c.unlock = () => { locked = false; meter.stars.forEach((s) => { s.eventMode = 'static'; }); };
  c.meter = meter;
  return c;
}

/** Round countdown with a draining ring. set(msLeft, totalMs). */
export function timerBubble(r = 30) {
  const c = new PIXI.Container();
  const base = new PIXI.Graphics();
  c.addChild(base);
  const ring = new PIXI.Graphics();
  c.addChild(ring);
  const t = new PIXI.Text('', textStyle(r * 0.86, 0xffffff, 0x5a1f3c, 4));
  t.anchor.set(0.5);
  c.addChild(t);
  let last = -1, urgent = null, lastArc = -1;
  c.set = (ms, total) => {
    const sec = Math.ceil(ms / 1000);
    const u = sec <= 10;
    if (u !== urgent) {
      urgent = u;
      base.clear();
      base.beginFill(darken(u ? 0xe8263f : PALETTE.purple, 0.4), 0.5);
      base.drawCircle(0, 3, r + 4);
      base.endFill();
      base.beginFill(u ? 0xe8263f : PALETTE.purple);
      base.drawCircle(0, 0, r + 4);
      base.endFill();
      base.beginFill(0xffffff, 0.25);
      base.drawEllipse(0, -r * 0.45, r * 0.6, r * 0.3);
      base.endFill();
    }
    const f = Math.max(0, Math.min(1, ms / total));
    // Rebuild only when the arc has moved by a visible amount.
    const arc = Math.round(f * 360);
    if (arc === lastArc && sec === last) return sec;
    lastArc = arc;
    ring.clear();
    ring.lineStyle({ width: 5, color: 0xffffff, alpha: 0.25 });
    ring.drawCircle(0, 0, r - 2);
    ring.lineStyle({ width: 5, color: u ? 0xffe08a : 0xffffff, cap: PIXI.LINE_CAP.ROUND });
    if (f > 0.002) ring.arc(0, 0, r - 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f);
    ring.lineStyle(0);
    if (sec !== last) {
      last = sec;
      t.text = String(Math.max(0, sec));
      if (u && sec > 0) {
        killTweensOf(c.scale);
        c.scale.set(1.22);
        tween(c.scale, { x: 1, y: 1 }, 380, { ease: Ease.backOut });
      }
    }
    return sec;
  };
  return c;
}

/**
 * "GLAM SQUAD" ribbon that marks an NPC stylist, "YOU" for the player, or
 * (real = true) "REAL PLAYER" for another person in an online room.
 */
export function squadRibbon(isMe, size = 10, real = false, custom = null) {
  const c = new PIXI.Container();
  // custom { label, color }: e.g. CHALLENGER for a friend's challenge-link look
  const label = isMe ? 'YOU' : custom ? custom.label : real ? 'REAL PLAYER' : 'GLAM SQUAD';
  const t = new PIXI.Text(label, { ...textStyle(size, 0xffffff, 0x000000, 0), fontWeight: '900', letterSpacing: 0.5 });
  t.anchor.set(0.5);
  const w = t.width + size * 1.2, h = size * 1.7;
  const g = new PIXI.Graphics();
  g.beginFill(isMe ? PALETTE.pink : custom ? custom.color : real ? 0x1f9e8a : 0x7a4ab0);
  g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
  g.endFill();
  g.lineStyle({ width: 1.5, color: 0xffffff, alpha: 0.8 });
  g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
  c.addChild(g);
  c.addChild(t);
  return c;
}

/** Name + ribbon block. */
export function nameBlock(player, size = 16) {
  const c = new PIXI.Container();
  const n = new PIXI.Text(player.name, textStyle(size, 0xffffff, darken(player.color, 0.35), Math.max(3, size / 5)));
  n.anchor.set(0.5);
  c.addChild(n);
  const rb = squadRibbon(player.isMe, Math.max(8, size * 0.52), !player.isMe && !player.isBot, player.ribbon);
  rb.y = size * 0.95;
  c.addChild(rb);
  return c;
}

/** Little round face token for compact player strips. */
export function playerToken(player, r = 14) {
  const c = new PIXI.Container();
  const g = new PIXI.Graphics();
  g.beginFill(darken(player.color, 0.35), 0.6);
  g.drawCircle(0, 2, r);
  g.endFill();
  g.beginFill(player.color);
  g.drawCircle(0, 0, r);
  g.endFill();
  g.lineStyle({ width: 2, color: 0xffffff, alpha: 0.9 });
  g.drawCircle(0, 0, r);
  g.lineStyle(0);
  c.addChild(g);
  const t = new PIXI.Text(player.isMe ? '♥' : player.name[0], textStyle(r * 1.05, 0xffffff, darken(player.color, 0.4), 2));
  t.anchor.set(0.5);
  c.addChild(t);
  const chk = makeIcon('check', r * 1.05);
  chk.position.set(r * 0.72, r * 0.72);
  chk.visible = false;
  c.addChild(chk);
  c.setReady = (v) => {
    if (v && !chk.visible) {
      chk.visible = true;
      chk.scale.set(0);
      tween(chk.scale, { x: 1, y: 1 }, 300, { ease: Ease.backOut });
    } else if (!v) chk.visible = false;
  };
  return c;
}

/** Theme pill: icon + name on an accent-coloured capsule. */
export function themePill(theme, size = 20, maxW = 300) {
  const c = new PIXI.Container();
  const t = new PIXI.Text(theme.name, textStyle(size, 0xffffff, darken(theme.accent, 0.45), Math.max(3, size / 5)));
  t.anchor.set(0, 0.5);
  if (t.width > maxW - size * 3) t.scale.set((maxW - size * 3) / t.width);
  const w = t.width + size * 3, h = size * 2;
  const g = new PIXI.Graphics();
  g.beginFill(darken(theme.accent, 0.45), 0.5);
  g.drawRoundedRect(-w / 2, -h / 2 + 4, w, h, h / 2);
  g.endFill();
  g.beginFill(theme.accent);
  g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
  g.endFill();
  g.beginFill(0xffffff, 0.25);
  g.drawRoundedRect(-w / 2 + 6, -h / 2 + 4, w - 12, h * 0.38, h * 0.19);
  g.endFill();
  g.lineStyle({ width: 2.5, color: 0xffffff, alpha: 0.85 });
  g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
  c.addChild(g);
  const ic = makeIcon(theme.icon, size * 1.15, 0xffffff);
  ic.position.set(-w / 2 + size * 1.05, 0);
  c.addChild(ic);
  t.x = -w / 2 + size * 1.9;
  c.addChild(t);
  c.pillW = w;
  return c;
}

/** Camera-flash star at a point (adds to `parent`, cleans itself up). */
export function cameraFlash(parent, x, y, big = false) {
  const f = new PIXI.Graphics();
  const r = big ? rand(10, 18) : rand(5, 10);
  f.beginFill(0xffffff, 0.95);
  f.drawPolygon(starPoints(0, 0, 4, r * 1.8, r * 0.3));
  f.endFill();
  f.beginFill(0xffffff, 0.5);
  f.drawCircle(0, 0, r * 0.8);
  f.endFill();
  f.position.set(x, y);
  f.rotation = rand(0, 0.6);
  parent.addChild(f);
  tween(f, { alpha: 0 }, 260, { onDone: () => !f.destroyed && f.destroy() });
  tween(f.scale, { x: 1.5, y: 1.5 }, 260);
}

/** Pop-in stamp text ("TIME'S UP!", "LOCKED IN!"). */
export function stamp(parent, x, y, str, { size = 44, fill = 0xffe08a, stroke = 0xc2447c, hold = 900, rot = -0.08 } = {}) {
  const t = new PIXI.Text(str, textStyle(size, fill, stroke, Math.max(5, size / 6)));
  t.anchor.set(0.5);
  t.position.set(x, y);
  t.rotation = rot;
  t.scale.set(2.4);
  t.alpha = 0;
  parent.addChild(t);
  tween(t, { alpha: 1 }, 120);
  tween(t.scale, { x: 1, y: 1 }, 320, { ease: Ease.backOut });
  if (hold >= 0) {
    tween(t, { alpha: 0 }, 300, { delay: hold, onDone: () => !t.destroyed && t.destroy() });
  }
  return t;
}

