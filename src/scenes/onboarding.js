// First-session flow (see src/onboarding.js for the state machine):
//   intro  - "Hi! I'm you!": pick a skin tone and a hairstyle (2 taps)
//   gift   - open a present, mix a free dress and hair accessory
//   runway - your runway debut: tap the sparkles to fill the WOW meter, the
//            judges love it, you win, big coin payout (and the first level-up)
// then straight to the wardrobe, where a finger guides the first purchase.

import { G } from '../game.js';
import { previewLook } from '../lookpreview.js';
import { itemThumb } from '../thumbs.js';
import { sweepHit } from '../sweep.js';
import { save, persist, earnCoins, ownItem, isOwned, level } from '../save.js';
import { SKINS, byId } from '../items.js';
import { onboard, setStep, finishOnboarding, makeGuide } from '../onboarding.js';
import { on } from '../events.js';
import { makeButton, makeHUD, makeBackground, makePanel, makeIcon, textStyle, staticBackdrop, PALETTE } from '../ui.js';
import { createCharacter } from '../character.js';
import { sparkleBurst, confetti, floatHearts, floatText, coinFly, prizeGlow } from '../effects.js';
import { tween, Ease, delay, killTweensOf } from '../tween.js';
import { Sfx } from '../sound.js';
import { gameplayStart, gameplayStop, happytime } from '../portal.js';
import { rand, choice, darken, lighten, fmt, mixColor, starPoints, clamp } from '../util.js';

// Hairstyle presets for the quick picker: a starter style + a free dye.
const HAIRS = [
  { id: 'hair_waves_choc', dye: 0 },
  { id: 'hair_waves_choc', dye: 3 },
  { id: 'hair_bob_black', dye: 0 },
  { id: 'hair_bob_black', dye: 4 },
  { id: 'hair_twin_honey', dye: 0 },
  { id: 'hair_twin_honey', dye: 6 },
];
const GIFTS = ['dress_tutu_mint', 'dress_candy', 'dress_sail'];
const EXTRAS = ['hat_flower', 'hat_bow_pink', 'hat_beret'];
const RIVALS = ['Bella', 'Coco', 'Ruby'];
const JUDGES = [
  { name: 'Miss Prim', color: 0xff5f9e },
  { name: 'Coco L.', color: 0xa66ae0 },
  { name: 'Mr. Chic', color: 0x5ba8ec },
];
export const DEBUT_COINS = 250;
const RUNWAY_MAX_MS = 13000;

async function goMenu() {
  const { MenuScene } = await import('./menu.js');
  G.go(MenuScene);
}

export class OnboardingScene {
  constructor(params) {
    this.params = params;
    this.ambient = true;
    this.t = 0;
    this.alive = true;
    this.idle = 0;
    if (!params.pick) {
      const cur = HAIRS.findIndex((h) => h.id === save.eq.hair && h.dye === (save.look.hairDye || 0));
      params.pick = { skin: save.skin || 0, hair: Math.max(0, cur), skinTapped: false, hairTapped: false };
    }
  }

  dispose() {
    this.alive = false;
    cancelAnimationFrame(this.portraitFrame);
    if (this.offRestore) this.offRestore();
    if (this.running) { this.running = false; gameplayStop(); }
  }

  build(W, H) {
    this.W = W; this.H = H;
    this.portrait = H > W * 0.95;
    if (!onboard().step) setStep('intro');
    const step = onboard().step;
    // a cloud save with progress turned up: this player isn't new after all
    this.offRestore = on('save:restored', () => { if (onboard().done && this.alive) goMenu(); });
    if (step === 'runway' && onboard().paid) {
      // the debut was already paid (page reloaded on the results): carry on
      setStep('shop');
      this.buildStudio();
      delay(50, goMenu);
      return;
    }
    if (step === 'runway') { this.resizeMode = 'scale'; this.buildRunway(); }
    else {
      // A phone rotation rebuilds the studio with the same scene params.
      this.tryDress = this.params.tryDress;
      this.buildStudio();
      if (step === 'gift') { if (this.params.giftOpened) this.showDressPick(); else this.showGift(); } else this.showIntro();
    }
    this.buildTopBar(step);
  }

  // ------------------------------ shared bits ------------------------------

  buildTopBar(step) {
    const { W } = this;
    const bar = new PIXI.Container();
    if (step !== 'runway') {
      const steps = ['intro', 'gift', 'runway'];
      const cur = steps.indexOf(step);
      steps.forEach((s, i) => {
        const g = new PIXI.Graphics();
        const on = i <= cur;
        g.beginFill(on ? PALETTE.pink : 0xffffff, on ? 1 : 0.7);
        g.drawRoundedRect(-(i === cur ? 22 : 8), -8, i === cur ? 44 : 16, 16, 8);
        g.endFill();
        g.lineStyle({ width: 2, color: 0xffffff });
        g.drawRoundedRect(-(i === cur ? 22 : 8), -8, i === cur ? 44 : 16, 16, 8);
        g.lineStyle(0);
        g.position.set(W / 2 + (i - 1) * 46, 26);
        bar.addChild(g);
      });
    }
    const skip = makeButton('Skip', {
      w: 84, h: 36, color: 0xb9a0c0, fontSize: 16,
      onTap: () => this.skip(),
    });
    skip.position.set(W - 54, 28);
    bar.addChild(skip);
    this.skipBtn = skip;
    this.root.addChild(bar);
    this.topBar = bar;
  }

  skip() {
    if (!this.alive || this.leaving) return;
    this.leaving = true;
    this.commitLook();
    finishOnboarding(true);
    goMenu();
  }

  /** Lay out the character spot and the panel area for the studio steps. */
  studioLayout() {
    const { W, H, portrait } = this;
    if (portrait) {
      const feetY = H * 0.5;
      const h = Math.min(420, (feetY - 130) / 0.84);
      return {
        char: { x: W / 2, feetY, h },
        panel: { x: W / 2, y: (feetY + 16 + H - 10) / 2, w: W - 16, h: H - 10 - feetY - 16 },
      };
    }
    const feetY = H - 22;
    const h = Math.min(520, (feetY - 130) / 0.84);
    const px0 = W * 0.47;
    return {
      char: { x: W * 0.25, feetY, h },
      panel: { x: (px0 + W - 10) / 2, y: (56 + H - 10) / 2, w: W - 10 - px0, h: H - 66 },
    };
  }

