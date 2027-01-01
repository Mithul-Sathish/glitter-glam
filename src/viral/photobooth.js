// Photo Booth: pick a pose, a backdrop, a frame and stickers (drag them
// around, tap to resize), then SNAP: a share card with the game title that
// can be saved as a PNG (where downloads are allowed) and comes with your
// challenge link to copy.

import { G } from '../game.js';
import { save, persist } from '../save.js';
import { emit } from '../events.js';
import { makeButton, makeBackground, makeIcon, iconButton, textStyle, PALETTE } from '../ui.js';
import { characterAtHeight } from '../character.js';
import { sparkleBurst, floatText } from '../effects.js';
import { tween, Ease, killTweensOf } from '../tween.js';
import { Sfx } from '../sound.js';
import { gameplayStart, gameplayStop } from '../portal.js';
import { darken, rand } from '../util.js';
import { themeById } from '../battle/themes.js';
import { CW, CH, BACKDROPS, FRAMES, STICKERS, POSES, buildCard, cardCanvas, drawBackdrop, drawFrame, drawSticker } from './card.js';
import { social, stylistName, lastResult, challengeLink } from './social.js';
import { openShareSheet } from './sharesheet.js';
import { bestThemeFor } from './challenge.js';

const MAX_STICKERS = 10;
const TABS = [
  { id: 'pose', name: 'Pose', icon: 'star' },
  { id: 'backdrop', name: 'Backdrop', icon: 'sparkle' },
  { id: 'sticker', name: 'Stickers', icon: 'heart' },
  { id: 'frame', name: 'Frame', icon: 'camera' },
];

// survives scene rebuilds (resize / rotate) during this visit
const state = { poseId: 'hips', backdrop: 'studio', frame: 'polaroid', stickers: [], tab: 'pose' };

function myAvatar() { return { eq: { ...save.eq }, skin: save.skin, look: { ...save.look } }; }

/** The challenge sent with a photo: your last score if you still wear that outfit, else your outfit's best theme. */
function photoChallenge(avatar) {
  const last = lastResult();
  const same = last && ['hair', 'dress', 'shoes', 'hat', 'neck', 'bag', 'special'].every((k) => (last.avatar.eq[k] || null) === (avatar.eq[k] || null));
  if (same && last.rating) return { theme: last.theme, rating: last.rating, mode: last.mode };
  return { theme: bestThemeFor(avatar).id, rating: 0, mode: 'booth' };
}

export class PhotoBoothScene {
  constructor(params) {
    this.params = params || {};
    this.t = 0;
    this.selected = null;
    this.drag = null;
  }

