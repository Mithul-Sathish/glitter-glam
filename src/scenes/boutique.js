// My Boutique: a procedural storefront with your saved looks on mannequins in
// the window, NPC shoppers strolling in and out (tap the sparkly ones for a
// tip), a till that fills while you're away, and coin upgrades.
// Logic: src/boutique.js. Also exports the "welcome back" collect popup.

import { G } from '../game.js';
import { emit } from '../events.js';
import { save, level } from '../save.js';
import {
  boutique, settle, pending, collect, capHours, capCoins, fullIn, rateParts, upgrades, buyUpgrade, tipsLeft, takeTip,
  mannequinLook, mannequinBonus, shortTime, MAX_MANQ, WELCOME_COINS, TIPS_PER_DAY,
} from '../boutique.js';
import { persist } from '../save.js';
import { randomOutfit, randomLook, SKINS } from '../items.js';
import { createCharacter } from '../character.js';
import { drawMyPet, equippedPet, patPet } from '../pets.js';
import { rewardedButton } from '../adui.js';
import { makeHUD, makeBackground, makeButton, makePanel, makeIcon, iconButton, textStyle, PALETTE } from '../ui.js';
import { sparkleBurst, floatHearts, floatText, confetti, coinFly, shake, fxLayer } from '../effects.js';
import { tween, Ease, killTweensOf, delay } from '../tween.js';
import { Sfx } from '../sound.js';
import { happytime } from '../portal.js';
import { isNight } from '../theme.js';
import { rand, randi, choice, darken, lighten, fmt, drawHeart } from '../util.js';

const ROSE = 0xf0607e;
const WALL = 0xffe0ec;
const AWNING = 0xff5f9e;
const DOOR = 0xa66ae0;

function fit(t, w) { if (t.width > w) t.scale.set(t.scale.x * (w / t.width)); return t; }

function drawCoin(g, r) {
  g.beginFill(0xf5b21a); g.drawCircle(0, 0, r); g.endFill();
  g.beginFill(0xffd35c); g.drawCircle(0, 0, r * 0.78); g.endFill();
  g.beginFill(0xf5b21a); drawHeart(g, 0, r * 0.06, r * 0.42); g.endFill();
}

/** Coins raining down the whole screen (on the effects layer). */
export function coinRain(n = 26) {
  const W = G.W, H = G.H;
  for (let i = 0; i < n; i++) {
    const g = new PIXI.Graphics();
    drawCoin(g, rand(9, 15));
    g.position.set(rand(20, W - 20), rand(-160, -20));
    fxLayer.addChild(g);
    const land = rand(H * 0.55, H * 0.95);
    const spin = rand(140, 260);
    tween(g, { y: land }, rand(900, 1400), {
      delay: i * 35,
      ease: Ease.bounceOut,
      onUpdate: () => { if (!g.destroyed) g.scale.x = Math.cos((performance.now() / spin) + i); },
      onDone: () => { if (!g.destroyed) tween(g, { alpha: 0 }, 400, { delay: 250, onDone: () => !g.destroyed && g.destroy() }); },
    });
  }
}

/** A little shopping bag (character space). */
function bagArt() {
  const g = new PIXI.Graphics();
  g.lineStyle({ width: 5, color: 0xc2447c });
  g.arc(0, -40, 16, Math.PI, 0);
  g.lineStyle(0);
  g.beginFill(choice([0xff8fc7, 0xc39aec, 0x8ecdf5, 0xffd35c]));
  g.drawRoundedRect(-26, -40, 52, 54, 6);
  g.endFill();
  g.beginFill(0xffffff, 0.85); drawHeart(g, 0, -12, 13); g.endFill();
  return g;
}

/**
 * The storefront, w x h, top-left at 0,0. Returns { c, door, register, bulbs,
 * floorY, doorX, doorY, sign, manqs[] } so the scene can animate it.
 */
