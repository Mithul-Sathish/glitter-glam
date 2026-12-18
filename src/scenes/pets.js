// Pet Parlor: your pets up close (feed, pat, dress up, grow them), the Pet
// Shop roster, plus the adoption popups (starter pick, milestone unlock,
// capsule hatch). Logic and drawing live in src/pets.js.

import { G } from '../game.js';
import { save } from '../save.js';
import {
  PETS, ACCS, STAGES, GROW_AT, PLAY_TAPS, CARE_COINS, CAPSULE_HATCH, petDef, petState, pet, careInfo, stageOf, moodOf,
  drawPet, drawMyPet, adopt, buyPet, equipPet, equippedPet, renamePet, buyAcc, wearAcc, feedPet, patPet, isPetOwned,
} from '../pets.js';
import { makeHUD, makeBackground, makeButton, makePanel, makeIcon, iconButton, textStyle, PALETTE } from '../ui.js';
import { sparkleBurst, floatHearts, floatText, confetti, coinFly, shake } from '../effects.js';
import { tween, Ease, delay } from '../tween.js';
import { Sfx } from '../sound.js';
import { happytime } from '../portal.js';
import { darken, fmt, rand, drawHeart } from '../util.js';

const ROSE = 0xff8fc7;
const HAP_COLORS = { happy: 0xff5f9e, ok: 0xf5a91a, sad: 0x8ea6c8 };

function fit(t, w) { if (t.width > w) t.scale.set(w / t.width); return t; }

function bar(w, h, frac, color, bg = 0xf0d6e6) {
  const c = new PIXI.Container();
  const g = new PIXI.Graphics();
  g.beginFill(bg); g.drawRoundedRect(0, 0, w, h, h / 2); g.endFill();
  c.addChild(g);
  const f = new PIXI.Graphics();
  f.beginFill(color); f.drawRoundedRect(0, 0, w, h, h / 2); f.endFill();
  f.beginFill(0xffffff, 0.35); f.drawRoundedRect(3, 2, w - 6, h * 0.35, h * 0.2); f.endFill();
  f.scale.x = Math.max(h / w, Math.min(1, frac));
  c.addChild(f);
  c.fill = f;
  return c;
}

function treatArt() {
  const g = new PIXI.Graphics();
  g.beginFill(0xe0596d); g.drawCircle(0, 2, 11); g.endFill();
  g.beginFill(0xff7a8a); g.drawCircle(-3, -1, 6); g.endFill();
  g.beginFill(0xfff3c0);
  for (const [x, y] of [[-5, 4], [3, 6], [5, -2], [-1, -5], [-7, -3]]) g.drawEllipse(x, y, 1.1, 1.6);
  g.endFill();
  g.beginFill(0x46c791); g.drawPolygon([-6, -9, 0, -6, 6, -9, 0, -13]); g.endFill();
  return g;
}

export class PetScene {
  constructor(params) { this.params = params || {}; this.ambient = true; }

  build(W, H) {
    const r = this.root;
    this.W = W; this.H = H;
    r.addChild(makeBackground(W, H, 0xffeef6, 0xffcfe6));
    const portrait = H > W * 0.95;
    this.portrait = portrait;
    const short = H < 520;
    this.short = short;
    const st = petState();
    const owned = Object.keys(st.owned);
    this.kind = this.params.kind && st.owned[this.params.kind] ? this.params.kind : st.eq || owned[0] || null;

    const title = new PIXI.Text('Pet Parlor', { ...textStyle(short ? 30 : Math.min(42, W * 0.085), 0xffffff, PALETTE.pinkDark, 7), fill: ['#ffffff', '#ffd9ec'] });
    title.anchor.set(0.5);
    title.position.set(W / 2, short ? 34 : 86);
    r.addChild(title);
    fit(title, short ? W - 370 : W - 40);

    // regions
    if (portrait) {
      const top = short ? 62 : H < 700 ? 100 : 110;
      // small phones: a smaller stage so the care panel + pet roster still fit
      const stageH = Math.max(130, Math.min(260, H * 0.3, H - top - 82 - 360));
      this.stageRect = { x: 0, y: top, w: W, h: stageH };
      this.panelRect = { x: 10, y: top + stageH + 6, w: W - 20, h: H - (top + stageH + 6) - 76 };
    } else {
      const top = short ? 62 : 124;
      const sw = Math.min(W * 0.42, 460);
      this.stageRect = { x: 0, y: top, w: sw, h: H - top - 70 };
      const ptop = short ? 58 : 74;
      this.panelRect = { x: sw + 8, y: ptop, w: W - sw - 20, h: H - ptop - 12 };
      if (!short) { title.x = sw / 2; fit(title, sw - 10); }
    }

    this.stageBox = new PIXI.Container();
    r.addChild(this.stageBox);
    this.panelBox = new PIXI.Container();
    r.addChild(this.panelBox);
    this.renderStage();
    this.renderPanel();

    const back = iconButton('back', 52, PALETTE.purple, async () => {
      const { MenuScene } = await import('./menu.js');
      G.go(MenuScene);
    });
    back.position.set(38, H - 44);
    r.addChild(back);

    this.hud = makeHUD(W);
    r.addChild(this.hud);
  }