  buildStudio() {
    const { W, H } = this;
    const r = this.root;
    r.addChild(makeBackground(W, H, 0xffe3f1, 0xffb8dc, 0xffffff));
    const L = this.studioLayout();
    this.L = L;
    // spotlight + pedestal
    const c = L.char;
    const spot = new PIXI.Graphics();
    spot.beginFill(0xfff6d8, 0.22);
    spot.drawPolygon([c.x - 26, 0, c.x + 26, 0, c.x + c.h * 0.42, c.feetY + 8, c.x - c.h * 0.42, c.feetY + 8]);
    spot.endFill();
    spot.beginFill(0xdf7fb2, 0.45);
    spot.drawEllipse(c.x, c.feetY + 6, c.h * 0.3, c.h * 0.06);
    spot.endFill();
    spot.beginFill(0xffffff, 0.55);
    spot.drawEllipse(c.x, c.feetY + 3, c.h * 0.25, c.h * 0.045);
    spot.endFill();
    r.addChild(spot);
    this.charLayer = new PIXI.Container();
    r.addChild(this.charLayer);
    this.panelLayer = new PIXI.Container();
    r.addChild(this.panelLayer);
    this.bubbleLayer = new PIXI.Container();
    r.addChild(this.bubbleLayer);
    this.guideLayer = new PIXI.Container();
    this.guideLayer.eventMode = 'none';
    r.addChild(this.guideLayer);
    this.renderChar(true);
  }

  previewEq() {
    const eq = { ...save.eq };
    const hp = HAIRS[this.params.pick.hair] || HAIRS[0];
    eq.hair = hp.id;
    if (this.tryDress) eq.dress = this.tryDress;
    if (this.params.extra) eq.hat = this.params.extra;
    return eq;
  }

  previewLook() {
    const hp = HAIRS[this.params.pick.hair] || HAIRS[0];
    return { ...save.look, hairDye: hp.dye };
  }

  renderChar(intro = false) {
    const c = this.L.char;
    const ch = previewLook(this.charLayer, this.previewEq(), this.params.pick.skin, c.h, this.previewLook(), onboard().step === 'intro' ? 'wave' : 'hip');
    ch.position.set(c.x, c.feetY);
    this.char = ch;
    this.charScale = c.h / 560;
    if (intro) {
      ch.scale.set(0.01);
      tween(ch.scale, { x: this.charScale, y: this.charScale }, 600, { ease: Ease.backOut, delay: 120 });
      delay(500, () => { if (this.alive) floatHearts(c.x, c.feetY - c.h * 0.7, 5); });
    } else {
      ch.scale.set(this.charScale * 0.92);
      tween(ch.scale, { x: this.charScale, y: this.charScale }, 380, { ease: Ease.elasticOut });
    }
  }

  charMid() { const c = this.L.char; return { x: c.x, y: c.feetY - c.h * 0.5 }; }

  /** Speech bubble above the character's head. */
  say(text, sub = '') {
    if (!this.bubbleLayer || this.bubbleLayer.destroyed) return;
    this.bubbleLayer.removeChildren().forEach((ch) => ch.destroy({ children: true }));
    const c = this.L.char;
    const b = new PIXI.Container();
    const t = new PIXI.Text(text, textStyle(22, PALETTE.pink, 0xffffff, 0));
    t.anchor.set(0.5);
    const s = sub ? new PIXI.Text(sub, { ...textStyle(14, PALETTE.purple, 0xffffff, 0), fontWeight: '800' }) : null;
    if (s) s.anchor.set(0.5);
    const maxW = Math.min(this.W - 24, 330);
    const fit = (tx, room) => { if (tx.width > room) tx.scale.set(room / tx.width); };
    fit(t, maxW - 30);
    if (s) fit(s, maxW - 30);
    const w = Math.min(maxW, Math.max(t.width, s ? s.width : 0) + 36);
    const h = s ? 62 : 44;
    const g = new PIXI.Graphics();
    g.beginFill(darken(PALETTE.pink, 0.4), 0.25);
    g.drawRoundedRect(-w / 2 + 3, -h / 2 + 5, w, h, 20);
    g.endFill();
    g.lineStyle({ width: 3, color: PALETTE.pink });
    g.beginFill(0xffffff);
    g.drawRoundedRect(-w / 2, -h / 2, w, h, 20);
    g.endFill();
    // tail
    g.lineStyle(0);
    g.beginFill(0xffffff);
    g.drawPolygon([-10, h / 2 - 2, 10, h / 2 - 2, 0, h / 2 + 14]);
    g.endFill();
    g.lineStyle({ width: 3, color: PALETTE.pink, join: PIXI.LINE_JOIN.ROUND });
    g.moveTo(-10, h / 2); g.lineTo(0, h / 2 + 14); g.lineTo(10, h / 2);
    g.lineStyle(0);
    b.addChild(g);
    t.y = s ? -11 : 0;
    b.addChild(t);
    if (s) { s.y = 15; b.addChild(s); }
    let bx = c.x;
    bx = clamp(bx, w / 2 + 8, this.W - w / 2 - 8);
    const headTop = c.feetY - c.h * 0.84;
    b.position.set(bx, Math.max(h / 2 + 46, headTop - h / 2 - 16));
    b.scale.set(0.3);
    tween(b.scale, { x: 1, y: 1 }, 360, { ease: Ease.backOut });
    this.bubbleLayer.addChild(b);
  }

  /** A fresh panel in the panel area. Returns a content container (panel coords). */
  newPanel(pw, ph, border = PALETTE.pink) {
    const old = this.box;
    if (old && !old.destroyed) {
      old.eventMode = 'none';
      killTweensOf(old.scale);
      tween(old.scale, { x: 0.01, y: 0.01 }, 180, { ease: Ease.quadIn, onDone: () => !old.destroyed && old.destroy({ children: true }) });
    }
    const P = this.L.panel;
    const box = new PIXI.Container();
    box.addChild(makePanel(pw, ph, { border }));
    const k = Math.min(1.25, P.w / pw, P.h / ph); // a touch bigger on roomy desktop screens
    box.position.set(P.x, P.y);
    box.scale.set(0.01);
    tween(box.scale, { x: k, y: k }, 420, { ease: Ease.backOut, delay: old ? 140 : 250 });
    this.panelLayer.addChild(box);
    this.box = box;
    this.clearGuide();
    return box;
  }

  showGuide(target, text = '', dir = 'up') {
    this.clearGuide();
    if (!target || target.destroyed) return;
    const g = makeGuide(text);
    g.followTarget = target;
    g.followDir = dir;
    this.guideLayer.addChild(g);
    this.guide = g;
    g.alpha = 0;
    tween(g, { alpha: 1 }, 250);
  }

  clearGuide() {
    if (this.guide && !this.guide.destroyed) this.guide.destroy({ children: true });
    this.guide = null;
  }

  /** Show the finger on `target` once the player has been idle for a moment. */
  nudge(target, text, after = 4200) {
    this.nudgeTarget = target;
    this.nudgeText = text;
    this.nudgeAfter = after;
    this.idle = 0;
  }

  poke() { this.idle = 0; if (this.guide && this.guide.followTarget === this.nudgeTarget) this.clearGuide(); }

  // ------------------------------ step 1: "Hi! I'm you!" ------------------------------

