// A first look, a free outfit and a short playable runway. The debut
// pays once and the player chooses their next activity without a purchase.

import { G } from '../game.js';
import { previewLook } from '../lookpreview.js';
import { itemThumb } from '../thumbs.js';
import { sweepHit } from '../sweep.js';
import { debutPath, debutScores } from '../debut.js';
import { save, persist, ownItem, isOwned, level } from '../save.js';
import { SKINS, byId } from '../items.js';
import { onboard, setStep, finishOnboarding, pickTarget } from '../onboarding.js';
import { on } from '../events.js';
import { debutActivity } from '../features.js';
import { makeButton, makeHUD, makeBackground, makePanel, makeIcon, textStyle, staticBackdrop, PALETTE } from '../ui.js';
import { createCharacter } from '../character.js';
import { reducedMotion, sparkleBurst, confetti, floatHearts, coinFly, prizeGlow } from '../effects.js';
import { tween, Ease, delay, killTweensOf } from '../tween.js';
import { Sfx } from '../sound.js';
import { gameplayStart, gameplayStop, happytime } from '../portal.js';
import { rand, darken, lighten, fmt, mixColor, starPoints, clamp } from '../util.js';

import { HAIRS, GIFTS, EXTRAS, DEBUT_COINS, studioChoices, checkpointStudio, awardDebut } from '../firstlook.js';
export { DEBUT_COINS };
const JUDGES = [
  { name: 'Miss Prim', color: 0xff5f9e },
  { name: 'Coco L.', color: 0xa66ae0 },
  { name: 'Mr. Chic', color: 0x5ba8ec },
];
const RUNWAY_MAX_MS = 8000; // idle grace, reset on each new star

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
    if (!params.pick) Object.assign(params, studioChoices(onboard().draft));
  }

  checkpoint() {
    if (!this.alive || this.leaving) return;
    checkpointStudio(this.params);
  }

  dispose() {
    this.alive = false;
    if (this.offRestore) this.offRestore();
    this.running = false;
  }

  build(W, H) {
    this.W = W; this.H = H;
    this.portrait = H > W * 0.95;
    if (!onboard().step) setStep('intro');
    const step = onboard().step;
    // a cloud save with progress turned up: this player isn't new after all
    this.offRestore = on('save:restored', () => {
      if (!this.alive) return;
      // Block late touch and animation callbacks during the scene cut.
      this.leaving = true;
      this.root.eventMode = 'none';
      goMenu();
    });
    this.resizeMode = 'scale';
    if (step === 'runway') {
      this.buildRunway();
      this.buildTopBar(step);
    } else {
      this.relayout = this.layoutStudio;
      this.layoutStudio(W, H);
      // The mirror and rack are already playable. The SDK adapter queues
      // this until loadingStop. Audio still waits for a real gesture.
      gameplayStart();
    }
  }

  // Rotation only replaces the controls. Keep the same SDK session and
  // draft, including when returning directly to the free outfit rack.
  layoutStudio(W, H) {
    if (this.leaving) return false;
    for (const child of this.root.removeChildren()) child.destroy({ children: true });
    this.box = null;
    this.W = W; this.H = H;
    this.portrait = H > W * 0.95;
    const step = onboard().step;
    this.tryDress = this.params.tryDress;
    this.buildStudio();
    if (step === 'gift') this.showDressPick();
    else this.showIntro();
    this.buildTopBar(step);
    return true;
  }

  // ------------------------------ shared bits ------------------------------

  buildTopBar(step) {
    const { W } = this;
    const bar = new PIXI.Container();
    if (step !== 'runway') {
      const from = Math.min(W / 2 - 54, W - 238);
      const rail = new PIXI.Graphics();
      rail.lineStyle(5, 0xffffff, 0.94).moveTo(from, 25).lineTo(from + 108, 25);
      if (step === 'gift') rail.lineStyle(3, PALETTE.pink).moveTo(from, 25).lineTo(from + 54, 25);
      bar.addChild(rail);
      const active = step === 'gift' ? 1 : 0;
      ['face', 'dress', 'crown'].forEach((icon, i) => {
        const node = new PIXI.Graphics();
        node.lineStyle(2, i === active ? PALETTE.pink : 0xffffff);
        node.beginFill(i < active ? 0x168f7c : 0xfffaff).drawCircle(0, 0, i === active ? 18 : 15).endFill();
        node.addChild(i < active ? makeIcon('check', 16, 0xffffff) : makeIcon(icon, i === active ? 23 : 19));
        node.position.set(from + i * 54, 25);
        bar.addChild(node);
      });
    }
    const skip = makeButton('Skip', {
      w: 80, h: 41, color: 0x945f9f, fontSize: 16,
      onTap: () => this.skip(),
    });
    skip.position.set(W - 53, 26);
    skip.hitArea = new PIXI.Rectangle(-42, -22, 84, 46);
    bar.addChild(skip);
    this.skipBtn = skip;
    this.root.addChild(bar);
    this.topBar = bar;
  }

  skip() {
    if (!this.alive || this.leaving || this.finaleStarted || onboard().done) return;
    this.leaving = true;
    this.root.eventMode = 'none';
    gameplayStop();
    if (onboard().step !== 'runway') this.commitLook();
    finishOnboarding(true);
    goMenu();
  }

  // Size the controls in screen units. Scaling the whole card down to fit
  // short phones made some of the original swatches barely 30 pixels across.
  studioLayout() {
    const { W, H } = this;
    const stacked = (this.portrait || W < 435) && H >= 320;
    const w = stacked ? Math.min(440, W - 28) : Math.min(484, Math.max(284, W * 0.53), W * 0.61);
    const h = Math.max(164, stacked ? Math.min(w * 0.92, H * 0.49) : Math.min(H - 78, w * 0.94, 406));
    const left = stacked ? W : Math.min(W - w - 28, 540);
    const x = stacked ? W / 2 : (W - w - 16) / 2;
    const panel = {
      x: stacked ? x : x + (left + w) / 2,
      y: stacked ? H - 20 - h / 2 : (H + 44) / 2,
      w, h, buttonH: clamp(h * 0.17, 44, 60),
    };
    const feetY = stacked ? panel.y - h / 2 - 24 : H - 24;
    const bubble = { w: Math.min(330, left - 12), h: feetY < 305 ? 36 : 60 };
    // Short embedded players can leave less than 130px above the rack.
    // Put the speech balloon alongside the mirror instead of shrinking both.
    if (stacked && feetY < 190) {
      const height = (feetY - 56) / 0.90;
      const start = 34 + height * 0.64;
      bubble.w = W - start - 12;
      bubble.side = { x: (start + W - 12) / 2, y: (feetY + 56 - bubble.h) / 2 };
      return { char: { x: 14 + height * 0.32, feetY, h: height }, panel, bubble };
    }
    const charH = Math.min(560, (feetY - 74 - bubble.h) / 0.86, left * 1.25);
    return { char: { x, feetY, h: charH }, panel, bubble };
  }

  buildStudio() {
    const { W, H } = this;
    const r = this.root;
    r.addChild(makeBackground(W, H, 0xffe3f1, 0xffb8dc, 0xffffff));
    this.L = this.studioLayout();
    // An illuminated dressing mirror. Draw once and keep it behind the
    // live character so the costume, ribbons and hands stay unobstructed.
    const { x, feetY, h } = this.L.char;
    const mirror = new PIXI.Graphics();
    mirror.position.set(x, feetY);
    const height = h * 0.90;
    const half = h * 0.32;
    const trim = clamp(h * 0.045, 8, 19);
    mirror.lineStyle(2, 0xe779a3).beginFill(0xff97b4);
    mirror.drawRoundedRect(-half, -height, half * 2, height + 10, half * 0.9).endFill();
    mirror.lineStyle(2, 0xfff3cb).beginFill(0xfff6fd);
    mirror.drawRoundedRect(-half + trim, -height + trim, (half - trim) * 2, height + 10 - trim * 2, half * 0.78).endFill();
    mirror.lineStyle(0);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const bx = side * (half - trim / 2);
        const by = -height * (0.26 + i * 0.114);
        mirror.beginFill(0xd16990, 0.65).drawCircle(bx, by + 1.5, trim * 0.35).endFill();
        mirror.beginFill(0xfff6be).drawCircle(bx, by, trim * 0.35).endFill();
        mirror.beginFill(0xffffff).drawCircle(bx, by - 1, trim * 0.26).endFill();
      }
      const sx = side * half * 0.62, sy = -height * (side < 0 ? 0.66 : 0.48);
      mirror.beginFill(0xffcf73).drawPolygon(starPoints(sx, sy, 4, trim * 0.6, trim * 0.18)).endFill();
      mirror.beginFill(0xffb0ce).drawPolygon(starPoints(sx + trim * 0.46, sy - trim * 0.75, 4, trim * 0.3, trim * 0.1)).endFill();
    }
    mirror.beginFill(0xce5898, 0.72).drawEllipse(0, 5, half, trim * 0.75).endFill();
    mirror.beginFill(0xffc4e4).drawEllipse(0, 1, half, trim * 0.75).endFill();
    mirror.beginFill(0xffffff, 0.78).drawEllipse(0, 0, half * 0.9, trim * 0.6).endFill();
    r.addChild(mirror);

    this.charLayer = r.addChild(new PIXI.Container());
    this.charLayer.eventMode = 'static';
    this.charLayer.interactiveChildren = false;
    this.charLayer.hitArea = new PIXI.Rectangle(x - half, feetY - height, half * 2, height);
    this.charLayer.cursor = 'pointer';
    this.charLayer.on('pointertap', () => {
      if (this.leaving) return;
      this.renderChar(false, this.pose === 'yay' ? 'peace' : 'yay');
      Sfx.sparkle();
      if (!reducedMotion()) floatHearts(x, feetY - h * 0.42, 3);
    });
    this.panelLayer = r.addChild(new PIXI.Container());
    this.bubbleLayer = r.addChild(new PIXI.Container());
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

  renderChar(intro = false, pose = this.tryDress ? 'hips' : 'wave') {
    const c = this.L.char;
    this.pose = pose;
    const ch = previewLook(this.charLayer, this.previewEq(), this.params.pick.skin, c.h, this.previewLook(), pose);
    ch.position.set(c.x, c.feetY);
    this.char = ch;
    this.charScale = c.h / 560;
    // Start visible, even on the first frame. Keep the reaction small so
    // the player's hair and accessories stay clear of the speech balloon.
    if (!reducedMotion()) {
      ch.scale.set(this.charScale * (intro ? 0.90 : 0.94));
      tween(ch.scale, { x: this.charScale, y: this.charScale }, 240, { ease: Ease.backOut });
    }
  }

  charMid() { const c = this.L.char; return { x: c.x, y: c.feetY - c.h * 0.5 }; }

  say(text, sub) {
    const { char, bubble } = this.L;
    const layer = this.bubbleLayer;
    if (layer.title === text && layer.hint === sub) return;
    layer.title = text;
    layer.hint = sub;
    const h = bubble.h;
    const caption = h > 36 && sub;
    layer.removeChildren().forEach(child => child.destroy({ children: true }));
    const title = new PIXI.Text(text, textStyle(caption ? 22 : 18, PALETTE.pinkDark, 0xffffff, 0));
    const hint = caption ? new PIXI.Text(sub, textStyle(15, 0x8651bd, 0xffffff, 0)) : null;
    const w = Math.min(bubble.w, Math.max(title.width, hint?.width || 0) + 36);
    const bg = new PIXI.Graphics();
    bg.beginFill(0xc2447c, 0.18).drawRoundedRect(-w/2 + 2, 5, w, h, 19).endFill();
    bg.lineStyle(3, PALETTE.pink).beginFill(0xffffff).drawRoundedRect(-w/2, 0, w, h, 19).endFill();
    const tail = bubble.side ? [-w/2+2, h/2-8, -w/2-10, h/2, -w/2+2, h/2+8] : [-10, h-2, 0, h+11, 10, h-2];
    bg.lineStyle(0).beginFill(0xffffff).drawPolygon(tail).endFill();
    bg.lineStyle({ width: 3, color: PALETTE.pink, join: PIXI.LINE_JOIN.ROUND });
    bg.moveTo(tail[0], tail[1]).lineTo(tail[2], tail[3]).lineTo(tail[4], tail[5]);
    layer.addChild(bg);
    for (const line of [title, hint]) {
      if (!line) continue;
      line.anchor.set(0.5);
      if (line.width > w - 20) line.scale.set((w - 20) / line.width);
      line.y = line === hint ? 42 : h / 2 - (caption ? 11 : 0);
      layer.addChild(line);
    }
    if (bubble.side) layer.position.copyFrom(bubble.side);
    else layer.position.set(char.x, char.feetY - char.h * 0.86 - h - 17);
  }

  newPanel(border = PALETTE.pink) {
    // Replace in place. The buttons are at their final hit coordinates
    // immediately, even if a player taps during the fade.
    if (this.box) this.box.destroy({ children: true });
    const P = this.L.panel;
    const box = this.box = this.panelLayer.addChild(new PIXI.Container());
    box.addChild(makePanel(P.w, P.h, { border }));
    box.position.set(P.x, P.y);
    if (!reducedMotion()) {
      box.alpha = 0.72;
      tween(box, { alpha: 1 }, 150);
    }
    return box;
  }

  studioButton(label, primary, onTap, icon) {
    const { w, h, buttonH } = this.L.panel;
    const small = Math.round((w - 46) * 0.36);
    const width = primary ? w - 46 - small : small;
    if (width < (primary ? 136 : 82)) icon = null;
    const button = makeButton(label, {
      w: width, h: buttonH, icon, color: primary ? PALETTE.mint : PALETTE.purple,
      fontSize: Math.min(primary ? 24 : 20, width / (primary ? 9.3 : 6.1)),
      onTap: () => { if (!this.leaving && !button.destroyed) onTap(); },
    });
    if (icon) {
      // Keep a clear gap after the icon even on the smallest phone.
      const start = -width / 2 + buttonH * 0.74 + 5;
      const end = width / 2 - 10;
      button.label.x = (start + end) / 2;
      if (button.label.width > end - start) button.label.scale.set((end - start) / button.label.width);
    }
    button.position.set(primary ? (small + 10) / 2 : (small - w) / 2 + 18, h / 2 - buttonH / 2 - 21);
    this.box.addChild(button);
    return button;
  }

  // ------------------------------ step 1: quick styling ------------------------------

  showIntro() {
    this.say('Your runway debut!', 'Pick your look or try Mix it!');
    const box = this.newPanel();
    const { pick } = this.params;
    const { w, h, buttonH } = this.L.panel;
    const top = -h / 2;
    const compact = h < 300;
    const labelHeight = h < 224 ? 5 : compact ? 22 : 30;
    const rowH = (h - 31 - buttonH - labelHeight * 2) / 3;
    const firstY = top + 8 + labelHeight + rowH / 2;
    const hairY = firstY + rowH * 2 + labelHeight - (compact ? 3 : 0);
    const skinGap = Math.min((w - 32) / 5, rowH * 1.24);
    const hairGap = (w - 28) / HAIRS.length;
    const skinR = Math.min(rowH, skinGap) * 0.38;
    const hairR = Math.min(rowH, hairGap) * 0.42;
    const skins = [], hair = [], portraits = [];

    const label = (txt, y) => {
      const t = new PIXI.Text(txt, textStyle(compact ? 15 : 18, PALETTE.text, 0xffffff, 0));
      t.anchor.set(0.5);
      t.position.set(0, y);
      box.addChild(t);
    };
    if (h >= 224) {
      label('Skin tone', firstY - rowH / 2 - labelHeight / 2 + 3);
      label('Hairstyle', hairY - rowH / 2 - labelHeight / 2);
    }

    // Hair portraits use the same one-per-frame queue and cache as the
    // wardrobe. Each preset includes its own dye and the selected skin.
    const refreshPortraits = () => {
      HAIRS.forEach((hp, i) => {
        const slot = portraits[i];
        slot.removeChildren().forEach(child => child.destroy({ children: true }));
        const it = byId[hp.id];
        const model = { skin: pick.skin, look: { ...save.look, hairDye: hp.dye } };
        slot.addChild(itemThumb(it, hairR * 2, () => makeIcon('hair', hairR * 1.4, it.p.c1), model));
      });
    };
    const refresh = () => {
      skins.forEach((ring, i) => { ring.visible = i === pick.skin; });
      hair.forEach((ring, i) => { ring.visible = i === pick.hair; });
    };

    // Use every pixel between swatches as part of the touch target.
    const swatch = (x, y, width, radius, color, rings, apply) => {
      const sw = box.addChild(new PIXI.Container());
      sw.position.set(x, y);
      sw.eventMode = 'static';
      sw.cursor = 'pointer';
      sw.interactiveChildren = false;
      sw.hitArea = new PIXI.Rectangle(-width / 2, -rowH / 2, width, rowH);
      const ring = sw.addChild(new PIXI.Graphics());
      ring.beginFill(0xf99809).drawCircle(0, 0, radius + 4).endFill();
      rings.push(ring);
      const disc = sw.addChild(new PIXI.Graphics());
      disc.lineStyle(2.5, 0xffffff).beginFill(color).drawCircle(0, 0, radius).endFill();
      sw.on('pointertap', () => {
        if (this.leaving) return;
        apply();
        this.checkpoint();
        refresh();
        Sfx.equip();
      });
      return sw;
    };

    SKINS.forEach((col, i) => {
      const sw = swatch((i % 5 - 2) * skinGap, firstY + Math.floor(i / 5) * rowH, skinGap, skinR, col, skins, () => {
        const changed = pick.skin !== i;
        pick.skin = i;
        pick.skinTapped = true;
        if (changed) {
          this.renderChar();
          refreshPortraits();
        }
      });
      sw.skinIndex = i;
      const gloss = sw.addChild(new PIXI.Graphics());
      gloss.beginFill(0xffffff, 0.35).drawEllipse(-skinR * 0.3, -skinR * 0.4, skinR * 0.4, skinR * 0.25).endFill();
      gloss.beginFill(0xff8fa8, 0.45);
      for (const side of [-1, 1]) gloss.drawCircle(side * skinR * 0.45, skinR * 0.3, skinR * 0.2);
      gloss.endFill();
    });
    HAIRS.forEach((hp, i) => {
      const sw = swatch((i - (HAIRS.length - 1) / 2) * hairGap, hairY, hairGap, hairR, 0xffe3f1, hair, () => {
        pick.hair = i;
        pick.hairTapped = true;
        this.renderChar(false, 'peace');
        this.say('Love this hair!', 'Ready to pick a free outfit?');
      });
      sw.hairIndex = i;
      portraits.push(sw.addChild(new PIXI.Container()));
    });

    // A complete look on the first tap. Cycle through the dresses without
    // repeats. Never shuffle skin, a chosen hairstyle or a pinned accessory.
    this.studioButton('Mix it!', false, () => {
      const i = (GIFTS.indexOf(this.tryDress) + 1) % GIFTS.length;
      if (!pick.hairTapped) pick.hair = (pick.hair + 1) % HAIRS.length;
      this.choosePair(i, false);
      this.checkpoint();
      refresh();
      this.renderChar(false, ['peace', 'hips', 'yay'][i]);
      this.say(byId[this.tryDress].name + '!', 'Keep mixing or pick your outfit');
      Sfx.equip();
    }, 'wand');
    this.studioButton('Pick my outfit', true, () => {
      this.checkpoint();
      setStep('gift');
      this.showDressPick();
      this.refreshDots('gift');
      Sfx.perfect();
    }, 'gift');
    refresh();
    refreshPortraits();
  }

  // Own only the final hairstyle, even if the player goes back several times.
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

  refreshDots(step) {
    if (this.topBar && !this.topBar.destroyed) this.topBar.destroy({ children: true });
    this.buildTopBar(step);
  }

  // ------------------------------ step 2: welcome gift ------------------------------

  choosePair(i, extra) {
    if (extra) this.params.pinned = true;
    if (!extra || !this.tryDress) this.tryDress = this.params.tryDress = GIFTS[i];
    if (extra || !this.params.pinned) this.params.extra = EXTRAS[i];
  }

  showDressPick() {
    const box = this.newPanel(PALETTE.gold);
    const { w, h, buttonH } = this.L.panel;
    const compact = h < 300;
    const header = compact ? 36 : 48;
    const title = new PIXI.Text('Your free outfit', textStyle(compact ? 18 : 23, PALETTE.pinkDark, 0xffffff, 0));
    title.anchor.set(0.5);
    title.y = -h / 2 + header / 2 + 3;
    box.addChild(title);
    const rings = [];
    const model = { eq: this.previewEq(), skin: this.params.pick.skin, look: this.previewLook() };
    const available = h - header - buttonH - 40;
    const colW = (w - 28) / 3;
    const cw = colW - 8;
    const dressH = available * 0.55;

    // Picking either row first suggests its partner immediately. Each
    // subsequent hair accessory choice sticks when changing the dress.
    [GIFTS, EXTRAS].forEach((row, rowIndex) => {
      const extra = rowIndex === 1;
      const ch = extra ? available - dressH : dressH;
      const cy = -h / 2 + header + (extra ? dressH + 6 : 0) + ch / 2;
      row.forEach((id, i) => {
        const it = byId[id];
        const card = box.addChild(new PIXI.Container());
        card.position.set((i - 1) * colW, cy);
        const plate = new PIXI.Graphics();
        plate.lineStyle(2, 0xf3c8e2).beginFill(lighten(it.p.c1, 0.8));
        plate.drawRoundedRect(-cw/2, -ch/2, cw, ch, 14).endFill();
        const ring = new PIXI.Graphics();
        ring.lineStyle(4, PALETTE.pink).beginFill(0xffefba);
        ring.drawRoundedRect(-cw/2, -ch/2, cw, ch, 14).endFill();
        const check = makeIcon('check', compact ? 16 : 22, 0x198463);
        check.position.set(cw/2 - 12, -ch/2 + 12);
        ring.addChild(check);
        rings.push([ring, id]);
        const showNames = h >= 224;
        const size = ch - (showNames ? 22 : 3);
        const icon = itemThumb(it, size, () => makeIcon(extra ? 'bow' : 'dress', Math.min(32, size), it.p.c1), model);
        card.addChild(plate, ring, icon);
        if (showNames) {
          icon.y = -9;
          const name = new PIXI.Text(it.name, textStyle(compact ? 12 : 14, PALETTE.text, 0xffffff, 0));
          name.anchor.set(0.5);
          name.y = ch/2 - 11;
          if (name.width > cw - 8) name.scale.set((cw - 8) / name.width);
          card.addChild(name);
        }
        card.itemId = id;
        card.eventMode = 'static';
        card.interactiveChildren = false;
        card.hitArea = new PIXI.Rectangle(-colW/2, -ch/2-3, colW, ch+6);
        card.cursor = 'pointer';
        card.on('pointertap', () => {
          if (this.leaving) return;
          this.choosePair(i, extra);
          this.checkpoint();
          this.renderChar(false, extra ? 'peace' : 'hips');
          refresh();
          Sfx.equip();
        });
      });
    });

    this.studioButton('Back', false, () => {
      this.checkpoint();
      setStep('intro');
      this.showIntro();
      this.refreshDots('intro');
    });
    const wear = this.studioButton('Wear both!', true, () => this.wearGift(this.tryDress));
    const hint = new PIXI.Text('Tap any piece', textStyle(compact ? 16 : 19, PALETTE.pinkDark, 0xffffff, 0));
    hint.anchor.set(0.5);
    hint.position.copyFrom(wear.position);
    box.addChild(hint);
    const refresh = () => {
      for (const [ring, id] of rings) ring.visible = id === this.tryDress || id === this.params.extra;
      wear.visible = !!this.tryDress;
      hint.visible = !wear.visible;
      if (wear.visible) this.say('Ready for the runway?', 'Keep both or try another mix');
      else this.say('Mix and match!', 'Try a dress or hair accessory');
    };
    refresh();
  }

  wearGift(id) {
    if (!GIFTS.includes(id) || !EXTRAS.includes(this.params.extra) || this.leaving) return;
    this.leaving = true;
    gameplayStop();
    this.commitLook();
    ownItem(id, 'onboard');
    ownItem(this.params.extra, 'onboard');
    save.eq.dress = id;
    save.eq.hat = this.params.extra;
    setStep('runway');
    Sfx.perfect();
    this.say('Runway time!');
    if (!reducedMotion()) {
      const m = this.charMid();
      sparkleBurst(m.x, m.y, { n: 18 });
      confetti(this.W, 28);
    }
    delay(reducedMotion() ? 80 : 370, () => { if (this.alive) G.go(OnboardingScene, this.params); });
  }

  // ------------------------------ step 3: runway debut ------------------------------

  resetLayout(W, H) {
    this.W = W; this.H = H;
    this.portrait = H > W * 0.95;
    this.root.position.set(0, 0);
    this.root.scale.set(1);
    this.root.hitArea = new PIXI.Rectangle(0, 0, W, H);
    killTweensOf(this.walkLayer);
    for (const layer of [this.topBar, this.runwayLayer]) {
      if (layer && !layer.destroyed) layer.destroy({ children: true });
    }
  }

  // Keep the scene, SDK session and swipe plug-in mounted. Rebuild only
  // the display on rotation so hit areas stay full size in either layout.
  resizeRunway(W, H) {
    if (!this.running || this.leaving) return false;
    const hits = this.sparks.map(sp => sp.hit);
    this.resetLayout(W, H);
    this.buildRunway(hits);
    this.buildTopBar('runway');
    return true;
  }

  buildRunway(hits) {
    const { W, H, portrait } = this;
    const r = this.runwayLayer = this.root.addChildAt(new PIXI.Container(), 0);
    const result = this.params.result;
    this.quiet = reducedMotion();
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

    // The crown sits below the dress in portrait and alongside her on
    // horizontal phones. Keep shoes and every touch target unobstructed.
    const path = this.path = debutPath(W, H, portrait);
    const feetY = portrait ? Math.min(H * 0.68, path.y - 106) : H * 0.79;
    const carpetY = feetY - 32;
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
    const compact = portrait && H < 660;
    const mini = portrait && H < 415;
    const bw = Math.min(portrait && !compact ? W * 0.84 : W - 122, 420);
    const bg2 = new PIXI.Graphics();
    bg2.beginFill(0xd1274b); bg2.drawRoundedRect(-bw / 2, -26, bw, 52, 26); bg2.endFill();
    bg2.lineStyle({ width: 3, color: 0xffd35c }); bg2.drawRoundedRect(-bw / 2, -26, bw, 52, 26); bg2.lineStyle(0);
    banner.addChild(bg2);
    const bt = new PIXI.Text('★ Runway debut ★', textStyle(Math.min(26, bw * 0.081), 0xffe08a, 0x8a1a30, 4));
    bt.anchor.set(0.5);
    banner.addChild(bt);
    const bannerY = portrait && !compact ? 82 : 30;
    banner.position.set(bannerY === 30 ? Math.min(W / 2, W - 110 - bw / 2) : W / 2, bannerY);
    if (compact) banner.scale.y = 0.85;
    banner.visible = !mini;
    r.addChild(banner);
    this.banner = banner;

    // Show earned stars only. The fallback for a player who simply
    // watches the show never fills the meter on their behalf.
    const mw = mini ? bw - 30 : Math.min(W * (portrait ? 0.72 : 0.5), 320);
    const meter = new PIXI.Container();
    const mg = new PIXI.Graphics();
    mg.beginFill(0x2a1030, 0.8); mg.drawRoundedRect(-mw / 2 - 4, -15, mw + 8, 30, 15); mg.endFill();
    meter.addChild(mg);
    const fill = new PIXI.Graphics();
    fill.beginFill(0xffd35c); fill.drawRoundedRect(0, 0, mw, 20, 10); fill.endFill();
    fill.beginFill(0xffffff, 0.45); fill.drawRoundedRect(4, 3, mw - 8, 6, 3); fill.endFill();
    fill.position.set(-mw / 2, -10);
    fill.scale.x = 0;
    meter.addChild(fill);
    const ml = new PIXI.Text('Star power  0/5', textStyle(16, 0xffffff, 0x5b2246, 4));
    ml.anchor.set(0.5);
    this.power = ml;
    meter.addChild(ml);
    const heart = makeIcon('heart', 34);
    heart.position.set(mw / 2 + 6, 0);
    meter.addChild(heart);
    if (mini) meter.position.set(banner.x - 6, bannerY);
    else meter.position.set(path.cx, portrait ? bannerY + 54 : Math.max(86, H * 0.32));
    r.addChild(meter);
    this.meter = meter;
    this.meterFill = fill;
    this.meterHeart = heart;

    this.walkLayer = new PIXI.Container();
    r.addChild(this.walkLayer);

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
    this.sparkLayer = r.addChild(new PIXI.Container());
    this.fxTop = new PIXI.Container();
    r.addChild(this.fxTop);

    // contestant: you
    const ch = Math.min((feetY - (portrait ? meter.y + 24 : 64)) / 0.94, H * 0.72, 490);
    this.rw = { x: portrait ? W / 2 : W * 0.205, feetY, h: ch };
    const pose = result ? { pose: 'yay', expr: 'happy' } : this.taps >= 2 ? { pose: 'peace', expr: 'wink' } : {};
    const me = createCharacter(save.eq, save.skin, { look: save.look, ...pose });
    const s = ch / 560;
    me.scale.set(s);
    me.position.set(this.rw.x, feetY);
    this.walkLayer.addChild(me);
    this.char = me;
    this.charScale = s;
    this.clapping = !result;
    if (result) {
      this.banner.visible = this.meter.visible = false;
      return;
    }

    const tag = this.trailHint = new PIXI.Text('Swipe or tap all 5 stars!', textStyle(24, 0xffffff, 0x881c50, 5));
    tag.anchor.set(0.5);
    const tagRoom = Math.min(portrait ? W - 20 : W * 0.57, 420);
    if (tag.width > tagRoom) tag.scale.set(tagRoom / tag.width);
    tag.position.set(path.cx, portrait ? (feetY + path.y - 44) / 2 : (meter.y + path.y - 28) / 2);
    this.sparkLayer.addChild(tag);

    // The first swipe works even while she walks in. Animate her layer
    // so switching pose mid-walk never strands the new model off stage.
    this.relayout = this.resizeRunway;
    this.startRound(hits);
    if (this.quiet || hits) return;
    Sfx.whoosh();
    this.walkLayer.x = -90 - this.rw.x;
    tween(this.walkLayer, { x: 0 }, 640, {
      ease: Ease.quadOut,
      onUpdate: (_, p) => {
        if (!this.alive || this.leaving) return;
        this.char.y = feetY - Math.abs(Math.sin(p * Math.PI * 3)) * 7;
        this.char.rotation = Math.sin(p * Math.PI * 2) * 0.035;
      },
    });
  }

  startRound(hits) {
    if (!hits) {
      this.running = true;
      this.roundT = this.taps = 0;
      this.chimeAt = this.t;
      gameplayStart();
    }
    const { nodes, radius } = this.path;
    // The path stays put between taps. Fingers can start at either end
    // or lift between stars without losing a streak.
    const ribbon = this.sparkLayer.addChild(new PIXI.Graphics());
    for (const [width, color] of [[13, 0x772054], [9, 0xff77bb], [4, 0xffefb2]]) {
      ribbon.lineStyle({ width, color, join: 'round' });
      ribbon.moveTo(nodes[0].x, nodes[0].y);
      for (const node of nodes.slice(1)) ribbon.lineTo(node.x, node.y);
    }
    this.sparks = nodes.map(({ x, y }, i) => {
      const sp = this.sparkLayer.addChild(new PIXI.Container());
      sp.position.set(x, y);
      sp.hitArea = new PIXI.Circle(0, 0, radius);
      sp.hit = !!hits?.[i];
      sp.eventMode = sp.hit ? 'none' : 'static';
      sp.cursor = 'pointer';
      sp.on('pointerdown', e => { if (e.button === 0) this.collect(sp); });
      const size = Math.min(radius - 4, 28);
      const g = sp.addChild(new PIXI.Graphics());
      g.beginFill(0x4d104a, 0.7).drawCircle(0, 4, size + 2).endFill()
        .lineStyle(3, 0xffffff).beginFill(0xdb2c81).drawCircle(0, 0, size).endFill()
        .lineStyle(2, 0xae4812).beginFill(0xffb01d).drawPolygon(starPoints(0, 2, 5, size * 0.84, size * 0.44)).endFill()
        .lineStyle(1.5, 0xfff6b0).beginFill(0xffe454).drawPolygon(starPoints(0, -1, 5, size * 0.84, size * 0.44)).endFill();
      const tick = sp.tick = new PIXI.Graphics();
      tick.lineStyle(3, 0xffefab).beginFill(0x168268).drawCircle(0, 0, size).endFill();
      tick.addChild(makeIcon('check', size * 1.3, 0xffffff));
      tick.visible = sp.hit;
      sp.addChild(tick);
      return sp;
    });
    this.updatePower();
    this.meterFill.scale.x = this.wow;
    this.traceLight = null;
    if (!this.quiet) {
      const light = this.sparkLayer.addChild(new PIXI.Graphics());
      light.visible = false;
      light.beginFill(0xffffff, 0.45).drawCircle(0, 0, 10).endFill();
      light.beginFill(0xffffff).drawPolygon(starPoints(0, 0, 4, 16, 4)).endFill();
      this.traceLight = light;
    }
  }

  sweep(ax, ay, bx, by) {
    for (const sp of this.sparks) {
      if (!sp.hit && sweepHit(ax, ay, bx, by, sp.x, sp.y, this.path.radius)) this.collect(sp);
    }
  }

  updatePower() {
    this.wow = this.taps / this.sparks.length;
    this.power.text = 'Star power  ' + this.taps + '/5';
    if (this.wow === 1) this.trailHint.text = 'Crown complete!';
  }

  collect(sp) {
    if (!this.running || this.leaving || sp.hit || sp.destroyed) return;
    sp.hit = sp.tick.visible = true;
    sp.eventMode = 'none';
    this.roundT = 0;
    const n = ++this.taps;
    this.updatePower();
    // Even a very fast sweep gets five distinct rising sounds.
    delay(this.chimeAt - this.t, () => { if (this.alive && !this.leaving) Sfx.star(n - 1); });
    this.chimeAt = Math.max(this.t, this.chimeAt) + 66;
    const pos = G.pt(sp.getGlobalPosition());
    sparkleBurst(pos.x, pos.y, { n: 9 });
    if (n === 2) this.strikePose('peace', 'wink');
    if (this.quiet) return;
    this.flash();
    killTweensOf(this.meterHeart.scale);
    this.meterHeart.scale.set(1.32);
    tween(this.meterHeart.scale, { x: 1, y: 1 }, 230, { ease: Ease.backOut });
    sp.scale.set(1.2);
    tween(sp.scale, { x: 1, y: 1 }, 220, { ease: Ease.backOut });
  }

  strikePose(pose, expr) {
    const ch = createCharacter(save.eq, save.skin, { look: save.look, pose, expr });
    ch.position.copyFrom(this.char.position);
    ch.scale.set(this.charScale);
    this.char.destroy({ children: true });
    this.char = this.walkLayer.addChild(ch);
    if (this.quiet) return;
    const k = this.charScale * 1.06;
    tween(ch.scale, { x: k, y: k }, 280, { ease: Ease.sineInOut, yoyo: true });
    const pos = G.pt(ch.getGlobalPosition());
    const offset = Math.min(this.rw.h * 0.26 + 18, this.rw.x - 32) * this.root.scale.x;
    const y = pos.y - this.rw.h * this.root.scale.y * 0.43;
    for (const sign of [-1, 1]) floatHearts(pos.x + sign * offset, y, 1);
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
    if (this.finaleStarted || !this.alive || this.leaving) return;
    this.finaleStarted = true;
    this.running = false;
    this.clapping = false;
    gameplayStop();
    this.skipBtn.eventMode = this.sparkLayer.eventMode = 'none';
    tween(this.skipBtn, { alpha: 0 }, 160);
    tween(this.sparkLayer, { alpha: 0 }, 180);
    tween(this.meter, { alpha: 0 }, 180);
    const { W, H } = this;
    if (this.quiet) this.banner.x = W / 2;
    else tween(this.banner, { x: W / 2 }, 210, { ease: Ease.quadOut });
    const wait = (ms) => new Promise((res) => delay(ms, res));
    Sfx.drum();
    await wait(190);
    if (!this.alive || this.leaving) return;

    // The average reflects the stars actually played, including a debut
    // with no taps. There is no opponent or fabricated win.
    const side = !this.portrait;
    const scores = debutScores(this.taps);
    this.rating = Math.round(scores.reduce((a, b) => a + b, 0) * 10 / 3) / 10;
    const row = new PIXI.Container();
    const judgeY = side ? Math.max(this.meter.y + 10, H * 0.38) : this.meter.y + 12;
    if (!side) row.scale.set(0.84);
    row.position.set(this.path.cx, judgeY);
    this.root.addChild(row);
    for (let i = 0; i < 3; i++) {
      if (!this.alive || this.leaving) return;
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
      row.addChild(card);
      Sfx.note(i);
      if (!this.quiet) {
        card.scale.set(0.1);
        tween(card.scale, { x: 1, y: 1 }, 220, { ease: Ease.backOut });
      }
      await wait(155);
    }
    if (!this.alive || this.leaving) return;

    Sfx.fanfare();
    happytime();
    confetti(G.W, 58);
    const message = this.rating === 10 ? 'Perfect 10!' : 'Fabulous!';
    const wt = new PIXI.Text(message, textStyle(Math.min(48, W * (side ? 0.078 : 0.115)), 0xffe08a, 0xc2447c, 7));
    wt.anchor.set(0.5);
    wt.position.set(row.x, this.path.y);
    const ww = wt.width;
    this.root.addChild(wt);
    if (!this.quiet) {
      wt.scale.set(0.6);
      tween(wt.scale, { x: 1, y: 1 }, 300, { ease: Ease.backOut });
    }
    const crown = new PIXI.Container();
    for (const sgn of [-1, 1]) {
      const ci = makeIcon('crown', 36);
      ci.position.set(wt.x + sgn * (ww / 2 + 26), wt.y);
      ci.rotation = sgn * 0.25;
      crown.addChild(ci);
      prizeGlow(ci, 43, 0xffe08a, 110);
    }
    crown.alpha = 0;
    this.root.addChild(crown);
    tween(crown, { alpha: 1 }, 180);
    this.strikePose('yay', 'happy');
    await wait(950);
    if (!this.alive || this.leaving) return;
    this.showReward(wt, crown, row);
  }

  showReward(wt, crown, row) {
    if (!this.alive || this.leaving || this.rewarded) return;
    const result = awardDebut();
    if (!result) return;
    this.rewarded = true;
    finishOnboarding();
    this.params.result = result;
    this.activity = debutActivity();
    // A rotation during judging may already have scaled the scene. Restore
    // full-size buttons as soon as the player can act again.
    if (this.root.scale.x !== 1 || this.root.x || this.root.y) {
      this.resizeReward(G.W, G.H);
      this.builtW = G.W;
      this.builtH = G.H;
      return;
    }
    for (const obj of [this.banner, wt, crown, row]) {
      if (obj && !obj.destroyed) tween(obj, { alpha: 0 }, 140);
    }
    this.drawReward(true);
  }

  resizeReward(W, H) {
    if (this.leaving) return false;
    for (const obj of this.root.removeChildren()) obj.destroy({ children: true });
    this.resetLayout(W, H);
    this.buildRunway();
    this.drawReward(false);
    return true;
  }

  drawReward(animate) {
    this.relayout = this.resizeReward;
    const { W, H, portrait, char } = this;
    const quiet = reducedMotion() || !animate;
    const { activity } = this;
    const result = this.params.result;
    const pw = 350, ph = activity ? 280 : 196;
    const stacked = portrait || W < 435;
    const hud = H >= 310;
    const k = Math.min(1.12, (stacked ? W - 24 : W * 0.60) / pw, (H - (hud ? 84 : 28)) / ph);
    const x = stacked ? W / 2 : W * 0.67;
    const y = stacked ? H - 18 - ph * k / 2 : (H + (hud ? 54 : 0)) / 2;
    // Short embeds fit the model beside the score inside the card.
    const inset = stacked && H - ph * k < 212;
    const place = (parent, obj, x, y) => {
      obj.position.set(x, y);
      return parent.addChild(obj);
    };

    // Keep the outfit centre stage instead of hiding it behind the prize.
    const dim = new PIXI.Graphics().beginFill(0x301041, 0.42).drawRect(0, 0, W, H).endFill();
    dim.eventMode = 'static';
    this.root.addChild(dim);
    const cx = inset ? x - 118 * k : stacked ? x : W * 0.19;
    const feet = inset ? y + (122 - ph / 2) * k : stacked ? y - ph * k / 2 - 24 : H - 32;
    const size = inset ? 124 * k : Math.min((feet - (hud ? 74 : 12)) / 0.86, W * 0.98, 460);
    const spot = new PIXI.Graphics();
    spot.beginFill(0xff9fcf, 0.6).drawEllipse(0, 4, size * 0.32, size * 0.047).endFill()
      .beginFill(0xffe3d9, 0.9).drawEllipse(0, 1, size * 0.27, size * 0.033).endFill();
    place(this.root, spot, cx, feet);
    this.root.addChild(char);
    killTweensOf(char.scale);
    const scale = size / 560;
    if (quiet) {
      char.position.set(cx, feet);
      char.scale.set(scale);
    } else {
      tween(char, { x: cx, y: feet }, 260);
      tween(char.scale, { x: scale, y: scale }, 260);
    }
    const box = place(this.root, new PIXI.Container(), x, y);
    box.addChild(makePanel(pw, ph, { border: PALETTE.gold }));
    if (inset) this.root.addChild(spot, char);
    const top = -ph / 2;
    const offset = inset ? 42 : 0;
    const maxWidth = pw - 40 - offset * 2;
    const text = (label, y, size, color) => {
      const t = new PIXI.Text(label, textStyle(size, color, 0xffffff, 0));
      t.anchor.set(0.5);
      if (t.width > maxWidth) t.scale.set(maxWidth / t.width);
      return place(box, t, offset, top + y);
    };
    const title = text(this.taps === 5 ? 'Perfect debut!' : 'Runway star!', 32, 29, 0xd72d76);
    if (!inset) {
      const trophy = place(box, makeIcon('trophy', 38), -title.width / 2 - 24, title.y);
      if (!quiet) prizeGlow(trophy, 43, 0xffbc32, 180);
      place(box, makeIcon('trophy', 38), -trophy.x, title.y);
    }
    const saved = result.slot >= 0 ? '  ·  Saved as Look ' + (result.slot + 1) : '';
    text(this.rating.toFixed(1) + ' / 10' + saved, 61, 17, 0x73399c);
    const prize = text('+' + DEBUT_COINS + ' coins', 93, 25, 0xa25b00);
    prize.x += 17;
    const coin = place(box, makeIcon('coin', 32), offset - prize.width / 2 - 5, prize.y);
    if (result.bonus) text('Level ' + level() + ' bonus  +' + fmt(result.bonus), 120, 17, 0x77389b);
    if (activity) {
      const button = makeButton(activity.label, {
        w: 304, h: 70, color: 0xe5317d, fontSize: 23, onTap: () => this.nextActivity(activity.go),
      });
      const face = button.label.parent;
      button.label.position.set(24, -14);
      const note = new PIXI.Text(activity.note, textStyle(15, 0xffffff, 0x972260, 3));
      note.anchor.set(0.5);
      if (note.width > 216) note.scale.set(216 / note.width);
      place(face, note, 24, 10);
      place(face, new PIXI.Graphics().beginFill(0xffebbf).drawCircle(0, 0, 26).endFill(), -113, -2);
      place(face, itemThumb(byId[activity.portrait.eq.hair], 50, () => makeIcon('heart', 28), activity.portrait), -113, -2);
      place(box, button, 0, top + 174);
    }
    const wardrobe = makeButton('Wardrobe', {
      w: 168, h: 48, icon: 'dress', color: 0x8953d5, fontSize: 19,
      onTap: () => this.nextActivity(async () => {
        const { WardrobeScene } = await import('./wardrobe.js');
        if (G.scene !== this) return;
        const debutItem = pickTarget();
        G.go(WardrobeScene, { cat: byId[debutItem]?.cat, debutItem });
      }),
    });
    place(box, wardrobe, -68, ph / 2 - 39);
    place(box, makeButton('Home', {
      w: 120, h: 48, color: 0x278981, fontSize: 19, onTap: () => this.nextActivity(goMenu),
    }), 92, ph / 2 - 39);
    box.scale.set(k * (quiet ? 1 : 0.92));
    // The total is already correct even when a player leaves mid-animation.
    this.hud = hud ? this.root.addChild(makeHUD(W)) : null;
    if (quiet) return;
    box.alpha = 0;
    tween(box, { alpha: 1 }, 140);
    tween(box.scale, { x: k, y: k }, 260, { ease: Ease.backOut });
    if (!hud) return;
    const targetHUD = this.hud;
    delay(310, () => {
      if (!this.alive || this.leaving || coin.destroyed) return;
      const p = G.pt(coin.getGlobalPosition());
      const target = targetHUD.coinTarget();
      const to = G.pt(this.root.toGlobal(new PIXI.Point(target.x, target.y)));
      coinFly(p.x, p.y, to.x, to.y, 8, () => !targetHUD.destroyed && targetHUD.bumpCoin());
    });
  }

  async nextActivity(open) {
    if (!this.alive || this.leaving) return;
    this.leaving = true;
    try {
      await open(this);
    } catch {
      // A failed lazy import on a weak connection mustn't trap the player.
      if (this.alive && G.scene === this) goMenu();
    }
  }

  // ------------------------------ frame update ------------------------------

  update(ms) {
    this.t += ms;
    if (this.char && !this.char.destroyed && this.char.charUpdate) this.char.charUpdate(ms);
    // runway
    if (this.crowd && !this.quiet) {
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
    if (this.running && !this.leaving) {
      this.roundT += ms;
      // A glint demonstrates the gesture along the existing ribbon without
      // covering any stars or blocking taps. It rests while the player acts.
      if (this.traceLight) {
        const p = (this.roundT % 2400 - 660) / 1260;
        this.traceLight.visible = this.wow < 1 && p >= 0 && p < 1;
        if (this.traceLight.visible) {
          const u = p * 4, i = Math.floor(u), a = this.sparks[i], b = this.sparks[i + 1];
          this.traceLight.position.set(a.x + (b.x - a.x) * (u - i), a.y + (b.y - a.y) * (u - i));
          this.traceLight.alpha = Math.sin(Math.PI * p);
        }
      }
      const cur = this.meterFill.scale.x;
      this.meterFill.scale.x = this.quiet ? this.wow : cur + (this.wow - cur) * Math.min(1, ms / 90);
      if (this.roundT >= (this.wow >= 1 ? 380 : RUNWAY_MAX_MS)) this.finale();
    }
  }
}
