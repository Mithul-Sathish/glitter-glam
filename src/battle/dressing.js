// Style Battle — the timed dressing phase. A compact dress-up: category tabs,
// a scrolling rack of the items you own plus this round's free loaners, your
// character in a spotlight, a live THEME MATCH meter, a big ticking clock.

import { emit } from '../events.js';
import { G } from '../game.js';
import { save } from '../save.js';
import { CATS, byId, isMythic } from '../items.js';
import { makeButton, makeIcon, iconButton, textStyle, rarityStars, PALETTE } from '../ui.js';
import { previewLook } from '../lookpreview.js';
import { itemThumb } from '../thumbs.js';
import { sparkleBurst, floatText, floatHearts } from '../effects.js';
import { tween, Ease, killTweensOf } from '../tween.js';
import { Sfx } from '../sound.js';
import { clamp, darken, lighten, starPoints } from '../util.js';
import { themeScore, matchStars, itemMatch } from './themes.js';
import { timerBubble, playerToken, themePill, stamp } from './widgets.js';

const CORE = ['dress', 'hair', 'shoes'];
const TAB_ORDER = ['dress', 'hair', 'shoes', 'hat', 'neck', 'bag', 'special'];

export class DressingUI {
  constructor(scene) {
    this.scene = scene;
    this.room = scene.room;
    this.theme = this.room.theme;
    this.alive = true;
    this.root = new PIXI.Container();
    this.lockedIn = false;
    this.total = Math.max(1, this.room.timeLeft());
    this.lastSec = -1;
    this.firstTip = scene.room.opts.firstBattle;
    const me = scene.me();
    this.skin = me.avatar.skin;
    this.look = me.avatar.look;
    this.eq = { hair: null, dress: null, shoes: null, hat: null, neck: null, bag: null, special: null, ...me.avatar.eq };
    // never start in something you don't own (e.g. an old save), cores must be filled
    this.rack = new Set(this.room.rack);
    this.categories = new Map();
    this.grids = new Map();
    for (const cat of Object.keys(this.eq)) if (this.eq[cat] && !this.available(this.eq[cat])) this.eq[cat] = null;
    for (const cat of CORE) if (!this.eq[cat]) { const it = this.itemsFor(cat)[0]; if (it) this.eq[cat] = it.id; }
    this.cat = 'dress';
    this.hints = this.firstTip ? 3 : 2;
    this.hintId = null;
    this.score = themeScore(this.eq, this.theme, this.look).score;
    this.build();
    this.room.updateLook(this.avatar());
    emit('battle:dressing', { ui: this });
  }

  available(id) { return save.owned.includes(id) || this.rack.has(id); }
  avatar() { return { eq: { ...this.eq }, skin: this.skin, look: this.look }; }

  itemsFor(cat) {
    if (this.categories.has(cat)) return this.categories.get(cat);
    const ids = new Set([...save.owned, ...this.rack]);
    const list = CATS.some((c) => c.id === cat) ? [...ids].map((id) => byId[id]).filter((it) => it && it.cat === cat) : [];
    // loaners first, then the rarest owned pieces
    list.sort((a, b) => (this.rack.has(b.id) - this.rack.has(a.id)) || (b.rar - a.rar) || (b.price - a.price));
    this.categories.set(cat, list);
    return list;
  }