export function drawStorefront(w, h, { mannequins = true } = {}) {
  const st = boutique();
  const c = new PIXI.Container();
  const night = isNight();
  const g = new PIXI.Graphics();
  const wallTop = h * 0.15, wallBot = h * 0.92;
  // wall
  g.beginFill(darken(WALL, 0.25), 0.4); g.drawRoundedRect(4, wallTop + 6, w - 4, wallBot - wallTop, 14); g.endFill();
  g.beginFill(WALL); g.drawRoundedRect(0, wallTop, w, wallBot - wallTop, 14); g.endFill();
  g.beginFill(0xffffff, 0.45);
  for (let x = 14; x < w - 6; x += 22) g.drawRect(x, wallTop + 8, 6, wallBot - wallTop - 12);
  g.endFill();
  // cornice
  g.beginFill(0xff8fc7); g.drawRoundedRect(-6, wallTop - 6, w + 12, 16, 8); g.endFill();
  g.beginFill(0xffffff, 0.5); g.drawRoundedRect(-2, wallTop - 4, w + 4, 5, 2.5); g.endFill();
  // sidewalk
  g.beginFill(night ? 0x9a7aa8 : 0xe9c7d8); g.drawRect(-w, wallBot, w * 3, h - wallBot + 40); g.endFill();
  g.beginFill(0xffffff, 0.35);
  for (let x = -w; x < w * 2; x += 46) g.drawRect(x, wallBot, 3, h - wallBot + 40);
  g.drawRect(-w, wallBot, w * 3, 3);
  g.endFill();
  c.addChild(g);

  // ---- display window ----
  const wx0 = w * 0.05, wx1 = w * 0.7, wy0 = h * 0.36, wy1 = h * 0.8;
  const win = new PIXI.Graphics();
  win.beginFill(0xffffff); win.drawRoundedRect(wx0 - 8, wy0 - 8, wx1 - wx0 + 16, wy1 - wy0 + 16, 12); win.endFill();
  win.beginFill(night ? 0xfff0c8 : 0xe6f5ff); win.drawRoundedRect(wx0, wy0, wx1 - wx0, wy1 - wy0, 8); win.endFill();
  // warm lights inside
  win.beginFill(0xfff6d8, 0.7); win.drawEllipse((wx0 + wx1) / 2, wy0 + 6, (wx1 - wx0) * 0.45, 16); win.endFill();
  // display floor
  win.beginFill(0xffc7e4); win.drawRect(wx0, wy1 - (wy1 - wy0) * 0.12, wx1 - wx0, (wy1 - wy0) * 0.12); win.endFill();
  c.addChild(win);
  // counter + register (right end of the window)
  const cx0 = wx0 + (wx1 - wx0) * 0.8;
  const counter = new PIXI.Graphics();
  const ch0 = (wy1 - wy0) * 0.32;
  counter.beginFill(0xc39aec); counter.drawRoundedRect(cx0, wy1 - ch0, wx1 - cx0 - 4, ch0 - 2, 6); counter.endFill();
  counter.beginFill(0xffffff, 0.35); counter.drawRect(cx0 + 3, wy1 - ch0 + 3, wx1 - cx0 - 10, 4); counter.endFill();
  c.addChild(counter);
  const reg = new PIXI.Container();
  const rw = Math.min(46, wx1 - cx0 - 8), rh = rw * 0.62;
  const rg = new PIXI.Graphics();
  rg.beginFill(0xffd35c); rg.drawRoundedRect(-rw / 2, -rh, rw, rh, 5); rg.endFill();
  rg.beginFill(0xe0a91a); rg.drawRoundedRect(-rw * 0.38, -rh - rh * 0.5, rw * 0.76, rh * 0.55, 4); rg.endFill();
  rg.beginFill(0x5ab8a8); rg.drawRect(-rw * 0.3, -rh - rh * 0.42, rw * 0.6, rh * 0.34); rg.endFill();
  rg.beginFill(0xffffff, 0.8);
  for (let i = 0; i < 3; i++) rg.drawCircle(-rw * 0.25 + i * rw * 0.25, -rh * 0.55, rw * 0.06);
  rg.endFill();
  reg.addChild(rg);
  const drawer = new PIXI.Graphics();
  drawer.beginFill(0xe0a91a); drawer.drawRoundedRect(-rw / 2 + 2, -rh * 0.28, rw - 4, rh * 0.3, 3); drawer.endFill();
  drawer.beginFill(0xffe08a); drawer.drawCircle(0, -rh * 0.13, rw * 0.05); drawer.endFill();
  reg.addChild(drawer);
  reg.drawer = drawer;
  reg.position.set((cx0 + wx1) / 2 - 2, wy1 - ch0);
  c.addChild(reg);

  // mannequins
  const manqs = [];
  const slotsX0 = wx0 + 6, slotsX1 = cx0 - 4;
  const step = (slotsX1 - slotsX0) / MAX_MANQ;
  const mh = (wy1 - wy0) * 0.86;
  for (let i = 0; i < MAX_MANQ; i++) {
    const mx = slotsX0 + step * (i + 0.5);
    const my = wy1 - (wy1 - wy0) * 0.04;
    const slot = new PIXI.Container();
    slot.position.set(mx, my);
    const base = new PIXI.Graphics();
    base.beginFill(0xffffff, 0.8); base.drawEllipse(0, 0, step * 0.36, 5); base.endFill();
    slot.addChild(base);
    const unlocked = i < st.manq;
    const lk = unlocked && mannequins ? mannequinLook(i) : null;
    if (lk) {
      const ch = createCharacter(lk.eq, lk.skin || 0, { look: lk.look });
      ch.scale.set(mh / 560);
      slot.addChild(ch);
      slot.char = ch;
    } else {
      // dress form on a pole
      const f = new PIXI.Graphics();
      const s = mh / 200;
      f.beginFill(0xb98a6a); f.drawRect(-2 * s, -70 * s, 4 * s, 70 * s); f.endFill();
      f.beginFill(0xb98a6a); f.drawEllipse(0, -2 * s, 18 * s, 4 * s); f.endFill();
      f.beginFill(unlocked ? 0xfff3f9 : 0xd8c4d2, unlocked ? 1 : 0.7);
      f.moveTo(-16 * s, -150 * s); f.quadraticCurveTo(0, -160 * s, 16 * s, -150 * s);
      f.quadraticCurveTo(10 * s, -120 * s, 14 * s, -96 * s); f.quadraticCurveTo(0, -88 * s, -14 * s, -96 * s);
      f.quadraticCurveTo(-10 * s, -120 * s, -16 * s, -150 * s);
      f.endFill();
      f.beginFill(0xb98a6a); f.drawRoundedRect(-4 * s, -168 * s, 8 * s, 14 * s, 3 * s); f.endFill();
      slot.addChild(f);
      if (!unlocked) {
        const l = makeIcon('lock', Math.min(22, step * 0.4));
        l.position.set(0, -mh * 0.5);
        slot.addChild(l);
      } else if (mannequins) {
        const p = new PIXI.Text('+', textStyle(Math.min(22, step * 0.4), 0xff8fc7, 0xffffff, 3));
        p.anchor.set(0.5); p.position.set(0, -mh * 0.5);
        slot.addChild(p);
      }
    }
    slot.meta = { i, unlocked, look: lk };
    c.addChild(slot);
    manqs.push(slot);
  }
  // glass shine
  const shine = new PIXI.Graphics();
  shine.beginFill(0xffffff, 0.22);
  shine.drawPolygon([wx0 + 20, wy0, wx0 + 60, wy0, wx0 + 10, wy1, wx0 - 0, wy1 - 30]);
  shine.drawPolygon([wx0 + 80, wy0, wx0 + 96, wy0, wx0 + 46, wy1, wx0 + 30, wy1]);
  shine.endFill();
  const shineMask = new PIXI.Graphics();
  shineMask.beginFill(0xffffff); shineMask.drawRoundedRect(wx0, wy0, wx1 - wx0, wy1 - wy0, 8); shineMask.endFill();
  c.addChild(shineMask);
  shine.mask = shineMask;
  c.addChild(shine);

  // flower box under the window
  const fb = new PIXI.Graphics();
  fb.beginFill(0x46c791); fb.drawRoundedRect(wx0 - 4, wy1 + 8, wx1 - wx0 + 8, h * 0.05, 6); fb.endFill();
  fb.beginFill(0x2fa874); fb.drawRect(wx0 - 4, wy1 + 8 + h * 0.035, wx1 - wx0 + 8, h * 0.015); fb.endFill();
  for (let x = wx0 + 6; x < wx1; x += 13) {
    fb.beginFill(choice([0xff8fc7, 0xffd35c, 0xffffff, 0xc39aec]));
    fb.drawCircle(x, wy1 + 7, 4.5);
    fb.endFill();
    fb.beginFill(0xfff3c0); fb.drawCircle(x, wy1 + 7, 1.6); fb.endFill();
  }
  c.addChild(fb);

  // ---- door ----
  const dx0 = w * 0.75, dx1 = w * 0.95, dy0 = h * 0.36;
  const frame = new PIXI.Graphics();
  frame.beginFill(0xffffff); frame.drawRoundedRect(dx0 - 7, dy0 - 7, dx1 - dx0 + 14, wallBot - dy0 + 7, 10); frame.endFill();
  frame.beginFill(0x7a4f9a); frame.drawRoundedRect(dx0, dy0, dx1 - dx0, wallBot - dy0, 6); frame.endFill(); // dark doorway
  c.addChild(frame);
  const door = new PIXI.Container();
  const dg = new PIXI.Graphics();
  const dw = dx1 - dx0, dh = wallBot - dy0;
  dg.beginFill(DOOR); dg.drawRoundedRect(0, 0, dw, dh, 6); dg.endFill();
  dg.beginFill(night ? 0xfff0c8 : 0xdff3ff); dg.drawRoundedRect(dw * 0.15, dh * 0.08, dw * 0.7, dh * 0.42, dw * 0.3); dg.endFill();
  dg.beginFill(0xff8fc7); drawHeart(dg, dw / 2, dh * 0.3, dw * 0.16); dg.endFill();
  dg.beginFill(0xffd35c); dg.drawCircle(dw * 0.82, dh * 0.6, dw * 0.06); dg.endFill();
  dg.beginFill(lighten(DOOR, 0.2)); dg.drawRoundedRect(dw * 0.15, dh * 0.62, dw * 0.7, dh * 0.3, 4); dg.endFill();
  door.addChild(dg);
  // OPEN sign
  const os = new PIXI.Container();
  const og = new PIXI.Graphics();
  og.lineStyle({ width: 1.5, color: 0x8a3060 }); og.moveTo(-8, -10); og.lineTo(0, -18); og.lineTo(8, -10); og.lineStyle(0);
  og.beginFill(0xffffff); og.drawRoundedRect(-dw * 0.36, -10, dw * 0.72, 16, 5); og.endFill();
  os.addChild(og);
  const ot = new PIXI.Text('OPEN', textStyle(Math.max(8, Math.min(12, dw * 0.18)), 0x46c791, 0xffffff, 0));
  ot.anchor.set(0.5); ot.y = -2;
  os.addChild(ot);
  os.position.set(dw / 2, dh * 0.56);
  door.addChild(os);
  door.position.set(dx0, dy0);
  c.addChild(door);

  // ---- awning ----
  const aw = new PIXI.Graphics();
  const ay0 = h * 0.22, ay1 = h * 0.3;
  const n = Math.max(6, Math.round(w / 34));
  const sw = (w + 16) / n;
  for (let i = 0; i < n; i++) {
    const x = -8 + i * sw;
    aw.beginFill(i % 2 ? 0xffffff : AWNING);
    aw.drawPolygon([x + sw * 0.18, ay0, x + sw * 0.82 + sw * 0.18, ay0, x + sw, ay1, x, ay1]);
    aw.endFill();
    aw.beginFill(i % 2 ? 0xffffff : AWNING);
    aw.arc(x + sw / 2, ay1, sw / 2, 0, Math.PI);
    aw.endFill();
  }
  aw.beginFill(darken(AWNING, 0.15)); aw.drawRoundedRect(-4, ay0 - 5, w + 8, 8, 4); aw.endFill();
  c.addChild(aw);

  // ---- sign with chasing bulbs ----
  const sgw = Math.min(w * 0.7, 340), sgh = Math.max(34, h * 0.13);
  const sign = new PIXI.Container();
  const sg = new PIXI.Graphics();
  sg.beginFill(darken(ROSE, 0.35), 0.4); sg.drawRoundedRect(-sgw / 2 + 3, -sgh / 2 + 5, sgw, sgh, sgh / 2); sg.endFill();
  sg.beginFill(0xffffff); sg.drawRoundedRect(-sgw / 2, -sgh / 2, sgw, sgh, sgh / 2); sg.endFill();
  sg.lineStyle({ width: 3, color: ROSE }); sg.drawRoundedRect(-sgw / 2 + 4, -sgh / 2 + 4, sgw - 8, sgh - 8, sgh / 2 - 4); sg.lineStyle(0);
  sign.addChild(sg);
  const stx = new PIXI.Text('My Boutique', { ...textStyle(sgh * 0.5, ROSE, 0xffffff, 0), fill: ['#ff7aa8', '#e0407e'] });
  stx.anchor.set(0.5);
  fit(stx, sgw - sgh * 1.2);
  sign.addChild(stx);
  const bulbs = [];
  const nb = Math.max(10, Math.round(sgw / 22));
  for (let i = 0; i < nb; i++) {
    const t = i / nb;
    const per = 2 * (sgw - sgh) + Math.PI * sgh;
    let d = t * per, x, y;
    const r = sgh / 2 + 6, straight = sgw - sgh;
    if (d < straight) { x = -straight / 2 + d; y = -r; }
    else if ((d -= straight) < Math.PI * sgh / 2) { const a = -Math.PI / 2 + d / (sgh / 2); x = straight / 2 + Math.cos(a) * r; y = Math.sin(a) * r; }
    else if ((d -= Math.PI * sgh / 2) < straight) { x = straight / 2 - d; y = r; }
    else { d -= straight; const a = Math.PI / 2 + d / (sgh / 2); x = -straight / 2 + Math.cos(a) * r; y = Math.sin(a) * r; }
    const b = new PIXI.Graphics();
    b.beginFill(0xffe08a); b.drawCircle(0, 0, 3.4); b.endFill();
    b.position.set(x, y);
    sign.addChild(b);
    bulbs.push(b);
  }
  sign.position.set(w / 2, h * 0.08);
  c.addChild(sign);

  return { c, door, register: reg, bulbs, manqs, floorY: wallBot, doorX: (dx0 + dx1) / 2, doorY: wallBot, doorW: dw, sign };
}