  showIntro() {
    this.say("Hi! I'm you!", 'Tap to pick my look');
    const pw = 392, ph = 334;
    const box = this.newPanel(pw, ph);
    const top = -ph / 2;
    const content = new PIXI.Container();
    box.addChild(content);

    const skins = [], portraits = [];
    // Only the full-size preview moves. Bake one small portrait per frame,
    // keeping the previous set visible while a new skin tone is applied.
    const refreshPortraits = () => {
      let next = 0;
      const draw = () => {
        if (content.destroyed || box !== this.box) return;
        const i = next++;
        const hp = HAIRS[i], slot = portraits[i];
        const eq = { ...save.eq, hair: hp.id, hat: null };
        const ch = createCharacter(eq, pick.skin, { look: { ...save.look, hairDye: hp.dye } });
        const wrap = new PIXI.Container();
        wrap.addChild(ch);
        let preview;
        try {
          const texture = G.app.renderer.generateTexture(wrap, {
            region: new PIXI.Rectangle(-120, -465, 240, 240), resolution: 0.75,
          });
          preview = new PIXI.Sprite(texture);
          preview.anchor.set(0.5);
          preview.width = preview.height = 2 * rr;
          preview.once('destroyed', () => texture.destroy(true));
        } catch {
          // A device without render textures can still use the picker.
          preview = wrap.removeChild(ch);
          preview.scale.set(rr / 120);
          preview.y = 345 * preview.scale.y;
        }
        wrap.destroy({ children: true });
        slot.removeChildren().forEach(child => child.destroy({ children: true }));
        slot.addChild(preview);
        if (next < HAIRS.length) this.portraitFrame = requestAnimationFrame(draw);
      };
      cancelAnimationFrame(this.portraitFrame);
      this.portraitFrame = requestAnimationFrame(draw);
    };
    const pick = this.params.pick;
    const label = (txt, y) => {
      const t = new PIXI.Text(txt, { ...textStyle(17, PALETTE.text, 0xffffff, 0), fontWeight: '900' });
      t.anchor.set(0.5);
      t.position.set(0, y);
      content.addChild(t);
    };
    label('My skin tone', top + 24);
    // skin swatches: 2 rows of 5
    SKINS.forEach((col, i) => {
      const sx = (i % 5 - 2) * 54;
      const sy = top + 64 + Math.floor(i / 5) * 48;
      const sw = new PIXI.Container();
      const g = new PIXI.Graphics();
      const ring = new PIXI.Graphics();
      ring.beginFill(PALETTE.gold); ring.drawCircle(0, 0, 25); ring.endFill();
      ring.visible = pick.skin === i;
      skins.push(ring);
      sw.addChild(ring);
      g.beginFill(darken(col, 0.25), 0.4); g.drawCircle(1, 3, 20); g.endFill();
      g.beginFill(col); g.drawCircle(0, 0, 20); g.endFill();
      g.beginFill(0xffffff, 0.35); g.drawEllipse(-6, -8, 8, 5); g.endFill();
      // tiny blush cheeks so it reads as a face tone
      g.beginFill(0xff8fa8, 0.45); g.drawCircle(-9, 6, 4); g.drawCircle(9, 6, 4); g.endFill();
      g.lineStyle({ width: 3, color: 0xffffff }); g.drawCircle(0, 0, 20); g.lineStyle(0);
      sw.addChild(g);
      sw.position.set(sx, sy);
      sw.eventMode = 'static';
      sw.cursor = 'pointer';
      sw.hitArea = new PIXI.Circle(0, 0, 26);
      sw.on('pointertap', () => {
        this.poke();
        const changed = pick.skin !== i;
        if (skins[pick.skin]) skins[pick.skin].visible = false;
        pick.skin = i;
        ring.visible = true;
        pick.skinTapped = true;
        save.skin = i; // skin tone is free: keep it right away
        persist();
        Sfx.equip();
        if (changed) {
          this.renderChar();
          refreshPortraits();
        }
        picked();
      });
      content.addChild(sw);
    });
    label('My hair', top + 166);
    const n = HAIRS.length;
    const rr = 26;
    const step = Math.min(60, (pw - 24) / n);
    const rings = [];
    HAIRS.forEach((hp, i) => {
      const hx = (i - (n - 1) / 2) * step;
      const hy = top + 212;
      const cont = new PIXI.Container();
      const ring = new PIXI.Graphics();
      ring.beginFill(PALETTE.gold); ring.drawCircle(0, 0, rr + 5); ring.endFill();
      ring.visible = pick.hair === i;
      rings.push(ring);
      cont.addChild(ring);
      const bg = new PIXI.Graphics();
      bg.beginFill(0xffe3f1); bg.drawCircle(0, 0, rr); bg.endFill();
      cont.addChild(bg);
      const mask = new PIXI.Graphics();
      mask.beginFill(0xffffff); mask.drawCircle(0, 0, rr - 2); mask.endFill();
      cont.addChild(mask);
      const slot = new PIXI.Container();
      slot.mask = mask;
      portraits.push(slot);
      cont.addChild(slot);
      const rim = new PIXI.Graphics();
      rim.lineStyle({ width: 3, color: 0xffffff }); rim.drawCircle(0, 0, rr); rim.lineStyle(0);
      cont.addChild(rim);
      cont.position.set(hx, hy);
      cont.eventMode = 'static';
      cont.cursor = 'pointer';
      cont.hitArea = new PIXI.Circle(0, 0, rr + 4);
      cont.on('pointertap', () => {
        this.poke();
        const changed = pick.hair !== i;
        rings[pick.hair].visible = false;
        pick.hair = i;
        ring.visible = true;
        pick.hairTapped = true;
        Sfx.equip();
        if (changed) this.renderChar();
        picked();
      });
      content.addChild(cont);
    });
    const go = makeButton("That's me!", {
      w: 230, h: 56, color: PALETTE.mint, fontSize: 24,
      onTap: () => this.confirmLook(),
    });
    go.position.set(0, top + ph - 42);
    content.addChild(go);
    let pulsing = false;
    const picked = () => {
      if (pick.skinTapped || pick.hairTapped) this.afterPick();
      this.nudge(go, 'Looks great? Tap!', pick.skinTapped || pick.hairTapped ? 2600 : 5200);
      if (pick.skinTapped && pick.hairTapped && !pulsing) {
        pulsing = true;
        tween(go.scale, { x: 1.08, y: 1.08 }, 700, { ease: Ease.sineInOut, yoyo: true, repeat: -1 });
      }
    };
    picked();
    refreshPortraits();
  }

  afterPick() {
    const p = this.params.pick;
    if (p.skinTapped && p.hairTapped) this.say('Ooh, I love it!', 'Tap "That\'s me!"');
    else if (p.skinTapped) this.say('So pretty!', 'Now pick my hair');
    else if (p.hairTapped) this.say('Cute hair!', 'Now my skin tone');
  }

  /** Make the picked hair real (own the style, set the dye). */
  commitLook() {
    const pick = this.params.pick;
    if (!pick) return;
    const hp = HAIRS[pick.hair] || HAIRS[0];
    save.skin = pick.skin;
    save.look.hairDye = hp.dye;
    if (!isOwned(hp.id)) ownItem(hp.id, 'onboard');
    save.eq.hair = hp.id;
    persist();
  }