  // ------------------------------------------------------------ the big pet
  renderStage() {
    const box = this.stageBox;
    box.removeChildren().forEach((c) => c.destroy({ children: true }));
    const R = this.stageRect;
    const cx = R.x + R.w / 2;
    const kind = this.kind;
    const size = Math.min(R.h * 0.62, R.w * 0.5, 210);
    const floorY = R.y + R.h - size * 0.12 - 24;
    // cushion
    const cush = new PIXI.Graphics();
    cush.beginFill(darken(ROSE, 0.3), 0.35); cush.drawEllipse(cx, floorY + 10, size * 0.66, size * 0.16); cush.endFill();
    cush.beginFill(ROSE); cush.drawEllipse(cx, floorY + 2, size * 0.62, size * 0.15); cush.endFill();
    cush.beginFill(0xffc7e4); cush.drawEllipse(cx, floorY - 2, size * 0.52, size * 0.1); cush.endFill();
    cush.beginFill(0xffffff, 0.5);
    for (let i = 0; i < 4; i++) { const a = -Math.PI / 2 + (i - 1.5) * 0.9; cush.drawCircle(cx + Math.cos(a) * size * 0.56, floorY + 2 + Math.sin(a) * size * -0.13, 3.5); }
    cush.endFill();
    box.addChild(cush);

    if (!kind) {
      const q = new PIXI.Container();
      const g = new PIXI.Graphics();
      g.beginFill(0xffffff, 0.6); drawHeart(g, 0, -size * 0.5, size * 0.42); g.endFill();
      q.addChild(g);
      const t = new PIXI.Text('?', textStyle(size * 0.4, ROSE, 0xffffff, 6));
      t.anchor.set(0.5); t.y = -size * 0.48;
      q.addChild(t);
      q.position.set(cx, floorY);
      box.addChild(q);
      tween(q, { y: floorY - 8 }, 800, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
      const m = new PIXI.Text('Adopt a pet from the shop!', textStyle(18, 0xffffff, PALETTE.pinkDark, 4));
      m.anchor.set(0.5); m.position.set(cx, R.y + 16);
      fit(m, R.w - 20);
      box.addChild(m);
      return;
    }

    const p = pet(kind);
    const art = drawMyPet(kind, { size });
    art.position.set(cx, floorY);
    box.addChild(art);
    this.art = art;
    this.artSize = size;
    art.eventMode = 'static';
    art.cursor = 'pointer';
    art.hitArea = new PIXI.Rectangle(-size * 0.5, -size * 1.05, size, size * 1.1);
    art.on('pointertap', (e) => this.pat(G.ev(e)));

    // name tag (tap to pick another name)
    const tag = new PIXI.Container();
    const nt = new PIXI.Text(p.name, textStyle(22, 0xffffff, darken(ROSE, 0.45), 5));
    nt.anchor.set(0.5);
    const tw = nt.width + 58;
    const tg = new PIXI.Graphics();
    tg.beginFill(darken(ROSE, 0.35), 0.4); tg.drawRoundedRect(-tw / 2, -18 + 4, tw, 36, 18); tg.endFill();
    tg.beginFill(ROSE); tg.drawRoundedRect(-tw / 2, -18, tw, 36, 18); tg.endFill();
    tag.addChild(tg);
    nt.x = -10;
    tag.addChild(nt);
    const pen = new PIXI.Text('✎', textStyle(16, 0xffffff, darken(ROSE, 0.45), 3));
    pen.anchor.set(0.5); pen.x = tw / 2 - 16;
    tag.addChild(pen);
    const tagY = floorY - size * [0.86, 0.97, 1.08][stageOf(p)] - 24;
    if (tagY >= R.y + 18 || cx + size * 0.55 + tw > R.x + R.w - 6) tag.position.set(cx, Math.max(R.y + 18, tagY));
    else tag.position.set(cx + size * 0.55 + tw / 2, floorY - size * 0.62); // small stage: beside the pet
    tag.eventMode = 'static';
    tag.cursor = 'pointer';
    tag.on('pointertap', () => {
      renamePet(kind);
      Sfx.flip();
      this.renderStage();
    });
    box.addChild(tag);
    const hint = new PIXI.Text(`tap ${p.name} to pat • tap the name to rename`, { ...textStyle(11, 0xa0688e, 0xffffff, 0), fontWeight: '800' });
    hint.anchor.set(0.5);
    hint.position.set(cx, floorY + size * 0.15 + 10);
    fit(hint, R.w - 20);
    box.addChild(hint);
  }

  pat(lp) {
    const kind = this.kind;
    if (!kind || !this.art) return;
    this.art.hop();
    Sfx.petHappy();
    floatHearts(lp.x, lp.y, 3);
    const res = patPet(kind);
    if (!res) return;
    if (res.played) {
      Sfx.good();
      sparkleBurst(lp.x, lp.y, { n: 22, power: 1.2 });
      floatText(lp.x, lp.y - 40, 'Playtime! +30 ♥', { size: 26, fill: 0xffe08a });
      this.afterCare(res);
    } else if (!careInfo(kind).played) {
      floatText(lp.x, lp.y - 30, `${res.taps}/${PLAY_TAPS}`, { size: 22, fill: 0xffffff, dur: 600 });
      this.renderPanel();
    }
  }

  feed(btn) {
    const kind = this.kind;
    const ci = careInfo(kind);
    if (!ci || ci.fed || !this.art) return;
    const from = G.pt(btn.getGlobalPosition());
    const to = G.pt(this.art.getGlobalPosition());
    to.y -= this.artSize * 0.55;
    const t = treatArt();
    t.position.set(from.x, from.y);
    this.root.addChild(t);
    const mx = (from.x + to.x) / 2, my = Math.min(from.y, to.y) - 80;
    Sfx.whoosh();
    tween({ u: 0 }, { u: 1 }, 520, {
      ease: Ease.quadIn,
      onUpdate: (u) => {
        if (t.destroyed) return;
        const v = 1 - u;
        t.x = v * v * from.x + 2 * v * u * mx + u * u * to.x;
        t.y = v * v * from.y + 2 * v * u * my + u * u * to.y;
        t.rotation += 0.2;
      },
      onDone: () => {
        if (!t.destroyed) t.destroy();
        if (!this.root || this.root.destroyed) return;
        const res = feedPet(kind);
        Sfx.munch();
        if (this.art && !this.art.destroyed) this.art.hop();
        floatHearts(to.x, to.y, 5);
        sparkleBurst(to.x, to.y, { n: 12 });
        floatText(to.x, to.y - 30, 'Yum! +30 ♥', { size: 26, fill: 0xffe08a });
        this.afterCare(res);
      },
    });
  }

  afterCare(res) {
    if (!res) { this.renderPanel(); return; }
    const W = this.W, H = this.H;
    if (res.coins) {
      const spot = this.hud.coinTarget();
      const p = this.art && !this.art.destroyed ? G.pt(this.art.getGlobalPosition()) : { x: W / 2, y: H / 2 };
      coinFly(p.x, p.y - 40, spot.x, spot.y, Math.min(10, Math.ceil(res.coins / 10)), () => this.hud && !this.hud.destroyed && this.hud.bumpCoin());
    }
    if (res.grew) {
      const p = pet(this.kind);
      Sfx.fanfare();
      confetti(W, 90);
      happytime();
      delay(500, () => {
        if (!this.root || this.root.destroyed) return;
        this.renderStage();
        if (this.art) { this.art.scale.set(0.3); tween(this.art.scale, { x: 1, y: 1 }, 600, { ease: Ease.elasticOut }); }
        floatText(W / 2, H * 0.3, `${p.name} grew into a ${STAGES[res.grew]}!`, { size: 28, fill: 0xffe08a, dur: 2600 });
      });
    } else if (res.careDay) {
      Sfx.fanfare();
      confetti(W, 40);
      floatText(W / 2, H * 0.3, res.coins ? `Care day done! +${res.coins} coins` : 'Care day done!', { size: 24, fill: 0xffe08a, dur: 2200 });
    }
    this.renderPanel();
  }

  // ------------------------------------------------------------ side panel
  renderPanel() {
    const box = this.panelBox;
    if (!box || box.destroyed) return;
    box.removeChildren().forEach((c) => c.destroy({ children: true }));
    const R = this.panelRect;
    const pw = R.w;
    const cx = R.x + pw / 2;
    let y = R.y;
    const kind = this.kind;
    const compact = this.short || R.h < 360;

    // ---- info card ----
    if (kind) {
      const ci = careInfo(kind);
      const p = ci.p;
      const ch = compact ? 70 : 86;
      const card = new PIXI.Graphics();
      card.beginFill(0xffffff, 0.92); card.drawRoundedRect(R.x, y, pw, ch, 20); card.endFill();
      card.lineStyle({ width: 2.5, color: 0xffc0de }); card.drawRoundedRect(R.x, y, pw, ch, 20); card.lineStyle(0);
      box.addChild(card);
      const bw = Math.min(pw * 0.5, 230);
      // happiness
      const hIc = makeIcon('heart', 20, HAP_COLORS[ci.mood]);
      hIc.position.set(R.x + 20, y + 20);
      box.addChild(hIc);
      const hl = new PIXI.Text(`Happiness ${Math.round(p.hap)}%`, { ...textStyle(13, PALETTE.text, 0xffffff, 0), fontWeight: '800' });
      hl.anchor.set(0, 0.5); hl.position.set(R.x + 34, y + 20);
      box.addChild(hl);
      const hb = bar(bw, 12, p.hap / 100, HAP_COLORS[ci.mood]);
      hb.position.set(R.x + pw - bw - 16, y + 14);
      box.addChild(hb);
      // growth
      const sIc = makeIcon('star', 20);
      sIc.position.set(R.x + 20, y + (compact ? 46 : 50));
      box.addChild(sIc);
      const sl = new PIXI.Text(STAGES[ci.stage], { ...textStyle(13, PALETTE.text, 0xffffff, 0), fontWeight: '800' });
      sl.anchor.set(0, 0.5); sl.position.set(R.x + 34, y + (compact ? 46 : 50));
      box.addChild(sl);
      const lo = GROW_AT[ci.stage], hi = GROW_AT[Math.min(2, ci.stage + 1)];
      const gb = bar(bw, 12, ci.stage >= 2 ? 1 : ((p.care || 0) - lo) / (hi - lo), 0xf5a91a);
      gb.position.set(R.x + pw - bw - 16, y + (compact ? 40 : 44));
      box.addChild(gb);
      if (!compact) {
        const gt = new PIXI.Text(ci.stage >= 2 ? `All grown up! ${p.care} care days` : `Grows up after ${ci.next} more care day${ci.next === 1 ? '' : 's'} (feed + play)`, { ...textStyle(11, 0xa0688e, 0xffffff, 0), fontWeight: '800' });
        gt.anchor.set(0.5, 0.5); gt.position.set(cx, y + 72);
        fit(gt, pw - 20);
        box.addChild(gt);
      }
      y += ch + 8;

      // ---- care buttons ----
      const bh = compact ? 46 : 52;
      const gap = 8;
      const third = (pw - gap * 2) / 3;
      const feedB = makeButton(ci.fed ? 'Fed ✓' : 'Feed', {
        w: third, h: bh, color: ci.fed ? 0xb9a8b8 : 0xf5a91a, fontSize: compact ? 17 : 19, enabled: !ci.fed,
        onTap: () => this.feed(feedB),
      });
      feedB.position.set(R.x + third / 2, y + bh / 2);
      box.addChild(feedB);
      if (!ci.fed) { const tr = treatArt(); tr.scale.set(0.8); tr.position.set(-third / 2 + 22, 0); feedB.addChild(tr); feedB.label.x = 10; tween(feedB.scale, { x: 1.05, y: 1.05 }, 600, { yoyo: true, repeat: -1, ease: Ease.sineInOut }); }
      const playB = makeButton(ci.played ? 'Played ✓' : `Pat ${ci.taps}/${PLAY_TAPS}`, {
        w: third, h: bh, color: ci.played ? 0xb9a8b8 : PALETTE.pink, fontSize: compact ? 16 : 18, enabled: !ci.played,
        onTap: () => {
          const p2 = this.art && !this.art.destroyed ? G.pt(this.art.getGlobalPosition()) : { x: this.W / 2, y: this.H / 2 };
          this.pat({ x: p2.x + rand(-20, 20), y: p2.y - this.artSize * 0.6 });
        },
      });
      playB.position.set(R.x + third * 1.5 + gap, y + bh / 2);
      box.addChild(playB);
      const isEq = equippedPet() === kind;
      const eqB = makeButton(isEq ? '♥ Buddy' : 'Walk me!', {
        w: third, h: bh, color: isEq ? PALETTE.mint : PALETTE.purple, fontSize: compact ? 16 : 18,
        onTap: () => {
          if (isEq) { floatText(eqB.getGlobalPosition().x / G.S, eqB.getGlobalPosition().y / G.S - 30, 'Walks the runway with you!', { size: 18, fill: 0xffffff, dur: 1400 }); return; }
          equipPet(kind);
          Sfx.equip();
          if (this.art) this.art.hop();
          this.renderPanel();
        },
      });
      eqB.position.set(R.x + third * 2.5 + gap * 2, y + bh / 2);
      box.addChild(eqB);
      y += bh + (compact ? 8 : 12);
      if (!compact && ci.pending) {
        const note = new PIXI.Text(`Feed + play every day: +${CARE_COINS} coins and growing up!`, { ...textStyle(11, 0xa0688e, 0xffffff, 0), fontWeight: '800' });
        note.anchor.set(0.5, 0); note.position.set(cx, y - 4);
        fit(note, pw - 10);
        box.addChild(note);
        y += 14;
      }

      // ---- accessories ----
      const accs = petState().accs;
      const aSize = Math.min(compact ? 44 : 52, (pw - 7 * 6) / 7);
      const n = ACCS.length + 1;
      const step = Math.min(aSize + 10, pw / n);
      const ay = y + aSize / 2 + 2;
      for (let i = 0; i < n; i++) {
        const a = i === 0 ? null : ACCS[i - 1];
        const x = cx - ((n - 1) * step) / 2 + i * step;
        const has = !a || accs.includes(a.id);
        const wearing = (p.acc || null) === (a ? a.id : null);
        const slot = new PIXI.Container();
        const g = new PIXI.Graphics();
        g.beginFill(wearing ? 0xfff0b8 : 0xffffff, 0.95); g.drawCircle(0, 0, aSize / 2); g.endFill();
        g.lineStyle({ width: wearing ? 3.5 : 2, color: wearing ? PALETTE.gold : has ? ROSE : 0xd8c4d2 }); g.drawCircle(0, 0, aSize / 2); g.lineStyle(0);
        slot.addChild(g);
        if (a) {
          const mini = drawPet(kind, { size: aSize * 1.25, stage: 2, acc: a.id, tick: false });
          // just the head + accessory: crop with a mask
          mini.y = aSize * 0.78;
          const m = new PIXI.Graphics(); m.beginFill(0xffffff); m.drawCircle(0, 0, aSize / 2 - 2); m.endFill();
          slot.addChild(m);
          mini.mask = m;
          slot.addChild(mini);
          if (!has) {
            const pr = new PIXI.Container();
            const pg = new PIXI.Graphics();
            pg.beginFill(0x8a3060, 0.88); pg.drawRoundedRect(-aSize * 0.5, -9, aSize, 18, 9); pg.endFill();
            pr.addChild(pg);
            const pt = new PIXI.Text(fmt(a.price), textStyle(11, 0xffe08a, 0x5a1f3c, 2));
            pt.anchor.set(0.5);
            pr.addChild(pt);
            pr.y = aSize / 2 - 4;
            slot.addChild(pr);
          }
        } else {
          const t = new PIXI.Text('none', { ...textStyle(11, 0xa0688e, 0xffffff, 0), fontWeight: '800' });
          t.anchor.set(0.5);
          slot.addChild(t);
        }
        slot.position.set(x, ay);
        slot.eventMode = 'static';
        slot.cursor = 'pointer';
        slot.on('pointertap', () => this.tapAcc(a, slot));
        box.addChild(slot);
      }
      y = ay + aSize / 2 + (compact ? 10 : 14);
    }

    // ---- roster / shop ----
    const head = new PIXI.Text(kind ? 'MY PETS & PET SHOP' : 'PET SHOP', { ...textStyle(13, PALETTE.purple, 0xffffff, 0), letterSpacing: 2 });
    head.anchor.set(0.5, 0); head.position.set(cx, y);
    box.addChild(head);
    y += 20;
    const rest = R.y + R.h - y;
    // one row of 8 or two rows of 4: whichever gives the bigger cards
    const cardFor = (n) => {
      const cw = pw / n;
      const chh = Math.max(44, Math.min(rest / Math.ceil(PETS.length / n), cw * 1.4, 150));
      return { cw, chh, area: Math.min(cw, chh * 1.3) * chh };
    };
    const c8 = cardFor(8), c4 = cardFor(4);
    const cols = c8.area > c4.area ? 8 : 4;
    const { cw, chh } = cols === 8 ? c8 : c4;
    PETS.forEach((d, i) => {
      const card = this.rosterCard(d, cw - 6, chh - 6);
      card.position.set(R.x + (i % cols) * cw + cw / 2, y + Math.floor(i / cols) * chh + chh / 2);
      box.addChild(card);
    });
  }

  rosterCard(d, w, h) {
    const c = new PIXI.Container();
    const st = petState();
    const own = !!st.owned[d.id];
    const sel = this.kind === d.id;
    const g = new PIXI.Graphics();
    g.beginFill(sel ? 0xfff0b8 : 0xffffff, own ? 0.95 : 0.75);
    g.drawRoundedRect(-w / 2, -h / 2, w, h, 14);
    g.endFill();
    g.lineStyle({ width: sel ? 3.5 : 2, color: sel ? PALETTE.gold : own ? ROSE : 0xe3c8dc });
    g.drawRoundedRect(-w / 2, -h / 2, w, h, 14);
    g.lineStyle(0);
    c.addChild(g);
    const ps = Math.min(h * 0.62, w * 0.78);
    const art = own ? drawMyPet(d.id, { size: ps, tick: sel }) : drawPet(d.id, { size: ps, stage: 1, tick: false });
    art.position.set(0, h * 0.18);
    if (!own) { art.alpha = 0.55; }
    c.addChild(art);
    const lb = new PIXI.Text(own ? st.owned[d.id].name : d.name, { ...textStyle(Math.min(12, h * 0.13), own ? PALETTE.text : 0xa0688e, 0xffffff, 0), fontWeight: '900' });
    lb.anchor.set(0.5, 0); lb.position.set(0, -h / 2 + 4);
    fit(lb, w - 6);
    c.addChild(lb);
    if (!own) {
      const tagH = Math.min(18, h * 0.18);
      const tag = new PIXI.Container();
      const tg = new PIXI.Graphics();
      const col = d.how === 'shop' ? 0x8a3060 : d.how === 'capsule' ? 0x9a5ae8 : 0xe0596d;
      tg.beginFill(col, 0.9); tg.drawRoundedRect(-w / 2 + 4, -tagH / 2, w - 8, tagH, tagH / 2); tg.endFill();
      tag.addChild(tg);
      const free = d.starter && !Object.keys(st.owned).length;
      let txt;
      if (free) txt = 'FREE!';
      else if (d.how === 'shop') txt = fmt(d.price);
      else if (d.how === 'capsule') txt = 'capsules';
      else txt = d.check() ? 'ready!' : d.progress();
      const tt = new PIXI.Text(txt, textStyle(Math.min(11, tagH * 0.62), 0xffe08a, darken(col, 0.3), 2));
      tt.anchor.set(0.5);
      fit(tt, w - 14);
      tag.addChild(tt);
      if (d.how === 'shop' && !free) { const ci = makeIcon('coin', tagH * 0.75); ci.x = -tt.width / 2 - tagH * 0.5; tag.addChild(ci); }
      tag.y = h / 2 - tagH / 2 - 4;
      c.addChild(tag);
      if (d.how !== 'shop') {
        const lk = makeIcon(d.how === 'capsule' ? 'capsule' : 'lock', Math.min(18, h * 0.18), d.how === 'capsule' ? 0x9a5ae8 : undefined);
        lk.position.set(w / 2 - 12, -h / 2 + 24);
        c.addChild(lk);
      }
    } else {
      const ci = careInfo(d.id);
      if (ci.pending) {
        const dot = new PIXI.Graphics();
        dot.beginFill(0xe8263f); dot.drawCircle(0, 0, 6); dot.endFill();
        dot.lineStyle({ width: 1.5, color: 0xffffff }); dot.drawCircle(0, 0, 6);
        dot.position.set(w / 2 - 8, -h / 2 + 8);
        c.addChild(dot);
      }
      if (equippedPet() === d.id) {
        const hi = makeIcon('heart', 14, PALETTE.pink);
        hi.position.set(-w / 2 + 11, h / 2 - 11);
        c.addChild(hi);
      }
    }
    c.eventMode = 'static';
    c.cursor = 'pointer';
    c.on('pointertap', () => {
      Sfx.tap();
      if (own) { this.kind = d.id; this.renderStage(); this.renderPanel(); return; }
      if (d.starter && !Object.keys(petState().owned).length) {
        openStarterPicker(this, () => {
          this.kind = equippedPet();
          if (this.root && !this.root.destroyed) { this.renderStage(); this.renderPanel(); }
        });
        return;
      }
      if (d.how === 'shop') { openBuyPet(this, d.id); return; }
      if (d.how === 'capsule') { openCapsuleInfo(this); return; }
      if (d.check()) {
        // earned already (the home-screen popup hasn't run yet): adopt right here
        adopt(d.id, 'milestone');
        const st2 = petState();
        if (!st2.unlockSeen.includes(d.id)) st2.unlockSeen.push(d.id);
        this.kind = d.id;
        this.renderStage();
        this.renderPanel();
        openAdoptCelebration(this, d.id, 'milestone');
        return;
      }
      const p = G.pt(c.getGlobalPosition());
      floatText(p.x, p.y - h * 0.4, `${d.goal}! (${d.progress()})`, { size: 17, fill: 0xffffff, dur: 1800 });
    });
    return c;
  }

  tapAcc(a, slot) {
    const kind = this.kind;
    if (!kind) return;
    const accs = petState().accs;
    if (a && !accs.includes(a.id)) {
      if (save.coins < a.price) {
        Sfx.bad();
        shake(slot, 5, 260);
        const p = G.pt(slot.getGlobalPosition());
        floatText(p.x, p.y - 34, `Need ${fmt(a.price - save.coins)} more coins`, { size: 17, fill: 0xffffff, dur: 1400 });
        return;
      }
      if (!buyAcc(a.id)) return;
      Sfx.buy();
      this.hud.refresh();
      const p = G.pt(slot.getGlobalPosition());
      sparkleBurst(p.x, p.y, { n: 16 });
      floatText(p.x, p.y - 34, `${a.name}!`, { size: 20, fill: 0xffe08a });
    }
    wearAcc(kind, a ? a.id : null);
    Sfx.equip();
    this.renderStage();
    if (this.art) this.art.hop();
    this.renderPanel();
  }
}

// ------------------------------------------------------------------ overlays

function overlay(scene, pw, ph, border = ROSE) {
  const W = G.W, H = G.H;
  const ov = new PIXI.Container();
  const dim = new PIXI.Graphics();
  dim.beginFill(0x50104a, 0.6); dim.drawRect(0, 0, W, H); dim.endFill();
  dim.eventMode = 'static';
  ov.addChild(dim);
  const box = new PIXI.Container();
  box.position.set(W / 2, H / 2);
  ov.addChild(box);
  box.addChild(makePanel(pw, ph, { border }));
  const k = Math.min(1, (H - 16) / ph, (W - 12) / pw);
  box.scale.set(k * 0.75);
  tween(box.scale, { x: k, y: k }, 360, { ease: Ease.backOut });
  ov.alpha = 0;
  tween(ov, { alpha: 1 }, 200);
  scene.root.addChild(ov);
  let closed = false;
  ov.close = (cb) => {
    if (closed) return;
    closed = true;
    tween(ov, { alpha: 0 }, 180, { onDone: () => { if (!ov.destroyed) ov.destroy({ children: true }); if (cb) cb(); } });
  };
  return { ov, box };
}

function rays(r, color = 0xffe08a) {
  const g = new PIXI.Graphics();
  for (let i = 0; i < 12; i++) {
    const a0 = (i / 12) * Math.PI * 2, a1 = a0 + Math.PI / 12;
    g.beginFill(color, 0.35);
    g.drawPolygon([0, 0, Math.cos(a0) * r, Math.sin(a0) * r, Math.cos(a1) * r, Math.sin(a1) * r]);
    g.endFill();
  }
  tween(g, { rotation: Math.PI * 2 }, 14000, { repeat: -1, ease: Ease.linear });
  return g;
}

function openBuyPet(scene, kind) {
  const d = petDef[kind];
  const pw = Math.min(360, G.W - 24), ph = 380;
  const { ov, box } = overlay(scene, pw, ph);
  const top = -ph / 2;
  const t = new PIXI.Text(`Adopt a ${d.name}?`, textStyle(26, PALETTE.pink, 0xffffff, 0));
  t.anchor.set(0.5); t.position.set(0, top + 38);
  fit(t, pw - 70);
  box.addChild(t);
  const x = iconButton('close', 40, 0xb9a8b8, () => ov.close());
  x.position.set(pw / 2 - 30, top + 30);
  box.addChild(x);
  const r0 = rays(130);
  r0.position.set(0, top + 160);
  box.addChild(r0);
  const art = drawPet(kind, { size: 150, stage: 0 });
  art.position.set(0, top + 230);
  box.addChild(art);
  art.eventMode = 'static';
  art.on('pointertap', () => { art.hop(); Sfx.petHappy(); });
  delay(400, () => !art.destroyed && art.hop());
  const s = new PIXI.Text(`${d.defName} starts as a baby and grows up with daily care.`, { ...textStyle(13, 0xa0688e, 0xffffff, 0), fontWeight: '800', wordWrap: true, wordWrapWidth: pw - 40 });
  s.anchor.set(0.5); s.position.set(0, top + 268);
  box.addChild(s);
  const afford = save.coins >= d.price;
  const b = makeButton(`Adopt  ${fmt(d.price)}`, {
    w: Math.min(240, pw - 60), h: 54, color: afford ? PALETTE.pink : 0xb9a8b8, icon: 'coin', fontSize: 20,
    onTap: () => {
      if (!afford) return;
      if (!buyPet(kind)) return;
      Sfx.buy();
      ov.close(() => {
        scene.kind = kind;
        scene.hud.refresh();
        scene.renderStage();
        scene.renderPanel();
        openAdoptCelebration(scene, kind, 'shop');
      });
    },
    enabled: afford,
  });
  b.position.set(0, top + ph - 58);
  box.addChild(b);
  if (!afford) {
    const n = new PIXI.Text(`You need ${fmt(d.price - save.coins)} more coins: play minigames!`, { ...textStyle(12, 0xe0596d, 0xffffff, 0), fontWeight: '800' });
    n.anchor.set(0.5); n.position.set(0, top + ph - 100);
    fit(n, pw - 30);
    box.addChild(n);
  }
}

function openCapsuleInfo(scene) {
  const pw = Math.min(360, G.W - 24), ph = 360;
  const { ov, box } = overlay(scene, pw, ph, 0x9a5ae8);
  const top = -ph / 2;
  const t = new PIXI.Text('Baby Dragon', textStyle(28, 0x9a5ae8, 0xffffff, 0));
  t.anchor.set(0.5); t.position.set(0, top + 38);
  box.addChild(t);
  const x = iconButton('close', 40, 0xb9a8b8, () => ov.close());
  x.position.set(pw / 2 - 30, top + 30);
  box.addChild(x);
  const art = drawPet('dragon', { size: 130, stage: 0, mood: 'happy' });
  art.position.set(0, top + 190);
  art.alpha = 0.9;
  box.addChild(art);
  const s = new PIXI.Text(
    `Pets can hatch from Glam Capsules! Every capsule has a ${Math.round(CAPSULE_HATCH.other * 100)}% bonus chance (Royal: ${Math.round(CAPSULE_HATCH.royal * 100)}%) to hatch a pet you don't have yet. The dragon only hatches there.`,
    { ...textStyle(13, 0x7a4fa0, 0xffffff, 0), fontWeight: '800', wordWrap: true, wordWrapWidth: pw - 40 },
  );
  s.anchor.set(0.5, 0); s.position.set(0, top + 206);
  box.addChild(s);
  const b = makeButton('Open capsules', {
    w: Math.min(240, pw - 60), h: 52, color: 0x9a5ae8, icon: 'capsule', fontSize: 19,
    onTap: () => ov.close(async () => { const { CapsuleScene } = await import('./capsule.js'); G.go(CapsuleScene); }),
  });
  b.position.set(0, top + ph - 44);
  box.addChild(b);
}

/**
 * "Pick your first pet!": kitten, puppy or bunny for free. cb(goToParlor).
 */
export function openStarterPicker(scene, cb) {
  const W = G.W;
  const pw = Math.min(420, W - 20), ph = 420;
  const { ov, box } = overlay(scene, pw, ph);
  const top = -ph / 2;
  const tag = new PIXI.Text('NEW!', textStyle(15, 0xffffff, 0xe8263f, 4));
  tag.anchor.set(0.5); tag.position.set(pw / 2 - 40, top + 22); tag.rotation = 0.15;
  box.addChild(tag);
  const t = new PIXI.Text('Pick your first pet!', textStyle(28, PALETTE.pink, 0xffffff, 0));
  t.anchor.set(0.5); t.position.set(0, top + 40);
  fit(t, pw - 80);
  box.addChild(t);
  const s = new PIXI.Text("It's free! Your pet joins you on the runway and grows up with daily care.", { ...textStyle(13, 0xa0688e, 0xffffff, 0), fontWeight: '800', wordWrap: true, wordWrapWidth: pw - 40 });
  s.anchor.set(0.5, 0); s.position.set(0, top + 64);
  box.addChild(s);
  const kinds = PETS.filter((d) => d.starter).map((d) => d.id);
  const cw = (pw - 30) / kinds.length;
  let picked = false;
  kinds.forEach((k, i) => {
    const c = new PIXI.Container();
    const g = new PIXI.Graphics();
    g.beginFill(0xfff3f9); g.drawRoundedRect(-cw / 2 + 4, -95, cw - 8, 190, 18); g.endFill();
    g.lineStyle({ width: 2.5, color: 0xffc0de }); g.drawRoundedRect(-cw / 2 + 4, -95, cw - 8, 190, 18); g.lineStyle(0);
    c.addChild(g);
    const art = drawPet(k, { size: Math.min(120, cw * 0.95), stage: 0 });
    art.position.set(0, 50);
    c.addChild(art);
    const n = new PIXI.Text(petDef[k].defName, textStyle(17, PALETTE.text, 0xffffff, 0));
    n.anchor.set(0.5); n.position.set(0, -80);
    c.addChild(n);
    const kn = new PIXI.Text(`the ${petDef[k].name}`, { ...textStyle(11, 0xa0688e, 0xffffff, 0), fontWeight: '800' });
    kn.anchor.set(0.5); kn.position.set(0, -62);
    c.addChild(kn);
    c.position.set(-pw / 2 + 15 + cw * i + cw / 2, top + 220);
    c.eventMode = 'static';
    c.cursor = 'pointer';
    c.on('pointerover', () => { art.hop(); });
    c.on('pointertap', () => {
      if (picked) return;
      picked = true;
      adopt(k, 'starter');
      Sfx.buy();
      ov.close(() => openAdoptCelebration(scene, k, 'starter', cb));
    });
    box.addChild(c);
    delay(300 + i * 250, () => !art.destroyed && art.hop());
  });
  const later = makeButton('Maybe later', {
    w: 180, h: 44, color: 0xb9a8b8, fontSize: 17,
    onTap: () => ov.close(() => cb && cb(false)),
  });
  later.position.set(0, top + ph - 40);
  box.addChild(later);
  const lt = new PIXI.Text('(you can adopt one anytime in the Pet Parlor)', { ...textStyle(10, 0xa0688e, 0xffffff, 0), fontWeight: '700' });
  lt.anchor.set(0.5); lt.position.set(0, top + ph - 78);
  box.addChild(lt);
  return ov;
}

/** Celebrate a new pet. source 'starter'|'shop'|'milestone'|'capsule'. cb(goToParlor) optional. */
export function openAdoptCelebration(scene, kind, source, cb) {
  if (!scene || !scene.root || scene.root.destroyed) { if (cb) cb(false); return null; }
  const d = petDef[kind];
  const p = pet(kind);
  const W = G.W;
  const pw = Math.min(380, W - 24), ph = 420;
  const { ov, box } = overlay(scene, pw, ph, source === 'capsule' ? 0x9a5ae8 : PALETTE.gold);
  const top = -ph / 2;
  Sfx.fanfare();
  confetti(W, 90);
  happytime();
  const titleTxt = source === 'capsule' ? 'A pet hatched!' : source === 'milestone' ? 'New pet unlocked!' : `Welcome home, ${p.name}!`;
  const t = new PIXI.Text(titleTxt, textStyle(28, source === 'capsule' ? 0x9a5ae8 : PALETTE.pink, 0xffffff, 0));
  t.anchor.set(0.5); t.position.set(0, top + 40);
  fit(t, pw - 30);
  box.addChild(t);
  const r0 = rays(150);
  r0.position.set(0, top + 180);
  box.addChild(r0);
  const art = drawPet(kind, { size: 160, stage: 0 });
  art.position.set(0, top + 262);
  box.addChild(art);
  art.scale.set(0.2);
  tween(art.scale, { x: 1, y: 1 }, 700, { ease: Ease.elasticOut, delay: 150 });
  const hopLoop = () => { if (art.destroyed) return; art.hop(); delay(1400, hopLoop); };
  delay(800, hopLoop);
  art.eventMode = 'static';
  art.on('pointertap', () => { art.hop(); Sfx.petHappy(); const g = G.pt(art.getGlobalPosition()); floatHearts(g.x, g.y - 100, 3); });
  let sub;
  if (source === 'capsule') sub = `${p.name} the ${d.name} hopped out of your capsule!`;
  else if (source === 'milestone') sub = `${d.goal}: done! ${p.name} the ${d.name} is yours.`;
  else sub = `${p.name} the ${d.name} is your new best friend!`;
  const s = new PIXI.Text(sub, { ...textStyle(15, PALETTE.text, 0xffffff, 0), fontWeight: '800', wordWrap: true, wordWrapWidth: pw - 40 });
  s.anchor.set(0.5, 0); s.position.set(0, top + 284);
  box.addChild(s);
  const s2 = new PIXI.Text('Feed and pat every day to help them grow!', { ...textStyle(12, 0xa0688e, 0xffffff, 0), fontWeight: '800' });
  s2.anchor.set(0.5, 0); s2.position.set(0, top + 284 + s.height + 4);
  fit(s2, pw - 30);
  box.addChild(s2);
  const bw = (pw - 50) / 2;
  const go = makeButton('Say hi!', {
    w: bw, h: 50, color: PALETTE.pink, fontSize: 19,
    onTap: () => ov.close(() => {
      if (cb) cb(true);
      else import('./pets.js').then((m) => G.go(m.PetScene, { kind }));
    }),
  });
  go.position.set(bw / 2 + 5, top + ph - 42);
  box.addChild(go);
  const later = makeButton('Later', {
    w: bw, h: 50, color: 0xb9a8b8, fontSize: 18,
    onTap: () => ov.close(() => {
      if (cb) cb(false);
      else if (scene instanceof PetScene) { scene.kind = kind; scene.renderStage(); scene.renderPanel(); }
    }),
  });
  later.position.set(-bw / 2 - 5, top + ph - 42);
  box.addChild(later);
  return ov;
}