  // ------------------------------------------------------------ layout
  build() {
    const { W, H, portrait } = this.scene;
    const r = this.root;
    const short = H < 520;
    this.short = short;

    // ---- top bar ----
    const pill = themePill(this.theme, short ? 16 : 18, portrait ? W - 150 : W * 0.4);
    pill.position.set(portrait ? W / 2 : 84 + pill.pillW / 2, 32);
    r.addChild(pill);
    this.timer = timerBubble(short ? 24 : 28);
    this.timer.position.set(W - 40, 36);
    r.addChild(this.timer);
    const hint = new PIXI.Text('Think: ' + this.theme.hint, textStyle(short ? 13 : 14, 0xffffff, 0x3a1030, 4));
    hint.anchor.set(0.5);
    hint.position.set(portrait ? W / 2 : pill.x, portrait ? 72 : 66);
    if (hint.width > (portrait ? W - 20 : W * 0.44)) hint.scale.set((portrait ? W - 20 : W * 0.44) / hint.width);
    r.addChild(hint);

    // ready strip: one token per stylist
    const strip = new PIXI.Container();
    this.tokens = {};
    const players = this.room.players;
    const tr = short ? 10 : 12, tgap = tr * 2 + 6;
    players.forEach((p, i) => {
      const tk = playerToken(p, tr);
      tk.x = i * tgap;
      tk.setReady(p.ready);
      strip.addChild(tk);
      this.tokens[p.id] = tk;
    });
    this.readyLabel = new PIXI.Text('', textStyle(short ? 12 : 13, 0xffffff, 0x3a1030, 3));
    this.readyLabel.anchor.set(0, 0.5);
    this.readyLabel.x = players.length * tgap - tr + 4;
    strip.addChild(this.readyLabel);
    strip.pivot.x = (players.length * tgap + 60) / 2 - tr;
    strip.position.set(portrait ? W / 2 : W * 0.72, portrait ? 102 : 32);
    if (!portrait) strip.position.x = Math.min(W - 80 - (players.length * tgap + 60) / 2, Math.max(pill.x + pill.pillW / 2 + 20 + (players.length * tgap + 60) / 2, W * 0.66));
    r.addChild(strip);
    this.updateReadyLabel();

    // ---- areas ----
    if (portrait) {
      const rows = H >= 700 ? 2 : 1;
      const cardH = 108;
      const panelH = 64 + rows * (cardH + 8) + 74;
      this.panel = { x: 0, y: H - panelH, w: W, h: panelH, rows, axis: 'x', cardW: 92, cardH };
      const top = 124, bottom = this.panel.y - 6;
      this.charArea = { x: W * 0.44, feet: bottom - 4, h: clamp(bottom - top - 12, 120, 380) };
      this.meterPos = { x: W - 34, y: top + 42, h: Math.min(180, bottom - top - 130) };
      // short phones: keep the hint wand's "HINT ×n" label above the clothes panel
      this.meterPos.h = Math.max(90, Math.min(this.meterPos.h, this.panel.y - this.meterPos.y - 122));
    } else {
      const x0 = Math.max(W * 0.46, 300);
      const y0 = short ? 58 : 66;
      this.panel = { x: x0, y: y0, w: W - x0 - 8, h: H - y0 - 6, axis: 'y', cardW: short ? 86 : 116, cardH: short ? 100 : 130 };
      const cx = (x0 - 50) / 2 + 6;
      this.charArea = { x: cx, feet: H - 16, h: clamp(H - (short ? 96 : 112), 140, 520) };
      this.meterPos = { x: x0 - 30, y: y0 + 34, h: Math.min(200, H - y0 - 150) };
    }

    // spotlight + pedestal
    const ca = this.charArea;
    const spot = new PIXI.Graphics();
    spot.beginFill(0xfff3c0, 0.12);
    spot.drawPolygon([ca.x - 24, ca.feet - ca.h * 1.2, ca.x + 24, ca.feet - ca.h * 1.2, ca.x + ca.h * 0.38, ca.feet, ca.x - ca.h * 0.38, ca.feet]);
    spot.endFill();
    spot.beginFill(0xffffff, 0.22);
    spot.drawEllipse(ca.x, ca.feet + 2, ca.h * 0.3, ca.h * 0.06);
    spot.endFill();
    r.addChild(spot);
    this.charLayer = new PIXI.Container();
    r.addChild(this.charLayer);
    this.renderChar(false);

    this.buildMeter();
    this.buildPanel();

    // red urgency vignette
    this.vignette = new PIXI.Graphics();
    for (let i = 0; i < 10; i++) {
      this.vignette.lineStyle({ width: 6, color: 0xe8263f, alpha: 0.11 * (1 - i / 10) });
      this.vignette.drawRect(i * 6 + 3, i * 6 + 3, W - i * 12 - 6, H - i * 12 - 6);
    }
    this.vignette.alpha = 0;
    r.addChild(this.vignette);
  }

  renderChar(pop = true) {
    const ca = this.charArea;
    const ch = previewLook(this.charLayer, this.eq, this.skin, ca.h, this.look);
    ch.position.set(ca.x, ca.feet);
    this.ch = ch;
    this.chScale = ch.scale.x;
    if (pop) {
      ch.scale.set(this.chScale * 1.07, this.chScale * 0.94);
      tween(ch.scale, { x: this.chScale, y: this.chScale }, 380, { ease: Ease.elasticOut });
    }
  }