// ------------------------------------------------------------------ scene

export class BoutiqueScene {
  constructor(params) { this.params = params || {}; this.ambient = true; this.t = 0; }

  build(W, H) {
    const r = this.root;
    this.W = W; this.H = H;
    const st = boutique();
    let welcome = 0;
    if (!st.introSeen) {
      // first visit straight from the side button: the welcome till
      st.introSeen = true;
      st.last = Date.now();
      st.bank = WELCOME_COINS;
      welcome = WELCOME_COINS;
    }
    st.visits = (st.visits || 0) + 1;
    persist();
    settle();
    r.addChild(makeBackground(W, H, 0xffe6d6, 0xffc7e0));
    const portrait = H > W * 0.95 && H >= 440;
    this.portrait = portrait;
    const short = H < 520;

    // regions
    let sr, pr;
    if (portrait) {
      const top = 64;
      const room = H - top - 10 - 78;
      const rh = Math.max(Math.min(156, room * 0.38), Math.min(H * 0.44, 420, room - 274));
      sr = { x: 6, y: top, w: W - 12, h: rh };
      pr = { x: 12, y: top + rh + 10, w: W - 24, h: H - (top + rh + 10) - 78 };
    } else {
      const top = short ? 64 : 70;
      const sw = Math.min(W * 0.54, 720);
      // Leave a strip under the storefront for Back and the styling activity.
      sr = { x: 10, y: top, w: sw, h: H - top - 78 };
      pr = { x: sw + 22, y: top + 2, w: W - sw - 34, h: H - top - 12 };
    }
    // storefront fitted into its region
    const sh = Math.min(sr.h, sr.w * 0.86);
    const sw = Math.min(sr.w, sh / 0.86);
    this.sf = drawStorefront(sw, sh);
    const sf = this.sf;
    this.sfW = sw; this.sfH = sh;
    sf.c.position.set(sr.x + (sr.w - sw) / 2, sr.y + (sr.h - sh) / 2);
    r.addChild(sf.c);
    sf.manqs.forEach((m) => {
      m.eventMode = 'static';
      m.cursor = 'pointer';
      m.on('pointertap', () => this.tapMannequin(m));
    });
    // customers walk in front of the storefront
    this.walkLayer = new PIXI.Container();
    sf.c.addChild(this.walkLayer);
    this.customers = [];
    this.spawnIn = 600;
    this.custH = sh * 0.36;

    // companion pet by the door
    const pk = equippedPet();
    if (pk) {
      const ps = Math.max(44, sh * 0.16);
      const pet = drawMyPet(pk, { size: ps });
      if (pet) {
        pet.position.set(sw * 0.7, sf.floorY + sh * 0.05);
        pet.eventMode = 'static';
        pet.cursor = 'pointer';
        pet.hitArea = new PIXI.Rectangle(-ps * 0.5, -ps, ps, ps * 1.05);
        pet.on('pointertap', () => {
          pet.hop();
          Sfx.petHappy();
          const gp = G.pt(pet.getGlobalPosition());
          floatHearts(gp.x, gp.y - ps * 0.8, 3);
          patPet(pk);
        });
        sf.c.addChild(pet);
        this.pet = pet;
      }
    }

    this.panelRect = pr;
    this.panel = new PIXI.Container();
    // Keep upgrade labels and prices clear of each other and the bottom
    // buttons on short portrait phones and 320px-high landscape screens.
    const k = Math.min(1, pr.h / 274, pr.w / 262);
    if (k < 1) {
      this.panel.scale.set(k);
      this.panel.position.set(pr.x * (1 - k), pr.y * (1 - k));
      pr.w /= k;
      pr.h /= k;
    }
    r.addChild(this.panel);
    this.renderPanel();

    const back = iconButton('back', 52, PALETTE.purple, async () => {
      const { MenuScene } = await import('./menu.js');
      G.go(MenuScene);
    });
    back.position.set(38, H - 44);
    r.addChild(back);
    emit('boutique:built', { scene: this, width: portrait ? W : sr.w + 10 });

    this.hud = makeHUD(W);
    r.addChild(this.hud);

    if (welcome) {
      delay(500, () => {
        if (!this.root || this.root.destroyed) return;
        Sfx.fanfare();
        floatText(sr.x + sr.w / 2, sr.y + sr.h * 0.72, 'Your very own boutique!', {
          size: Math.min(24, sr.w / 15), fill: 0xffe08a, dur: 1700,
        });
      });
    }
  }