  build(W, H) {
    const r = this.root;
    this.W = W; this.H = H;
    const portrait = H > W * 0.95;
    this.portrait = portrait;
    r.addChild(makeBackground(W, H, 0xffd9ec, 0xe7c8ff));

    const back = iconButton('back', 46, PALETTE.pink, async () => {
      const { MenuScene } = await import('../scenes/menu.js');
      G.go(MenuScene);
    });
    back.position.set(34, 34);

    // ---- regions ----
    const short = H < 520;
    const snapH = short ? 52 : 62;
    let pv, ctl;
    if (portrait) {
      const cols = Math.max(4, Math.floor((W - 20) / 74));
      const rows = Math.ceil(STICKERS.length / cols);
      const trayH = rows * 78 + 8;
      const topY = 66;
      const pvH = Math.max(200, H - topY - 46 - trayH - snapH - 34);
      pv = { x: W / 2, y: topY + pvH / 2, h: pvH, w: W - 24 };
      ctl = { x: 10, y: topY + pvH + 10, w: W - 20, cols, trayTop: topY + pvH + 10 + 46, snapY: H - snapH / 2 - 12 };
    } else {
      const pvH = H - (short ? 24 : 40);
      pv = { x: Math.min(W * 0.3, pvH * 0.75 / 2 + 70), y: H / 2 + (short ? 4 : 10), h: pvH - (short ? 8 : 20), w: W * 0.5 };
      const left = pv.x + Math.min(pv.w, pv.h * 0.75) / 2 + 24;
      const cw = W - left - 16;
      const cols = Math.max(4, Math.floor(cw / 74));
      ctl = { x: left, y: short ? 54 : 86, w: cw, cols, trayTop: (short ? 54 : 86) + 46, snapY: H - snapH / 2 - (short ? 10 : 22) };
    }
    this.pv = pv;
    this.ctl = ctl;

    // title
    const title = new PIXI.Text('Photo Booth', {
      ...textStyle(portrait ? 34 : (short ? 28 : 40), 0xffffff, PALETTE.pinkDark, 7),
      fill: ['#ffffff', '#ffe0f0'], fillGradientType: 0,
    });
    title.anchor.set(0.5);
    title.position.set(portrait ? W / 2 : ctl.x + ctl.w / 2, portrait ? 34 : (short ? 26 : 42));
    r.addChild(title);
    this.title = title;

    // ---- preview ----
    const k = Math.min(pv.w / CW, pv.h / CH);
    this.k = k;
    const holder = new PIXI.Container();
    holder.position.set(pv.x - (CW * k) / 2, pv.y - (CH * k) / 2);
    holder.scale.set(k);
    const shadow = new PIXI.Graphics();
    shadow.beginFill(0x8a3060, 0.22);
    shadow.drawRoundedRect(8, 12, CW, CH, 10);
    shadow.endFill();
    holder.addChild(shadow);
    holder.rotation = -0.012;
    r.addChild(holder);
    this.holder = holder;
    this.rebuildCard();

    // ---- tabs ----
    this.tabsC = new PIXI.Container();
    r.addChild(this.tabsC);
    this.trayC = new PIXI.Container();
    r.addChild(this.trayC);
    this.buildTabs();
    this.buildTray();

    // ---- snap ----
    const snapW = Math.min(300, ctl.w * (portrait ? 0.62 : 0.6));
    const snap = makeButton('SNAP!', { w: snapW, h: snapH, color: PALETTE.gold, icon: 'camera', fontSize: short ? 22 : 26, onTap: () => this.snap() });
    snap.position.set(portrait ? W / 2 + 34 : ctl.x + ctl.w / 2 + 30, ctl.snapY);
    r.addChild(snap);
    tween(snap.scale, { x: 1.05, y: 1.05 }, 700, { yoyo: true, repeat: -1, ease: Ease.sineInOut, delay: 800 });
    const clear = iconButton('close', short ? 40 : 46, 0xb9a8b8, () => {
      if (!state.stickers.length) return;
      state.stickers = [];
      this.selected = null;
      this.rebuildCard();
      Sfx.whoosh && Sfx.whoosh();
    });
    clear.position.set(snap.x - snapW / 2 - (short ? 34 : 42), ctl.snapY);
    r.addChild(clear);
    const cl = new PIXI.Text('clear', textStyle(11, 0xffffff, 0x8a7090, 3));
    cl.anchor.set(0.5);
    cl.position.set(clear.x, clear.y + (short ? 26 : 30));
    r.addChild(cl);

    r.addChild(back);

    // drag handling on the stage
    r.eventMode = 'static';
    r.hitArea = new PIXI.Rectangle(0, 0, W, H);
    r.on('pointermove', (e) => this.onMove(e));
    r.on('pointerup', (e) => this.onUp(e));
    r.on('pointerupoutside', (e) => this.onUp(e));
    // The DOM share sheet survives rotation along with the editor params.
    if (!this.params.sharing) gameplayStart();
  }

  // ------------------------------------------------------------ card
  rebuildCard() {
    if (this.card && !this.card.destroyed) this.card.destroy({ children: true });
    const nm = stylistName();
    this.card = buildCard({
      avatar: myAvatar(), poseId: state.poseId, backdrop: state.backdrop, frame: state.frame,
      line1: nm ? `${nm}'s look` : 'My look ♥', line2: 'Can you beat my look?', stickers: [],
    });
    this.holder.addChild(this.card);
    // live stickers (draggable) go on the card's sticker layer
    this.stickerViews = [];
    for (const s of state.stickers) this.addStickerView(s);
    this.select(null);
  }

  addStickerView(s) {
    const v = drawSticker(s.id);
    v.position.set(s.x, s.y);
    v.scale.set(s.s);
    v.rotation = s.r;
    v.eventMode = 'static';
    v.cursor = 'grab';
    v.hitArea = new PIXI.Circle(0, 0, v.hitR);
    v.data = s;
    v.on('pointerdown', (e) => {
      e.stopPropagation();
      const p = this.card.toLocal(e.global);
      this.drag = { v, dx: v.x - p.x, dy: v.y - p.y, moved: 0, x0: e.global.x, y0: e.global.y, wasSel: this.selected === v };
      this.select(v);
    });
    this.card.stickerLayer.addChild(v);
    this.stickerViews.push(v);
    return v;
  }

