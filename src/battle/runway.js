// Style Battle — the runway. Stylists strut toward the camera one by one,
// strike poses, the crowd reacts, and you rate each rival with 1-5 stars.

import { makeButton, textStyle, PALETTE } from '../ui.js';
import { createCharacter } from '../character.js';
import { petForCharacter } from '../pets.js';
import { sparkleBurst, floatText, floatHearts } from '../effects.js';
import { tween, Ease } from '../tween.js';
import { Sfx } from '../sound.js';
import { rand, choice, lerp, mixColor, darken, starPoints } from '../util.js';
import { themeScore } from './themes.js';
import { expectedStars } from './room.js';
import { nameBlock, starRating, cameraFlash, themePill } from './widgets.js';

const WALK_IN = 1700;
const EXIT_MS = 480;

export class RunwayUI {
  constructor(scene) {
    this.scene = scene;
    this.room = scene.room;
    this.theme = this.room.theme;
    this.alive = true;
    this.root = new PIXI.Container();
    this.t = 0;
    this.walkers = [];
    this.cheer = 0;
    this.build();
    // the room may already have someone on the runway
    if (this.room.walker) this.onWalk({ playerId: this.room.walker, index: this.room.order.indexOf(this.room.walker) });
  }

  build() {
    const { W, H, portrait } = this.scene;
    const r = this.root;
    const short = H < 520;
    this.y0 = portrait ? H * 0.25 : H * (short ? 0.26 : 0.22);
    this.y1 = portrait ? H * 0.77 : H * 0.9;
    if (portrait && this.room.openBallot) this.y1 = Math.min(this.y1, H - 192);
    this.topHalf = portrait ? W * 0.1 : W * 0.06;
    this.botHalf = portrait ? W * 0.36 : W * 0.2;
    this.charH = portrait ? Math.min(H * 0.42, W * 0.98) : H * (short ? 0.6 : 0.62);
    this.cx = W / 2;

    // back wall with the theme sign
    const wall = new PIXI.Graphics();
    wall.beginFill(0x000000, 0.25);
    wall.drawRect(0, 0, W, this.y0 + 6);
    wall.endFill();
    // arch
    const aw = this.topHalf * 2 + 40, ah = portrait ? Math.min(this.y0 * 0.45, 104) : Math.min(this.y0 * 0.62, 130);
    wall.beginFill(darken(this.theme.accent, 0.5), 0.9);
    wall.drawRoundedRect(this.cx - aw / 2, this.y0 - ah, aw, ah + 6, 22);
    wall.endFill();
    wall.beginFill(0xfff3c0, 0.22);
    wall.drawRoundedRect(this.cx - aw / 2 + 8, this.y0 - ah + 8, aw - 16, ah - 2, 16);
    wall.endFill();
    r.addChild(wall);
    // arch bulbs
    this.bulbs = [];
    for (let i = 0; i < 14; i++) {
      const b = new PIXI.Graphics();
      b.beginFill(0xfff3c0);
      b.drawCircle(0, 0, 3.5);
      b.endFill();
      const side = i < 7 ? -1 : 1;
      const k = i % 7;
      b.position.set(this.cx + side * (aw / 2 - 4), this.y0 - ah + 10 + k * (ah - 10) / 6);
      r.addChild(b);
      this.bulbs.push(b);
    }

    // runway in perspective
    const rw = new PIXI.Graphics();
    const bands = 14;
    for (let i = 0; i < bands; i++) {
      const t0 = i / bands, t1 = (i + 1) / bands;
      const ya = lerp(this.y0, this.y1 + 40, t0), yb = lerp(this.y0, this.y1 + 40, t1);
      const ha = lerp(this.topHalf, this.botHalf, t0), hb = lerp(this.topHalf, this.botHalf, t1);
      rw.beginFill(mixColor(darken(this.theme.accent, 0.55), mixColor(this.theme.accent, 0xffffff, 0.15), t0), 1);
      rw.drawPolygon([this.cx - ha, ya, this.cx + ha, ya, this.cx + hb, yb, this.cx - hb, yb]);
      rw.endFill();
    }
    // center glossy stripe
    rw.beginFill(0xffffff, 0.12);
    rw.drawPolygon([this.cx - this.topHalf * 0.2, this.y0, this.cx + this.topHalf * 0.2, this.y0, this.cx + this.botHalf * 0.2, this.y1 + 40, this.cx - this.botHalf * 0.2, this.y1 + 40]);
    rw.endFill();
    // edge rails
    rw.lineStyle({ width: 3, color: 0xffe08a, alpha: 0.9 });
    rw.moveTo(this.cx - this.topHalf, this.y0); rw.lineTo(this.cx - this.botHalf, this.y1 + 40);
    rw.moveTo(this.cx + this.topHalf, this.y0); rw.lineTo(this.cx + this.botHalf, this.y1 + 40);
    rw.lineStyle(0);
    r.addChild(rw);
    // edge lights that chase toward the camera
    this.edgeLights = [];
    for (let i = 0; i < 9; i++) {
      for (const side of [-1, 1]) {
        const t = i / 8;
        const l = new PIXI.Graphics();
        l.beginFill(0xffffff);
        l.drawCircle(0, 0, lerp(2.2, 5, t));
        l.endFill();
        l.position.set(this.cx + side * lerp(this.topHalf, this.botHalf, t), lerp(this.y0, this.y1 + 40, t));
        l.meta = { i };
        r.addChild(l);
        this.edgeLights.push(l);
      }
    }

    // theme sign
    const sign = themePill(this.theme, short ? 13 : 15, Math.min(W - 120, 340));
    sign.position.set(this.cx, this.y0 - ah + (short ? 6 : 10));
    r.addChild(sign);
    // glowing doorway the stylists step out of
    const door = new PIXI.Graphics();
    door.beginFill(0xfff3c0, 0.35);
    door.drawRoundedRect(this.cx - this.topHalf + 4, this.y0 - ah * 0.62, this.topHalf * 2 - 8, ah * 0.62 + 4, 10);
    door.endFill();
    door.beginFill(0xffffff, 0.35);
    door.drawRoundedRect(this.cx - this.topHalf * 0.6, this.y0 - ah * 0.5, this.topHalf * 1.2, ah * 0.5 + 4, 8);
    door.endFill();
    r.addChildAt(door, r.getChildIndex(rw));

    // spotlight puddle at the front
    this.spot = new PIXI.Graphics();
    this.spot.beginFill(0xfff3c0, 0.32);
    this.spot.drawEllipse(0, 0, this.botHalf * 0.75, this.charH * 0.07);
    this.spot.endFill();
    this.spot.position.set(this.cx, this.y1 + 4);
    this.spot.alpha = 0;
    r.addChild(this.spot);

    // crowd banks along both edges
    this.crowd = new PIXI.Container();
    this.heads = [];
    const rows = portrait ? 6 : 5;
    for (let k = 0; k < rows; k++) {
      const t = (k + 0.5) / rows;
      const y = lerp(this.y0 + 30, this.y1 + 30, t);
      const edge = lerp(this.topHalf, this.botHalf, t);
      const size = lerp(7, portrait ? 17 : 20, t);
      for (const side of [-1, 1]) {
        const room = side < 0 ? this.cx - edge : W - (this.cx + edge);
        const n = Math.max(1, Math.min(portrait ? 6 : 5, Math.floor(room / (size * 2.3))));
        for (let j = 0; j < n; j++) {
          const x = this.cx + side * (edge + size * 1.4 + j * size * 2.3 + rand(-3, 3));
          this.addHead(x, y + rand(-4, 4), size);
        }
      }
    }
    // front row
    const fs = portrait ? 24 : 22;
    for (let x = -10; x < W + 30; x += fs * 2.1) this.addHead(x + rand(-6, 6), H + fs * 0.6, fs);
    r.addChild(this.crowd);

    this.walkLayer = new PIXI.Container();
    r.addChildAt(this.walkLayer, r.getChildIndex(this.crowd));
    this.flashLayer = new PIXI.Container();
    r.addChild(this.flashLayer);

    // name tag + progress
    this.tag = new PIXI.Container();
    this.tagSize = short ? 22 : 28;
    this.tag.position.set(this.cx, portrait ? Math.max(62, this.y0 - ah - 62) : (short ? 70 : 92));
    if (portrait) {
      // short portrait phones: keep the GLAM SQUAD ribbon clear of the theme sign under it
      const signTop = sign.y - sign.height / 2;
      if (this.tag.y + 28 * 1.4 > signTop - 2) this.tagSize = 22;
      this.tag.y = Math.max(44, Math.min(this.tag.y, signTop - 2 - this.tagSize * 1.4));
    }
    if (!portrait) this.tag.position.set(W * 0.18, H * 0.3);
    r.addChild(this.tag);
    this.progress = new PIXI.Text('', textStyle(15, 0xffffff, 0x3a1030, 4));
    this.progress.anchor.set(1, 0.5);
    this.progress.position.set(W - 16, 30);
    r.addChild(this.progress);

    // rating panel
    this.ratePanel = new PIXI.Container();
    const pw = Math.min(portrait ? W - 20 : W * 0.32, 380), ph = 112;
    this.rateW = pw;
    if (portrait) this.ratePanel.position.set(W / 2, H - ph / 2 - 10);
    else this.ratePanel.position.set(W - pw / 2 - 12, H * 0.62);
    r.addChild(this.ratePanel);
    if (this.room.openBallot) {
      this.ratePanel.y = Math.min(this.ratePanel.y, H - ph / 2 - 72);
      const grid = makeButton('Vote grid', {
        w: Math.min(190, pw), h: 44, fontSize: 18, color: PALETTE.purple, icon: 'star',
        onTap: () => this.room.openBallot(),
      });
      grid.position.set(this.ratePanel.x, this.ratePanel.y + ph / 2 + 36);
      r.addChild(grid);
    }
  }