  // ---- theme match meter (5 stars stacked, filling from the bottom) ----
  buildMeter() {
    const { x, y, h } = this.meterPos;
    const c = new PIXI.Container();
    c.position.set(x, y);
    const bw = 44;
    const bg = new PIXI.Graphics();
    bg.beginFill(0x2a0f3a, 0.55);
    bg.drawRoundedRect(-bw / 2, -22, bw, h + 44, 22);
    bg.endFill();
    bg.lineStyle({ width: 2, color: 0xffffff, alpha: 0.5 });
    bg.drawRoundedRect(-bw / 2, -22, bw, h + 44, 22);
    c.addChild(bg);
    const lbl = new PIXI.Text('MATCH', textStyle(11, 0xffe08a, 0x3a1030, 3));
    lbl.anchor.set(0.5);
    lbl.y = -34;
    c.addChild(lbl);
    this.meterStars = [];
    const size = Math.min(30, h / 5.6);
    for (let i = 0; i < 5; i++) {
      const sy = h - (i + 0.5) * (h / 5);
      const s = new PIXI.Container();
      const e = new PIXI.Graphics();
      e.beginFill(0xffffff, 0.2);
      e.drawPolygon(starPoints(0, 0, 5, size / 2, size / 4.2));
      e.endFill();
      const f = new PIXI.Graphics();
      f.beginFill(0xffd35c);
      f.drawPolygon(starPoints(0, 0, 5, size / 2, size / 4.2));
      f.endFill();
      f.beginFill(0xffffff, 0.6);
      f.drawCircle(-size * 0.12, -size * 0.14, size * 0.08);
      f.endFill();
      const m = new PIXI.Graphics();
      f.mask = m;
      s.addChild(e, f, m);
      s.meta = { f, m, size };
      s.position.set(0, sy);
      c.addChild(s);
      this.meterStars.push(s);
    }
    this.meterWord = new PIXI.Text('', textStyle(12, 0xffffff, 0x3a1030, 3));
    this.meterWord.anchor.set(0.5);
    this.meterWord.y = h + 36;
    c.addChild(this.meterWord);
    this.root.addChild(c);
    this.meter = c;
    // stylist hint: points at the piece that would lift the match the most
    const hb = new PIXI.Container();
    const wandY = Math.min(y + h + 78, this.panel.axis === 'x' ? this.panel.y - 44 : this.scene.H - 44);
    // Fit the meter above the wand while keeping the touch target full size.
    if (wandY < y + h + 78) c.scale.set(Math.max(0.5, (wandY - y - 32) / (h + 46)));
    hb.position.set(x, wandY);
    this.hintBtn = hb;
    this.root.addChild(hb);
    this.drawHintBtn();
    this.meterVal = 0;
    this.setMeter(matchStars(this.score), false);
  }

  drawHintBtn() {
    const hb = this.hintBtn;
    hb.removeChildren().forEach((c) => c.destroy({ children: true }));
    const on = this.hints > 0 && !this.lockedIn;
    const b = iconButton('wand', 42, on ? PALETTE.purple : 0xb9a8b8, () => this.useHint());
    b.alpha = on ? 1 : 0.6;
    hb.addChild(b);
    const t = new PIXI.Text(`HINT ×${this.hints}`, textStyle(11, 0xffffff, 0x3a1030, 3));
    t.anchor.set(0.5);
    t.y = 32;
    hb.addChild(t);
  }

  useHint() {
    if (this.lockedIn || this.hints <= 0) return;
    let best = null;
    for (const cat of TAB_ORDER) {
      for (const it of this.itemsFor(cat)) {
        if (this.eq[cat] === it.id) continue;
        const gain = themeScore({ ...this.eq, [cat]: it.id }, this.theme, this.look).score - this.score;
        if (!best || gain > best.gain || (gain === best.gain && cat === this.cat)) best = { it, gain };
      }
    }
    const ca = this.charArea;
    if (!best || best.gain <= 0) {
      floatText(ca.x, ca.feet - ca.h * 0.9, 'Looking perfect!', { size: 26, fill: 0xffe08a });
      Sfx.sparkle();
      return;
    }
    this.hints--;
    this.drawHintBtn();
    Sfx.sparkle();
    this.hintId = best.it.id;
    this.cat = best.it.cat;
    this.buildTabs();
    this.buildGrid();
    floatText(ca.x, ca.feet - ca.h * 0.9, 'Try this one!', { size: 24, fill: 0xffffff, stroke: PALETTE.purple });
  }