  select(v) {
    if (this.selRing && !this.selRing.destroyed) this.selRing.destroy({ children: true });
    this.selRing = null;
    this.selected = v;
    if (!v) return;
    const ring = new PIXI.Container();
    const g = new PIXI.Graphics();
    const rr = v.hitR * v.scale.x + 8;
    g.lineStyle({ width: 4, color: 0xffffff, alpha: 0.95 });
    for (let i = 0; i < 16; i++) {
      const a0 = (i / 16) * Math.PI * 2, a1 = a0 + Math.PI / 16;
      g.moveTo(Math.cos(a0) * rr, Math.sin(a0) * rr);
      g.arc(0, 0, rr, a0, a1);
    }
    ring.addChild(g);
    // delete handle
    const del = new PIXI.Container();
    const dg = new PIXI.Graphics();
    dg.beginFill(0xe8263f);
    dg.drawCircle(0, 0, 19);
    dg.endFill();
    dg.lineStyle({ width: 3, color: 0xffffff });
    dg.drawCircle(0, 0, 19);
    dg.moveTo(-7, -7); dg.lineTo(7, 7); dg.moveTo(7, -7); dg.lineTo(-7, 7);
    del.addChild(dg);
    del.position.set(rr * 0.72, -rr * 0.72);
    del.eventMode = 'static';
    del.cursor = 'pointer';
    del.hitArea = new PIXI.Circle(0, 0, 26);
    del.on('pointerdown', (e) => {
      e.stopPropagation();
      Sfx.pop();
      state.stickers = state.stickers.filter((s) => s !== v.data);
      this.stickerViews = this.stickerViews.filter((x) => x !== v);
      this.select(null);
      v.destroy({ children: true });
    });
    ring.addChild(del);
    ring.position.copyFrom(v.position);
    this.card.stickerLayer.addChild(ring);
    this.selRing = ring;
  }

  onMove(e) {
    const d = this.drag;
    if (!d || d.v.destroyed) return;
    d.moved = Math.max(d.moved, Math.hypot(e.global.x - d.x0, e.global.y - d.y0));
    if (d.moved < 6) return;
    const p = this.card.toLocal(e.global);
    const x = Math.max(20, Math.min(CW - 20, p.x + d.dx));
    const y = Math.max(20, Math.min(CH - 20, p.y + d.dy));
    d.v.position.set(x, y);
    d.v.data.x = x; d.v.data.y = y;
    if (this.selRing) this.selRing.position.set(x, y);
  }

  onUp() {
    const d = this.drag;
    this.drag = null;
    if (!d || d.v.destroyed) return;
    if (d.moved < 6 && d.wasSel) {
      // tap a selected sticker: next size (and a little tilt)
      const sizes = [1, 1.35, 1.7, 0.7];
      const i = sizes.findIndex((s) => Math.abs(s - d.v.data.s) < 0.01);
      d.v.data.s = sizes[(i + 1) % sizes.length];
      d.v.data.r = rand(-0.35, 0.35);
      Sfx.pop();
      killTweensOf(d.v.scale);
      tween(d.v.scale, { x: d.v.data.s, y: d.v.data.s }, 260, { ease: Ease.backOut });
      d.v.rotation = d.v.data.r;
      this.select(d.v);
    }
  }

  // ------------------------------------------------------------ controls
  buildTabs() {
    this.tabsC.removeChildren().forEach((c) => c.destroy({ children: true }));
    const { ctl } = this;
    const n = TABS.length, gap = 6;
    const tw = Math.min(128, (ctl.w - gap * (n - 1)) / n), th = 38;
    const x0 = ctl.x + ctl.w / 2 - (n * tw + (n - 1) * gap) / 2 + tw / 2;
    TABS.forEach((t, i) => {
      const on = state.tab === t.id;
      const c = new PIXI.Container();
      const g = new PIXI.Graphics();
      g.beginFill(on ? PALETTE.pink : 0xffffff, on ? 1 : 0.85);
      g.drawRoundedRect(-tw / 2, -th / 2, tw, th, th / 2);
      g.endFill();
      g.lineStyle({ width: 2.5, color: on ? 0xffffff : 0xf3b8d6 });
      g.drawRoundedRect(-tw / 2, -th / 2, tw, th, th / 2);
      c.addChild(g);
      const ic = makeIcon(t.icon, 17, on ? 0xffffff : PALETTE.pink);
      const lb = new PIXI.Text(t.name, textStyle(15, on ? 0xffffff : PALETTE.pinkDark, on ? darken(PALETTE.pink, 0.3) : 0xffffff, on ? 3 : 0));
      lb.anchor.set(0, 0.5);
      const total = 22 + lb.width;
      const sc = total > tw - 12 ? (tw - 12) / total : 1;
      ic.position.set((-total / 2 + 8) * sc, 0);
      lb.position.set((-total / 2 + 21) * sc, 0);
      lb.scale.set(sc);
      ic.scale.set(sc);
      c.addChild(ic, lb);
      c.position.set(x0 + i * (tw + gap), ctl.y + th / 2);
      c.eventMode = 'static';
      c.cursor = 'pointer';
      c.on('pointertap', () => {
        if (state.tab === t.id) return;
        Sfx.tap();
        state.tab = t.id;
        this.buildTabs();
        this.buildTray();
      });
      this.tabsC.addChild(c);
    });
  }