  confirmLook() {
    if (this.leaving) return;
    this.commitLook();
    Sfx.perfect();
    const m = this.charMid();
    sparkleBurst(m.x, m.y, { n: 26, power: 1.4 });
    floatHearts(m.x, m.y - this.L.char.h * 0.3, 6);
    setStep('gift');
    this.showGift();
    this.refreshDots('gift');
  }

  refreshDots(step) {
    if (this.topBar && !this.topBar.destroyed) this.topBar.destroy({ children: true });
    this.buildTopBar(step);
  }

  // ------------------------------ step 2: welcome gift ------------------------------

  showGift() {
    this.say('A welcome gift for me?!', 'Tap the present to open it');
    const pw = 392, ph = 318;
    const box = this.newPanel(pw, ph, PALETTE.gold);
    const top = -ph / 2;
    const t = new PIXI.Text('Your welcome gift', textStyle(24, PALETTE.gold, 0xffffff, 0));
    t.anchor.set(0.5);
    t.position.set(0, top + 32);
    box.addChild(t);
    const present = this.makePresent();
    present.position.set(0, top + 168);
    box.addChild(present);
    present.eventMode = 'static';
    present.cursor = 'pointer';
    present.hitArea = new PIXI.Rectangle(-90, -100, 180, 190);
    let opened = false;
    present.on('pointertap', () => {
      if (opened) return;
      opened = true;
      this.params.giftOpened = true;
      this.poke();
      this.openPresent(present, box);
    });
    this.present = present;
    const hint = new PIXI.Text('Tap to open!', { ...textStyle(17, PALETTE.purple, 0xffffff, 0), fontWeight: '900' });
    hint.anchor.set(0.5);
    hint.position.set(0, top + ph - 28);
    box.addChild(hint);
    this.nudgeTarget = null;
    delay(1100, () => { if (this.alive && !opened && !present.destroyed) this.showGuide(present.lid, ''); });
  }

  makePresent() {
    const c = new PIXI.Container();
    const body = new PIXI.Graphics();
    const col = 0xff5f9e, rib = 0xffd35c;
    body.beginFill(darken(col, 0.4), 0.35); body.drawRoundedRect(-62, -36, 128, 100, 14); body.endFill();
    body.beginFill(col); body.drawRoundedRect(-64, -40, 128, 100, 14); body.endFill();
    body.beginFill(0xffffff, 0.22); body.drawRoundedRect(-56, -34, 50, 86, 10); body.endFill();
    body.beginFill(rib); body.drawRect(-11, -40, 22, 100); body.endFill();
    // polka dots
    body.beginFill(0xffffff, 0.5);
    for (const [x, y] of [[-40, -14], [36, 8], [-30, 34], [42, -22], [30, 40]]) body.drawCircle(x, y, 5);
    body.endFill();
    c.addChild(body);
    const lid = new PIXI.Container();
    const lg = new PIXI.Graphics();
    lg.beginFill(darken(col, 0.15)); lg.drawRoundedRect(-74, -22, 148, 30, 10); lg.endFill();
    lg.beginFill(rib); lg.drawRect(-11, -22, 22, 30); lg.endFill();
    // bow
    lg.beginFill(rib);
    lg.drawEllipse(-24, -34, 24, 14);
    lg.drawEllipse(24, -34, 24, 14);
    lg.endFill();
    lg.beginFill(darken(rib, 0.2)); lg.drawCircle(0, -30, 10); lg.endFill();
    lg.beginFill(0xffffff, 0.5); lg.drawEllipse(-28, -38, 9, 5); lg.drawEllipse(20, -38, 9, 5); lg.endFill();
    lid.addChild(lg);
    lid.position.set(0, -44);
    c.addChild(lid);
    c.lid = lid;
    c.wob = 0;
    return c;
  }

  openPresent(present, box) {
    this.clearGuide();
    Sfx.pop();
    const gp = G.pt(present.getGlobalPosition());
    // lid pops off
    tween(present.lid, { y: present.lid.y - 120, rotation: -0.6, alpha: 0 }, 520, { ease: Ease.quadOut });
    tween(present.scale, { x: 1.15, y: 0.85 }, 120, {
      onDone: () => !present.destroyed && tween(present.scale, { x: 1, y: 1 }, 380, { ease: Ease.elasticOut }),
    });
    sparkleBurst(gp.x, gp.y - 30, { n: 34, power: 1.8 });
    confetti(this.W, 60);
    delay(140, () => Sfx.perfect());
    delay(330, () => { if (this.alive && !this.leaving) this.showDressPick(); });
  }

  showDressPick() {
    const box = this.newPanel(392, 330, PALETTE.gold);
    const title = new PIXI.Text('Your free outfit', textStyle(23, PALETTE.pinkDark, 0xffffff, 0));
    title.anchor.set(0.5);
    title.y = -139;
    box.addChild(title);
    const rings = [];
    const cards = [];
    let wear;
    const refresh = () => {
      const dress = this.tryDress;
      for (const [ring, id] of rings) ring.visible = id === dress || id === this.params.extra;
      if (!dress) {
        this.say('Mix and match!', 'Pick a dress and a hair accessory');
        this.nudge(cards[1], 'Try it on!', 3200);
        return;
      }
      this.say('Ready for the runway?', 'Keep both or try another mix');
      if (!wear) {
        wear = makeButton('Wear both!', {
          w: 226, h: 52, color: PALETTE.mint, fontSize: 22,
          onTap: () => this.wearGift(this.tryDress),
        });
        wear.position.set(0, 122);
        box.addChild(wear);
        wear.scale.set(0.8);
        tween(wear.scale, { x: 1, y: 1 }, 200, { ease: Ease.backOut });
      }
      this.nudge(wear, 'Wear both!', 3000);
    };
    // Each dress suggests a matching extra. Once the player picks an extra
    // explicitly, keep that choice through dress changes and rotation.
    [GIFTS, EXTRAS].forEach((row, rowIndex) => {
      const extra = rowIndex === 1, h = extra ? 86 : 104;
      row.forEach((id, i) => {
        const it = byId[id];
        const card = new PIXI.Container();
        card.position.set((i - 1) * 122, extra ? 41 : -61);
        const plate = new PIXI.Graphics();
        plate.lineStyle(2, 0xf3c8e2).beginFill(lighten(it.p.c1, 0.8));
        plate.drawRoundedRect(-56, -h/2, 112, h, 16).endFill();
        const ring = new PIXI.Graphics();
        ring.lineStyle(4, PALETTE.pink).beginFill(0xffefba);
        ring.drawRoundedRect(-56, -h/2, 112, h, 16).endFill();
        const check = makeIcon('check', 22, 0x198463);
        check.position.set(42, -h/2 + 13);
        ring.addChild(check);
        rings.push([ring, id]);
        // Draw at most one new thumbnail per frame, just like the wardrobe.
        const icon = itemThumb(it, h - 24, () => makeIcon(extra ? 'bow' : 'dress', 36, it.p.c1));
        icon.y = -10;
        const name = new PIXI.Text(it.name, textStyle(14, PALETTE.text, 0xffffff, 0));
        name.anchor.set(0.5);
        name.y = h/2 - 13;
        if (name.width > 102) name.scale.set(102 / name.width);
        card.addChild(plate, ring, icon, name);
        card.eventMode = 'static';
        card.interactiveChildren = false;
        card.hitArea = new PIXI.Rectangle(-59, -h/2-2, 118, h+4);
        card.cursor = 'pointer';
        card.on('pointertap', () => {
          if (this.leaving) return;
          this.poke();
          if (extra) {
            this.params.extra = id;
            this.params.pinned = true;
          } else {
            this.tryDress = this.params.tryDress = id;
            if (!this.params.pinned) this.params.extra = EXTRAS[i];
          }
          this.renderChar();
          refresh();
          Sfx.equip();
        });
        box.addChild(card);
        cards.push(card);
      });
    });
    refresh();
  }