  setMeter(v, animate = true) {
    const from = this.meterShown != null ? this.meterShown : this.meterVal;
    this.meterVal = v;
    const paint = (val) => {
      this.meterShown = val;
      this.meterStars.forEach((s, i) => {
        const f = clamp(val - i, 0, 1);
        const { m, size } = s.meta;
        m.clear();
        if (f > 0) {
          m.beginFill(0xffffff);
          m.drawRect(-size / 2, size / 2 - size * f, size, size * f);
          m.endFill();
        }
      });
    };
    if (animate) {
      const o = { v: from };
      if (this.meterTween) this.meterTween.cancel();
      this.meterTween = tween(o, { v }, 500, { ease: Ease.cubicOut, onUpdate: () => { if (!this.meter.destroyed) paint(o.v); } });
      // stars that just filled pop
      for (let i = Math.floor(from); i < Math.floor(v) && i < 5; i++) {
        const s = this.meterStars[i];
        killTweensOf(s.scale);
        s.scale.set(1.5);
        tween(s.scale, { x: 1, y: 1 }, 400, { delay: 150, ease: Ease.backOut });
      }
    } else paint(v);
    const word = v >= 4.5 ? 'PERFECT!' : v >= 3.5 ? 'Great!' : v >= 2.5 ? 'Good' : v >= 1.5 ? 'Hmm…' : 'Off-theme';
    this.meterWord.text = word;
    this.meterWord.style.fill = v >= 3.5 ? 0xffe08a : 0xffffff;
  }