  // ------------------------------------------------------------ panel
  renderPanel() {
    const box = this.panel;
    box.removeChildren().forEach((c) => c.destroy({ children: true }));
    const R = this.panelRect;
    const pw = R.w, cx = R.x + pw / 2;
    const compact = R.h < 330;
    let y = R.y;
    const rp = rateParts();
    const ups = upgrades();

    // ---- till card ----
    const th = compact ? 98 : 118;
    const card = new PIXI.Graphics();
    card.beginFill(darken(ROSE, 0.3), 0.3); card.drawRoundedRect(R.x + 3, y + 5, pw, th, 22); card.endFill();
    card.beginFill(0xffffff, 0.95); card.drawRoundedRect(R.x, y, pw, th, 22); card.endFill();
    card.lineStyle({ width: 3, color: 0xffc0de }); card.drawRoundedRect(R.x, y, pw, th, 22); card.lineStyle(0);
    box.addChild(card);
    const ci = makeIcon('coin', compact ? 30 : 36);
    ci.position.set(R.x + 30, y + (compact ? 26 : 30));
    box.addChild(ci);
    this.tillText = new PIXI.Text('0', textStyle(compact ? 28 : 34, 0xf5a91a, 0xffffff, 0));
    this.tillText.anchor.set(0, 0.5);
    this.tillText.position.set(R.x + 52, y + (compact ? 26 : 30));
    box.addChild(this.tillText);
    this.capText = new PIXI.Text('', { ...textStyle(14, 0xa0688e, 0xffffff, 0), fontWeight: '800' });
    this.capText.anchor.set(0, 0.5);
    box.addChild(this.capText);
    const rateT = new PIXI.Text(`+${fmt(rp.total)} coins/hour`, textStyle(compact ? 16 : 18, 0x2f9e57, 0xffffff, 0));
    rateT.anchor.set(1, 0.5);
    rateT.position.set(R.x + pw - 16, y + (compact ? 72 : 82));
    box.addChild(rateT);
    this.rateT = rateT;
    const bw = pw - 32;
    const bg = new PIXI.Graphics();
    bg.beginFill(0xf0d6e6); bg.drawRoundedRect(R.x + 16, y + (compact ? 48 : 56), bw, 14, 7); bg.endFill();
    box.addChild(bg);
    this.tillBar = new PIXI.Graphics();
    this.tillBar.beginFill(0xffc93c); this.tillBar.drawRoundedRect(0, 0, bw, 14, 7); this.tillBar.endFill();
    this.tillBar.beginFill(0xffffff, 0.4); this.tillBar.drawRoundedRect(4, 2, bw - 8, 4, 2); this.tillBar.endFill();
    this.tillBar.position.set(R.x + 16, y + (compact ? 48 : 56));
    box.addChild(this.tillBar);
    this.fullText = new PIXI.Text('', { ...textStyle(12, 0xa0688e, 0xffffff, 0), fontWeight: '800' });
    this.fullText.anchor.set(0, 0.5);
    this.fullText.position.set(R.x + 16, y + (compact ? 72 : 82));
    box.addChild(this.fullText);
    const parts = [`styles +${rp.styles}`, `outfit +${rp.outfit}`, `mannequins +${rp.manq}`];
    if (rp.windowMul > 1) parts.push(`window ×${rp.windowMul.toFixed(1)}`);
    if (rp.pet > 0) parts.push('happy pet +10%');
    const brk = new PIXI.Text(`base +${rp.base} · ` + parts.join(' · '), { ...textStyle(10.5, 0xb896b0, 0xffffff, 0), fontWeight: '700' });
    brk.anchor.set(0.5, 0.5);
    brk.position.set(cx, y + (compact ? 88 : 102));
    fit(brk, pw - 20);
    box.addChild(brk);
    y += th + (compact ? 8 : 12);

    // ---- collect ----
    const chh = compact ? 48 : 56;
    this.collectBtn = null;
    const mkCollect = () => {
      if (this.collectBtn && !this.collectBtn.destroyed) this.collectBtn.destroy({ children: true });
      const p = pending();
      const b = makeButton(p >= 1 ? `Collect ${fmt(p)}` : 'Till is empty', {
        w: Math.min(300, pw - 20), h: chh, color: PALETTE.gold, icon: 'coin', fontSize: compact ? 19 : 22, enabled: p >= 1,
        onTap: () => this.doCollect(b),
      });
      b.position.set(cx, this.collectY);
      box.addChild(b);
      this.collectBtn = b;
      this.collectFor = p >= 1;
      if (p >= 1) tween(b.scale, { x: 1.05, y: 1.05 }, 650, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
    };
    this.collectY = y + chh / 2;
    this.mkCollect = mkCollect;
    mkCollect();
    y += chh + (compact ? 10 : 16);

    // ---- upgrades ----
    const defs = [
      {
        kind: 'window', icon: 'sparkle', color: 0x5ba8ec, title: 'Shop Window',
        lv: ups.window.max === ups.window.lv ? 'MAX' : `Lv ${ups.window.lv} → ${ups.window.lv + 1}`,
        eff: '+20% earnings', cost: ups.window.cost,
      },
      {
        kind: 'storage', icon: 'gift', color: PALETTE.purple, title: 'Storage',
        lv: ups.storage.cost == null ? `${ups.storage.hours}h MAX` : `${ups.storage.hours}h → ${ups.storage.hours + 1}h`,
        eff: 'till holds longer', cost: ups.storage.cost,
      },
      {
        kind: 'manq', icon: 'dress', color: PALETTE.pink, title: 'Mannequin',
        lv: ups.manq.cost == null ? `${ups.manq.lv}/${MAX_MANQ} MAX` : `${ups.manq.lv}/${MAX_MANQ} → ${ups.manq.lv + 1}`,
        eff: 'shows a saved look', cost: ups.manq.cost,
      },
    ];
    const gap = 8;
    const uw = (pw - gap * 2) / 3;
    const uh = Math.max(96, Math.min(R.y + R.h - y, compact ? 112 : 140));
    defs.forEach((d, i) => {
      const c = this.upgradeCard(d, uw, uh, compact);
      c.position.set(R.x + uw / 2 + i * (uw + gap), y + uh / 2);
      box.addChild(c);
    });
    y += uh + 14;
    if (R.y + R.h - y >= 64) this.renderTips(box, R, y, Math.min(110, R.y + R.h - y));
    this.refreshTill();
  }

  /** Spare room under the upgrades: tips left today + mannequin / lifetime info. */
  renderTips(box, R, y, h) {
    const pw = R.w, cx = R.x + pw / 2;
    const g = new PIXI.Graphics();
    g.beginFill(0xffffff, 0.6); g.drawRoundedRect(R.x, y, pw, h, 18); g.endFill();
    g.lineStyle({ width: 2, color: 0xffc0de, alpha: 0.9 }); g.drawRoundedRect(R.x, y, pw, h, 18); g.lineStyle(0);
    box.addChild(g);
    const left = tipsLeft();
    const line1 = new PIXI.Text(left > 0
      ? `Tap shoppers with a coin bubble for a tip · ${left}/${TIPS_PER_DAY} left today`
      : 'No more tips today: shoppers tip again tomorrow!', { ...textStyle(12.5, PALETTE.text, 0xffffff, 0), fontWeight: '800' });
    line1.anchor.set(0.5);
    const ic = makeIcon('coin', 18);
    box.addChild(line1, ic);
    fit(line1, pw - 56);
    const st = boutique();
    let emptyManq = -1;
    for (let i = 0; i < st.manq; i++) if (!mannequinLook(i)) { emptyManq = i; break; }
    const twoRows = h >= 84;
    const y1 = twoRows ? y + 22 : y + h / 2;
    line1.position.set(cx + 12, y1);
    ic.position.set(line1.x - line1.width / 2 - 14, y1);
    if (!twoRows) return;
    const y2 = y + h - 32;
    if (emptyManq >= 0) {
      const b = makeButton('Dress my mannequins', {
        w: Math.min(250, pw - 30), h: 40, color: PALETTE.purple, icon: 'dress', fontSize: 16,
        onTap: async () => {
          const { WardrobeScene } = await import('./wardrobe.js');
          G.go(WardrobeScene, { cat: 'look' });
        },
      });
      b.position.set(cx, y2);
      box.addChild(b);
    } else {
      const t2 = new PIXI.Text(`Lifetime boutique earnings: ${fmt(st.collected || 0)} coins`, { ...textStyle(12.5, 0xa0688e, 0xffffff, 0), fontWeight: '800' });
      t2.anchor.set(0.5); t2.position.set(cx, y2);
      fit(t2, pw - 20);
      box.addChild(t2);
    }
  }

  upgradeCard(d, w, h, compact) {
    const c = new PIXI.Container();
    const g = new PIXI.Graphics();
    g.beginFill(darken(d.color, 0.4), 0.3); g.drawRoundedRect(-w / 2 + 2, -h / 2 + 5, w, h, 18); g.endFill();
    g.beginFill(0xffffff, 0.95); g.drawRoundedRect(-w / 2, -h / 2, w, h, 18); g.endFill();
    g.beginFill(d.color, 0.12); g.drawRoundedRect(-w / 2, -h / 2, w, h, 18); g.endFill();
    g.lineStyle({ width: 2.5, color: d.color, alpha: 0.8 }); g.drawRoundedRect(-w / 2, -h / 2, w, h, 18); g.lineStyle(0);
    c.addChild(g);
    const badge = new PIXI.Graphics();
    badge.beginFill(d.color); badge.drawCircle(0, 0, compact ? 13 : 16); badge.endFill();
    badge.position.set(0, -h / 2 + (compact ? 18 : 22));
    c.addChild(badge);
    const ic = makeIcon(d.icon, compact ? 16 : 20, 0xffffff);
    ic.position.copyFrom(badge.position);
    c.addChild(ic);
    const t = new PIXI.Text(d.title, textStyle(compact ? 13 : 14, darken(d.color, 0.35), 0xffffff, 0));
    t.anchor.set(0.5, 0.5); t.position.set(0, -h / 2 + (compact ? 40 : 50));
    fit(t, w - 10);
    c.addChild(t);
    const l = new PIXI.Text(d.lv, { ...textStyle(compact ? 11 : 12, PALETTE.text, 0xffffff, 0), fontWeight: '800' });
    l.anchor.set(0.5, 0.5); l.position.set(0, -h / 2 + (compact ? 56 : 68));
    fit(l, w - 10);
    c.addChild(l);
    if (!compact) {
      const e = new PIXI.Text(d.eff, { ...textStyle(10, 0xa0688e, 0xffffff, 0), fontWeight: '700' });
      e.anchor.set(0.5, 0.5); e.position.set(0, -h / 2 + 84);
      fit(e, w - 10);
      c.addChild(e);
    }
    const bh = compact ? 30 : 34;
    if (d.cost != null) {
      const afford = save.coins >= d.cost;
      const b = makeButton(fmt(d.cost), {
        w: w - 14, h: bh, color: afford ? PALETTE.mint : 0xb9a8b8, icon: 'coin', fontSize: compact ? 14 : 16,
        onTap: () => this.buy(d, c),
      });
      b.position.set(0, h / 2 - bh / 2 - 7);
      c.addChild(b);
    } else {
      const m = new PIXI.Text('★ MAX ★', textStyle(14, PALETTE.gold, 0xffffff, 0));
      m.anchor.set(0.5); m.position.set(0, h / 2 - bh / 2 - 7);
      c.addChild(m);
    }
    return c;
  }

  buy(d, card) {
    const res = buyUpgrade(d.kind);
    const p = G.pt(card.getGlobalPosition());
    if (res !== true) {
      Sfx.bad();
      shake(card, 5, 260);
      floatText(p.x, p.y - 50, res.error === 'coins' ? `Need ${fmt(res.need)} more coins` : 'Maxed out!', { size: 17, fill: 0xffffff, dur: 1400 });
      return;
    }
    Sfx.buy();
    sparkleBurst(p.x, p.y, { n: 22, power: 1.2 });
    this.hud.refresh();
    const msg = d.kind === 'window' ? 'Shinier window!' : d.kind === 'storage' ? `Holds ${capHours()}h now!` : 'New mannequin!';
    floatText(p.x, p.y - 60, msg, { size: 22, fill: 0xffe08a, dur: 1600 });
    if (d.kind === 'manq') {
      // redraw the storefront with the new mannequin
      delay(200, () => { if (this.root && !this.root.destroyed) G.go(BoutiqueScene, this.params); });
      return;
    }
    if (d.kind === 'window') {
      for (const m of this.sf.manqs) sparkleBurst(G.pt(m.getGlobalPosition()).x, G.pt(m.getGlobalPosition()).y - this.sfH * 0.2, { n: 6, power: 0.6 });
    }
    this.renderPanel();
  }

  doCollect(btn) {
    const n = collect();
    if (!n) return;
    Sfx.register();
    this.ring();
    const p = G.pt(btn.getGlobalPosition());
    coinRain(Math.min(34, 12 + Math.round(n / 15)));
    const spot = this.hud.coinTarget();
    coinFly(p.x, p.y, spot.x, spot.y, Math.min(14, 4 + Math.ceil(n / 25)), () => this.hud && !this.hud.destroyed && this.hud.bumpCoin());
    floatText(p.x, p.y - 44, `+${fmt(n)} coins!`, { size: 30, fill: 0xffe08a });
    if (n >= 300) { confetti(this.W, 50); happytime(); }
    this.renderPanel();
  }

  refreshTill() {
    if (!this.tillText || this.tillText.destroyed) return;
    const p = pending();
    const cap = capCoins();
    this.tillText.text = fmt(p);
    this.capText.text = `/ ${fmt(cap)}`;
    this.capText.position.set(this.tillText.x + this.tillText.width + 6, this.tillText.y + 4);
    this.tillBar.scale.x = Math.max(0.05, Math.min(1, cap ? p / cap : 0));
    const fi = fullIn();
    this.fullText.text = fi <= 0 ? 'FULL! Collect to keep earning' : `Full in ${shortTime(fi)} · holds ${capHours()}h`;
    this.fullText.style.fill = fi <= 0 ? 0xe0596d : 0xa0688e;
    this.fullText.scale.set(1);
    fit(this.fullText, this.panelRect.w - 44 - this.rateT.width);
    if ((p >= 1) !== this.collectFor || (p >= 1 && this.collectBtn && this.collectBtn.label && this.collectBtn.label.text !== `Collect ${fmt(p)}`)) this.mkCollect();
  }

  ring() {
    const reg = this.sf.register;
    if (!reg || reg.destroyed) return;
    killTweensOf(reg.drawer);
    reg.drawer.y = 0;
    tween(reg.drawer, { y: reg.drawer.height * 0.9 }, 120, {
      ease: Ease.backOut,
      onDone: () => tween(reg.drawer, { y: 0 }, 260, { delay: 380 }),
    });
    killTweensOf(reg.scale);
    reg.scale.set(1.25);
    tween(reg.scale, { x: 1, y: 1 }, 400, { ease: Ease.elasticOut });
    const gp = G.pt(reg.getGlobalPosition());
    sparkleBurst(gp.x, gp.y - 20, { n: 8, power: 0.6 });
  }

  tapMannequin(m) {
    const gp = G.pt(m.getGlobalPosition());
    const y = gp.y - this.sfH * 0.3;
    Sfx.tap();
    if (!m.meta.unlocked) {
      floatText(gp.x, y, 'Unlock with a Mannequin upgrade', { size: 15, fill: 0xffffff, dur: 1500 });
    } else if (m.meta.look) {
      sparkleBurst(gp.x, y, { n: 10 });
      floatText(gp.x, y, `Saved look ${m.meta.i + 1}: +${mannequinBonus(m.meta.i)}/h`, { size: 16, fill: 0xffe08a, dur: 1500 });
      if (m.char) { killTweensOf(m.char.scale); const s = m.char.scale.x; tween(m.char.scale, { x: s * 1.08, y: s * 1.08 }, 140, { yoyo: true }); }
    } else {
      floatText(gp.x, y, `Save look ${m.meta.i + 1} in My Look to show it here!`, { size: 15, fill: 0xffffff, dur: 2000 });
    }
  }

  // ------------------------------------------------------------ shoppers
  spawnCustomer() {
    const sf = this.sf;
    const fromLeft = Math.random() < 0.5;
    const eq = randomOutfit(Math.min(10, level() + 1));
    const ch = createCharacter(eq, randi(0, SKINS.length - 1), { look: randomLook() });
    const s = this.custH / 560;
    ch.scale.set(s);
    const x0 = fromLeft ? -this.custH * 0.4 : this.sfW + this.custH * 0.4;
    ch.position.set(x0, sf.floorY + this.sfH * 0.07);
    this.walkLayer.addChild(ch);
    const tip = tipsLeft() > 0 && Math.random() < 0.45;
    const cu = { ch, s, phase: 'in', x0, dir: fromLeft ? 1 : -1, t: 0, tip, wait: rand(2200, 4200), speed: rand(0.07, 0.1) * this.sfW / 400 };
    if (tip) this.addTipBubble(cu);
    ch.eventMode = 'static';
    ch.cursor = 'pointer';
    ch.on('pointertap', () => this.tapCustomer(cu));
    this.customers.push(cu);
  }

  addTipBubble(cu) {
    const b = new PIXI.Container();
    const g = new PIXI.Graphics();
    g.beginFill(0xffffff); g.drawCircle(0, 0, 46); g.endFill();
    g.lineStyle({ width: 6, color: 0xffd35c }); g.drawCircle(0, 0, 46); g.lineStyle(0);
    g.beginFill(0xffffff); g.drawPolygon([-12, 40, 12, 40, 0, 62]); g.endFill();
    b.addChild(g);
    const ci = makeIcon('coin', 56);
    b.addChild(ci);
    b.position.set(0, -620);
    cu.ch.addChild(b);
    cu.bubble = b;
    tween(b, { y: -650 }, 500, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
  }

  tapCustomer(cu) {
    if (cu.ch.destroyed) return;
    const gp = G.pt(cu.ch.getGlobalPosition());
    const top = gp.y - this.custH * 0.9;
    if (cu.tip && cu.bubble) {
      cu.tip = false;
      cu.bubble.destroy({ children: true });
      cu.bubble = null;
      const n = takeTip();
      if (n > 0) {
        Sfx.coin();
        sparkleBurst(gp.x, top, { n: 12 });
        floatText(gp.x, top - 10, `Tip +${n}!`, { size: 22, fill: 0xffe08a });
        const spot = this.hud.coinTarget();
        coinFly(gp.x, top, spot.x, spot.y, n, () => this.hud && !this.hud.destroyed && this.hud.bumpCoin());
        this.renderPanel(); // tips left today
        return;
      }
    }
    floatHearts(gp.x, top, 2);
    Sfx.tap();
  }

  updateCustomers(ms) {
    const sf = this.sf;
    this.spawnIn -= ms;
    if (this.spawnIn <= 0 && this.customers.length < 3) {
      this.spawnCustomer();
      this.spawnIn = rand(3500, 7000);
    }
    const floor = sf.floorY + this.sfH * 0.07;
    for (let i = this.customers.length - 1; i >= 0; i--) {
      const cu = this.customers[i];
      const ch = cu.ch;
      if (ch.destroyed) { this.customers.splice(i, 1); continue; }
      cu.t += ms;
      ch.charUpdate(ms);
      if (cu.phase === 'in') {
        const tx = sf.doorX;
        ch.x += cu.dir * cu.speed * ms;
        ch.y = floor - Math.abs(Math.sin(cu.t / 140)) * 4;
        ch.rotation = Math.sin(cu.t / 140) * 0.03;
        if ((cu.dir > 0 && ch.x >= tx) || (cu.dir < 0 && ch.x <= tx)) {
          ch.x = tx;
          ch.rotation = 0;
          cu.phase = 'enter';
          cu.t = 0;
          this.openDoor();
          Sfx.ding(); // the shop door bell
        }
      } else if (cu.phase === 'enter') {
        const u = Math.min(1, cu.t / 450);
        ch.y = floor - (floor - sf.doorY) * u - u * 6;
        ch.scale.set(cu.s * (1 - 0.15 * u));
        ch.alpha = 1 - u;
        if (u >= 1) { cu.phase = 'inside'; cu.t = 0; ch.visible = false; if (cu.bubble) cu.bubble.visible = false; }
      } else if (cu.phase === 'inside') {
        if (cu.t >= cu.wait) {
          // a sale!
          Sfx.register();
          this.ring();
          const gp = G.pt(sf.register.getGlobalPosition());
          floatText(gp.x, gp.y - 30, choice(['Sold!', 'Sold! ♥', 'Love it!', 'So cute!']), { size: 18, fill: 0xffe08a, dur: 1100 });
          floatHearts(gp.x, gp.y - 20, 2);
          const bag = bagArt();
          bag.position.set(cu.dir > 0 ? 118 : -118, -170);
          ch.addChild(bag);
          ch.visible = true;
          if (cu.bubble) cu.bubble.visible = true;
          cu.phase = 'exit';
          cu.t = 0;
          this.openDoor();
        }
      } else if (cu.phase === 'exit') {
        const u = Math.min(1, cu.t / 400);
        ch.alpha = u;
        ch.scale.set(cu.s * (0.85 + 0.15 * u));
        ch.y = sf.doorY + (floor - sf.doorY) * u;
        if (u >= 1) { cu.phase = 'away'; cu.t = 0; }
      } else if (cu.phase === 'away') {
        ch.x += cu.dir * cu.speed * ms;
        ch.y = floor - Math.abs(Math.sin(cu.t / 140)) * 4;
        ch.rotation = Math.sin(cu.t / 140) * 0.03;
        if (ch.x < -this.custH || ch.x > this.sfW + this.custH) { ch.destroy({ children: true }); this.customers.splice(i, 1); }
      }
    }
  }

  openDoor() {
    const d = this.sf.door;
    if (!d || d.destroyed) return;
    killTweensOf(d.scale);
    d.scale.x = 1;
    tween(d.scale, { x: 0.25 }, 160, { ease: Ease.quadOut, onDone: () => { if (!d.destroyed) tween(d.scale, { x: 1 }, 320, { delay: 350, ease: Ease.backOut }); } });
  }

  update(ms) {
    this.t += ms;
    if (!this.sf || this.sf.c.destroyed) return;
    const k = Math.floor(this.t / 140);
    this.sf.bulbs.forEach((b, i) => { if (!b.destroyed) b.alpha = (i + k) % 3 === 0 ? 1 : 0.35; });
    for (const m of this.sf.manqs) if (m.char && !m.char.destroyed) m.char.charUpdate(ms);
    this.updateCustomers(ms);
    this.tillT = (this.tillT || 0) + ms;
    if (this.tillT > 1000) { this.tillT = 0; this.refreshTill(); }
  }
}

// ------------------------------------------------------------------ popup

/**
 * "Your boutique earned 312 coins while you were away!" (or the first-time
 * intro). Collect, optional rewarded ×2 (CrazyGames only). cb(goToBoutique).
 */
export function openCollectPopup(scene, { intro = false } = {}, cb) {
  const W = G.W, H = G.H;
  const st = boutique();
  settle();
  const amount = pending();
  const away = st.lastCollect ? Date.now() - st.lastCollect : 0;
  const full = fullIn() <= 0;
  const ov = new PIXI.Container();
  const dim = new PIXI.Graphics();
  dim.beginFill(0x50104a, 0.6); dim.drawRect(0, 0, W, H); dim.endFill();
  dim.eventMode = 'static';
  ov.addChild(dim);
  const pw = Math.min(380, W - 20), ph = 470;
  const box = new PIXI.Container();
  box.position.set(W / 2, H / 2);
  ov.addChild(box);
  box.addChild(makePanel(pw, ph, { border: PALETTE.gold }));
  const top = -ph / 2;
  const k = Math.min(1, (H - 12) / ph);
  box.scale.set(k * 0.75);
  tween(box.scale, { x: k, y: k }, 380, { ease: Ease.backOut });
  ov.alpha = 0;
  tween(ov, { alpha: 1 }, 200);

  // storefront art
  const aw = pw - 70, ah = aw * 0.62;
  const art = drawStorefront(aw, ah);
  art.c.position.set(-aw / 2, top + 14);
  const mask = new PIXI.Graphics();
  mask.beginFill(0xffffff); mask.drawRoundedRect(-aw / 2 - 6, top + 10, aw + 12, ah * 0.96, 18); mask.endFill();
  box.addChild(mask);
  art.c.mask = mask;
  box.addChild(art.c);
  let bt = 0;
  const bulbTick = () => {
    if (art.c.destroyed) { G.app.ticker.remove(bulbTick); return; }
    bt += G.app.ticker.deltaMS;
    const kk = Math.floor(bt / 140);
    art.bulbs.forEach((b, i) => { b.alpha = (i + kk) % 3 === 0 ? 1 : 0.35; });
    for (const m of art.manqs) if (m.char && !m.char.destroyed) m.char.charUpdate(G.app.ticker.deltaMS);
  };
  G.app.ticker.add(bulbTick);

  let y = top + ah + 34;
  const title = new PIXI.Text(intro ? 'Your very own Boutique!' : 'Welcome back!', textStyle(26, PALETTE.pink, 0xffffff, 0));
  title.anchor.set(0.5); title.position.set(0, y);
  fit(title, pw - 30);
  box.addChild(title);
  y += 30;
  const sub = new PIXI.Text(intro ? 'Shoppers buy from it even while you are away!' : 'Your boutique earned', { ...textStyle(15, PALETTE.text, 0xffffff, 0), fontWeight: '800' });
  sub.anchor.set(0.5); sub.position.set(0, y);
  fit(sub, pw - 30);
  box.addChild(sub);
  y += 40;
  const row = new PIXI.Container();
  const ci = makeIcon('coin', 40);
  row.addChild(ci);
  const num = new PIXI.Text('0', textStyle(40, 0xf5a91a, 0xffffff, 0));
  num.anchor.set(0, 0.5); num.x = 28;
  row.addChild(num);
  const unit = new PIXI.Text('coins', textStyle(20, 0xc78a00, 0xffffff, 0));
  unit.anchor.set(0, 0.5);
  row.addChild(unit);
  row.position.set(0, y);
  box.addChild(row);
  const layoutRow = () => {
    unit.x = num.x + num.width + 8;
    const wdt = unit.x + unit.width + 20;
    row.pivot.x = wdt / 2 - 20;
  };
  layoutRow();
  const counter = { v: 0 };
  tween(counter, { v: amount }, 900, {
    delay: 250, ease: Ease.quadOut,
    onUpdate: () => { if (!num.destroyed) { num.text = fmt(Math.round(counter.v)); layoutRow(); if (Math.random() < 0.3) Sfx.tick(); } },
  });
  y += 36;
  let info;
  if (intro) info = `Earns +${fmt(rateParts().total)} coins/hour · holds ${capHours()}h · upgrade it!`;
  else if (away > 60000) info = `while you were away · ${shortTime(away)}${full ? ' · till was full!' : ''}`;
  else info = full ? 'The till was full!' : '';
  if (info) {
    const it = new PIXI.Text(info, { ...textStyle(12, full && !intro ? 0xe0596d : 0xa0688e, 0xffffff, 0), fontWeight: '800' });
    it.anchor.set(0.5); it.position.set(0, y);
    fit(it, pw - 30);
    box.addChild(it);
  }

  let done = false;
  const finish = (go) => {
    if (done) return;
    done = true;
    tween(ov, { alpha: 0 }, 200, { delay: go ? 0 : 650, onDone: () => { if (!ov.destroyed) ov.destroy({ children: true }); if (cb) cb(go); } });
  };
  let collected = false;
  const grab = (mult, from) => {
    if (collected) return;
    collected = true;
    const n = collect(mult);
    Sfx.register();
    if (n > 0) {
      coinRain(Math.min(40, 14 + Math.round(n / 12)));
      const p = from && !from.destroyed ? G.pt(from.getGlobalPosition()) : { x: W / 2, y: H / 2 };
      const spot = scene.hud && !scene.hud.destroyed ? scene.hud.coinTarget() : { x: W - 130, y: 34 };
      coinFly(p.x, p.y, spot.x, spot.y, Math.min(14, 5 + Math.ceil(n / 25)), () => scene.hud && !scene.hud.destroyed && scene.hud.bumpCoin());
      floatText(p.x, p.y - 50, `+${fmt(n)} coins!`, { size: 32, fill: 0xffe08a, dur: 1300 });
      if (mult > 1 || n >= 300) { confetti(W, 70); happytime(); }
      if (mult > 1) Sfx.fanfare();
    }
  };

  const btnY = top + ph - 82;
  const adBtn = intro ? null : rewardedButton({
    label: '×2', w: 116, h: 52, fontSize: 24, evenIfGone: true,
    onReward: () => { grab(2, adBtn); finish(false); },
  });
  const cw = adBtn ? pw - 60 - 116 - 12 : Math.min(260, pw - 60);
  const collectB = makeButton('Collect!', {
    w: cw, h: 56, color: PALETTE.gold, icon: 'coin', fontSize: 22,
    onTap: () => { grab(1, collectB); finish(false); },
  });
  if (adBtn) {
    collectB.position.set(-pw / 2 + 30 + cw / 2, btnY);
    adBtn.position.set(pw / 2 - 30 - 58, btnY);
    box.addChild(collectB, adBtn);
  } else {
    collectB.position.set(0, btnY);
    box.addChild(collectB);
  }
  tween(collectB.scale, { x: 1.05, y: 1.05 }, 600, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
  const visit = new PIXI.Text('Visit my boutique ›', textStyle(15, ROSE, 0xffffff, 0));
  visit.anchor.set(0.5); visit.position.set(0, top + ph - 28);
  visit.eventMode = 'static';
  visit.cursor = 'pointer';
  visit.on('pointertap', () => { Sfx.tap(); grab(1, collectB); finish(true); });
  box.addChild(visit);
  scene.root.addChild(ov);
  return ov;
}