  addHead(x, y, size) {
    const p = new PIXI.Container();
    const col = mixColor(0x1a0a24, 0x3a1a50, Math.random());
    const g = new PIXI.Graphics();
    g.beginFill(col);
    g.drawCircle(0, -size * 2.1, size);
    g.drawRoundedRect(-size * 1.25, -size * 1.5, size * 2.5, size * 2.2, size * 0.7);
    g.endFill();
    p.addChild(g);
    const hands = new PIXI.Graphics();
    hands.beginFill(col);
    hands.drawCircle(-size * 0.55, -size * 2.7, size * 0.36);
    hands.drawCircle(size * 0.55, -size * 2.7, size * 0.36);
    hands.endFill();
    hands.alpha = 0;
    p.addChild(hands);
    // phone screens for camera flashes
    p.meta = { baseY: y, ph: rand(0, 7), hands, size };
    p.position.set(x, y);
    this.crowd.addChild(p);
    this.heads.push(p);
  }

  // ------------------------------------------------------------ walks
  // Looks are locked before the runway. Build at most one model ahead when
  // the browser has spare time, keeping the actual changeover frame light.
  prepareNext(index) {
    if (!window.requestIdleCallback || index < 0) return;
    const id = this.room.order[index + 1];
    if (!id) return;
    const prepare = (deadline) => {
      this.idleJob = null;
      if (!this.alive || this.root.destroyed) return;
      if (deadline.timeRemaining() < 8) {
        if (this.room.timeLeft() > 500) this.idleJob = window.requestIdleCallback(prepare);
        return;
      }
      const next = this.room.players.find(p => p.id === id);
      if (!next) return;
      const { eq, skin, look } = next.avatar;
      this.prepared = { avatar: next.avatar, ch: createCharacter(eq, skin, { look }) };
    };
    this.idleJob = window.requestIdleCallback(prepare);
  }