  // ---- bottom/right panel: tabs + item rack + ready ----
  buildPanel() {
    const p = this.panel;
    const c = new PIXI.Container();
    this.panelC = c;
    const bg = new PIXI.Graphics();
    bg.beginFill(darken(PALETTE.pink, 0.4), 0.3);
    bg.drawRoundedRect(p.x + 2, p.y + 6, p.w, p.h + 30, 26);
    bg.endFill();
    bg.beginFill(0xfff6fa, 0.97);
    bg.drawRoundedRect(p.x, p.y, p.w, p.h + 30, 26);
    bg.endFill();
    bg.lineStyle({ width: 3, color: PALETTE.pink, alpha: 0.7 });
    bg.drawRoundedRect(p.x, p.y, p.w, p.h + 30, 26);
    c.addChild(bg);
    bg.eventMode = 'static'; // swallow taps on the panel background

    // tabs
    this.tabs = new PIXI.Container();
    c.addChild(this.tabs);
    this.tabY = p.y + 32;
    this.buildTabs();

    // rack area
    const ready = 74;
    this.area = { x: p.x + 8, y: p.y + 62, w: p.w - 16, h: p.h - 62 - ready };
    this.gridLayer = c.addChild(new PIXI.Container());
    this.buildGrid();

    // ready button
    this.readyBtn = makeButton('READY!', {
      w: Math.min(250, p.w - 40), h: 58, color: PALETTE.gold, fontSize: 26, icon: 'check',
      onTap: () => this.lockIn(),
    });
    this.readyBtn.position.set(p.x + p.w / 2, p.y + p.h - ready / 2 + 2);
    c.addChild(this.readyBtn);
    tween(this.readyBtn.scale, { x: 1.04, y: 1.04 }, 700, { ease: Ease.sineInOut, yoyo: true, repeat: -1 });
    this.root.addChild(c);

    if (this.firstTip) {
      const tip = new PIXI.Text('Tap clothes or try Remix!', textStyle(15, 0xffffff, PALETTE.pinkDark, 4));
      tip.anchor.set(0.5);
      if (this.scene.portrait) tip.position.set(p.x + p.w / 2, p.y - 16);
      else tip.position.set(this.charArea.x, this.short ? 92 : 100);
      const tipMax = this.scene.portrait ? p.w - 144 : p.x - 20;
      if (tip.width > tipMax) tip.scale.set(tipMax / tip.width);
      this.root.addChild(tip);
      tween(tip, { y: tip.y - 6 }, 500, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
      this.tip = tip;
    }
  }

  buildTabs() {
    const p = this.panel;
    // Keep unchanged tabs, including their icon paths and hit targets.
    this.tabState ??= [];
    const n = TAB_ORDER.length;
    const step = Math.min(58, (p.w - 20) / n);
    const r = Math.min(22, step * 0.42);
    TAB_ORDER.forEach((cat, i) => {
      const key = this.cat === cat ? 'active' : (this.eq[cat] || 'empty');
      if (this.tabState[i] === key) return;
      this.tabState[i] = key;
      this.tabs.children[i]?.destroy({ children: true });
      const meta = CATS.find((c) => c.id === cat);
      const t = new PIXI.Container();
      t.position.set(p.x + p.w / 2 + (i - (n - 1) / 2) * step, this.tabY);
      const active = this.cat === cat;
      const g = new PIXI.Graphics();
      g.beginFill(active ? PALETTE.pink : 0xffffff);
      g.drawCircle(0, 0, r);
      g.endFill();
      g.lineStyle({ width: 2.5, color: active ? 0xffffff : 0xf3c8e2 });
      g.drawCircle(0, 0, r);
      t.addChild(g);
      const worn = this.eq[cat] && byId[this.eq[cat]];
      const ic = makeIcon(meta.icon, r * 1.05, active ? 0xffffff : (worn ? (worn.p.c1 ?? PALETTE.purple) : 0xc8b0c8));
      t.addChild(ic);
      if (this.room.rack.some((id) => byId[id] && byId[id].cat === cat)) {
        const dot = new PIXI.Graphics();
        dot.beginFill(PALETTE.mint);
        dot.drawCircle(0, 0, 6);
        dot.endFill();
        dot.lineStyle({ width: 1.5, color: 0xffffff });
        dot.drawCircle(0, 0, 6);
        dot.position.set(r * 0.72, -r * 0.72);
        t.addChild(dot);
      }
      if (active) t.scale.set(1.08);
      t.eventMode = 'static';
      t.cursor = 'pointer';
      t.hitArea = new PIXI.Circle(0, 0, r + 4);
      t.on('pointertap', () => {
        if (this.lockedIn || this.cat === cat) return;
        Sfx.tap();
        this.cat = cat;
        this.buildTabs();
        this.buildGrid();
      });
      this.tabs.addChildAt(t, i);
    });
  }

  buildGrid() {
    const a = this.area, p = this.panel;
    // Keep three recent virtual racks. Hidden racks don't draw or receive
    // events. Switching back restores the player's place in that category.
    if (this.gridBox) {
      this.scroll.stop();
      this.gridBox.visible = false;
    }
    const cat = this.cat;
    const cached = this.grids.get(cat);
    if (cached) {
      this.grids.delete(cat);
      this.grids.set(cat, cached);
      this.gridBox = cached.box;
      this.gridBox.visible = true;
      this.scroll = cached.scroll;
      this.scroll.revealHint();
      this.scroll.refresh(true);
      return;
    }
    if (this.grids.size >= 3) {
      const [old, grid] = this.grids.entries().next().value;
      grid.box.destroy({ children: true });
      this.grids.delete(old);
    }
    this.gridBox = this.gridLayer.addChild(new PIXI.Container());
    const sc = makeScroller(this.gridBox, a, p.axis, this);
    this.grids.set(cat, { box: this.gridBox, scroll: sc });
    this.scroll = sc;
    const items = this.itemsFor(this.cat);
    const entries = CORE.includes(this.cat) ? items : [null, ...items];
    const cw = p.cardW, chh = p.cardH, gap = 8;
    // Only create cards near the viewport. The same indexing works for
    // horizontal columns on phones and vertical rows on wider screens.
    const horizontal = p.axis === 'x';
    const count = horizontal ? p.rows : Math.max(2, Math.floor((a.w + gap) / (cw + gap)));
    const width = horizontal ? cw : (a.w - (count - 1) * gap) / count;
    const stride = (horizontal ? cw : chh) + gap;
    const span = horizontal ? a.w : a.h;
    const extent = Math.ceil(entries.length / count) * stride + 4;
    sc.revealHint = () => {
      const hinted = entries.findIndex(it => it && it.id === this.hintId);
      if (hinted >= 0) sc.jump(Math.floor(hinted / count) * stride - 20);
    };
    const cards = new Map();
    let first = -1, last = -1;
    sc.refresh = (changed = false) => {
      const pos = sc.pos();
      const start = Math.max(0, Math.floor(pos / stride) - 1) * count;
      const end = Math.min(entries.length, (Math.ceil((pos + span) / stride) + 1) * count);
      if (!changed && first === start && last === end) return;
      first = start;
      last = end;
      for (const [i, card] of cards) {
        const equipped = entries[i] ? this.eq[cat] === entries[i].id : !this.eq[cat];
        if (i < start || i >= end || card.equipped !== equipped || card.hinted !== (entries[i]?.id === this.hintId)) {
          card.destroy({ children: true });
          cards.delete(i);
        }
      }
      for (let i = start; i < end; i++) {
        if (cards.has(i)) continue;
        const col = horizontal ? Math.floor(i / count) : i % count;
        const row = horizontal ? i % count : Math.floor(i / count);
        const card = this.makeCard(entries[i], width, chh);
        card.position.set(a.x + col * (width + gap) + width / 2 + (horizontal ? 2 : 0),
          a.y + row * (chh + gap) + chh / 2 + 2);
        card.hinted = entries[i]?.id === this.hintId;
        cards.set(i, card);
        sc.content.addChild(card);
      }
    };
    if (!items.length) {
      const t = new PIXI.Text('Nothing here yet — buy some in the Wardrobe!', { ...textStyle(14, PALETTE.purple, 0xffffff, 0), fontWeight: '700' });
      t.anchor.set(0.5);
      t.position.set(a.x + a.w / 2 + (p.axis === 'x' ? 60 : 0), a.y + (p.axis === 'x' ? a.h / 2 : chh + 30));
      if (t.width > a.w - 140) t.scale.set((a.w - 140) / t.width);
      sc.content.addChild(t);
    }
    sc.setExtent(extent);
    sc.revealHint();
    sc.refresh();
  }

  makeCard(it, w, h) {
    const c = new PIXI.Container();
    const equipped = it ? this.eq[it.cat] === it.id : !this.eq[this.cat];
    c.equipped = equipped;
    c.interactiveChildren = false;
    c.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);
    const loan = it && this.rack.has(it.id);
    const mythic = it && isMythic(it);
    const g = new PIXI.Graphics();
    g.beginFill(darken(PALETTE.pink, 0.3), 0.22);
    g.drawRoundedRect(-w / 2 + 2, -h / 2 + 4, w, h, 16);
    g.endFill();
    g.beginFill(mythic ? 0x2b1a4f : equipped ? 0xfff0b8 : 0xffffff);
    g.drawRoundedRect(-w / 2, -h / 2, w, h, 16);
    g.endFill();
    g.lineStyle({ width: equipped ? 3.5 : 2, color: equipped ? PALETTE.gold : loan ? PALETTE.mint : 0xf3c8e2 });
    g.drawRoundedRect(-w / 2, -h / 2, w, h, 16);
    c.addChild(g);
    if (!it) {
      const ring = new PIXI.Graphics();
      ring.lineStyle({ width: 4, color: 0xd8b8d0, cap: PIXI.LINE_CAP.ROUND });
      ring.drawCircle(0, -10, 22);
      ring.moveTo(-14, -24); ring.lineTo(14, 4);
      c.addChild(ring);
      const t = new PIXI.Text('None', { ...textStyle(14, PALETTE.text, 0xffffff, 0), fontWeight: '800' });
      t.anchor.set(0.5);
      t.y = h / 2 - 20;
      c.addChild(t);
    } else {
      const main = it.p.c1 ?? 0xffc0dd;
      const sw = new PIXI.Graphics();
      sw.beginFill(mythic ? 0x4a3380 : lighten(main, 0.55));
      sw.drawCircle(0, 0, Math.min(26, w * 0.28));
      sw.endFill();
      sw.position.set(0, -h / 2 + 34);
      c.addChild(sw);
      const meta = CATS.find((cc) => cc.id === it.cat);
      const pale = ((main >> 16) & 255) + ((main >> 8) & 255) + (main & 255) > 700;
      const ic = () => makeIcon(meta.icon, Math.min(34, w * 0.36), mythic ? lighten(it.p.c2 || main, 0.2) : pale ? darken(main, 0.22) : main);
      // the real piece (src/thumbs.js); the icon shows until the picture is drawn
      const pic = itemThumb(it, Math.min(26, w * 0.28) * 2, ic);
      pic.position.set(0, -h / 2 + 34);
      c.addChild(pic);
      const stars = rarityStars(Math.min(6, it.rar), 9);
      stars.position.set(0, -h / 2 + 66);
      c.addChild(stars);
      const name = new PIXI.Text(it.name, { ...textStyle(12, mythic ? 0xffe9b0 : PALETTE.text, 0xffffff, 0), fontWeight: '800', wordWrap: true, wordWrapWidth: (w - 10) * 1.0, lineHeight: 13 });
      name.anchor.set(0.5);
      name.position.set(0, h / 2 - 20);
      if (name.height > 30) name.scale.set(30 / name.height);
      c.addChild(name);
      if (loan) {
        const rb = new PIXI.Graphics();
        rb.beginFill(PALETTE.mint);
        rb.drawRoundedRect(-w / 2 - 2, -h / 2 - 6, 44, 18, 9);
        rb.endFill();
        c.addChild(rb);
        const lt = new PIXI.Text('LOAN', textStyle(10, 0xffffff, darken(PALETTE.mint, 0.4), 2));
        lt.anchor.set(0.5);
        lt.position.set(-w / 2 + 20, -h / 2 + 3);
        c.addChild(lt);
      }
    }
    if (it && it.id === this.hintId && !equipped) {
      const glow = new PIXI.Graphics();
      glow.lineStyle({ width: 5, color: 0xffd35c });
      glow.drawRoundedRect(-w / 2 - 4, -h / 2 - 4, w + 8, h + 8, 19);
      c.addChildAt(glow, 0);
      tween(glow, { alpha: 0.3 }, 450, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
      tween(c.scale, { x: 1.05, y: 1.05 }, 450, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
    }
    if (equipped) {
      const chk = makeIcon('check', 20);
      chk.position.set(w / 2 - 10, -h / 2 + 10);
      c.addChild(chk);
    }
    c.eventMode = 'static';
    c.cursor = 'pointer';
    c.on('pointertap', (e) => {
      if (this.scrollCapture || this.lockedIn) return;
      this.pick(it, G.ev(e));
    });
    return c;
  }

  pick(it, at) {
    if (this.lockedIn || !this.alive || this.room.phase !== 'dress') return;
    const cat = it ? it.cat : this.cat;
    if (!it && !this.eq[cat]) return;
    if (it && this.eq[cat] === it.id) {
      if (CORE.includes(cat)) { Sfx.tap(); return; }
      it = null; // tapping a worn accessory takes it off
    }
    this.applyLook({ ...this.eq, [cat]: it ? it.id : null });
    if (at && it && itemMatch(it, this.theme) > 0.6) sparkleBurst(at.x, at.y, { n: 8, colors: [0xffe08a, 0xffffff] });
  }

  applyLook(next, undo = false) {
    if (this.lockedIn || !this.alive || this.room.phase !== 'dress') return;
    if (this.tip) { const tp = this.tip; this.tip = null; tween(tp, { alpha: 0 }, 200, { onDone: () => tp.destroy() }); }
    const previous = this.eq;
    this.eq = next;
    if (this.hintId && next[byId[this.hintId].cat] === this.hintId) this.hintId = null;
    const before = this.score;
    this.score = themeScore(this.eq, this.theme, this.look).score;
    Sfx.equip();
    this.renderChar(true);
    const ca = this.charArea;
    sparkleBurst(ca.x, ca.feet - ca.h * 0.55, { n: 14 });
    const d = this.score - before;
    if (d >= 6) {
      floatText(ca.x, ca.feet - ca.h * 0.95, d >= 14 ? 'On theme!' : '+match', { size: d >= 14 ? 30 : 24, fill: 0xffe08a, stroke: 0xc2447c });
      floatHearts(ca.x, ca.feet - ca.h * 0.7, d >= 14 ? 5 : 2);
      if (d >= 14) Sfx.perfect();
    } else if (d <= -6) {
      floatText(ca.x, ca.feet - ca.h * 0.95, 'off-theme…', { size: 20, fill: 0xffffff, stroke: 0x7a4ab0 });
    }
    this.setMeter(matchStars(this.score));
    this.room.updateLook(this.avatar());
    this.buildTabs();
    this.scroll.refresh(true);
    emit('battle:edit', { ui: this, previous, undo });
  }

  lockIn() {
    if (this.lockedIn || this.room.phase !== 'dress') return;
    this.lockedIn = true;
    this.room.submitLook(this.avatar());
    Sfx.perfect();
    const ca = this.charArea;
    sparkleBurst(ca.x, ca.feet - ca.h * 0.5, { n: 30, power: 1.4 });
    stamp(this.root, ca.x, ca.feet - ca.h * 0.55, 'LOCKED IN!', { size: 38, hold: 1200, fill: 0xffffff, stroke: PALETTE.mint });
    this.panelC.eventMode = 'none';
    tween(this.panelC, { alpha: 0.55 }, 300);
    killTweensOf(this.readyBtn.scale);
    this.hintId = null;
    this.drawHintBtn();
    this.readyBtn.visible = false;
    const p = this.panel;
    this.waitText = new PIXI.Text('', textStyle(18, PALETTE.purple, 0xffffff, 4));
    this.waitText.anchor.set(0.5);
    this.waitText.position.set(p.x + p.w / 2, p.y + p.h - 37);
    this.root.addChild(this.waitText);
    this.updateReadyLabel();
  }

  // ------------------------------------------------------------ room events
  onReady({ playerId }) {
    const tk = this.tokens[playerId];
    if (tk && !tk.destroyed) {
      tk.setReady(true);
      if (playerId !== this.room.meId) Sfx.tick();
    }
    this.updateReadyLabel();
  }

  updateReadyLabel() {
    const n = this.room.players.filter((p) => p.ready).length;
    this.readyLabel.text = `${n}/${this.room.players.length} ready`;
    if (this.waitText) this.waitText.text = n >= this.room.players.length ? 'Everyone is ready!' : `Waiting for the ${this.room.online ? 'other stylists' : 'Glam Squad'}… ${n}/${this.room.players.length}`;
  }

  update(ms) {
    this.scroll.refresh();
    if (this.ch && !this.ch.destroyed) this.ch.charUpdate(ms);
    const left = this.room.phase === 'dress' ? this.room.timeLeft() : 0;
    const sec = this.timer.set(left, this.total);
    if (sec !== this.lastSec) {
      this.lastSec = sec;
      if (!this.lockedIn && this.room.phase === 'dress') {
        if (sec <= 10 && sec > 0) {
          Sfx.urgent();
          this.vignette.alpha = 1;
          tween(this.vignette, { alpha: 0.25 }, 700);
        }
        if (sec === 30) floatText(G.W / 2, this.scene.H * 0.3, '30 seconds left!', { size: 26, fill: 0xffffff, stroke: 0xe8263f, dur: 1400 });
        if (sec === 10) floatText(G.W / 2, this.scene.H * 0.3, '10 seconds!', { size: 30, fill: 0xffe08a, stroke: 0xe8263f, dur: 1200 });
      }
    }
  }

  dispose() { this.alive = false; }
}

/** Drag-to-scroll region (horizontal or vertical). Cards check owner.scrollCapture. */
function makeScroller(box, area, axis, owner) {
  const { x, y, w, h } = area;
  const mask = new PIXI.Graphics();
  mask.beginFill(0xffffff);
  mask.drawRect(x - 4, y - 8, w + 8, h + 12);
  mask.endFill();
  box.addChild(mask);
  const content = new PIXI.Container();
  content.mask = mask;
  box.addChild(content);
  box.eventMode = 'static';
  box.hitArea = new PIXI.Rectangle(x, y, w, h);
  const horiz = axis === 'x';
  const span = horiz ? w : h;
  const bar = new PIXI.Graphics();
  box.addChild(bar);
  let max = 0, pos = 0, start = 0, startPos = 0, dragging = false, moved = 0, vel = 0, last = 0;
  const apply = () => {
    if (horiz) content.x = -pos; else content.y = -pos;
    bar.clear();
    if (max <= 0) return;
    const len = Math.max(30, span * (span / (span + max)));
    const off = (span - len) * clamp(pos / max, 0, 1);
    bar.beginFill(PALETTE.pink, 0.55);
    if (horiz) bar.drawRoundedRect(x + off, y + h + 1, len, 4, 2);
    else bar.drawRoundedRect(x + w - 3, y + off, 4, len, 2);
    bar.endFill();
  };
  let fling;
  const coord = (e) => (horiz ? e.global.x : e.global.y) / G.S;
  box.on('pointerdown', (e) => { fling?.cancel(); dragging = true; moved = 0; start = coord(e); last = start; startPos = pos; vel = 0; });
  box.on('globalpointermove', (e) => {
    if (!dragging) return;
    const c = coord(e);
    const d = c - start;
    moved = Math.max(moved, Math.abs(d));
    vel = c - last;
    last = c;
    if (moved > 8) {
      owner.scrollCapture = true;
      pos = clamp(startPos - d, -40, max + 40);
      apply();
    }
  });
  const end = () => {
    if (!dragging) return;
    dragging = false;
    setTimeout(() => { owner.scrollCapture = false; }, 0);
    const fast = moved > 8 && Math.abs(vel) > 3;
    const target = clamp(fast ? pos - vel * 12 : pos, 0, max);
    if (target === pos) return;
    const o = { v: pos };
    fling = tween(o, { v: target }, 380, { ease: Ease.cubicOut, onUpdate: () => {
      if (content.destroyed) return;
      pos = o.v;
      apply();
    } });
  };
  box.on('pointerup', end);
  box.on('pointerupoutside', end);
  box.on('wheel', (e) => {
    fling?.cancel();
    pos = clamp(pos + (Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * 0.6, 0, max);
    apply();
  });
  return {
    content,
    setExtent(ext) { max = Math.max(0, ext - span); pos = clamp(pos, 0, max); apply(); },
    stop() {
      fling?.cancel();
      dragging = false;
      owner.scrollCapture = false;
      pos = clamp(pos, 0, max);
      apply();
    },
    pos: () => pos,
    jump(v) { pos = clamp(v, 0, max); apply(); },
  };
}