  buildTray() {
    this.trayC.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.trayChars = [];
    const { ctl } = this;
    const cell = 70, gap = 6;
    let items;
    if (state.tab === 'pose') items = POSES.map((p) => ({ id: p.id, label: p.name, on: state.poseId === p.id }));
    else if (state.tab === 'backdrop') items = BACKDROPS.map((b) => ({ id: b.id, label: b.name, on: state.backdrop === b.id }));
    else if (state.tab === 'frame') items = FRAMES.map((f) => ({ id: f.id, label: f.name, on: state.frame === f.id }));
    else items = STICKERS.map((s) => ({ id: s.id, label: '', on: false }));
    const cols = Math.min(ctl.cols, items.length);
    const rowW = cols * cell + (cols - 1) * gap;
    const x0 = ctl.x + ctl.w / 2 - rowW / 2 + cell / 2;
    const av = myAvatar();
    items.forEach((it, i) => {
      const c = new PIXI.Container();
      c.position.set(x0 + (i % cols) * (cell + gap), ctl.trayTop + Math.floor(i / cols) * (cell + 8) + cell / 2);
      const g = new PIXI.Graphics();
      g.beginFill(0xffffff, 0.95);
      g.drawRoundedRect(-cell / 2, -cell / 2, cell, cell, 16);
      g.endFill();
      g.lineStyle({ width: it.on ? 4 : 2, color: it.on ? PALETTE.pink : 0xf0c8de });
      g.drawRoundedRect(-cell / 2, -cell / 2, cell, cell, 16);
      g.lineStyle(0);
      c.addChild(g);
      const inner = new PIXI.Container();
      const m = new PIXI.Graphics();
      m.beginFill(0xffffff);
      m.drawRoundedRect(-cell / 2 + 4, -cell / 2 + 4, cell - 8, cell - 8, 12);
      m.endFill();
      c.addChild(m);
      inner.mask = m;
      c.addChild(inner);
      if (state.tab === 'pose') {
        const P = POSES.find((p) => p.id === it.id);
        // head to hips (hair top y -476 just inside the cell), so the pose's arms show above the label
        const ch = characterAtHeight(av.eq, av.skin, 100, { look: av.look, pose: P.pose });
        ch.position.set(0, cell / 2 + 21);
        ch.rotation = P.tilt;
        inner.addChild(ch);
      } else if (state.tab === 'backdrop') {
        const b = drawBackdrop(it.id);
        b.scale.set((cell - 8) / CW * 1.0);
        b.position.set(-cell / 2 + 4, -cell / 2 + 4 - ((CH - CW) / 2) * b.scale.y);
        inner.addChild(b);
      } else if (state.tab === 'frame') {
        const bg = new PIXI.Graphics();
        bg.beginFill(0xffd9ec);
        bg.drawRect(0, 0, CW, CH);
        bg.endFill();
        const f = drawFrame(it.id);
        const holder = new PIXI.Container();
        holder.addChild(bg, f);
        const sc = (cell - 14) / CH;
        holder.scale.set(sc);
        holder.position.set(-(CW * sc) / 2, -(CH * sc) / 2);
        inner.addChild(holder);
      } else {
        const st = drawSticker(it.id, 52);
        const sw = st.width;
        if (sw > cell - 10) st.scale.set((cell - 10) / sw);
        inner.addChild(st);
      }
      if (it.label) {
        const lb = new PIXI.Text(it.label, textStyle(11, 0xffffff, PALETTE.pinkDark, 3));
        lb.anchor.set(0.5);
        lb.y = cell / 2 - 9;
        if (lb.width > cell - 4) lb.scale.set((cell - 4) / lb.width);
        c.addChild(lb);
      }
      c.eventMode = 'static';
      c.cursor = 'pointer';
      c.on('pointertap', () => this.pick(it.id, c));
      this.trayC.addChild(c);
    });
    if (state.tab === 'sticker') {
      const rows = Math.ceil(items.length / cols);
      const hint = new PIXI.Text('Drag stickers · tap one twice to resize', textStyle(12, 0xffffff, 0x8a7090, 3));
      hint.anchor.set(0.5);
      hint.position.set(ctl.x + ctl.w / 2, ctl.trayTop + rows * (cell + 8) - 2);
      if (this.portrait) hint.visible = ctl.trayTop + rows * (cell + 8) + 6 < ctl.snapY - 30;
      this.trayC.addChild(hint);
    }
  }