  wearGift(id) {
    if (!GIFTS.includes(id) || !EXTRAS.includes(this.params.extra) || this.leaving) return;
    this.leaving = true;
    this.clearGuide();
    ownItem(id, 'onboard');
    ownItem(this.params.extra, 'onboard');
    save.eq.dress = id;
    save.eq.hat = this.params.extra;
    persist();
    Sfx.buy();
    confetti(this.W, 70);
    const m = this.charMid();
    sparkleBurst(m.x, m.y, { n: 30, power: 1.6 });
    floatText(m.x, m.y - 40, byId[id].name + ' ♥', { size: 26, fill: 0xffe08a });
    this.say("Now let's show it off!", 'Runway time!');
    setStep('runway');
    delay(740, () => { if (this.alive) G.go(OnboardingScene, this.params); });
  }

  // ------------------------------ step 3: runway debut ------------------------------

  buildRunway() {
    const { W, H, portrait } = this;
    const r = this.root;
    const bg = new PIXI.Graphics();
    for (let i = 0; i < 20; i++) {
      bg.beginFill(mixColor(0x3a1a4e, 0x8a2a6e, i / 19));
      bg.drawRect(0, (H / 20) * i - 1, W, H / 20 + 2);
      bg.endFill();
    }
    for (let i = 0; i < 60; i++) {
      bg.beginFill(0xffffff, rand(0.1, 0.5));
      bg.drawCircle(rand(0, W), rand(0, H * 0.55), rand(1, 3));
      bg.endFill();
    }
    r.addChild(staticBackdrop(bg, W, H));
    const cones = new PIXI.Graphics();
    for (const x of [W * 0.2, W * 0.5, W * 0.8]) {
      cones.beginFill(0xfff3c0, 0.09);
      cones.drawPolygon([x - 24, 0, x + 24, 0, x + 160, H * 0.8, x - 160, H * 0.8]);
      cones.endFill();
    }
    r.addChild(cones);
    this.cones = cones;

    const carpetY = portrait ? H * 0.64 : H * 0.72;
    this.carpetY = carpetY;
    const carpet = new PIXI.Graphics();
    carpet.beginFill(0xb01e3e);
    carpet.drawRect(0, carpetY - 30, W, 110);
    carpet.endFill();
    carpet.beginFill(0xd12b50); carpet.drawRect(0, carpetY - 30, W, 12); carpet.endFill();
    carpet.beginFill(0x8a1630); carpet.drawRect(0, carpetY + 68, W, 12); carpet.endFill();
    for (const x of [W * 0.1, W * 0.9]) {
      carpet.beginFill(0xf5b21a);
      carpet.drawRect(x - 4, carpetY - 80, 8, 50);
      carpet.drawCircle(x, carpetY - 84, 8);
      carpet.endFill();
    }
    r.addChild(carpet);

    // banner
    const banner = new PIXI.Container();
    const bw = Math.min(portrait ? W * 0.84 : W - 132, 420);
    const bg2 = new PIXI.Graphics();
    bg2.beginFill(0xd1274b); bg2.drawRoundedRect(-bw / 2, -26, bw, 52, 26); bg2.endFill();
    bg2.lineStyle({ width: 3, color: 0xffd35c }); bg2.drawRoundedRect(-bw / 2, -26, bw, 52, 26); bg2.lineStyle(0);
    banner.addChild(bg2);
    const bt = new PIXI.Text('★ YOUR RUNWAY DEBUT ★', textStyle(Math.min(24, bw * 0.058), 0xffe08a, 0x8a1a30, 5));
    bt.anchor.set(0.5);
    banner.addChild(bt);
    const bannerY = portrait ? 86 : 30;
    banner.position.set(portrait ? W / 2 : Math.min(W / 2, W - 120 - bw / 2), bannerY);
    r.addChild(banner);
    this.banner = banner;

    // WOW meter
    const mw = Math.min(W * 0.7, 320);
    const meter = new PIXI.Container();
    const mg = new PIXI.Graphics();
    mg.beginFill(0x2a1030, 0.8); mg.drawRoundedRect(-mw / 2 - 4, -15, mw + 8, 30, 15); mg.endFill();
    meter.addChild(mg);
    const fill = new PIXI.Graphics();
    fill.beginFill(0xffd35c); fill.drawRoundedRect(0, 0, mw, 20, 10); fill.endFill();
    fill.beginFill(0xffffff, 0.45); fill.drawRoundedRect(4, 3, mw - 8, 6, 3); fill.endFill();
    fill.position.set(-mw / 2, -10);
    fill.scale.x = 0.02;
    meter.addChild(fill);
    const ml = new PIXI.Text('WOW METER', textStyle(13, 0xffffff, 0x2a1030, 3));
    ml.anchor.set(0, 0.5);
    ml.position.set(-mw / 2, -28);
    meter.addChild(ml);
    const heart = makeIcon('heart', 34);
    heart.position.set(mw / 2 + 6, 0);
    meter.addChild(heart);
    meter.position.set(W / 2, bannerY + (portrait ? 74 : 62));
    r.addChild(meter);
    this.meter = meter;
    this.meterFill = fill;
    this.meterHeart = heart;
    this.wow = 0;

    this.walkLayer = new PIXI.Container();
    r.addChild(this.walkLayer);
    this.sparkLayer = new PIXI.Container();
    r.addChild(this.sparkLayer);

    // crowd
    this.crowd = [];
    const crowdC = new PIXI.Container();
    const n = Math.ceil(W / 64) + 1;
    for (let i = 0; i < n; i++) {
      const p = new PIXI.Container();
      const col = mixColor(0x241030, 0x3a1a50, Math.random());
      const g = new PIXI.Graphics();
      g.beginFill(col);
      g.drawCircle(0, -42, 18);
      g.drawRoundedRect(-24, -30, 48, 38, 13);
      g.endFill();
      const hands = new PIXI.Graphics();
      hands.beginFill(col); hands.drawCircle(-11, -54, 6); hands.drawCircle(11, -54, 6); hands.endFill();
      hands.alpha = 0;
      p.addChild(g, hands);
      p.hands = hands;
      p.baseY = H - 2 + rand(-5, 5);
      p.ph = rand(0, 7);
      p.position.set(i * 64 + rand(-10, 10), p.baseY);
      crowdC.addChild(p);
      this.crowd.push(p);
    }
    r.addChild(crowdC);
    this.fxTop = new PIXI.Container();
    r.addChild(this.fxTop);
    this.guideLayer = new PIXI.Container();
    this.guideLayer.eventMode = 'none';
    r.addChild(this.guideLayer);

    // contestant: you
    const ch = Math.min(portrait ? H * 0.42 : H * 0.58, 380);
    this.rw = { x: W / 2, feetY: carpetY + 40, h: ch };
    const me = createCharacter(save.eq, save.skin, { look: save.look });
    const s = ch / 560;
    me.scale.set(s);
    me.position.set(-90, this.rw.feetY);
    this.walkLayer.addChild(me);
    this.char = me;
    this.charScale = s;
    this.clapping = true;

    // tagline, then walk in
    const tag = new PIXI.Text('Tap or swipe through\nthe sparkles!', { ...textStyle(portrait ? 28 : 26, 0xffffff, 0xc2447c, 6), lineHeight: portrait ? 34 : 30 });
    tag.anchor.set(0.5);
    // portrait: under the meter; landscape: beside the runway, clear of her
    tag.position.set(portrait ? W / 2 : W * 0.2, portrait ? meter.y + 92 : H * 0.48);
    const tagRoom = portrait ? W - 20 : W * 0.36;
    if (tag.width > tagRoom) tag.scale.set(tagRoom / tag.width);
    const ts = tag.scale.x;
    tag.scale.set(0.01);
    r.addChild(tag);
    tween(tag.scale, { x: ts, y: ts }, 500, { ease: Ease.backOut, delay: 200 });
    tween(tag, { alpha: 0 }, 400, { delay: 2700, onDone: () => !tag.destroyed && tag.destroy() });
    Sfx.fanfare();
    Sfx.whoosh();
    tween({ t: 0 }, { t: 1 }, 1500, {
      delay: 300,
      onUpdate: (e, p) => {
        if (me.destroyed) return;
        me.x = -90 + (W / 2 + 90) * p;
        me.y = this.rw.feetY - Math.abs(Math.sin(p * Math.PI * 6)) * 10;
        me.rotation = Math.sin(p * Math.PI * 6) * 0.04;
      },
      onDone: () => {
        if (!this.alive || me.destroyed) return;
        me.rotation = 0;
        me.y = this.rw.feetY;
        Sfx.sparkle();
        sparkleBurst(W / 2, this.rw.feetY - ch * 0.5, { n: 22, power: 1.3 });
        floatHearts(W / 2, this.rw.feetY - ch * 0.6, 5);
        this.startRound();
      },
    });
  }

