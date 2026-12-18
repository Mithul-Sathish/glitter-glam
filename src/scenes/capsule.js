// Glam Capsule machine: a glittering capsule-toy machine with a marquee,
// a glass dome full of capsules and a big crank. Turn it, catch the capsule,
// tap it open (its glow climbs through the rarity colours), and see the prize
// on your own character. Also: the honest Odds sheet, the Glitter Dust
// Exchange + set album, and the home-screen news popup.
// Logic, odds and save state live in src/capsule.js.

import { G } from '../game.js';
import { save, persist, equip, isOwned } from '../save.js';
import { CATS } from '../items.js';
import {
  TIERS, RARITIES, RARITY, SETS, CORE_SET, PITY_EPIC, PITY_LEG, FEATURED_SHARE, DUST_DUP, DUST_PRICE, SET_BONUS, AD_PER_DAY,
  capsuleState, featuredSet, setTimeLeft, weeksUntil, setItems, setProgress, machinePool, freeIn, freeReady,
  canAdCapsule, adLeft, shortTime, pityLeft, cantOpen, openCapsule, exchangeItem, weekIndex,
} from '../capsule.js';
import { makeButton, makeHUD, makeBackground, makePanel, makeIcon, iconButton, textStyle, rarityStars, PALETTE } from '../ui.js';
import { characterAtHeight, playerOpts } from '../character.js';
import { sparkleBurst, floatText, shake, confetti } from '../effects.js';
import { tween, Ease, killTweensOf, delay } from '../tween.js';
import { Sfx } from '../sound.js';
import { happytime } from '../portal.js';
import { rewardedButton } from '../adui.js';
import { holdToasts } from '../toast.js';
import { isNight } from '../theme.js';
import { rand, choice, darken, lighten, fmt, starPoints, drawSparkle, clamp } from '../util.js';

const DUST_COLOR = 0xb05ef0;
const MACHINE_W = 300, MACHINE_H = 452;
const DOME_Y = 168, DOME_R = 112;
const CHUTE_Y = 396;

// ------------------------------ small art helpers ------------------------------

/** A capsule ball in two halves (for cracking). Returns { c, top, bot, crack }. */
function capsuleArt(r, topCol, botCol) {
  const c = new PIXI.Container();
  const clear = botCol === 0xffffff;
  const bot = new PIXI.Graphics();
  bot.beginFill(darken(topCol, 0.45), 0.25);
  bot.drawEllipse(0, r * 1.02, r * 0.8, r * 0.16);
  bot.endFill();
  bot.beginFill(clear ? 0xfdf6ff : botCol, clear ? 0.92 : 1);
  bot.moveTo(r, 0); bot.arc(0, 0, r, 0, Math.PI); bot.closePath();
  bot.endFill();
  bot.beginFill(0xffffff, 0.35);
  bot.drawEllipse(r * 0.38, r * 0.5, r * 0.22, r * 0.12);
  bot.endFill();
  const top = new PIXI.Graphics();
  top.beginFill(topCol);
  top.moveTo(-r, 0); top.arc(0, 0, r, Math.PI, Math.PI * 2); top.closePath();
  top.endFill();
  top.beginFill(lighten(topCol, 0.25), 0.8);
  top.drawEllipse(r * 0.1, -r * 0.62, r * 0.62, r * 0.26);
  top.endFill();
  top.beginFill(0xffffff, 0.8);
  top.drawEllipse(-r * 0.38, -r * 0.56, r * 0.2, r * 0.12);
  top.endFill();
  top.beginFill(darken(topCol, 0.2));
  top.drawRoundedRect(-r * 1.02, -r * 0.1, r * 2.04, r * 0.18, r * 0.09);
  top.endFill();
  const crack = new PIXI.Graphics();
  c.addChild(bot, top, crack);
  c.r = r;
  return { c, top, bot, crack };
}

/** Glitter Dust: a little cluster of sparkles. */
function dustIcon(size = 24) {
  const g = new PIXI.Graphics();
  const s = size / 2;
  g.beginFill(DUST_COLOR); drawSparkle(g, -s * 0.15, s * 0.05, s * 0.85); g.endFill();
  g.beginFill(0xff8fd0); drawSparkle(g, s * 0.55, -s * 0.5, s * 0.45); g.endFill();
  g.beginFill(0xffe08a); drawSparkle(g, s * 0.55, s * 0.55, s * 0.35); g.endFill();
  g.beginFill(0xffffff, 0.9); g.drawCircle(-s * 0.2, -s * 0.05, s * 0.14); g.endFill();
  return g;
}

/** Round item badge: tinted category icon on a soft disc ringed in its rarity colour. */
function itemBadge(it, r, faded = false) {
  const c = new PIXI.Container();
  const main = it.p.c1 ?? 0xffc0dd;
  const rc = RARITY[it.crar] ? RARITY[it.crar].color : PALETTE.pink;
  const g = new PIXI.Graphics();
  g.beginFill(lighten(main, 0.6));
  g.drawCircle(0, 0, r);
  g.endFill();
  g.lineStyle({ width: Math.max(2, r * 0.12), color: rc });
  g.drawCircle(0, 0, r);
  g.lineStyle(0);
  c.addChild(g);
  const meta = CATS.find((cc) => cc.id === it.cat);
  const pale = ((main >> 16) & 255) + ((main >> 8) & 255) + (main & 255) > 690;
  const ic = makeIcon(meta ? meta.icon : 'gem', r * 1.25, pale ? darken(main, 0.25) : main);
  c.addChild(ic);
  if (faded) c.alpha = 0.38;
  return c;
}

function pill(text, { color = 0x8a3060, fg = 0xffffff, size = 13, padX = 12, h = 26, alpha = 0.9 } = {}) {
  const c = new PIXI.Container();
  const t = new PIXI.Text(text, { ...textStyle(size, fg, darken(color, 0.3), 0), fontWeight: '900' });
  t.anchor.set(0.5);
  const w = t.width + padX * 2;
  const g = new PIXI.Graphics();
  g.beginFill(color, alpha);
  g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
  g.endFill();
  c.addChild(g, t);
  c.pw = w;
  c.label = t;
  return c;
}

function fitText(t, maxW) { if (t.width > maxW) t.scale.set(maxW / t.width); return t; }

/** A tap target with the same press feel as the menu cards. */
function pressable(c, onTap) {
  c.eventMode = 'static';
  c.cursor = 'pointer';
  c.on('pointerdown', () => { Sfx.tap(); killTweensOf(c.scale); tween(c.scale, { x: 0.94, y: 0.94 }, 70); });
  c.on('pointerupoutside', () => tween(c.scale, { x: 1, y: 1 }, 180));
  c.on('pointerup', (e) => {
    killTweensOf(c.scale);
    tween(c.scale, { x: 1, y: 1 }, 240, { ease: Ease.elasticOut });
    const p = G.ev(e);
    sparkleBurst(p.x, p.y, { n: 6, power: 0.7 });
    onTap(e);
  });
  return c;
}

/** Dim overlay + panel, scaled to fit. Returns { ov, box, close }. */
function modal(parent, pw, ph, border, onClose) {
  const W = G.W, H = G.H;
  const ov = new PIXI.Container();
  const dim = new PIXI.Graphics();
  dim.beginFill(0x2a0d3a, 0.68);
  dim.drawRect(0, 0, W, H);
  dim.endFill();
  dim.eventMode = 'static';
  ov.addChild(dim);
  const box = new PIXI.Container();
  box.position.set(W / 2, H / 2);
  box.addChild(makePanel(pw, ph, { border }));
  ov.addChild(box);
  const fit = Math.min(1, (H - 12) / ph, (W - 8) / pw);
  box.scale.set(fit * 0.78);
  tween(box.scale, { x: fit, y: fit }, 340, { ease: Ease.backOut });
  ov.alpha = 0;
  tween(ov, { alpha: 1 }, 200);
  parent.addChild(ov);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    tween(ov, { alpha: 0 }, 160, { onDone: () => { if (!ov.destroyed) ov.destroy({ children: true }); if (onClose) onClose(); } });
  };
  const x = iconButton('close', 40, 0xb9a8b8, close);
  x.position.set(pw / 2 - 30, -ph / 2 + 30);
  box.addChild(x);
  return { ov, box, close };
}

/** Prev / next arrows with a page counter. */
function pager(page, pages, onGo) {
  const c = new PIXI.Container();
  if (pages <= 1) return c;
  const mk = (dir) => {
    const b = iconButton('back', 38, PALETTE.purple, () => onGo(clamp(page + dir, 0, pages - 1)));
    if (dir > 0) b.rotation = Math.PI;
    b.x = dir * 62;
    if ((dir < 0 && page === 0) || (dir > 0 && page === pages - 1)) { b.alpha = 0.3; b.eventMode = 'none'; }
    c.addChild(b);
  };
  mk(-1); mk(1);
  const t = new PIXI.Text(`${page + 1} / ${pages}`, { ...textStyle(15, PALETTE.text, 0xffffff, 0), fontWeight: '900' });
  t.anchor.set(0.5);
  c.addChild(t);
  return c;
}

function setMeta(id) { return id === 'core' ? CORE_SET : SETS.find((s) => s.id === id); }

// =====================================================================================

export class CapsuleScene {
  constructor(params) { this.params = params || {}; this.ambient = true; this.t = 0; this.busy = false; }

  build(W, H) {
    const r = this.root;
    const portrait = H > W * 0.95;
    this.portrait = portrait;
    const night = isNight();
    r.addChild(makeBackground(W, H, 0xf1dcff, 0xffbfe0, 0xffffff));
    const st = capsuleState();
    st.introSeen = true;
    st.seenWeek = weekIndex(); // she is looking at this week's set (no "new in the machine" popup for it)
    persist();

    // ---- layout boxes ----
    let mBox, cBox; // machine area, controls column
    if (portrait) {
      // banner 108..200, machine, then the controls; Odds/Collection share the back button's row
      const ctrlH = Math.min(222, H * 0.3);
      mBox = { x: 0, y: 206, w: W, h: H - 206 - ctrlH - 70 };
      cBox = { x: 8, y: H - ctrlH - 68, w: W - 16, h: ctrlH };
    } else {
      const colW = Math.min(470, W * 0.52);
      mBox = { x: 0, y: 64, w: W - colW - 16, h: H - 72 };
      cBox = { x: W - colW - 10, y: 64, w: colW, h: H - 72 };
    }
    this.mBox = mBox;
    this.cBox = cBox;

    // ---- soft spotlight + floor glow behind the machine ----
    const k = Math.min(mBox.h / MACHINE_H, (mBox.w - 24) / MACHINE_W, 1.5);
    const mx = portrait ? W / 2 : Math.max(mBox.x + 70 + (MACHINE_W * k) / 2, mBox.x + mBox.w / 2);
    const my = mBox.y + (mBox.h - MACHINE_H * k) / 2;
    const halo = new PIXI.Graphics();
    for (let i = 0; i < 6; i++) {
      halo.beginFill(night ? 0xc8a8ff : 0xffffff, 0.07);
      halo.drawCircle(0, 0, 60 + i * 30);
      halo.endFill();
    }
    halo.position.set(mx, my + DOME_Y * k);
    halo.scale.set(k);
    r.addChild(halo);
    this.halo = halo;
    this.rays = this.makeRays(0xffffff, 0.12, 380);
    this.rays.position.copyFrom(halo.position);
    this.rays.scale.set(k);
    r.addChildAt(this.rays, 1);
    const floor = new PIXI.Graphics();
    floor.beginFill(0x8a3060, 0.16);
    floor.drawEllipse(0, 0, 170, 22);
    floor.endFill();
    floor.position.set(mx, my + (MACHINE_H - 6) * k);
    floor.scale.set(k);
    r.addChild(floor);

    // ---- the machine ----
    this.machine = this.buildMachine();
    this.machine.position.set(mx, my);
    this.machine.scale.set(k);
    this.mk = k;
    r.addChild(this.machine);

    // ---- featured set banner (portrait: top strip; landscape: in the column) ----
    this.ctrl = new PIXI.Container();
    r.addChild(this.ctrl);
    this.buildControls();

    // ---- HUD, dust pill, back ----
    this.hud = makeHUD(W);
    r.addChild(this.hud);
    this.dustPill = new PIXI.Container();
    r.addChild(this.dustPill);
    this.refreshDust();
    const back = iconButton('back', 52, PALETTE.purple, () => this.leave());
    back.position.set(38, H - 44);
    r.addChild(back);
    this.backBtn = back;

    // from the wardrobe, an out-of-season piece: show its set in the album (once)
    const focus = this.params.focusSet;
    if (focus && setMeta(focus)) {
      this.params.focusSet = null;
      delay(380, () => { if (this.alive() && !this.busy) this.openCollection('sets', focus); });
    } else if (freeReady()) {
      // a fresh visit with a free capsule: a little welcome bounce on the crank
      delay(600, () => { if (!this.busy && this.crank && !this.crank.destroyed) this.wiggleCrank(); });
    }
  }