  clearPrepared() {
    if (this.idleJob != null) window.cancelIdleCallback(this.idleJob);
    this.idleJob = null;
    this.prepared?.ch.destroy({ children: true });
    this.prepared = null;
  }

  onWalk({ playerId, index }) {
    if (!this.alive) return;
    const p = this.room.players.find((x) => x.id === playerId);
    if (!p) return;
    for (const w of this.walkers) if (!w.exiting) { w.exiting = true; w.exitT = 0; }
    // A live room can skip a walk when a player reconnects.
    const ch = this.prepared?.avatar === p.avatar
      ? this.prepared.ch : createCharacter(p.avatar.eq, p.avatar.skin, { look: p.avatar.look });
    if (ch === this.prepared?.ch) this.prepared = null;
    this.clearPrepared();
    this.prepareNext(index);
    if (p.isMe) petForCharacter(ch); // the companion pet struts along
    const score = p.score ?? themeScore(p.avatar.eq, this.theme, p.avatar.look).score;
    const hype = expectedStars(score);
    const w = {
      p, ch, t: 0, hype, score, base: this.charH / 560,
      poses: [choice(['hop', 'lean']), choice(['spin', 'spin', 'lean2'])],
      dir: Math.random() < 0.5 ? -1 : 1, reacted: false,
    };
    ch.scale.set(w.base * 0.4);
    ch.position.set(this.cx, this.y0 + 8);
    ch.alpha = 0;
    this.walkLayer.addChild(ch);
    this.walkers.push(w);
    Sfx.whoosh();

    // tag
    this.tag.removeChildren().forEach((c) => c.destroy({ children: true }));
    const nb = nameBlock(p, this.tagSize || 28);
    this.tag.addChild(nb);
    const tl = new PIXI.Text(p.isMe ? 'Strut your stuff!' : p.title, textStyle(13, 0xffe08a, 0x3a1030, 3));
    tl.anchor.set(0.5);
    tl.y = -26;
    this.tag.addChild(tl);
    this.tag.scale.set(0.6);
    tween(this.tag.scale, { x: 1, y: 1 }, 380, { ease: Ease.backOut });
    this.progress.text = `${index + 1} / ${this.room.order.length}`;

    this.buildRate(p);
  }