  pick(id, cellView) {
    Sfx.tap();
    tween(cellView.scale, { x: 1.12, y: 1.12 }, 90, { yoyo: true, repeat: 1 });
    if (state.tab === 'pose') state.poseId = id;
    else if (state.tab === 'backdrop') state.backdrop = id;
    else if (state.tab === 'frame') state.frame = id;
    else {
      if (state.stickers.length >= MAX_STICKERS) {
        floatText(this.pv.x, this.pv.y, `Max ${MAX_STICKERS} stickers!`, { size: 20 });
        return;
      }
      const s = { id, x: rand(90, CW - 90), y: rand(120, CH * 0.62), s: 1, r: rand(-0.3, 0.3) };
      state.stickers.push(s);
      const v = this.addStickerView(s);
      v.scale.set(0);
      tween(v.scale, { x: 1, y: 1 }, 320, { ease: Ease.backOut });
      this.select(v);
      Sfx.pop();
      const gp = G.pt(v.getGlobalPosition());
      sparkleBurst(gp.x, gp.y, { n: 8, power: 0.7 });
      return;
    }
    this.rebuildCard();
    this.buildTray();
    const gp = G.pt(this.holder.getGlobalPosition());
    sparkleBurst(gp.x + (CW * this.k) / 2, gp.y + (CH * this.k) / 2, { n: 12, power: 1 });
  }

  // ------------------------------------------------------------ snap
  snap() {
    if (this.snapping) return;
    this.snapping = true;
    this.select(null);
    Sfx.shutter ? Sfx.shutter() : Sfx.clap();
    const canvas = cardCanvas(this.card);
    const flash = new PIXI.Graphics();
    flash.beginFill(0xffffff);
    flash.drawRect(0, 0, this.W, this.H);
    flash.endFill();
    this.root.addChild(flash);
    tween(flash, { alpha: 0 }, 450, { onDone: () => !flash.destroyed && flash.destroy() });
    const s = social();
    s.snaps++;
    persist();
    emit('photo:snap', { pose: state.poseId, backdrop: state.backdrop, frame: state.frame, stickers: state.stickers.length });
    setTimeout(() => {
      this.snapping = false;
      if (G.scene?.params !== this.params) return;
      if (!canvas) { floatText(this.W / 2, this.H / 2, 'Photos are not supported here', { size: 20 }); return; }
      const avatar = myAvatar();
      const ch = photoChallenge(avatar);
      const th = themeById[ch.theme];
      this.params.sharing = true;
      gameplayStop();
      openShareSheet({
        kind: 'photo',
        onClose: () => {
          delete this.params.sharing;
          if (G.scene?.params === this.params) gameplayStart();
        },
        title: 'Picture perfect!',
        sub: ch.rating ? `Your link challenges friends to beat your ${ch.rating.toFixed(1)} ★ in ${th ? th.name : 'a Style Battle'}.` : `Your link challenges friends to battle your look in ${th ? th.name : 'a Style Battle'}.`,
        canvas,
        askName: true,
        link: () => challengeLink(avatar, ch),
        shareText: (l) => `Can you beat my look in Glitter & Glam? ${l}`,
        filename: 'glitter-glam-photo.png',
      });
    }, 380);
  }

  update(ms) {
    this.t += ms;
    if (this.card && this.card.char && !this.card.char.destroyed) this.card.char.charUpdate(ms);
  }
}