  async leave() {
    if (this.busy) return;
    if (this.params.back === 'wardrobe') {
      const { WardrobeScene } = await import('./wardrobe.js');
      G.go(WardrobeScene, { cat: this.params.cat });
    } else {
      const { MenuScene } = await import('./menu.js');
      G.go(MenuScene);
    }
  }

  // ------------------------------ machine art ------------------------------

  makeRays(color, alpha, len, n = 14) {
    const g = new PIXI.Graphics();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const w = Math.PI / n * 0.55;
      g.beginFill(color, alpha);
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a - w) * len, Math.sin(a - w) * len);
      g.lineTo(Math.cos(a + w) * len, Math.sin(a + w) * len);
      g.closePath();
      g.endFill();
    }
    return g;
  }

  buildMachine() {
    const m = new PIXI.Container();
    const body = 0xff6fae, bodyDark = darken(body, 0.22), gold = 0xffc94a;

    // base plinth
    const base = new PIXI.Graphics();
    base.beginFill(darken(body, 0.45), 0.35);
    base.drawRoundedRect(-138, 418, 276, 34, 16);
    base.endFill();
    base.beginFill(0x9a4adf);
    base.drawRoundedRect(-136, 412, 272, 32, 16);
    base.endFill();
    base.beginFill(0xffffff, 0.25);
    base.drawRoundedRect(-128, 415, 256, 9, 4.5);
    base.endFill();
    m.addChild(base);

    // body
    const b = new PIXI.Graphics();
    b.beginFill(bodyDark);
    b.drawRoundedRect(-122, 286, 244, 136, 28);
    b.endFill();
    b.beginFill(body);
    b.drawRoundedRect(-122, 280, 244, 134, 28);
    b.endFill();
    b.beginFill(0xffffff, 0.28);
    b.drawRoundedRect(-110, 286, 220, 30, 15);
    b.endFill();
    // hearts pattern
    b.beginFill(0xffffff, 0.22);
    for (const [x, y] of [[-96, 336], [96, 336], [-100, 388], [100, 388]]) {
      b.drawPolygon(starPoints(x, y, 4, 8, 3));
    }
    b.endFill();
    // gold trim
    b.lineStyle({ width: 4, color: gold, alpha: 0.95 });
    b.drawRoundedRect(-122, 280, 244, 134, 28);
    b.lineStyle(0);
    m.addChild(b);

    // coin slot plate
    const slot = new PIXI.Graphics();
    slot.beginFill(0xfff3fa);
    slot.drawRoundedRect(-104, 300, 50, 34, 10);
    slot.endFill();
    slot.beginFill(0x5a1f3c);
    slot.drawRoundedRect(-82, 306, 6, 22, 3);
    slot.endFill();
    const coin = makeIcon('coin', 16);
    coin.position.set(-94, 317);
    slot.addChild(coin);
    m.addChild(slot);
    // little rarity lights on the right
    const lights = new PIXI.Graphics();
    RARITIES.forEach((rr, i) => {
      lights.beginFill(RARITY[rr].color);
      lights.drawCircle(64 + (i % 2) * 22, 308 + Math.floor(i / 2) * 20, 7);
      lights.endFill();
      lights.beginFill(0xffffff, 0.7);
      lights.drawCircle(62 + (i % 2) * 22, 306 + Math.floor(i / 2) * 20, 2.2);
      lights.endFill();
    });
    m.addChild(lights);
    this.rarityLights = lights;

    // crank: a white plate with a turning handle
    const plate = new PIXI.Graphics();
    plate.beginFill(darken(body, 0.35), 0.4);
    plate.drawCircle(0, 336, 40);
    plate.endFill();
    plate.beginFill(0xfff3fa);
    plate.drawCircle(0, 333, 38);
    plate.endFill();
    plate.lineStyle({ width: 3, color: gold });
    plate.drawCircle(0, 333, 38);
    plate.lineStyle(0);
    m.addChild(plate);
    const crank = new PIXI.Container();
    const cg = new PIXI.Graphics();
    cg.beginFill(0xd94a8c);
    cg.drawRoundedRect(-32, -8, 64, 16, 8);
    cg.endFill();
    cg.beginFill(0xffffff, 0.45);
    cg.drawRoundedRect(-28, -6, 56, 5, 2.5);
    cg.endFill();
    cg.beginFill(gold);
    cg.drawCircle(0, 0, 12);
    cg.endFill();
    cg.beginFill(0xffffff, 0.8);
    cg.drawCircle(-3, -4, 3.5);
    cg.endFill();
    cg.beginFill(0xffffff);
    cg.drawCircle(28, 0, 9);
    cg.endFill();
    cg.lineStyle({ width: 2, color: 0xd94a8c });
    cg.drawCircle(28, 0, 9);
    cg.lineStyle(0);
    crank.addChild(cg);
    crank.position.set(0, 333);
    crank.rotation = -0.5;
    m.addChild(crank);
    this.crank = crank;
    crank.eventMode = 'static';
    crank.cursor = 'pointer';
    crank.hitArea = new PIXI.Circle(0, 0, 40);
    crank.on('pointertap', () => {
      // the crank itself opens whatever is free, else nudges toward the buttons
      if (this.busy) return;
      if (freeReady()) this.startOpen('free');
      else { this.wiggleCrank(); this.hintButtons(); }
    });

    // prize chute
    const chute = new PIXI.Graphics();
    chute.beginFill(0x5a1f3c);
    chute.drawRoundedRect(-48, 378, 96, 34, 14);
    chute.endFill();
    chute.beginFill(0x2a0d1e);
    chute.drawRoundedRect(-42, 384, 84, 24, 10);
    chute.endFill();
    chute.lineStyle({ width: 3, color: gold });
    chute.drawRoundedRect(-48, 378, 96, 34, 14);
    chute.lineStyle(0);
    m.addChild(chute);
    this.chuteLayer = new PIXI.Container();
    m.addChild(this.chuteLayer);
    const flap = new PIXI.Graphics();
    flap.beginFill(0xffffff, 0.35);
    flap.drawRoundedRect(-42, 384, 84, 10, 5);
    flap.endFill();
    m.addChild(flap);

    // collar between dome and body
    const collar = new PIXI.Graphics();
    collar.beginFill(darken(gold, 0.2));
    collar.drawRoundedRect(-96, 268, 192, 22, 11);
    collar.endFill();
    collar.beginFill(gold);
    collar.drawRoundedRect(-96, 264, 192, 20, 10);
    collar.endFill();
    collar.beginFill(0xffffff, 0.45);
    collar.drawRoundedRect(-88, 267, 176, 6, 3);
    collar.endFill();

    // dome: capsules behind glass
    const domeBack = new PIXI.Graphics();
    domeBack.beginFill(0xffffff, 0.42);
    domeBack.drawCircle(0, DOME_Y, DOME_R);
    domeBack.endFill();
    domeBack.beginFill(0xffd9f0, 0.5);
    domeBack.drawCircle(0, DOME_Y + 10, DOME_R - 8);
    domeBack.endFill();
    m.addChild(domeBack);
    const balls = new PIXI.Container();
    const mask = new PIXI.Graphics();
    mask.beginFill(0xffffff);
    mask.drawCircle(0, DOME_Y, DOME_R - 5);
    mask.endFill();
    m.addChild(mask);
    balls.mask = mask;
    m.addChild(balls);
    this.balls = [];
    const palette = [[0xff7ab8, 0xffffff], [0x9a5ae8, 0xffd35c], [0x5fc8f5, 0xffffff], [0xffd35c, 0xffffff], [0x46c791, 0xffffff], [0xff9a5c, 0xffffff], [0xc39aec, 0xffffff], [0xff5f9e, 0xffd35c]];
    // a pile: rows from the bottom of the dome, a little random
    let idx = 0;
    for (let row = 0; row < 5; row++) {
      const y = DOME_Y + DOME_R - 30 - row * 36;
      const half = Math.sqrt(Math.max(0, (DOME_R - 18) ** 2 - (y - DOME_Y) ** 2));
      const n = Math.max(1, Math.floor((half * 2) / 40));
      for (let i = 0; i < n; i++) {
        if (row === 4 && i % 2) continue;
        const x = -half + 20 + (i * (half * 2 - 40)) / Math.max(1, n - 1) + rand(-4, 4);
        const [t1, t2] = palette[idx++ % palette.length];
        const art = capsuleArt(rand(17, 21), t1, t2);
        art.c.position.set(n === 1 ? 0 : x, y + rand(-3, 3));
        art.c.rotation = rand(-1, 1);
        art.c.meta = { bx: art.c.x, by: art.c.y, br: art.c.rotation, ph: rand(0, 9) };
        balls.addChild(art.c);
        this.balls.push(art.c);
      }
    }
    // glass highlights over the balls
    const glass = new PIXI.Graphics();
    glass.lineStyle({ width: 7, color: 0xffffff, alpha: 0.9 });
    glass.drawCircle(0, DOME_Y, DOME_R);
    glass.lineStyle({ width: 10, color: 0xffffff, alpha: 0.55, cap: PIXI.LINE_CAP.ROUND });
    glass.arc(0, DOME_Y, DOME_R - 18, Math.PI * 1.12, Math.PI * 1.42);
    glass.lineStyle({ width: 6, color: 0xffffff, alpha: 0.4, cap: PIXI.LINE_CAP.ROUND });
    glass.arc(0, DOME_Y, DOME_R - 18, Math.PI * 1.5, Math.PI * 1.56);
    glass.lineStyle(0);
    glass.beginFill(0xffffff, 0.12);
    glass.drawEllipse(-30, DOME_Y - 50, 50, 30);
    glass.endFill();
    m.addChild(glass);
    m.addChild(collar);

    // marquee sign with chasing bulbs
    const sign = new PIXI.Container();
    const sg = new PIXI.Graphics();
    sg.beginFill(darken(0x9a4adf, 0.3), 0.45);
    sg.drawRoundedRect(-134, 6, 268, 58, 24);
    sg.endFill();
    sg.beginFill(0x9a4adf);
    sg.drawRoundedRect(-134, 0, 268, 58, 24);
    sg.endFill();
    sg.beginFill(0xffffff, 0.22);
    sg.drawRoundedRect(-124, 5, 248, 18, 9);
    sg.endFill();
    sg.lineStyle({ width: 4, color: gold });
    sg.drawRoundedRect(-134, 0, 268, 58, 24);
    sg.lineStyle(0);
    sign.addChild(sg);
    const title = new PIXI.Text('GLAM CAPSULE', {
      ...textStyle(30, 0xffffff, 0x5a1f8a, 6),
      fill: ['#ffffff', '#ffe3f7', '#ffd35c'],
      fillGradientType: 0,
    });
    title.anchor.set(0.5);
    title.position.set(0, 30);
    fitText(title, 230);
    sign.addChild(title);
    this.bulbs = [];
    const bulbAt = (x, y) => {
      const bg = new PIXI.Graphics();
      bg.beginFill(0xffffff);
      bg.drawCircle(0, 0, 4.2);
      bg.endFill();
      bg.position.set(x, y);
      sign.addChild(bg);
      this.bulbs.push(bg);
    };
    for (let i = 0; i < 11; i++) bulbAt(-112 + i * 22.4, -1);
    for (let i = 0; i < 11; i++) bulbAt(112 - i * 22.4, 59);
    sign.position.set(0, 0);
    m.addChild(sign);
    this.sign = sign;
    // sign post down to the dome
    const post = new PIXI.Graphics();
    post.beginFill(gold);
    post.drawRoundedRect(-8, 56, 16, 6, 3);
    post.endFill();
    m.addChildAt(post, 0);
    return m;
  }

  wiggleCrank() {
    if (!this.crank || this.crank.destroyed) return;
    killTweensOf(this.crank);
    tween(this.crank, { rotation: -0.5 + 0.35 }, 140, {
      ease: Ease.quadOut,
      onDone: () => { if (!this.crank.destroyed) tween(this.crank, { rotation: -0.5 }, 420, { ease: Ease.elasticOut }); },
    });
  }

  hintButtons() {
    const target = this.tierCards && this.tierCards[0];
    if (!target || target.destroyed) return;
    for (const c of this.tierCards) {
      if (c.destroyed) continue;
      killTweensOf(c.scale);
      tween(c.scale, { x: 1.08, y: 1.08 }, 140, { yoyo: true, ease: Ease.quadOut, onDone: () => { if (!c.destroyed) c.scale.set(1); } });
    }
  }

  /** Machine-space point -> root-space point. */
  mPoint(x, y) { return this.root.toLocal(this.machine.toGlobal(new PIXI.Point(x, y))); }

  // ------------------------------ controls ------------------------------

  refreshDust() {
    const box = this.dustPill;
    box.removeChildren().forEach((c) => c.destroy({ children: true }));
    const st = capsuleState();
    const c = new PIXI.Container();
    const t = new PIXI.Text(fmt(st.dust), textStyle(20, 0xf3dcff, 0x3a1060, 3));
    t.anchor.set(0, 0.5);
    const w = Math.max(112, t.width + 74);
    const g = new PIXI.Graphics();
    g.beginFill(0x5a1f8a, 0.88);
    g.drawRoundedRect(0, 0, w, 40, 20);
    g.endFill();
    g.lineStyle({ width: 2.5, color: 0xd9a8ff, alpha: 0.95 });
    g.drawRoundedRect(0, 0, w, 40, 20);
    g.lineStyle(0);
    c.addChild(g);
    const ic = dustIcon(28);
    ic.position.set(22, 20);
    c.addChild(ic);
    this.dustIc = ic;
    t.position.set(40, 21);
    c.addChild(t);
    // a "+" that opens the exchange
    const plus = new PIXI.Graphics();
    plus.beginFill(0xd9a8ff);
    plus.drawCircle(0, 0, 10);
    plus.endFill();
    plus.lineStyle({ width: 3, color: 0x5a1f8a, cap: PIXI.LINE_CAP.ROUND });
    plus.moveTo(-5, 0); plus.lineTo(5, 0); plus.moveTo(0, -5); plus.lineTo(0, 5);
    plus.lineStyle(0);
    plus.position.set(w - 18, 20);
    c.addChild(plus);
    // portrait: under the coin pill; wide screens: beside it on the top row
    const px = this.portrait ? G.W - w - 12 : G.W - 162 - w - 10;
    const py = this.portrait ? 64 : 15;
    c.position.set(px, py);
    pressable(c, () => { if (!this.busy) this.openCollection('exchange'); });
    box.addChild(c);
    this.dustTarget = { x: px + 22, y: py + 20 };
  }

  buildControls() {
    const box = this.ctrl;
    box.removeChildren().forEach((c) => c.destroy({ children: true }));
    const W = G.W, H = G.H;
    const { x, y, w, h } = this.cBox;
    const col = new PIXI.Container();
    box.addChild(col);
    const cw = Math.min(w, 470);
    let cy = 0;
    const gap = this.portrait ? 8 : 10;

    // featured set banner: portrait puts it at the top of the screen
    const banner = this.buildBanner(this.portrait ? Math.min(W - 16, 470) : cw);
    if (this.portrait) {
      banner.position.set(W / 2, 108 + banner.bh / 2 - 0);
      // the dust pill sits at y 64..104; the banner starts below it
      box.addChild(banner);
    } else {
      banner.position.set(0, cy + banner.bh / 2);
      col.addChild(banner);
      cy += banner.bh + gap;
    }

    // pity meters
    const pityRow = this.buildPity(cw);
    pityRow.position.set(0, cy + 16);
    col.addChild(pityRow);
    cy += 32 + gap;

    // free capsule (+ optional rewarded video)
    const adOk = canAdCapsule();
    const fw = adOk ? cw * 0.6 - 4 : cw;
    this.freeW = fw;
    this.freeBox = new PIXI.Container();
    this.freeBox.position.set(-cw / 2 + fw / 2, cy + 26);
    col.addChild(this.freeBox);
    this.buildFree();
    if (adOk) {
      const aw = cw - fw - 8;
      const ad = rewardedButton({
        label: `Bonus (${adLeft()}/${AD_PER_DAY})`, w: aw, h: 50, color: 0x7a4fd0, fontSize: 15,
        onReward: () => this.startOpen('ad'),
      });
      if (ad) {
        ad.position.set(cw / 2 - aw / 2, cy + 26);
        col.addChild(ad);
      }
    }
    cy += 52 + gap + 4;

    // the two paid tiers
    this.tierCards = [];
    const tw = (cw - 10) / 2, th = 96;
    ['sparkle', 'royal'].forEach((id, i) => {
      const card = this.buildTierCard(TIERS[id], tw, th);
      card.position.set(-cw / 2 + tw / 2 + i * (tw + 10), cy + th / 2);
      col.addChild(card);
      this.tierCards.push(card);
    });
    cy += th + gap;

    // odds + collection (portrait: on the back button's row at the bottom)
    const small = (label, icon, color, bw, fn) => makeButton(label, { w: bw, h: 44, color, fontSize: 16, icon, onTap: fn });
    const rowW = this.portrait ? Math.min(W - 84, 420) : cw;
    const bw = (rowW - 10) / 2;
    const odds = small('Odds', 'dice', PALETTE.blue, bw, () => { if (!this.busy) this.openOdds(); });
    const coll = small('Collection', 'gem', DUST_COLOR, bw, () => { if (!this.busy) this.openCollection('sets'); });
    if (this.portrait) {
      const rx = 74 + rowW / 2;
      odds.position.set(rx - rowW / 2 + bw / 2, H - 44);
      coll.position.set(rx + rowW / 2 - bw / 2, H - 44);
      box.addChild(odds, coll);
    } else {
      odds.position.set(-cw / 2 + bw / 2, cy + 23);
      coll.position.set(cw / 2 - bw / 2, cy + 23);
      col.addChild(odds, coll);
      cy += 46;
    }

    // fit the column into its box
    const s = Math.min(1, h / cy, w / cw);
    col.scale.set(s);
    col.position.set(x + w / 2, y + Math.max(0, (h - cy * s) / 2 - (this.portrait ? 0 : 10)));
    this.colH = cy * s;
  }

  buildBanner(bw) {
    const fs = featuredSet();
    const items = setItems(fs.id);
    const tl = setTimeLeft();
    const prog = setProgress(fs.id);
    const bh = 92;
    const c = new PIXI.Container();
    c.bh = bh;
    const g = new PIXI.Graphics();
    g.beginFill(darken(fs.color, 0.4), 0.35);
    g.drawRoundedRect(-bw / 2 + 3, -bh / 2 + 6, bw, bh, 22);
    g.endFill();
    g.beginFill(0xffffff, 0.97);
    g.drawRoundedRect(-bw / 2, -bh / 2, bw, bh, 22);
    g.endFill();
    g.beginFill(fs.color, 0.14);
    g.drawRoundedRect(-bw / 2, -bh / 2, bw, bh, 22);
    g.endFill();
    g.lineStyle({ width: 3, color: fs.color, alpha: 0.9 });
    g.drawRoundedRect(-bw / 2, -bh / 2, bw, bh, 22);
    g.lineStyle(0);
    c.addChild(g);
    const tag = pill('THIS WEEK ONLY', { color: fs.color, size: 11, h: 22, padX: 10, alpha: 1 });
    tag.position.set(-bw / 2 + 14 + tag.pw / 2, -bh / 2 + 18);
    c.addChild(tag);
    const timer = pill('⏳ ' + tl.label, { color: tl.days <= 1 ? 0xe8263f : 0x8a3060, size: 11, h: 22, padX: 9, alpha: 1 });
    timer.position.set(-bw / 2 + 14 + tag.pw + 6 + timer.pw / 2, -bh / 2 + 18);
    c.addChild(timer);
    if (tl.days <= 1) tween(timer.scale, { x: 1.08, y: 1.08 }, 500, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
    const name = new PIXI.Text(fs.name, { ...textStyle(22, darken(fs.color, 0.25), 0xffffff, 0), fontWeight: '900' });
    name.anchor.set(0, 0.5);
    name.position.set(-bw / 2 + 14, -bh / 2 + 47);
    c.addChild(name);
    const sub = new PIXI.Text(`${prog.owned}/${prog.total} collected  •  set bonus +${SET_BONUS} dust`, { ...textStyle(12, 0xa87aa0, 0xffffff, 0), fontWeight: '800' });
    sub.anchor.set(0, 0.5);
    sub.position.set(-bw / 2 + 14, -bh / 2 + 72);
    c.addChild(sub);
    // item badges on the right (two rows when narrow), the legendary first
    const n = items.length;
    const badgeArea = bw * (bw < 420 ? 0.42 : 0.46);
    const textRoom = bw - badgeArea - 30;
    const oneRow = badgeArea / (n * 2.3) >= 12;
    const per = oneRow ? n : Math.ceil(n / 2);
    const br = clamp(badgeArea / (per * 2.3), 10, 17);
    const rows = Math.ceil(n / per);
    items.forEach((it, i) => {
      const b = itemBadge(it, br, !isOwned(it.id));
      const row = Math.floor(i / per), colI = i % per;
      const inRow = Math.min(per, n - row * per);
      const rowW = inRow * br * 2.3;
      b.position.set(bw / 2 - 14 - rowW + br * 1.15 + colI * br * 2.3, (row - (rows - 1) / 2) * br * 2.3 + 4);
      c.addChild(b);
      if (isOwned(it.id)) {
        const ck = makeIcon('check', br * 0.8);
        ck.position.set(b.x + br * 0.7, b.y - br * 0.7);
        c.addChild(ck);
      }
      if (i === 0) {
        const glow = new PIXI.Graphics();
        glow.beginFill(RARITY.legendary.glow, 0.5);
        glow.drawCircle(0, 0, br * 1.5);
        glow.endFill();
        glow.position.copyFrom(b.position);
        c.addChildAt(glow, c.getChildIndex(b));
        tween(glow, { alpha: 0.2 }, 700, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
      }
    });
    fitText(name, textRoom);
    fitText(sub, textRoom);
    if (tag.pw + timer.pw + 34 > textRoom + 40) {
      const s2 = (textRoom + 40) / (tag.pw + timer.pw + 34);
      tag.scale.set(s2); timer.scale.set(s2);
      tag.x = -bw / 2 + 14 + (tag.pw * s2) / 2;
      timer.x = -bw / 2 + 14 + tag.pw * s2 + 6 + (timer.pw * s2) / 2;
    }
    pressable(c, () => { if (!this.busy) this.openCollection('sets', fs.id); });
    return c;
  }

  buildPity(cw) {
    const c = new PIXI.Container();
    const pl = pityLeft();
    const st = capsuleState();
    const half = (cw - 10) / 2;
    const meter = (label, frac, color, x) => {
      const g = new PIXI.Graphics();
      g.beginFill(0x8a3060, 0.55);
      g.drawRoundedRect(-half / 2, -15, half, 30, 15);
      g.endFill();
      g.beginFill(0xffffff, 0.25);
      g.drawRoundedRect(-half / 2 + 4, 6, half - 8, 6, 3);
      g.endFill();
      g.beginFill(color);
      g.drawRoundedRect(-half / 2 + 4, 6, Math.max(6, (half - 8) * frac), 6, 3);
      g.endFill();
      g.x = x;
      c.addChild(g);
      const t = new PIXI.Text(label, { ...textStyle(12, 0xffffff, darken(color, 0.4), 3), fontWeight: '900' });
      t.anchor.set(0.5);
      t.position.set(x, -3);
      fitText(t, half - 14);
      c.addChild(t);
    };
    meter(pl.epic === 1 ? 'Next one: Epic or better!' : `Epic+ within ${pl.epic}`, st.sinceEpic / PITY_EPIC, RARITY.epic.color, -cw / 4 - 2.5);
    meter(pl.legendary === 1 ? 'Next one: LEGENDARY!' : `Legendary within ${pl.legendary}`, st.sinceLeg / PITY_LEG, RARITY.legendary.color, cw / 4 + 2.5);
    return c;
  }

  buildFree() {
    const box = this.freeBox;
    box.removeChildren().forEach((c) => c.destroy({ children: true }));
    box.removeAllListeners();
    box.eventMode = 'passive';
    box.cursor = null;
    const w = this.freeW, h = 50;
    this.freeWasReady = freeReady();
    if (this.freeWasReady) {
      const b = makeButton('FREE CAPSULE!', { w, h, color: PALETTE.mint, fontSize: 19, icon: 'capsule', onTap: () => this.startOpen('free') });
      box.addChild(b);
      tween(b.scale, { x: 1.05, y: 1.05 }, 550, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
      const dot = new PIXI.Graphics();
      dot.beginFill(0xe8263f); dot.drawCircle(0, 0, 11); dot.endFill();
      dot.lineStyle({ width: 2, color: 0xffffff }); dot.drawCircle(0, 0, 11); dot.lineStyle(0);
      dot.position.set(w / 2 - 10, -h / 2 + 6);
      const one = new PIXI.Text('1', textStyle(13, 0xffffff, 0xe8263f, 0));
      one.anchor.set(0.5);
      one.position.copyFrom(dot.position);
      box.addChild(dot, one);
      this.freeText = null;
    } else {
      const g = new PIXI.Graphics();
      g.beginFill(0xffffff, 0.75);
      g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
      g.endFill();
      g.lineStyle({ width: 2.5, color: 0xd9b8e8 });
      g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
      g.lineStyle(0);
      box.addChild(g);
      const ic = makeIcon('capsule', 26, 0xc8b0d8);
      ic.position.set(-w / 2 + 26, 0);
      box.addChild(ic);
      const t1 = new PIXI.Text('Next free capsule', { ...textStyle(11, 0xa87aa0, 0xffffff, 0), fontWeight: '800' });
      t1.anchor.set(0, 0.5);
      t1.position.set(-w / 2 + 46, -9);
      box.addChild(t1);
      const t2 = new PIXI.Text(shortTime(freeIn()), { ...textStyle(18, PALETTE.text, 0xffffff, 0), fontWeight: '900' });
      t2.anchor.set(0, 0.5);
      t2.position.set(-w / 2 + 46, 10);
      box.addChild(t2);
      fitText(t1, w - 60);
      this.freeText = t2;
      box.eventMode = 'static';
      box.cursor = 'pointer';
      box.on('pointertap', () => {
        Sfx.tap();
        const p = G.pt(box.getGlobalPosition());
        floatText(p.x, p.y - 30, 'Free every 4 hours!', { size: 18, fill: 0xffffff, stroke: PALETTE.purple });
      });
    }
  }

  buildTierCard(tier, w, h) {
    const c = new PIXI.Container();
    const afford = save.coins >= tier.price;
    const royal = tier.id === 'royal';
    const border = royal ? 0x9a5ae8 : 0xff5f9e;
    const g = new PIXI.Graphics();
    g.beginFill(darken(border, 0.45), 0.35);
    g.drawRoundedRect(-w / 2 + 3, -h / 2 + 6, w, h, 22);
    g.endFill();
    g.beginFill(0xffffff, 0.97);
    g.drawRoundedRect(-w / 2, -h / 2, w, h, 22);
    g.endFill();
    g.beginFill(royal ? 0xffe9a8 : 0xffd1e6, 0.45);
    g.drawRoundedRect(-w / 2, -h / 2, w, h * 0.5, 22);
    g.endFill();
    g.lineStyle({ width: 3, color: border, alpha: 0.9 });
    g.drawRoundedRect(-w / 2, -h / 2, w, h, 22);
    g.lineStyle(0);
    c.addChild(g);
    const art = capsuleArt(h * 0.24, tier.shell, tier.shell2);
    art.c.position.set(-w / 2 + h * 0.36, -h * 0.08);
    art.c.rotation = -0.25;
    c.addChild(art.c);
    tween(art.c, { rotation: 0.25 }, 900 + (royal ? 200 : 0), { yoyo: true, repeat: -1, ease: Ease.sineInOut });
    const tx = -w / 2 + h * 0.68;
    const room = w / 2 - tx - 8;
    const name = new PIXI.Text(royal ? 'Royal' : 'Sparkle', { ...textStyle(20, darken(border, 0.25), 0xffffff, 0), fontWeight: '900' });
    name.anchor.set(0, 0.5);
    name.position.set(tx, -h / 2 + 22);
    fitText(name, room);
    c.addChild(name);
    const note = new PIXI.Text(royal ? 'Rare or better!' : 'Epic+ 10% chance', { ...textStyle(11, 0xa87aa0, 0xffffff, 0), fontWeight: '800' });
    note.anchor.set(0, 0.5);
    note.position.set(tx, -h / 2 + 44);
    fitText(note, room);
    c.addChild(note);
    // price pill along the bottom
    const pw = w - 16;
    const pg = new PIXI.Graphics();
    pg.beginFill(afford ? (royal ? 0x9a5ae8 : 0xff5f9e) : 0xc9b8cf);
    pg.drawRoundedRect(-pw / 2, h / 2 - 34, pw, 26, 13);
    pg.endFill();
    pg.beginFill(0xffffff, 0.3);
    pg.drawRoundedRect(-pw / 2 + 6, h / 2 - 32, pw - 12, 8, 4);
    pg.endFill();
    c.addChild(pg);
    const coin = makeIcon('coin', 18);
    const pt = new PIXI.Text(fmt(tier.price), textStyle(16, 0xffffff, darken(afford ? border : 0x9a8aa8, 0.3), 3));
    pt.anchor.set(0, 0.5);
    const tot = 22 + pt.width;
    coin.position.set(-tot / 2 + 9, h / 2 - 21);
    pt.position.set(-tot / 2 + 22, h / 2 - 21);
    c.addChild(coin, pt);
    if (royal) {
      const best = pill('BEST ODDS', { color: 0xffb81f, size: 10, h: 18, padX: 7, alpha: 1 });
      best.position.set(w / 2 - best.pw / 2 - 4, -h / 2 + 2);
      best.rotation = 0.06;
      c.addChild(best);
    }
    pressable(c, () => this.startOpen(tier.id));
    return c;
  }

  refreshControls() {
    if (!this.root || this.root.destroyed) return;
    this.buildControls();
    this.refreshDust();
    if (this.hud && !this.hud.destroyed) this.hud.refresh();
  }

  // ------------------------------ opening a capsule ------------------------------

  startOpen(tierId) {
    if (this.busy) return;
    const why = cantOpen(tierId);
    if (why) {
      this.announcePending();
      holdToasts(false);
      Sfx.bad();
      const tier = TIERS[tierId];
      const p = this.tierCards && this.tierCards[tierId === 'royal' ? 1 : 0];
      const pos = p && !p.destroyed ? G.pt(p.getGlobalPosition()) : { x: G.W / 2, y: G.H / 2 };
      if (p && !p.destroyed) shake(p, 6, 260);
      if (why === 'coins') {
        floatText(pos.x, pos.y - 40, `Need ${fmt(tier.price - save.coins)} more coins`, { size: 18, fill: 0xffffff, stroke: 0xd1274b });
        floatText(pos.x, pos.y - 12, 'Play minigames or battle to earn!', { size: 14, fill: 0xffffff, stroke: 0xd66d9e, dur: 1400 });
      } else if (why === 'wait') {
        floatText(G.W / 2, G.H / 2, `Free capsule in ${shortTime(freeIn())}`, { size: 20, fill: 0xffffff, stroke: PALETTE.purple });
      } else {
        floatText(G.W / 2, G.H / 2, 'No more bonus capsules today', { size: 20, fill: 0xffffff, stroke: PALETTE.purple });
      }
      return;
    }
    // events (XP toasts, quests) are announced when the reveal closes, so no
    // toast covers the prize; saving happens right now in openCapsule()
    const res = openCapsule(tierId, Math.random, { defer: true });
    if (res.error) { this.refreshControls(); return; }
    (this.pending || (this.pending = [])).push(res);
    holdToasts(true); // nothing pops over the capsule while it's being revealed
    delay(20000, () => res.announce()); // someone admiring the prize a long time; runs once
    this.busy = true;
    this.resizeMode = 'scale'; // keep the reveal running through a rotation
    if (this.hud && !this.hud.destroyed) this.hud.refresh();
    this.runCrank(TIERS[tierId], res);
  }

  runCrank(tier, res) {
    Sfx.crank();
    killTweensOf(this.crank);
    tween(this.crank, { rotation: this.crank.rotation + Math.PI * 2 }, 900, { ease: Ease.quadInOut });
    this.tumble = 1000;
    shake(this.machine, 2.5, 900);
    for (const ball of this.balls) {
      tween(ball, { rotation: ball.meta.br + rand(-3, 3) }, 900, { ease: Ease.quadInOut });
    }
    // the prize drops into the chute
    delay(820, () => {
      if (!this.alive()) return;
      const art = capsuleArt(17, tier.shell, tier.shell2);
      art.c.position.set(0, 372);
      art.c.scale.set(0.4);
      this.chuteLayer.addChild(art.c);
      tween(art.c.scale, { x: 1, y: 1 }, 260, { ease: Ease.backOut });
      tween(art.c, { y: 394 }, 300, { ease: Ease.bounceOut, onDone: () => Sfx.plop() });
      delay(620, () => { if (this.alive()) this.openReveal(tier, res, art.c); });
    });
  }

  alive() { return this.root && !this.root.destroyed; }

  openReveal(tier, res, small) {
    const W = G.W, H = G.H;
    const rar = RARITY[res.rarity];
    const target = RARITIES.indexOf(res.rarity);
    const ov = new PIXI.Container();
    this.reveal = ov;
    const dim = new PIXI.Graphics();
    dim.beginFill(0x1a0a2e, 0.9);
    dim.drawRect(0, 0, W, H);
    dim.endFill();
    dim.eventMode = 'static';
    dim.alpha = 0;
    ov.addChild(dim);
    tween(dim, { alpha: 1 }, 300);
    this.root.addChild(ov);
    // coins and dust stay visible above the dim while the prize is revealed
    if (this.hud && !this.hud.destroyed) this.root.addChild(this.hud);
    this.root.addChild(this.dustPill);

    const cx = W / 2, cy = H * (this.portrait ? 0.44 : 0.46);
    const rays = this.makeRays(0xffffff, 0.16, Math.max(W, H) * 0.9, 16);
    rays.position.set(cx, cy);
    rays.alpha = 0;
    ov.addChild(rays);
    tween(rays, { alpha: 1 }, 500);
    this.revealRays = rays;
    const glow = new PIXI.Graphics();
    glow.position.set(cx, cy);
    ov.addChild(glow);
    const R = Math.min(78, Math.min(W, H) * 0.16);
    const paintGlow = (lv) => {
      const col = RARITY[RARITIES[lv]].glow;
      glow.clear();
      for (let i = 5; i >= 1; i--) {
        glow.beginFill(col, 0.1 + (5 - i) * 0.04);
        glow.drawCircle(0, 0, R * (1 + i * 0.32));
        glow.endFill();
      }
      rays.tint = col;
      if (this.rarityLights) this.rarityLights.alpha = 1;
    };
    let level = 0;
    paintGlow(0);
    this.revealGlow = glow;

    // the capsule flies from the chute to centre stage
    const from = this.mPoint(0, 394);
    if (small && !small.destroyed) small.destroy({ children: true });
    const big = capsuleArt(R, tier.shell, tier.shell2);
    big.c.position.set(from.x, from.y);
    big.c.scale.set(17 * this.mk / R);
    ov.addChild(big.c);
    Sfx.whoosh();
    tween(big.c, { x: cx, y: cy }, 520, { ease: Ease.cubicOut });
    tween(big.c.scale, { x: 1, y: 1 }, 520, { ease: Ease.backOut });

    const hint = new PIXI.Text('Tap to open!', textStyle(26, 0xffffff, PALETTE.pinkDark, 5));
    hint.anchor.set(0.5);
    hint.position.set(cx, cy + R * 2.2);
    hint.alpha = 0;
    ov.addChild(hint);
    tween(hint, { alpha: 1 }, 300, { delay: 500 });
    tween(hint.scale, { x: 1.1, y: 1.1 }, 500, { yoyo: true, repeat: -1, ease: Ease.sineInOut });

    let taps = 0, opened = false, ready = false, idle = null;
    const crackLines = [];
    const tap = () => {
      if (!ready || opened || !this.alive()) return;
      taps++;
      if (idle) idle.cancel();
      Sfx.wobble();
      killTweensOf(big.c);
      big.c.position.set(cx, cy);
      big.c.scale.set(1);
      big.c.rotation = 0;
      tween(big.c, { rotation: (taps % 2 ? 1 : -1) * 0.32 }, 90, {
        yoyo: true, ease: Ease.quadOut, onDone: () => { if (!big.c.destroyed) big.c.rotation = 0; },
      });
      shake(ov, 3 + taps * 1.5, 200);
      // the crack grows along the seam
      const cr = big.crack;
      cr.clear();
      cr.lineStyle({ width: 3.5, color: 0x3a1040, alpha: 0.85, cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND });
      crackLines.push([rand(-R * 0.8, R * 0.8), rand(-R * 0.45, -R * 0.1)]);
      for (const [sx, sy] of crackLines) {
        cr.moveTo(sx, -2);
        cr.lineTo(sx + rand(-8, 8), sy * 0.5);
        cr.lineTo(sx + rand(-10, 10), sy);
      }
      cr.lineStyle(0);
      // the glow climbs toward the real rarity, one step per tap
      const next = Math.min(taps, target);
      if (next > level) {
        level = next;
        paintGlow(level);
        Sfx.rarityUp(level - 1);
        const gp = G.pt(big.c.getGlobalPosition());
        sparkleBurst(gp.x, gp.y, { n: 16 + level * 6, power: 1 + level * 0.3, colors: [RARITY[RARITIES[level]].color, RARITY[RARITIES[level]].glow, 0xffffff] });
        killTweensOf(glow.scale);
        glow.scale.set(1.35);
        tween(glow.scale, { x: 1, y: 1 }, 420, { ease: Ease.backOut });
      }
      sparkleBurst(G.pt(big.c.getGlobalPosition()).x, G.pt(big.c.getGlobalPosition()).y, { n: 5, power: 0.6 });
      if (taps >= 3) { opened = true; delay(240, () => this.crackOpen(ov, big, res, { cx, cy, R, hint })); }
      else idle = delay(1500, tap); // never stalls: it keeps going by itself
    };
    dim.on('pointertap', tap);
    big.c.eventMode = 'static';
    big.c.cursor = 'pointer';
    big.c.on('pointertap', tap);
    delay(380, () => { ready = true; idle = delay(1700, tap); });
  }

  crackOpen(ov, big, res, { cx, cy, R, hint }) {
    if (!this.alive()) return;
    const W = G.W, H = G.H;
    const it = res.item;
    const rar = RARITY[res.rarity];
    const legendary = res.rarity === 'legendary';
    const epic = res.rarity === 'epic';
    Sfx.crack();
    if (hint && !hint.destroyed) hint.destroy();
    // halves fly apart
    const gp = G.pt(big.c.getGlobalPosition());
    big.crack.clear();
    tween(big.top, { y: -R * 2.6, x: -R * 0.9, rotation: -1.2, alpha: 0 }, 650, { ease: Ease.cubicOut });
    tween(big.bot, { y: R * 2.4, x: R * 0.7, rotation: 0.9, alpha: 0 }, 650, { ease: Ease.quadIn });
    sparkleBurst(gp.x, gp.y, { n: 34, power: 2, colors: [rar.color, rar.glow, 0xffffff, 0xffe08a] });
    // flash
    const flash = new PIXI.Graphics();
    flash.beginFill(legendary ? 0xfff6d0 : 0xffffff);
    flash.drawRect(0, 0, W, H);
    flash.endFill();
    flash.alpha = legendary ? 1 : epic ? 0.75 : 0.5;
    ov.addChild(flash);
    tween(flash, { alpha: 0 }, legendary ? 900 : 450, { ease: Ease.quadIn, onDone: () => !flash.destroyed && flash.destroy() });
    if (this.revealRays) { killTweensOf(this.revealRays.scale); this.revealRays.scale.set(0.6); tween(this.revealRays.scale, { x: 1.15, y: 1.15 }, 700, { ease: Ease.backOut }); }
    if (legendary) {
      Sfx.legendary();
      confetti(W, 160);
      delay(700, () => { if (this.alive()) confetti(W, 80); });
      shake(this.root, 10, 600);
      happytime();
    } else if (epic) {
      Sfx.fanfare();
      confetti(W, 70);
      shake(this.root, 5, 350);
    } else if (res.rarity === 'rare') Sfx.perfect();
    else Sfx.good();
    delay(260, () => { if (this.alive()) this.showPrize(ov, res); });
  }

  showPrize(ov, res) {
    const W = G.W, H = G.H;
    const it = res.item;
    const rar = RARITY[res.rarity];
    // laid out at a design size, then scaled to fit: stacked on tall screens,
    // character left / details right on wide ones
    const wide = W > H * 1.15;
    const L = wide
      ? { DW: 780, DH: 430, charX: -200, feetY: 176, ix: 170, iw: 380, top: -170 }
      : { DW: 400, DH: 660, charX: 0, feetY: 102, ix: 0, iw: 380, top: -296 };
    // keep the top row (coins, dust) clear; stacked, the close button sits
    // under the dust pill's column, so start below the pill
    let top = 64;
    if (!wide && this.dustPill && !this.dustPill.destroyed) {
      const db = this.dustPill.getBounds();
      if (db.height) top = Math.max(top, (db.y + db.height) / G.S + 6);
    }
    const s = Math.min(1.25, (H - top - 8) / L.DH, (W - 12) / L.DW);
    const cy = top + (H - top - 8) / 2;
    const box = new PIXI.Container();
    box.position.set(W / 2, cy);
    box.scale.set(s);
    ov.addChild(box);
    const glowAt = { x: W / 2 + L.charX * s, y: cy + (L.feetY - 170) * s };
    if (this.revealRays) this.revealRays.position.set(glowAt.x, glowAt.y);
    if (this.revealGlow) {
      killTweensOf(this.revealGlow);
      tween(this.revealGlow, { x: glowAt.x, y: glowAt.y }, 300);
    }

    // rarity ribbon
    const ribbon = new PIXI.Container();
    const rw = 250;
    const rg = new PIXI.Graphics();
    rg.beginFill(darken(rar.color, 0.3));
    rg.drawPolygon([-rw / 2 - 22, 4, -rw / 2, -14, -rw / 2, 22]);
    rg.drawPolygon([rw / 2 + 22, 4, rw / 2, -14, rw / 2, 22]);
    rg.endFill();
    rg.beginFill(rar.color);
    rg.drawRoundedRect(-rw / 2, -20, rw, 40, 12);
    rg.endFill();
    rg.beginFill(0xffffff, 0.3);
    rg.drawRoundedRect(-rw / 2 + 8, -16, rw - 16, 12, 6);
    rg.endFill();
    ribbon.addChild(rg);
    const rt = new PIXI.Text(rar.name.toUpperCase() + '!', textStyle(26, 0xffffff, darken(rar.color, 0.45), 5));
    rt.anchor.set(0.5);
    ribbon.addChild(rt);
    ribbon.position.set(L.ix, L.top);
    ribbon.scale.set(0);
    box.addChild(ribbon);
    tween(ribbon.scale, { x: 1, y: 1 }, 480, { ease: Ease.elasticOut });
    const stars = rarityStars(it.rar, 16);
    stars.position.set(L.ix, L.top + 36);
    box.addChild(stars);

    // the prize on her: the character wearing it
    const eq = { ...save.eq, [it.cat]: it.id };
    const look = it.cat === 'hair' ? { ...save.look, hairDye: 0 } : save.look;
    const ch = characterAtHeight(eq, save.skin, 330, { look });
    ch.position.set(L.charX, L.feetY);
    const cs = ch.scale.x;
    ch.scale.set(cs * 0.2);
    tween(ch.scale, { x: cs, y: cs }, 520, { ease: Ease.backOut });
    const ped = new PIXI.Graphics();
    ped.beginFill(rar.glow, 0.45);
    ped.drawEllipse(L.charX, L.feetY + 4, 96, 18);
    ped.endFill();
    ped.beginFill(0xffffff, 0.5);
    ped.drawEllipse(L.charX, L.feetY + 2, 76, 12);
    ped.endFill();
    box.addChild(ped, ch);
    this.prizeChar = ch;

    // item badge + NEW! sticker
    const badge = itemBadge(it, 30);
    badge.position.set(L.charX - 128, wide ? L.feetY - 300 : L.top + 96);
    box.addChild(badge);
    if (!res.dup) {
      const nw = pill('NEW!', { color: 0xe8263f, size: 18, h: 32, padX: 12, alpha: 1 });
      nw.position.set(L.charX + 124, wide ? L.feetY - 306 : L.top + 90);
      nw.rotation = 0.15;
      box.addChild(nw);
      tween(nw.scale, { x: 1.12, y: 1.12 }, 450, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
    }

    let infoY = wide ? L.top + 92 : L.feetY + 44;
    const name = new PIXI.Text(it.name, textStyle(30, 0xffffff, darken(rar.color, 0.4), 6));
    name.anchor.set(0.5);
    name.position.set(L.ix, infoY);
    fitText(name, L.iw);
    box.addChild(name);
    infoY += 34;
    const set = setMeta(it.set);
    const prog = setProgress(it.set);
    const info = (text, color = 0xffffff, size = 15) => {
      const t = new PIXI.Text(text, { ...textStyle(size, color, 0x3a1040, 4), fontWeight: '900' });
      t.anchor.set(0.5);
      t.position.set(L.ix, infoY);
      fitText(t, L.iw);
      box.addChild(t);
      infoY += size + 12;
      return t;
    };
    if (res.dup) {
      const row = new PIXI.Container();
      const t = new PIXI.Text(`Already yours! +${res.dust} Glitter Dust`, { ...textStyle(16, 0xf3dcff, 0x3a1040, 4), fontWeight: '900' });
      t.anchor.set(0, 0.5);
      t.x = 20;
      row.addChild(dustIcon(26), t);
      row.pivot.x = (20 + t.width) / 2 - 6;
      row.position.set(L.ix, infoY);
      if (row.width > L.iw) row.scale.set(L.iw / row.width);
      box.addChild(row);
      infoY += 28;
      delay(500, () => this.flyDust(row, res.dust));
    }
    info(`${set ? set.name : ''} • ${prog.owned}/${prog.total} collected`, 0xffe9ff, 14);
    if (res.pity) info(res.pity === 'legendary' ? 'Legendary guarantee kicked in!' : 'Epic guarantee kicked in!', rar.glow, 13);
    if (res.setDone) {
      const t = info(`SET COMPLETE! +${res.setBonus} Glitter Dust`, 0xffe08a, 17);
      tween(t.scale, { x: t.scale.x * 1.08, y: t.scale.y * 1.08 }, 450, { yoyo: true, repeat: -1 });
      delay(900, () => { if (this.alive()) { confetti(W, 90); Sfx.fanfare(); this.flyDust(t, res.setBonus); } });
    }

    // buttons: wear it / open another
    const by = wide ? L.DH / 2 - 44 : L.DH / 2 - 40;
    const wearing = save.eq[it.cat] === it.id;
    const wear = makeButton(wearing ? 'Wearing ✓' : 'Wear it!', {
      w: 160, h: 54, color: wearing ? 0xb9a8b8 : PALETTE.mint, fontSize: 21, enabled: !wearing,
      onTap: () => {
        equip(it.cat, it.id);
        Sfx.equip();
        const p = G.pt(ch.getGlobalPosition());
        sparkleBurst(p.x, p.y - 120 * s, { n: 22, power: 1.3 });
        floatText(p.x, p.y - 200 * s, 'So pretty!', { size: 24, fill: 0xffe08a });
        wear.visible = false;
        const done = makeButton('Wearing ✓', { w: 160, h: 54, color: 0xb9a8b8, fontSize: 21, enabled: false });
        done.position.copyFrom(wear.position);
        box.addChild(done);
      },
    });
    wear.position.set(L.ix - 90, by);
    box.addChild(wear);
    // "again" uses the same paid tier (free/video capsules offer a Sparkle next)
    const againTier = res.tier === 'royal' ? TIERS.royal : TIERS.sparkle;
    const again = makeButton(fmt(againTier.price), {
      w: 150, h: 54, color: againTier.id === 'royal' ? 0x9a5ae8 : PALETTE.pink, fontSize: 21, icon: 'coin',
      onTap: () => this.closeReveal(() => this.startOpen(againTier.id)),
    });
    again.position.set(L.ix + 88, by);
    box.addChild(again);
    const againLbl = new PIXI.Text(`Open another ${againTier.id === 'royal' ? 'Royal' : 'Sparkle'}`, { ...textStyle(12, 0xffffff, 0x3a1040, 3), fontWeight: '800' });
    againLbl.anchor.set(0.5);
    againLbl.position.set(L.ix + 88, by - 38);
    box.addChild(againLbl);
    const close = iconButton('close', 46, 0xb9a8b8, () => this.closeReveal());
    close.position.set(L.DW / 2 - 26, -L.DH / 2 + 26);
    close.hitArea = new PIXI.Circle(0, 0, 38); // still a finger-sized target when the reveal is scaled down
    box.addChild(close);
    for (const b of [wear, again, close, againLbl]) { b.alpha = 0; tween(b, { alpha: 1 }, 300, { delay: 600 }); }
  }

  flyDust(fromObj, n) {
    if (!this.alive() || !fromObj || fromObj.destroyed) return;
    const p = G.pt(fromObj.getGlobalPosition());
    const to = this.dustTarget;
    const k = Math.min(10, Math.ceil(n / 25));
    for (let i = 0; i < k; i++) {
      const d = dustIcon(rand(14, 20));
      d.position.set(p.x + rand(-20, 20), p.y + rand(-10, 10));
      this.root.addChild(d);
      const sx = d.x, sy = d.y, mx = (sx + to.x) / 2 + rand(-60, 60), my = Math.min(sy, to.y) - rand(30, 110);
      tween({ t: 0 }, { t: 1 }, rand(520, 760), {
        delay: i * 60, ease: Ease.quadIn,
        onUpdate: (e) => {
          if (d.destroyed) return;
          const u = 1 - e;
          d.x = u * u * sx + 2 * u * e * mx + e * e * to.x;
          d.y = u * u * sy + 2 * u * e * my + e * e * to.y;
          d.rotation += 0.2;
        },
        onDone: () => {
          if (!d.destroyed) d.destroy();
          Sfx.sparkle();
          sparkleBurst(to.x, to.y, { n: 4, power: 0.5, colors: [DUST_COLOR, 0xff8fd0, 0xffffff] });
          if (i === k - 1) this.refreshDust();
        },
      });
    }
  }

  /** Leaving the scene mid-reveal still delivers the opened capsule's events. */
  dispose() { this.announcePending(); holdToasts(false); }

  announcePending() {
    const list = this.pending || [];
    this.pending = null;
    for (const r of list) r.announce();
  }

  closeReveal(after) {
    // "open another" keeps the news until that one closes too (one toast, no mid-reveal pop-ups)
    if (!after) { this.announcePending(); holdToasts(false); }
    const ov = this.reveal;
    this.reveal = null;
    this.prizeChar = null;
    this.revealRays = null;
    this.revealGlow = null;
    const finish = () => {
      if (ov && !ov.destroyed) ov.destroy({ children: true });
      this.busy = false;
      this.resizeMode = undefined;
      // a rotation during the reveal letterboxed the old layout: rebuild now
      if (Math.abs(G.W - this.builtW) > 4 || Math.abs(G.H - this.builtH) > 4) { G.go(CapsuleScene, this.params); return; }
      this.refreshControls();
      if (after) after();
    };
    if (ov && !ov.destroyed) tween(ov, { alpha: 0 }, 200, { onDone: finish });
    else finish();
  }

  // ------------------------------ odds sheet ------------------------------

  openOdds() {
    const pw = Math.min(440, G.W - 12), ph = 560;
    const { box } = modal(this.root, pw, ph, PALETTE.blue);
    const top = -ph / 2;
    const title = new PIXI.Text('Capsule Odds', textStyle(26, PALETTE.blue, 0xffffff, 0));
    title.anchor.set(0.5);
    title.position.set(-14, top + 34);
    box.addChild(title);
    const tw = pw - 40;
    const colX = [-tw / 2 + 12, tw * 0.08, tw * 0.34];
    const head = (t, x, anchor = 0.5) => {
      const tt = new PIXI.Text(t, { ...textStyle(13, PALETTE.purple, 0xffffff, 0), fontWeight: '900' });
      tt.anchor.set(anchor, 0.5);
      tt.position.set(x, top + 76);
      box.addChild(tt);
    };
    head('Rarity', colX[0], 0);
    head('Sparkle', colX[1]);
    head('Royal', colX[2]);
    RARITIES.slice().reverse().forEach((rr, i) => {
      const y = top + 108 + i * 36;
      const g = new PIXI.Graphics();
      g.beginFill(i % 2 ? 0xfdf3f9 : 0xf5ecfb);
      g.drawRoundedRect(-tw / 2, y - 16, tw, 32, 10);
      g.endFill();
      g.beginFill(RARITY[rr].color);
      g.drawCircle(colX[0] + 8, y, 8);
      g.endFill();
      box.addChild(g);
      const n = new PIXI.Text(RARITY[rr].name, { ...textStyle(15, darken(RARITY[rr].color, 0.3), 0xffffff, 0), fontWeight: '900' });
      n.anchor.set(0, 0.5);
      n.position.set(colX[0] + 22, y);
      box.addChild(n);
      ['sparkle', 'royal'].forEach((tid, j) => {
        const v = TIERS[tid].odds[rr];
        const t = new PIXI.Text(v ? `${v}%` : '—', { ...textStyle(15, PALETTE.text, 0xffffff, 0), fontWeight: '800' });
        t.anchor.set(0.5);
        t.position.set(colX[j + 1], y);
        box.addChild(t);
      });
    });
    const pl = pityLeft();
    const lines = [
      `Free & bonus-video capsules use the Sparkle odds.`,
      `Epic or better is guaranteed within ${PITY_EPIC} capsules (next guarantee in ${pl.epic}).`,
      `Legendary is guaranteed within ${PITY_LEG} capsules (next guarantee in ${pl.legendary}).`,
      `${Math.round(FEATURED_SHARE * 100)}% of each rarity's drops come from this week's set (when it has that rarity).`,
      `Pieces you don't own yet are 2× as likely as ones you have.`,
      `Duplicates turn into Glitter Dust: ${RARITIES.map((rr) => `${RARITY[rr].name} ${DUST_DUP[rr]}`).join(' · ')}.`,
      `Finish a whole set for a one-time +${SET_BONUS} Dust bonus.`,
    ];
    let y = top + 270;
    for (const l of lines) {
      const t = new PIXI.Text('• ' + l, { ...textStyle(13, PALETTE.text, 0xffffff, 0), fontWeight: '700', align: 'left', wordWrap: true, wordWrapWidth: tw - 8, lineHeight: 18 });
      t.position.set(-tw / 2 + 4, y);
      box.addChild(t);
      y += t.height + 8;
    }
  }

  // ------------------------------ exchange + sets album ------------------------------

  openCollection(tab = 'exchange', focusSet = null) {
    const W = G.W, H = G.H;
    // short landscape screens get a wider sheet so a page still shows plenty of cards
    const pw = Math.min(H < 480 ? 780 : 560, W - 12);
    const ph = Math.min(680, H - 12);
    const m = modal(this.root, pw, ph, DUST_COLOR, () => { this.modalOpen = false; });
    this.modalOpen = true;
    const box = m.box;
    const top = -ph / 2;
    const content = new PIXI.Container();
    box.addChild(content);
    const state = { tab, page: 0, focusSet };
    if (focusSet) {
      const order = this.setOrder();
      state.page = Math.max(0, Math.floor(order.indexOf(focusSet) / this.setsPerPage(ph)));
    }

    const render = () => {
      content.removeChildren().forEach((c) => c.destroy({ children: true }));
      // tabs
      const tabs = [['exchange', 'Dust Exchange'], ['sets', 'Sets']];
      const tw = Math.min(170, (pw - 110) / 2);
      tabs.forEach(([id, label], i) => {
        const on = state.tab === id;
        const b = new PIXI.Container();
        const g = new PIXI.Graphics();
        g.beginFill(on ? DUST_COLOR : 0xffffff);
        g.drawRoundedRect(-tw / 2, -19, tw, 38, 19);
        g.endFill();
        g.lineStyle({ width: 2.5, color: on ? 0xffffff : 0xe2c8f2 });
        g.drawRoundedRect(-tw / 2, -19, tw, 38, 19);
        g.lineStyle(0);
        b.addChild(g);
        const t = new PIXI.Text(label, { ...textStyle(15, on ? 0xffffff : PALETTE.text, 0xffffff, 0), fontWeight: '900' });
        t.anchor.set(0.5);
        fitText(t, tw - 14);
        b.addChild(t);
        b.position.set(-pw / 2 + 20 + tw / 2 + i * (tw + 8), top + 32);
        b.eventMode = 'static';
        b.cursor = 'pointer';
        b.on('pointertap', () => { if (state.tab !== id) { Sfx.tap(); state.tab = id; state.page = 0; render(); } });
        content.addChild(b);
      });
      if (state.tab === 'exchange') this.renderExchange(content, pw, ph, state, render);
      else this.renderSets(content, pw, ph, state, render);
    };
    render();
  }

  setOrder() {
    const fs = featuredSet();
    const rest = SETS.filter((s) => s.id !== fs.id).sort((a, b) => weeksUntil(a.id) - weeksUntil(b.id));
    return [fs.id, 'core', ...rest.map((s) => s.id)];
  }

  setsPerPage(ph) { return Math.max(1, Math.floor((ph - 150) / 92)); }

  renderExchange(content, pw, ph, state, render) {
    const top = -ph / 2;
    const st = capsuleState();
    // dust balance + explainer
    const bal = new PIXI.Container();
    const ic = dustIcon(30);
    const t = new PIXI.Text(`${fmt(st.dust)} Glitter Dust`, textStyle(20, DUST_COLOR, 0xffffff, 0));
    t.anchor.set(0, 0.5);
    t.x = 22;
    bal.addChild(ic, t);
    bal.pivot.x = (22 + t.width) / 2 - 10;
    bal.position.set(0, top + 76);
    content.addChild(bal);
    const ex = new PIXI.Text(`Pick any piece that's in the machine this week. Duplicates give Dust.`, { ...textStyle(12, 0xa87aa0, 0xffffff, 0), fontWeight: '800' });
    ex.anchor.set(0.5);
    ex.position.set(0, top + 102);
    fitText(ex, pw - 24);
    content.addChild(ex);

    const items = machinePool().slice().sort((a, b) =>
      (isOwned(a.id) - isOwned(b.id)) || (RARITIES.indexOf(b.crar) - RARITIES.indexOf(a.crar)) || a.name.localeCompare(b.name));
    const gx = -pw / 2 + 14, gy = top + 122, gw = pw - 28, gh = ph - 122 - 64;
    const cols = Math.max(2, Math.floor(gw / 124));
    const cw = gw / cols;
    const rows = Math.max(1, Math.floor(gh / 118));
    const chh = Math.min(140, gh / rows);
    const per = cols * rows;
    const pages = Math.ceil(items.length / per);
    state.page = clamp(state.page, 0, Math.max(0, pages - 1));
    items.slice(state.page * per, state.page * per + per).forEach((it, i) => {
      const card = this.exchangeCard(it, cw - 10, chh - 10, st.dust, () => this.confirmExchange(it, render));
      card.position.set(gx + (i % cols) * cw + cw / 2, gy + Math.floor(i / cols) * chh + chh / 2);
      content.addChild(card);
    });
    const pg = pager(state.page, pages, (p) => { state.page = p; Sfx.tap(); render(); });
    pg.position.set(0, ph / 2 - 34);
    content.addChild(pg);
  }

  exchangeCard(it, w, h, dust, onTap) {
    const c = new PIXI.Container();
    const owned = isOwned(it.id);
    const rar = RARITY[it.crar];
    const price = DUST_PRICE[it.crar];
    const g = new PIXI.Graphics();
    g.beginFill(darken(rar.color, 0.4), 0.22);
    g.drawRoundedRect(-w / 2 + 2, -h / 2 + 5, w, h, 16);
    g.endFill();
    g.beginFill(owned ? 0xeef9f3 : 0xffffff, 0.98);
    g.drawRoundedRect(-w / 2, -h / 2, w, h, 16);
    g.endFill();
    g.lineStyle({ width: 3, color: rar.color, alpha: 0.85 });
    g.drawRoundedRect(-w / 2, -h / 2, w, h, 16);
    g.lineStyle(0);
    c.addChild(g);
    const k = clamp(h / 128, 0.85, 1.1);
    const b = itemBadge(it, 24 * k);
    b.position.set(0, -h / 2 + 32 * k);
    c.addChild(b);
    const rl = new PIXI.Text(rar.name.toUpperCase(), { ...textStyle(10, rar.color, 0xffffff, 0), fontWeight: '900', letterSpacing: 1 });
    rl.anchor.set(0.5);
    rl.position.set(0, -h / 2 + 63 * k);
    c.addChild(rl);
    const n = new PIXI.Text(it.name, { ...textStyle(13, PALETTE.text, 0xffffff, 0), fontWeight: '800' });
    n.anchor.set(0.5);
    n.position.set(0, -h / 2 + 80 * k);
    fitText(n, w - 10);
    c.addChild(n);
    const row = new PIXI.Container();
    if (owned) {
      const ck = makeIcon('check', 18);
      const t = new PIXI.Text('Owned', { ...textStyle(14, 0x2f9e57, 0xffffff, 0), fontWeight: '900' });
      t.anchor.set(0, 0.5);
      t.x = 14;
      row.addChild(ck, t);
      row.pivot.x = (14 + t.width) / 2 - 9;
    } else {
      const ic = dustIcon(18);
      const t = new PIXI.Text(fmt(price), { ...textStyle(15, dust >= price ? DUST_COLOR : 0xd1274b, 0xffffff, 0), fontWeight: '900' });
      t.anchor.set(0, 0.5);
      t.x = 14;
      row.addChild(ic, t);
      row.pivot.x = (14 + t.width) / 2 - 9;
    }
    row.position.set(0, h / 2 - 16);
    c.addChild(row);
    if (!owned) pressable(c, onTap);
    return c;
  }

  confirmExchange(it, renderList) {
    const W = G.W, H = G.H;
    const st = capsuleState();
    const price = DUST_PRICE[it.crar];
    const can = st.dust >= price;
    const pw = Math.min(360, W - 16), ph = 470;
    const { box, close } = modal(this.root, pw, ph, RARITY[it.crar].color);
    const top = -ph / 2;
    const rar = RARITY[it.crar];
    const rl = pill(rar.name.toUpperCase(), { color: rar.color, size: 13, h: 26, alpha: 1 });
    rl.position.set(0, top + 30);
    box.addChild(rl);
    const n = new PIXI.Text(it.name, textStyle(22, PALETTE.text, 0xffffff, 0));
    n.anchor.set(0.5);
    n.position.set(0, top + 64);
    fitText(n, pw - 70);
    box.addChild(n);
    const eq = { ...save.eq, [it.cat]: it.id };
    const look = it.cat === 'hair' ? { ...save.look, hairDye: 0 } : save.look;
    const ped = new PIXI.Graphics();
    ped.beginFill(rar.glow, 0.5);
    ped.drawEllipse(0, top + 340, 80, 15);
    ped.endFill();
    box.addChild(ped);
    const ch = characterAtHeight(eq, save.skin, 250, { look });
    ch.position.set(0, top + 338);
    box.addChild(ch);
    this.confirmChar = ch;
    const btn = makeButton(fmt(price), {
      w: 190, h: 54, color: can ? DUST_COLOR : 0xb9a8b8, fontSize: 22, enabled: can,
      onTap: () => {
        const res = exchangeItem(it.id);
        if (res.error) { Sfx.bad(); return; }
        Sfx.buy();
        const p = G.pt(ch.getGlobalPosition());
        sparkleBurst(p.x, p.y - 100, { n: 26, power: 1.3, colors: [rar.color, rar.glow, 0xffffff] });
        floatText(p.x, p.y - 160, `${it.name} ♥`, { size: 22, fill: 0xffe08a });
        if (res.setDone) {
          confetti(W, 120);
          Sfx.fanfare();
          floatText(W / 2, H / 2 - 40, `${res.setDone.name} complete! +${res.setBonus} Dust`, { size: 22, fill: 0xffe08a, dur: 2200 });
        }
        if (it.crar === 'legendary') { confetti(W, 100); happytime(); }
        this.refreshDust();
        this.refreshControls();
        close();
        renderList();
      },
    });
    // the dust icon replaces the coin on this button
    const di = dustIcon(24);
    di.position.set(-60, 0);
    btn.addChild(di);
    btn.position.set(0, ph / 2 - 48);
    box.addChild(btn);
    const note = new PIXI.Text(can ? `You have ${fmt(st.dust)} Glitter Dust` : `Need ${fmt(price - st.dust)} more Dust — duplicates give Dust!`, { ...textStyle(12, can ? 0xa87aa0 : 0xd1274b, 0xffffff, 0), fontWeight: '800' });
    note.anchor.set(0.5);
    note.position.set(0, ph / 2 - 88);
    fitText(note, pw - 24);
    box.addChild(note);
  }

  renderSets(content, pw, ph, state, render) {
    const top = -ph / 2;
    const order = this.setOrder();
    const per = this.setsPerPage(ph);
    const pages = Math.ceil(order.length / per);
    state.page = clamp(state.page, 0, pages - 1);
    const st = capsuleState();
    const fsId = featuredSet().id;
    const tl = setTimeLeft();
    const rw = pw - 28;
    order.slice(state.page * per, state.page * per + per).forEach((id, i) => {
      const set = setMeta(id);
      const items = setItems(id);
      const prog = setProgress(id);
      const y = top + 74 + i * 92 + 41;
      const g = new PIXI.Graphics();
      const focus = state.focusSet === id;
      g.beginFill(focus ? lighten(set.color, 0.85) : 0xfdf7fd);
      g.drawRoundedRect(-rw / 2, y - 41, rw, 84, 16);
      g.endFill();
      g.lineStyle({ width: focus ? 3 : 2, color: set.color, alpha: focus ? 0.9 : 0.5 });
      g.drawRoundedRect(-rw / 2, y - 41, rw, 84, 16);
      g.lineStyle(0);
      content.addChild(g);
      const n = new PIXI.Text(set.name, { ...textStyle(16, darken(set.color, 0.25), 0xffffff, 0), fontWeight: '900' });
      n.anchor.set(0, 0.5);
      n.position.set(-rw / 2 + 12, y - 24);
      content.addChild(n);
      let status, scol;
      if (id === 'core') { status = 'Always in the machine'; scol = 0x8a7a9a; }
      else if (id === fsId) { status = `NOW • ${tl.label}`; scol = tl.days <= 1 ? 0xe8263f : 0x2f9e57; }
      else { const wk = weeksUntil(id); status = wk === 1 ? 'Back next week' : `Back in ${wk} weeks`; scol = 0x8a7a9a; }
      const stt = new PIXI.Text(status, { ...textStyle(11, scol, 0xffffff, 0), fontWeight: '900' });
      stt.anchor.set(1, 0.5);
      stt.position.set(rw / 2 - 12, y - 24);
      content.addChild(stt);
      fitText(n, rw - stt.width - 40);
      const pr = new PIXI.Text(prog.done ? `✓ ${prog.total}/${prog.total}` : `${prog.owned}/${prog.total}`, { ...textStyle(13, prog.done ? 0x2f9e57 : PALETTE.text, 0xffffff, 0), fontWeight: '900' });
      pr.anchor.set(1, 0.5);
      pr.position.set(rw / 2 - 12, y + 14);
      content.addChild(pr);
      // the pieces: owned ones bright, missing ones faded (two rows for big sets)
      const room = rw - 24 - 64;
      const perRow = items.length > 9 ? Math.ceil(items.length / 2) : items.length;
      const step = Math.min(42, room / perRow);
      const br = Math.min(perRow === items.length ? 17 : 12.5, step * 0.44);
      items.forEach((it, k) => {
        const owned = isOwned(it.id);
        const b = itemBadge(it, br, !owned);
        const two = perRow !== items.length;
        b.position.set(-rw / 2 + 12 + br + (k % perRow) * step, two ? y + 2 + Math.floor(k / perRow) * 27 : y + 14);
        content.addChild(b);
        if (owned) {
          const ck = makeIcon('check', br * 0.75);
          ck.position.set(b.x + br * 0.72, b.y - br * 0.72);
          content.addChild(ck);
        }
      });
      if (prog.done && st.setsDone.includes(id)) {
        const crown = makeIcon('crown', 22);
        crown.position.set(rw / 2 - 12 - pr.width - 18, y + 14);
        content.addChild(crown);
      }
    });
    const foot = new PIXI.Text(`A new set every Monday. Finish one for +${SET_BONUS} Glitter Dust!`, { ...textStyle(12, 0xa87aa0, 0xffffff, 0), fontWeight: '800' });
    foot.anchor.set(0.5);
    foot.position.set(0, ph / 2 - (pages > 1 ? 70 : 26));
    fitText(foot, pw - 24);
    content.addChild(foot);
    const pg = pager(state.page, pages, (p) => { state.page = p; Sfx.tap(); render(); });
    pg.position.set(0, ph / 2 - 34);
    content.addChild(pg);
  }

  // ------------------------------ frame loop ------------------------------

  update(ms) {
    this.t += ms;
    const t = this.t;
    if (this.rays && !this.rays.destroyed) this.rays.rotation = t / 9000;
    if (this.revealRays && !this.revealRays.destroyed) this.revealRays.rotation = t / 2600;
    if (this.revealGlow && !this.revealGlow.destroyed) this.revealGlow.alpha = 0.8 + Math.sin(t / 220) * 0.2;
    if (this.prizeChar && !this.prizeChar.destroyed) this.prizeChar.charUpdate(ms);
    if (this.confirmChar && !this.confirmChar.destroyed) this.confirmChar.charUpdate(ms);
    // chasing marquee bulbs
    if (this.bulbs) {
      const step = Math.floor(t / 140);
      this.bulbs.forEach((b, i) => {
        if (b.destroyed) return;
        const on = (i + step) % 3 === 0;
        b.tint = on ? 0xffe08a : (i % 2 ? 0xff9ad5 : 0xffffff);
        b.alpha = on ? 1 : 0.55;
      });
    }
    if (this.rarityLights && !this.rarityLights.destroyed) this.rarityLights.alpha = 0.7 + Math.sin(t / 300) * 0.3;
    // capsules settle and jiggle; tumble while the crank turns
    if (this.tumble > 0) this.tumble -= ms;
    for (const b of this.balls || []) {
      if (b.destroyed) continue;
      const m = b.meta;
      if (this.tumble > 0) {
        const k = Math.min(1, this.tumble / 400);
        b.x = m.bx + Math.sin(t / 60 + m.ph) * 9 * k;
        b.y = m.by + Math.cos(t / 50 + m.ph * 2) * 12 * k;
      } else {
        b.x = m.bx + Math.sin(t / 900 + m.ph) * 0.8;
        b.y = m.by + Math.sin(t / 700 + m.ph) * 1.2;
      }
    }
    // the free-capsule countdown
    if (this.freeBox && !this.freeBox.destroyed) {
      const rdy = freeReady();
      if (rdy !== this.freeWasReady) this.buildFree();
      else if (this.freeText && !this.freeText.destroyed && (this.lastSec | 0) !== Math.floor(t / 1000)) {
        this.lastSec = Math.floor(t / 1000);
        this.freeText.text = shortTime(freeIn());
      }
    }
  }
}

// ------------------------------ home-screen news popup ------------------------------

/**
 * Shown once: "Glam Capsules: your first is FREE", and then once a week when
 * a new seasonal set arrives. cb(go) — go = true opens the machine.
 */
export function openCapsuleNews(scene, intro, cb) {
  const W = G.W, H = G.H;
  const fs = featuredSet();
  const tl = setTimeLeft();
  const ov = new PIXI.Container();
  const dim = new PIXI.Graphics();
  dim.beginFill(0x50104a, 0.6);
  dim.drawRect(0, 0, W, H);
  dim.endFill();
  dim.eventMode = 'static';
  ov.addChild(dim);
  const pw = Math.min(380, W - 24), ph = 400;
  const box = new PIXI.Container();
  box.position.set(W / 2, H / 2);
  ov.addChild(box);
  const border = intro ? DUST_COLOR : fs.color;
  box.addChild(makePanel(pw, ph, { border }));
  const top = -ph / 2;
  let finished = false;
  const finish = (go) => {
    if (finished) return;
    finished = true;
    tween(ov, { alpha: 0 }, 180, { onDone: () => { if (!ov.destroyed) ov.destroy({ children: true }); cb(go); } });
  };

  // a few bouncing capsules
  const cols = [[0xff7ab8, 0xffffff], [0x9a5ae8, 0xffd35c], [0x5fc8f5, 0xffffff]];
  cols.forEach(([a, b], i) => {
    const art = capsuleArt(i === 1 ? 40 : 28, a, b);
    art.c.position.set((i - 1) * 84, top + 70 + (i === 1 ? 0 : 14));
    art.c.rotation = (i - 1) * 0.3;
    box.addChild(art.c);
    tween(art.c, { y: art.c.y - 10 }, 520 + i * 90, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
  });
  const tag = pill(intro ? 'NEW!' : 'NEW SET!', { color: 0xe8263f, size: 14, h: 26, alpha: 1 });
  tag.position.set(pw / 2 - tag.pw / 2 - 14, top + 22);
  tag.rotation = 0.12;
  box.addChild(tag);

  const title = new PIXI.Text(intro ? 'Glam Capsules' : 'New in the machine!', textStyle(30, intro ? DUST_COLOR : darken(fs.color, 0.2), 0xffffff, 0));
  title.anchor.set(0.5);
  title.position.set(0, top + 140);
  fitText(title, pw - 30);
  box.addChild(title);
  let y = top + 178;
  if (!intro) {
    const sn = new PIXI.Text(fs.name, textStyle(22, darken(fs.color, 0.3), 0xffffff, 0));
    sn.anchor.set(0.5);
    sn.position.set(0, y);
    fitText(sn, pw - 30);
    box.addChild(sn);
    y += 34;
    const items = setItems(fs.id);
    const step = Math.min(46, (pw - 40) / items.length);
    items.forEach((it, i) => {
      const b = itemBadge(it, Math.min(18, step * 0.42));
      b.position.set(-((items.length - 1) * step) / 2 + i * step, y + 4);
      box.addChild(b);
    });
    y += 34;
  }
  const body = intro
    ? 'Exclusive outfits you can\'t buy\nin the shop — collect them all!\nYour first capsule is FREE.'
    : `${fs.tagline}.\nOnly here for ${tl.days > 1 ? tl.days + ' days' : 'today'}, then back in ${SETS.length} weeks.`;
  const d = new PIXI.Text(body, { ...textStyle(16, PALETTE.text, 0xffffff, 0), fontWeight: '700', lineHeight: 22 });
  d.anchor.set(0.5, 0);
  d.position.set(0, y);
  fitText(d, pw - 30);
  box.addChild(d);
  const go = makeButton(intro ? 'Open it!' : 'Take a look', { w: 220, h: 56, color: PALETTE.gold, fontSize: 22, onTap: () => finish(true) });
  go.position.set(0, ph / 2 - 84);
  box.addChild(go);
  tween(go.scale, { x: 1.06, y: 1.06 }, 600, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
  const later = new PIXI.Text('Later', { ...textStyle(16, 0xa87aa0, 0xffffff, 0), fontWeight: '800' });
  later.anchor.set(0.5);
  later.position.set(0, ph / 2 - 30);
  later.eventMode = 'static';
  later.cursor = 'pointer';
  later.hitArea = new PIXI.Rectangle(-60, -18, 120, 36);
  later.on('pointertap', () => { Sfx.tap(); finish(false); });
  box.addChild(later);

  const k = Math.min(1, (H - 16) / ph);
  box.scale.set(k * 0.75);
  tween(box.scale, { x: k, y: k }, 360, { ease: Ease.backOut });
  ov.alpha = 0;
  tween(ov, { alpha: 1 }, 220);
  scene.root.addChild(ov);
}