  startRound() {
    this.running = true;
    this.roundT = 0;
    this.spawnT = 0;
    this.taps = 0;
    this.sparks = [];
    gameplayStart();
    // first sparkle comes with a finger, so nobody wonders what to do
    const first = this.spawnSparkle(true);
    this.showGuide(first, 'Tap or swipe!');
  }

  spawnSparkle(first = false) {
    const { W } = this;
    const R = this.rw;
    const sp = new PIXI.Container();
    const kind = first ? 'star' : choice(['star', 'star', 'heart', 'gem']);
    const glow = new PIXI.Graphics();
    glow.beginFill(0xfff3c0, 0.28); glow.drawCircle(0, 0, 34); glow.endFill();
    glow.beginFill(0xffffff, 0.3); glow.drawCircle(0, 0, 22); glow.endFill();
    sp.addChild(glow);
    const g = new PIXI.Graphics();
    if (kind === 'star') {
      g.beginFill(0xffd35c); g.drawPolygon(starPoints(0, 0, 5, 24, 11)); g.endFill();
      g.beginFill(0xffffff, 0.8); g.drawCircle(-6, -7, 4); g.endFill();
    } else {
      sp.addChild(makeIcon(kind, 44, kind === 'heart' ? 0xff5f9e : 0x8fd4f5));
    }
    sp.addChild(g);
    let x, y;
    if (first) { x = R.x + Math.max(80, R.h * 0.3); y = R.feetY - R.h * 0.55; }
    else {
      for (let k = 0; k < 8; k++) {
        x = R.x + rand(-1, 1) * Math.max(110, R.h * 0.42);
        y = R.feetY - rand(0.1, 0.95) * R.h;
        if (!this.sparks.some((o) => Math.hypot(o.x - x, o.y - y) < 80)) break;
      }
    }
    sp.position.set(clamp(x, 40, W - 40), clamp(y, (this.meter ? this.meter.y : 0) + 50, this.H - 40));
    sp.eventMode = 'static';
    sp.cursor = 'pointer';
    sp.hitArea = new PIXI.Circle(0, 0, 38);
    sp.life = first ? Infinity : 1800;
    sp.age = 0;
    sp.on('pointerdown', () => this.collect(sp));
    sp.scale.set(0.01);
    tween(sp.scale, { x: 1, y: 1 }, 260, { ease: Ease.backOut });
    this.sparkLayer.addChild(sp);
    this.sparks.push(sp);
    return sp;
  }

  sweep(ax, ay, bx, by) {
    for (const sp of this.sparks) {
      if (!sp.hit && sweepHit(ax, ay, bx, by, sp.x, sp.y, 38)) this.collect(sp);
    }
  }

  collect(sp) {
    if (!this.running || sp.hit || sp.destroyed) return;
    sp.hit = true;
    this.taps++;
    this.poke();
    if (this.guide) this.clearGuide();
    this.wow = Math.min(1, this.wow + 0.15);
    (this.taps % 2 ? Sfx.sparkle : Sfx.good)();
    sparkleBurst(sp.x, sp.y, { n: 16, power: 1.2 });
    floatText(sp.x, sp.y - 24, choice(['WOW!', 'Cute!', 'Fab!', 'Gorgeous!', 'Sparkly!', 'Iconic!']), { size: 26, fill: 0xffe08a });
    if (Math.random() < 0.6) floatHearts(rand(this.W * 0.1, this.W * 0.9), this.H - 60, 2);
    this.flash();
    this.flash();
    // little pose
    const ch = this.char;
    if (ch && !ch.destroyed) {
      killTweensOf(ch.scale);
      tween(ch.scale, { x: this.charScale * 1.06, y: this.charScale * 1.06 }, 110, {
        onDone: () => !ch.destroyed && tween(ch.scale, { x: this.charScale, y: this.charScale }, 300, { ease: Ease.elasticOut }),
      });
    }
    killTweensOf(this.meterHeart.scale);
    this.meterHeart.scale.set(1.45);
    tween(this.meterHeart.scale, { x: 1, y: 1 }, 300, { ease: Ease.backOut });
    killTweensOf(sp.scale);
    tween(sp.scale, { x: 1.6, y: 1.6 }, 160);
    tween(sp, { alpha: 0 }, 160, { onDone: () => this.removeSpark(sp) });
  }

  removeSpark(sp) {
    const i = this.sparks ? this.sparks.indexOf(sp) : -1;
    if (i >= 0) this.sparks.splice(i, 1);
    if (!sp.destroyed) sp.destroy({ children: true });
  }