  buildRate(p) {
    const c = this.ratePanel;
    c.removeChildren().forEach((x) => x.destroy({ children: true }));
    const pw = this.rateW, ph = 112;
    const bg = new PIXI.Graphics();
    bg.beginFill(0x2a0f3a, 0.82);
    bg.drawRoundedRect(-pw / 2, -ph / 2, pw, ph, 26);
    bg.endFill();
    bg.lineStyle({ width: 3, color: p.isMe ? PALETTE.pink : PALETTE.gold, alpha: 0.9 });
    bg.drawRoundedRect(-pw / 2, -ph / 2, pw, ph, 26);
    c.addChild(bg);
    if (p.isMe) {
      const t = new PIXI.Text("It's YOUR turn! ✨", textStyle(26, 0xffe08a, PALETTE.pinkDark, 6));
      t.anchor.set(0.5);
      t.y = -14;
      c.addChild(t);
      const s = new PIXI.Text('The Glam Squad is rating your look…', { ...textStyle(14, 0xffffff, 0x3a1030, 3) });
      s.anchor.set(0.5);
      s.y = 22;
      if (s.width > pw - 20) s.scale.set((pw - 20) / s.width);
      c.addChild(s);
      const fit = Math.min(1, (pw - 20) / (t.width * 1.08));
      t.scale.set(fit);
      tween(t.scale, { x: 1.08 * fit, y: 1.08 * fit }, 500, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
      return;
    }
    const q = new PIXI.Text(`Rate ${p.name}'s look!`, textStyle(19, 0xffffff, 0x3a1030, 4));
    q.anchor.set(0.5);
    q.y = -32;
    if (q.width > pw - 16) q.scale.set((pw - 16) / q.width);
    c.addChild(q);
    const size = Math.min(46, (pw - 40) / 6);
    const rating = starRating(size, (n, pts) => this.rate(p, n, pts));
    rating.y = 16;
    c.addChild(rating);
    if (this.room.myVotes[p.id]) { rating.set(this.room.myVotes[p.id]); rating.lock(); }
    this.rating = rating;
    this.rateQ = q;
  }

  rate(p, n, pts) {
    if (!this.room.vote(p.id, n)) return;
    this.rating.lock();
    this.rateQ.text = `You gave ${p.name} ${'★'.repeat(n)}`;
    if (this.rateQ.width > this.rateW - 16) this.rateQ.width = this.rateW - 16;
    const w = this.walkers.find((x) => x.p === p && !x.exiting);
    const tx = w ? w.ch.x : this.cx, ty = w ? w.ch.y - this.charH * 0.8 : this.y1 - this.charH;
    pts.slice(0, n).forEach((pt, i) => this.flyStar(pt.x, pt.y, tx + rand(-30, 30), ty + rand(-20, 20), i * 70));
    if (n >= 4) { this.cheer = 900; Sfx.cheer(); }
    if (w) floatHearts(tx, ty, n);
  }

  flyStar(x, y, tx, ty, delayMs) {
    const g = new PIXI.Graphics();
    g.beginFill(0xffd35c);
    g.drawPolygon(starPoints(0, 0, 5, 14, 6));
    g.endFill();
    g.position.set(x, y);
    this.flashLayer.addChild(g);
    const sx = x, sy = y, mx = (x + tx) / 2 + rand(-60, 60), my = Math.min(y, ty) - 60;
    const o = { t: 0 };
    tween(o, { t: 1 }, 600, {
      delay: delayMs, ease: Ease.quadIn,
      onUpdate: () => {
        if (g.destroyed) return;
        const u = 1 - o.t;
        g.x = u * u * sx + 2 * u * o.t * mx + o.t * o.t * tx;
        g.y = u * u * sy + 2 * u * o.t * my + o.t * o.t * ty;
        g.rotation += 0.2;
      },
      onDone: () => { if (!g.destroyed) g.destroy(); sparkleBurst(tx, ty, { n: 5, power: 0.6 }); },
    });
  }

  reaction(w) {
    const h = w.hype;
    const words = w.p.isMe && h < 3 ? ['Cute!', 'Sweet!', 'Lovely!'] : h >= 4.6 ? ['ICONIC!', 'SLAY!!', 'STUNNING!'] : h >= 3.8 ? ['Gorgeous!', 'Fabulous!', 'Love it!'] : h >= 3 ? ['So cute!', 'Pretty!', 'Nice look!'] : h >= 2.2 ? ['Nice!', 'Cute!'] : ['Hmm…', 'Interesting…'];
    const word = choice(words);
    floatText(this.cx, this.y1 - this.charH * 1.02, word, { size: h >= 4.6 ? 38 : 30, fill: h >= 3.8 ? 0xffe08a : 0xffffff, stroke: PALETTE.pinkDark, dur: 1300 });
    floatHearts(this.cx, this.y1 - this.charH * 0.6, Math.round(h * 1.6));
    this.cheer = 600 + h * 350;
    if (h >= 3.4) Sfx.cheer(); else Sfx.clap();
    if (w.p.isMe) {
      sparkleBurst(this.cx, this.y1 - this.charH * 0.5, { n: 34, power: 1.6 });
      Sfx.sparkle();
    }
  }

  update(ms) {
    this.t += ms;
    const k = Math.floor(this.t / 110);
    this.bulbs.forEach((b, i) => { if (!b.destroyed) b.alpha = (i + k) % 2 ? 1 : 0.3; });
    this.edgeLights.forEach((l) => { if (!l.destroyed) l.alpha = ((l.meta.i - k) % 9 + 9) % 9 < 2 ? 1 : 0.35; });
    if (this.cheer > 0) this.cheer -= ms;
    const clapping = this.cheer > 0;
    for (const p of this.heads) {
      if (p.destroyed) continue;
      const m = p.meta;
      if (clapping) {
        p.y = m.baseY - Math.abs(Math.sin(this.t / 120 + m.ph)) * m.size * 0.4;
        m.hands.alpha = 1;
        m.hands.y = -Math.abs(Math.sin(this.t / 120 + m.ph)) * m.size * 0.4;
      } else {
        p.y = m.baseY - Math.sin(this.t / 800 + m.ph) * 1.5;
        m.hands.alpha = 0;
      }
    }
    // camera flashes: more for better looks
    const live = this.walkers.find((w) => !w.exiting);
    const rate = live && live.t > WALK_IN * 0.6 ? 0.03 + 0.05 * (live.hype / 5) + (clapping ? 0.05 : 0) : 0.012;
    if (Math.random() < rate) {
      const h = choice(this.heads);
      if (h && !h.destroyed) {
        cameraFlash(this.flashLayer, h.x, h.y - h.meta.size * 2.2, live && live.hype > 4.2);
        if (Math.random() < 0.4) Sfx.shutter();
      }
    }
    for (let i = this.walkers.length - 1; i >= 0; i--) {
      const w = this.walkers[i];
      if (w.ch.destroyed) { this.walkers.splice(i, 1); continue; }
      this.animWalker(w, ms);
      if (w.exiting && w.exitT >= EXIT_MS) { w.ch.destroy({ children: true }); this.walkers.splice(i, 1); }
    }
  }

  animWalker(w, ms) {
    const ch = w.ch;
    ch.charUpdate(ms);
    w.t += ms;
    if (w.exiting) {
      ch.scale.set(w.base); // A vote can end a spin while the model is edge-on.
      w.exitT += ms;
      const e = Math.min(1, w.exitT / EXIT_MS);
      ch.x = this.cx + w.dir * e * e * this.scene.W * 0.6;
      ch.alpha = 1 - e;
      ch.rotation = w.dir * 0.08 * e;
      ch.y = this.y1 - Math.abs(Math.sin(w.exitT / 90)) * 8;
      if (this.spot.alpha > 0) this.spot.alpha = Math.max(0, this.spot.alpha - ms / 300);
      return;
    }
    const t = w.t;
    if (t < WALK_IN) {
      const p = t / WALK_IN;
      const e = 1 - Math.pow(1 - p, 1.6);
      const s = w.base * lerp(0.4, 1, e);
      ch.alpha = Math.min(1, t / 250);
      ch.x = this.cx + Math.sin(t / 260) * 6 * e;
      ch.y = lerp(this.y0 + 8, this.y1, e) - Math.abs(Math.sin(t / 130)) * 9 * s / w.base;
      ch.rotation = Math.sin(t / 260) * 0.05;
      ch.scale.set(s);
      return;
    }
    if (!w.reacted) {
      w.reacted = true;
      ch.rotation = 0;
      ch.scale.set(w.base);
      this.spot.alpha = 1;
      this.reaction(w);
    }
    ch.y = this.y1;
    ch.x = this.cx;
    const pt = t - WALK_IN;
    const pose = (name, start, dur) => {
      if (pt < start || pt > start + dur) return false;
      const u = (pt - start) / dur;
      if (name === 'hop') { ch.y = this.y1 - Math.abs(Math.sin(u * Math.PI * 2)) * 22; ch.scale.set(w.base); }
      else if (name === 'lean') { ch.rotation = Math.sin(u * Math.PI) * 0.13 * w.dir; }
      else if (name === 'lean2') { ch.rotation = Math.sin(u * Math.PI * 2) * 0.11; }
      else if (name === 'spin') { ch.scale.x = w.base * Math.cos(u * Math.PI * 2); ch.scale.y = w.base; if (u > 0.98) ch.scale.x = w.base; }
      return true;
    };
    if (!pose(w.poses[0], 100, 600) && !pose(w.poses[1], 950, 700)) {
      ch.rotation *= 0.85;
      ch.scale.set(w.base * (1 + Math.sin(pt / 300) * 0.012));
    }
    if (pt > 950 && !w.posed2) {
      w.posed2 = true;
      Sfx.sparkle();
      sparkleBurst(this.cx, this.y1 - this.charH * 0.45, { n: 10 + Math.round(w.hype * 3), power: 1 });
      if (w.poses[1] === 'spin') floatText(this.cx + 60, this.y1 - this.charH * 0.55, 'Twirl!', { size: 22, fill: 0xffffff, stroke: PALETTE.purple });
      else floatText(this.cx - 60, this.y1 - this.charH * 0.55, 'Pose!', { size: 22, fill: 0xffffff, stroke: PALETTE.purple });
    }
  }

  dispose() { this.alive = false; this.clearPrepared(); }
}