  flash() {
    const f = new PIXI.Graphics();
    f.beginFill(0xffffff, 0.9);
    f.drawCircle(0, 0, rand(3, 7));
    f.endFill();
    f.position.set(rand(this.W * 0.05, this.W * 0.95), rand(this.H * 0.8, this.H * 0.97));
    this.fxTop.addChild(f);
    tween(f, { alpha: 0 }, 300, { onDone: () => !f.destroyed && f.destroy() });
  }

  async finale() {
    if (this.finaleStarted) return;
    this.finaleStarted = true;
    this.running = false;
    this.clapping = false;
    gameplayStop();
    this.clearGuide();
    for (const sp of [...this.sparks]) {
      tween(sp, { alpha: 0 }, 200, { onDone: () => this.removeSpark(sp) });
    }
    if (this.skipBtn && !this.skipBtn.destroyed) tween(this.skipBtn, { alpha: 0 }, 200, { onDone: () => { if (this.skipBtn && !this.skipBtn.destroyed) this.skipBtn.visible = false; } });
    const { W, H } = this;
    const wait = (ms) => new Promise((res) => delay(ms, res));
    Sfx.drum();
    floatText(W / 2, this.meter.y + 40, 'WOW METER FULL!', { size: 28, fill: 0xffe08a, dur: 1200 });
    await wait(500);
    if (!this.alive) return;

    // judges' cards (landscape: she steps aside so the cards and the win banner have room)
    tween(this.meter, { alpha: 0 }, 250);
    const side = !this.portrait;
    if (side && this.char && !this.char.destroyed) {
      this.rw.x = W * 0.27;
      tween(this.char, { x: this.rw.x }, 600, { ease: Ease.quadInOut });
    }
    const base = 9.2 + Math.min(0.6, this.taps * 0.06);
    const scores = JUDGES.map(() => Math.min(10, Math.round((base + rand(-0.2, 0.2)) * 10) / 10));
    const avg = Math.round((scores.reduce((a, b) => a + b, 0) / 3) * 10) / 10;
    this.rating = avg;
    const row = new PIXI.Container();
    const judgeY = side ? Math.max(this.meter.y + 10, H * 0.3) : Math.min(this.meter.y + 10, H * 0.22);
    if (!side) tween(this.banner, { y: Math.max(33, judgeY - 84) }, 250);
    row.position.set(side ? W * 0.66 : W / 2, judgeY);
    this.root.addChild(row);
    for (let i = 0; i < 3; i++) {
      if (!this.alive) return;
      const j = JUDGES[i];
      const card = new PIXI.Container();
      const g = new PIXI.Graphics();
      g.beginFill(darken(j.color, 0.4), 0.4); g.drawRoundedRect(-40, -30, 80, 66, 12); g.endFill();
      g.beginFill(0xffffff); g.drawRoundedRect(-42, -34, 84, 66, 12); g.endFill();
      g.lineStyle({ width: 3, color: j.color }); g.drawRoundedRect(-42, -34, 84, 66, 12); g.lineStyle(0);
      card.addChild(g);
      const sc = new PIXI.Text(scores[i].toFixed(1), textStyle(28, j.color, 0xffffff, 0));
      sc.anchor.set(0.5);
      sc.y = -8;
      card.addChild(sc);
      const nm = new PIXI.Text(j.name, { ...textStyle(11, PALETTE.text, 0xffffff, 0), fontWeight: '800' });
      nm.anchor.set(0.5);
      nm.y = 19;
      card.addChild(nm);
      card.x = (i - 1) * 96;
      card.scale.set(0.01);
      row.addChild(card);
      Sfx.note(i);
      tween(card.scale, { x: 1, y: 1 }, 380, { ease: Ease.backOut });
      await wait(380);
    }
    await wait(350);
    if (!this.alive) return;

    // you win!
    Sfx.fanfare();
    happytime();
    confetti(W, 120);
    for (const p of this.crowd) if (Math.random() < 0.6) floatHearts(p.x, H - 70, 1);
    const wt = new PIXI.Text('YOU WIN!', textStyle(Math.min(56, W * (side ? 0.095 : 0.13)), 0xffe08a, 0xc2447c, 9));
    wt.anchor.set(0.5);
    // In portrait the space between the score cards and her hair can vanish.
    const winY = Math.min(this.rw.feetY + 90, (this.rw.feetY + H - 60) / 2);
    wt.position.set(row.x, side ? row.y + 100 : winY);
    const ww = wt.width;
    wt.scale.set(0.01);
    this.root.addChild(wt);
    tween(wt.scale, { x: 1, y: 1 }, 600, { ease: Ease.elasticOut });
    const crown = new PIXI.Container();
    for (const sgn of [-1, 1]) {
      const ci = makeIcon('crown', 36);
      ci.position.set(wt.x + sgn * (ww / 2 + 26), wt.y);
      ci.rotation = sgn * 0.25;
      crown.addChild(ci);
      prizeGlow(ci, 43, 0xffe08a, 230);
    }
    crown.alpha = 0;
    this.root.addChild(crown);
    tween(crown, { alpha: 1 }, 300, { delay: 250 });
    if (this.char && !this.char.destroyed) {
      const ch = createCharacter(save.eq, save.skin, { look: save.look, pose: 'yay', expr: 'happy' });
      ch.position.copyFrom(this.char.position);
      ch.scale.set(this.charScale);
      this.char.destroy({ children: true });
      this.char = this.walkLayer.addChild(ch);
      tween(ch.scale, { x: this.charScale * 1.1, y: this.charScale * 1.1 }, 260, { ease: Ease.backOut });
      sparkleBurst(this.rw.x, this.rw.feetY - this.rw.h * 0.5, { n: 30, power: 1.6 });
    }
    await wait(1300);
    if (!this.alive) return;
    this.showReward(wt, crown, row);
  }

  showReward(wt, crown, row) {
    const { W, H } = this;
    const before = level();
    tween(this.banner, { alpha: 0 }, 170);
    // the HUD shows the old balance until the coins land
    this.hud = makeHUD(W);
    this.root.addChild(this.hud);
    this.hud.alpha = 0;
    tween(this.hud, { alpha: 1 }, 300);
    const o = onboard();
    o.paid = true;
    const { leveledUp, levels } = earnCoins(DEBUT_COINS, { source: 'onboard' });
    const lvBonus = levels.reduce((a, l) => a + l.reward, 0);

    const ov = new PIXI.Container();
    const dim = new PIXI.Graphics();
    dim.beginFill(0x20081c, 0.45);
    dim.drawRect(0, 0, W, H);
    dim.endFill();
    dim.eventMode = 'static';
    ov.addChild(dim);
    const pw = Math.min(380, W - 24);
    const ph = leveledUp ? 300 : 262;
    const box = new PIXI.Container();
    box.addChild(makePanel(pw, ph, { border: PALETTE.gold }));
    const top = -ph / 2;
    const ic = makeIcon('trophy', 52);
    ic.position.set(0, top + 36);
    box.addChild(ic);
    prizeGlow(ic, 58, 0xffbf24, 210);
    const t = new PIXI.Text('Best Dressed!', textStyle(30, PALETTE.gold, 0xffffff, 0));
    t.anchor.set(0.5);
    t.position.set(0, top + 86);
    box.addChild(t);
    const sub = new PIXI.Text(`${this.rating.toFixed(1)} / 10 — you beat ${RIVALS.join(', ')}!`, { ...textStyle(15, PALETTE.purple, 0xffffff, 0), fontWeight: '800' });
    sub.anchor.set(0.5);
    sub.position.set(0, top + 118);
    if (sub.width > pw - 24) sub.scale.set((pw - 24) / sub.width);
    box.addChild(sub);
    const coinRow = new PIXI.Container();
    coinRow.addChild(makeIcon('coin', 42));
    const ct = new PIXI.Text('+' + fmt(DEBUT_COINS), textStyle(36, 0xf5a91a, 0xffffff, 0));
    ct.anchor.set(0, 0.5);
    ct.x = 30;
    coinRow.addChild(ct);
    coinRow.position.set(-coinRow.width / 2 + 14, top + 158);
    box.addChild(coinRow);
    let y = top + 196;
    if (leveledUp) {
      const lv = new PIXI.Text(`LEVEL UP! Lv ${level()}  +${fmt(lvBonus)} bonus`, textStyle(19, 0xffffff, PALETTE.purple, 4));
      lv.anchor.set(0.5);
      lv.position.set(0, y);
      box.addChild(lv);
      tween(lv.scale, { x: 1.08, y: 1.08 }, 500, { ease: Ease.sineInOut, yoyo: true, repeat: -1 });
      y += 38;
    }
    const go = makeButton('Go shopping!', {
      w: 250, h: 58, color: PALETTE.pink, fontSize: 24, icon: 'dress',
      onTap: async () => {
        if (this.leaving) return;
        this.leaving = true;
        setStep('shop');
        const target = byId[onboard().target];
        if (!target) return goMenu();
        // Open the right tab without buying or equipping anything for the player.
        const { WardrobeScene } = await import('./wardrobe.js').catch(() => ({}));
        if (!this.alive) return;
        if (!WardrobeScene || onboard().done) return goMenu();
        G.go(WardrobeScene, { cat: target.cat });
      },
    });
    go.position.set(0, top + ph - 42);
    box.addChild(go);
    // landscape: beside her (she stepped aside for the judges), portrait: centred
    const side = !this.portrait;
    // On short phones keep the trophy and the coin target in separate rows.
    const k = Math.min(1, (H - 84) / ph, (side ? W * 0.6 : W - 12) / pw);
    box.position.set(side ? W * 0.66 : W / 2, Math.max(H / 2, 72 + ph * k / 2));
    box.scale.set(0.01);
    ov.addChild(box);
    this.root.addChild(ov);
    if (this.guideLayer) this.root.addChild(this.guideLayer);
    this.root.addChild(this.hud);
    tween(box.scale, { x: k, y: k }, 450, { ease: Ease.backOut });
    tween(wt, { alpha: 0 }, 250);
    tween(crown, { alpha: 0 }, 250);
    if (side) tween(row, { alpha: 0 }, 250);
    delay(500, () => {
      if (!this.alive) return;
      const gp = G.pt(coinRow.getGlobalPosition());
      const spot = this.hud.coinTarget();
      coinFly(gp.x + 10, gp.y, spot.x, spot.y, 12, () => !this.hud.destroyed && this.hud.bumpCoin());
      if (leveledUp && before < level()) { Sfx.fanfare(); confetti(W, 60); }
    });
    delay(1300, () => {
      if (!this.alive || go.destroyed) return;
      tween(go.scale, { x: 1.07, y: 1.07 }, 700, { ease: Ease.sineInOut, yoyo: true, repeat: -1 });
    });
    this.nudge(go, 'Spend your coins!', 2600);
  }

  // ------------------------------ frame update ------------------------------

  update(ms) {
    this.t += ms;
    if (this.char && !this.char.destroyed && this.char.charUpdate) this.char.charUpdate(ms);
    if (this.present && !this.present.destroyed && this.present.lid.alpha > 0.99) {
      this.present.rotation = Math.sin(this.t / 120) * 0.05 * (Math.sin(this.t / 900) > 0.3 ? 1 : 0.2);
    }
    // idle nudge: show the finger on the step's main button
    this.idle += ms;
    if (this.nudgeTarget && !this.nudgeTarget.destroyed && this.idle > this.nudgeAfter && !this.guide) {
      this.showGuide(this.nudgeTarget, this.nudgeText);
    }
    if (this.guide && !this.guide.destroyed) {
      const tg = this.guide.followTarget;
      if (!tg || tg.destroyed) this.clearGuide();
      else {
        const p = G.pt(tg.getGlobalPosition());
        const b = tg.getBounds();
        const hh = b.height / G.S;
        const dir = p.y + hh / 2 + 150 > this.H ? 'down' : 'up';
        this.guide.pointAt(p.x + Math.min(40, b.width / G.S * 0.2), dir === 'up' ? p.y + hh * 0.3 : p.y - hh * 0.3, dir);
        this.guide.tick(ms);
      }
    }
    // runway
    if (this.crowd) {
      for (const p of this.crowd) {
        if (p.destroyed) continue;
        if (this.clapping) {
          p.y = p.baseY - Math.abs(Math.sin(this.t / 140 + p.ph)) * 7;
          p.hands.alpha = 1;
          p.hands.y = -Math.abs(Math.sin(this.t / 140 + p.ph)) * 8;
        } else {
          p.y = p.baseY - Math.sin(this.t / 900 + p.ph) * 2;
          p.hands.alpha = 0;
        }
      }
      if (this.clapping && Math.random() < 0.04) this.flash();
    }
    if (this.running) {
      this.roundT += ms;
      // the crowd warms up on its own too: nobody can lose their debut
      this.wow = Math.min(1, this.wow + ms / 1000 * 0.035);
      this.spawnT -= ms;
      if (this.spawnT <= 0 && this.taps > 0 && this.sparks.length < 3) {
        this.spawnSparkle();
        this.spawnT = rand(280, 440);
      }
      for (const sp of [...this.sparks]) {
        if (sp.destroyed || sp.hit) continue;
        sp.age += ms;
        sp.rotation = Math.sin(sp.age / 200) * 0.25;
        if (sp.age > sp.life) {
          sp.hit = true;
          tween(sp, { alpha: 0 }, 200, { onDone: () => this.removeSpark(sp) });
        }
      }
      if (this.wow >= 1 || this.roundT > RUNWAY_MAX_MS) { this.wow = 1; this.finale(); }
    }
    if (this.meterFill && !this.meterFill.destroyed) {
      const cur = this.meterFill.scale.x;
      this.meterFill.scale.x = cur + (Math.max(0.02, this.wow) - cur) * Math.min(1, ms / 120);
    }
  }
}
