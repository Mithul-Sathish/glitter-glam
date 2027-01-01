// Style Battle — final votes, then the podium and rewards.

import { G } from '../game.js';
import { level } from '../save.js';
import { makeButton, makePanel, makeHUD, makeIcon, iconButton, textStyle, PALETTE } from '../ui.js';
import { characterAtHeight } from '../character.js';
import { sparkleBurst, confetti, floatHearts, coinFly, prizeGlow } from '../effects.js';
import { tween, Ease, delay } from '../tween.js';
import { Sfx } from '../sound.js';
import { happytime } from '../portal.js';
import { doubleCoinsButton } from '../adui.js';
import { darken, fmt, rand } from '../util.js';
import { recordBattle, battleStats } from './stats.js';
import { gridFigure, starRating, timerBubble, playerToken, squadRibbon, themePill } from './widgets.js';
import { battleShare } from '../viral/challenge.js';
import { holdToasts } from '../toast.js';

const ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];

// ------------------------------------------------------------------ votes
export class VoteUI {
  constructor(scene) {
    this.scene = scene;
    this.room = scene.room;
    this.alive = true;
    this.root = new PIXI.Container();
    this.t = 0;
    this.total = Math.max(1, this.room.timeLeft());
    const rivals = this.room.players.filter((p) => !p.isMe);
    if (rivals.every((p) => this.room.myVotes[p.id])) this.buildTally();
    else this.buildGrid(rivals);
  }

  buildTally() {
    const { W, H } = this.scene;
    const t = new PIXI.Text('Counting the stars…', textStyle(Math.min(34, W * 0.08), 0xffe08a, PALETTE.pinkDark, 7));
    t.anchor.set(0.5);
    t.position.set(W / 2, H * 0.42);
    this.root.addChild(t);
    this.ring = new PIXI.Container();
    this.ring.position.set(W / 2, H * 0.42);
    for (let i = 0; i < 10; i++) {
      const s = makeIcon('star', 22);
      const a = (i / 10) * Math.PI * 2;
      s.position.set(Math.cos(a) * 120, Math.sin(a) * 70);
      this.ring.addChild(s);
    }
    this.root.addChild(this.ring);
    Sfx.drumroll(Math.min(1.6, this.total / 1000));
  }

  buildGrid(rivals) {
    const { W, H, portrait } = this.scene;
    const short = H < 520;
    const head = new PIXI.Text('Final votes!', textStyle(short ? 26 : 34, 0xffe08a, PALETTE.pinkDark, 7));
    head.anchor.set(0.5);
    head.position.set(W / 2, portrait ? 78 : (short ? 26 : 40));
    this.root.addChild(head);
    const sub = new PIXI.Text('Tap a look to zoom or tap stars to vote', textStyle(short ? 13 : 15, 0xffffff, 0x3a1030, 4));
    if (sub.width > W - 24) sub.scale.set((W - 24) / sub.width);
    sub.anchor.set(0.5);
    sub.position.set(W / 2, head.y + (short ? 24 : 32));
    this.root.addChild(sub);
    this.timer = timerBubble(short ? 22 : 26);
    this.timer.position.set(W - 38, 36);
    this.root.addChild(this.timer);

    const top = sub.y + 22, bottom = H - (short ? 62 : 86);
    const aw = W - 20, ah = bottom - top, gap = 8;
    let best = null;
    for (let cols = 2; cols <= 7; cols++) {
      const rows = Math.ceil(rivals.length / cols);
      const cw = (aw - (cols - 1) * gap) / cols;
      const chh = (ah - (rows - 1) * gap) / rows;
      const w = Math.min(cw, chh * 1.18, 170), h = Math.min(chh, w * 1.9);
      if (!best || w * h > best.w * best.h) best = { cols, rows, w, h };
    }
    const { cols, rows, w, h } = best;
    const margin = (ah - rows * h - (rows - 1) * gap) / 2;
    rivals.forEach((p, i) => {
      const row = Math.floor(i / cols);
      const inRow = Math.min(cols, rivals.length - row * cols);
      const x = W / 2 + ((i % cols) - (inRow - 1) / 2) * (w + gap);
      const y = top + margin + row * (h + gap) + h / 2;
      this.root.addChild(this.card(p, x, y, w, h));
    });
    const done = makeButton('Done', { w: 180, h: short ? 48 : 56, color: PALETTE.mint, fontSize: 22, icon: 'check', onTap: () => this.room.doneVoting() });
    done.position.set(W / 2, H - (short ? 32 : 46));
    this.root.addChild(done);
  }

  card(p, x, y, w, h) {
    const c = new PIXI.Container();
    c.position.set(x, y);
    const rated = !!this.room.myVotes[p.id];
    const g = new PIXI.Graphics();
    g.beginFill(0x2a0f3a, 0.75);
    g.drawRoundedRect(-w / 2, -h / 2, w, h, 18);
    g.endFill();
    g.lineStyle({ width: 3, color: rated ? 0xffffff : PALETTE.pink, alpha: rated ? 0.4 : 1 });
    g.drawRoundedRect(-w / 2, -h / 2, w, h, 18);
    c.addChild(g);
    // the girl fills the card down to just above her name (feet at 0.86 of her height)
    const chH = Math.min(h * 0.8, (h * 0.78 - 18) / 0.86);
    const feetY = -h / 2 + 6 + chH * 0.86;
    const nm = new PIXI.Text(p.name, textStyle(Math.min(16, w * 0.13), 0xffffff, darken(p.color, 0.4), 3));
    nm.anchor.set(0.5);
    if (nm.width > w - 8) nm.scale.set((w - 8) / nm.width);
    nm.y = h / 2 - h * 0.22;
    c.addChild(nm);
    const rate = (n) => {
      if (this.room.vote(p.id, n)) {
        rating.set(n);
        g.clear();
        g.beginFill(0x2a0f3a, 0.75);
        g.drawRoundedRect(-w / 2, -h / 2, w, h, 18);
        g.endFill();
        g.lineStyle({ width: 3, color: 0xffe08a });
        g.drawRoundedRect(-w / 2, -h / 2, w, h, 18);
        floatHearts(x, y - h * 0.2, n);
      }
    };
    const rating = starRating(Math.min(24, (w - 12) / 6, h * 0.145), rate);
    rating.y = h / 2 - h * 0.09;
    if (rated) rating.set(this.room.myVotes[p.id]);
    c.addChild(rating);
    g.eventMode = 'static';
    g.cursor = 'pointer';
    g.on('pointertap', () => this.zoom(p, rate));
    if (!rated) tween(c.scale, { x: 1.03, y: 1.03 }, 600, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
    // the girls are built one per frame in update() (7 at once is a hitch on phones)
    (this.pending || (this.pending = [])).push({ c, p, chH, feetY });
    return c;
  }

  // The grid stays one-tap. For small screens a tap on the outfit itself
  // opens a closer look with a thumb-sized set of stars.
  zoom(p, rate) {
    const { W, H } = this.scene;
    const overlay = new PIXI.Container();
    this.scene.backBtn.visible = false;
    const close = () => {
      this.scene.backBtn.visible = true;
      overlay.destroy({ children: true });
    };
    const dim = new PIXI.Graphics();
    dim.beginFill(0x2a0f3a, 0.96).drawRect(0, 0, W, H).endFill();
    dim.eventMode = 'static';
    dim.on('pointertap', close);
    overlay.addChild(dim);
    const title = new PIXI.Text(p.isChallenger ? p.name + ' · Saved look' : p.name, textStyle(23, 0xffffff, darken(p.color, 0.45), 4));
    title.anchor.set(0.5);
    title.position.set(W / 2, 32);
    if (title.width > W - 144) title.scale.set((W - 144) / title.width);
    const size = Math.min(48, (W - 24) / 6);
    const rating = starRating(size, n => { rate(n); close(); });
    rating.set(this.room.myVotes[p.id] || 0);
    rating.position.set(W / 2, H - 42);
    const chH = Math.min(H - 142, W * 1.45);
    const ch = gridFigure(p, chH);
    ch.position.set(W / 2, (H - 26) / 2 + chH * 0.4);
    const back = iconButton('close', 44, PALETTE.pink, close);
    back.position.set(32, 32);
    overlay.addChild(ch, title, rating, back);
    this.root.addChild(overlay);
    this.root.addChild(this.timer);
  }

  buildNextChar() {
    const job = this.pending && this.pending.shift();
    if (!job || job.c.destroyed) return;
    const { c, p, chH, feetY } = job;
    const ch = gridFigure(p, chH);
    ch.position.set(0, feetY);
    c.addChildAt(ch, 1); // over the card, under the name + stars
    const s = ch.scale.x;
    ch.scale.set(s * 0.6);
    tween(ch.scale, { x: s, y: s }, 260, { ease: Ease.backOut });
    c.ch = ch;
    (this.chars || (this.chars = [])).push(ch);
  }

  update(ms) {
    this.t += ms;
    if (this.ring && !this.ring.destroyed) {
      this.ring.rotation += ms / 900;
      this.ring.children.forEach((s, i) => { s.rotation = -this.ring.rotation; s.scale.set(0.8 + 0.3 * Math.sin(this.t / 150 + i)); });
    }
    if (this.timer) this.timer.set(this.room.phase === 'vote' ? this.room.timeLeft() : 0, this.total);
    if (this.pending && this.pending.length && this.alive) this.buildNextChar();
    if (this.chars) for (const ch of this.chars) if (!ch.destroyed) ch.charUpdate?.(ms);
  }

  dispose() { this.alive = false; }
}

// ------------------------------------------------------------------ results
export class ResultsUI {
  constructor(scene, results) {
    this.scene = scene;
    this.room = scene.room;
    this.results = results;
    this.alive = true;
    this.root = new PIXI.Container();
    this.chars = [];
    this.t = 0;
    // XP / league toasts wait until the podium and rewards are on screen
    holdToasts(true, 15000);
    this.holding = true;
    // pay out immediately so leaving early never loses the reward
    this.reward = recordBattle({ results, theme: this.room.theme, myVotes: this.room.myVotes, meId: this.room.meId, players: this.room.players });
    if (this.reward.won) happytime();
    // challenge-a-friend / send-it-back (src/viral/challenge.js)
    try { this.share = battleShare(this); } catch (e) { console.warn('[battle] share', e); this.share = null; }
    this.run();
  }

  wait(ms) { return new Promise((res) => delay(ms, res)); }
  player(id) { return this.room.players.find((p) => p.id === id); }

  async run() {
    const { W, H, portrait } = this.scene;
    const short = H < 520;
    // layout regions
    if (portrait) {
      const charH = Math.min(H * 0.24, 220);
      const ground = Math.min(H * 0.4, 350) + charH * 0.36;
      this.pod = { cx: W / 2, ground, w: Math.min(W - 20, 420), charH };
      this.bannerY = ground + 70;
      const top = this.bannerY + 54;
      this.panel = { x: W / 2, y: (top + H - 6) / 2, w: Math.min(W - 20, 420), h: H - 6 - top };
    } else {
      const pw = Math.min(W * 0.5, 560);
      this.pod = { cx: Math.max(pw / 2 + 4, W * 0.27), ground: H - (short ? 58 : 66), w: pw, charH: Math.min(H * (short ? 0.36 : 0.44), 300) };
      this.bannerY = short ? 82 : 92;
      // the winner's crown must clear the "★ N stars from 7 judges" line above her
      const crownHalf = Math.min(54, pw / 3 * 0.45) / 2;
      const fitH = (this.pod.ground - (this.bannerY + 50) - crownHalf - 8) / 1.34;
      this.pod.charH = Math.max(80, Math.min(this.pod.charH, fitH));
      const top = short ? 66 : 76;
      const w = Math.min(W * 0.44, 440);
      this.panel = { x: W - w / 2 - 12, y: (top + H - 8) / 2, w, h: H - 8 - top };
    }

    // podium + banner live in one layer, so short portrait phones can shrink it
    // upward to give the rewards panel a readable size (see rewards())
    this.stage = new PIXI.Container();
    this.stage.pivot.set(W / 2, 62);
    this.stage.position.set(W / 2, 62);
    this.root.addChild(this.stage);

    const intro = new PIXI.Text('And the winner is…', textStyle(Math.min(34, W * 0.075), 0xffffff, PALETTE.pinkDark, 6));
    intro.anchor.set(0.5);
    intro.position.set(portrait ? W / 2 : this.pod.cx, portrait ? H * 0.2 : H * 0.3);
    this.root.addChild(intro);
    intro.scale.set(0.5);
    tween(intro.scale, { x: 1, y: 1 }, 400, { ease: Ease.backOut });
    Sfx.drumroll(1.2);
    await this.wait(1300);
    if (!this.alive) return;
    tween(intro, { alpha: 0 }, 250, { onDone: () => intro.destroy() });

    await this.podium();
    if (!this.alive) return;
    await this.banner();
    if (!this.alive) return;
    await this.rewards();
  }

  async podium() {
    const { cx, ground, w, charH } = this.pod;
    const top3 = this.results.slice(0, 3);
    const slotW = w / 3;
    const order = [1, 0, 2]; // left: 2nd, middle: 1st, right: 3rd
    const heights = [charH * 0.36, charH * 0.24, charH * 0.16];
    const colors = [0xffd35c, 0xd8dbe8, 0xe0a070];
    const base = new PIXI.Container();
    this.stage.addChild(base);
    const reveal = [2, 1, 0];
    for (const place of reveal) {
      if (!this.alive) return;
      const r = top3[place];
      if (!r) continue;
      const p = this.player(r.id);
      const col = order.indexOf(place);
      const x = cx + (col - 1) * slotW;
      const ph = heights[place];
      const top = ground - ph;
      // pedestal
      const ped = new PIXI.Graphics();
      ped.beginFill(darken(colors[place], 0.35));
      ped.drawRoundedRect(-slotW / 2 + 6, 6, slotW - 12, ph, 10);
      ped.endFill();
      ped.beginFill(colors[place]);
      ped.drawRoundedRect(-slotW / 2 + 6, 0, slotW - 12, ph, 10);
      ped.endFill();
      ped.beginFill(0xffffff, 0.35);
      ped.drawRoundedRect(-slotW / 2 + 12, 4, slotW - 24, ph * 0.25, 6);
      ped.endFill();
      const num = new PIXI.Text(String(place + 1), textStyle(Math.min(ph * 0.7, 40), 0xffffff, darken(colors[place], 0.45), 5));
      num.anchor.set(0.5);
      num.y = ph * 0.55;
      ped.addChild(num);
      ped.position.set(x, top);
      base.addChild(ped);
      ped.scale.y = 0;
      tween(ped.scale, { y: 1 }, 350, { ease: Ease.backOut });
      // stylist
      const h = place === 0 ? charH : charH * 0.86;
      const ch = characterAtHeight(p.avatar.eq, p.avatar.skin, h, {
        look: p.avatar.look, pose: ['yay', 'peace', 'hip'][place], expr: place ? 'smile' : 'happy',
      });
      ch.position.set(x, top + 2);
      const s = ch.scale.x;
      ch.scale.set(0);
      base.addChild(ch);
      this.chars.push(ch);
      tween(ch.scale, { x: s, y: s }, 450, { delay: 150, ease: Ease.backOut });
      // label under the pedestal
      const lbl = new PIXI.Container();
      const nm = new PIXI.Text(p.isMe ? 'YOU' : p.name, textStyle(Math.min(18, slotW * 0.16), 0xffffff, darken(p.color, 0.4), 4));
      nm.anchor.set(0.5);
      lbl.addChild(nm);
      const st = new PIXI.Text(`★ ${r.total}`, textStyle(Math.min(16, slotW * 0.14), 0xffe08a, 0x3a1030, 4));
      st.anchor.set(0.5);
      st.y = 20;
      lbl.addChild(st);
      lbl.position.set(x, top + ph + 22);
      base.addChild(lbl);
      if (place === 0) {
        Sfx.fanfare();
        confetti(G.W, 110);
        const crown = makeIcon('crown', Math.min(54, slotW * 0.45));
        crown.position.set(x, top - h * 0.98);
        base.addChild(crown);
        prizeGlow(crown, Math.min(80, slotW * 0.63), 0xffdc58, 320);
        crown.scale.set(0);
        tween(crown.scale, { x: 1, y: 1 }, 600, { delay: 300, ease: Ease.elasticOut });
        tween(crown, { y: crown.y - 8 }, 700, { delay: 900, yoyo: true, repeat: -1, ease: Ease.sineInOut });
        sparkleBurst(x, top - h * 0.5, { n: 16, power: 1.4 });
        floatHearts(x, top - h * 0.6, 6);
      } else Sfx.note(2 - place);
      if (p.isMe) {
        const glow = new PIXI.Graphics();
        glow.beginFill(0xfff3c0, 0.3);
        glow.drawEllipse(0, 0, slotW * 0.5, 14);
        glow.endFill();
        glow.position.set(x, top);
        base.addChildAt(glow, 0);
      }
      await this.wait(place === 0 ? 1100 : 650);
    }
  }

  async banner() {
    const { W } = this.scene;
    const portrait = this.scene.portrait;
    const R = this.reward;
    const x = portrait ? W / 2 : this.pod.cx;
    const y = this.bannerY;
    const txt = R.won ? 'YOU WON! 👑' : R.place <= 3 ? `${ORD[R.place - 1]} place!` : `You placed ${ORD[R.place - 1]}`;
    const t = new PIXI.Text(txt, textStyle(Math.min(R.won ? 46 : 36, W * (portrait ? 0.1 : 0.05)), R.won ? 0xffe08a : 0xffffff, PALETTE.pinkDark, 8));
    t.anchor.set(0.5);
    t.position.set(x, y);
    t.scale.set(0);
    this.stage.addChild(t);
    tween(t.scale, { x: 1, y: 1 }, 600, { ease: Ease.elasticOut });
    if (R.won) { Sfx.perfect(); sparkleBurst(x, y, { n: 26, power: 1.4 }); }
    else Sfx.good();
    await this.wait(380);
    if (!this.alive) return;
    // stars received, counted up
    const s = new PIXI.Text('', textStyle(Math.min(18, this.pod.w / 17), 0xffffff, 0x3a1030, 4));
    s.anchor.set(0.5);
    s.position.set(x, y + 38);
    this.stage.addChild(s);
    const o = { v: 0 };
    let lastV = -1;
    await new Promise((res) => tween(o, { v: R.total }, 900, {
      ease: Ease.quadOut,
      onUpdate: () => {
        if (s.destroyed) return;
        const v = Math.round(o.v);
        if (v !== lastV) { lastV = v; if (v % 3 === 0) Sfx.tick(); }
        s.text = `★ ${v} stars from ${R.votes} judges  ·  ${R.avg.toFixed(1)} avg`;
      },
      onDone: res,
    }));
  }

  async rewards() {
    const { W, H } = this.scene;
    const R = this.reward;
    const P = this.panel;
    const short = H < 520;
    const c = new PIXI.Container();
    c.position.set(P.x, P.y);
    this.root.addChild(c);
    const pw = P.w;
    const lineH = short ? 22 : 26;
    const extras = [];
    if (R.newCrown) extras.push(`👑 Theme crown earned!  ${R.crowns.won}/${R.crowns.total}`);
    else if (R.newThemeBest) extras.push(`New best for ${this.room.theme.name}!`);
    if (R.levels.length) extras.push(`LEVEL UP! Lv ${level()}  +${fmt(R.levels.reduce((a, l) => a + l.reward, 0))} bonus`);
    if (!R.won && R.place <= 3) extras.push('So close! One more battle?');
    else if (!R.won) extras.push('Tip: dress to the theme hints for more stars');
    const share = this.share;
    if (share && share.line) extras.unshift(share.line);
    if (share && share.celebrate) share.celebrate();
    const shareH = share && share.buttons.length ? 60 : 0;
    const need = 56 + R.lines.length * lineH + 44 + extras.length * 22 + 86 + shareH;
    let k = Math.min(1, P.h / need);
    if (this.scene.portrait && k < 0.86) {
      // short phone: slide the podium up and shrink it so the panel stays readable
      const oldTop = P.y - P.h / 2;
      const newH = Math.min(need * 0.86, H - 6 - 62 - 170);
      if (newH > P.h) {
        const newTop = H - 6 - newH;
        const sc = Math.max(0.42, (newTop - 62) / (oldTop - 62));
        tween(this.stage.scale, { x: sc, y: sc }, 420, { ease: Ease.quadOut });
        P.h = newH;
        P.y = newTop + newH / 2;
        c.position.set(P.x, P.y);
        k = Math.min(1, P.h / need);
      }
    }
    c.scale.set(k * 0.91);
    c.alpha = 0;
    tween(c.scale, { x: k, y: k }, 250, { ease: Ease.backOut });
    tween(c, { alpha: 1 }, 170);
    c.addChild(makePanel(pw, need, { border: PALETTE.gold }));
    let y = -need / 2 + 26;
    const pill = themePill(this.room.theme, 13, pw - 40);
    pill.y = y;
    c.addChild(pill);
    y += 34;
    for (const l of R.lines) {
      if (!this.alive) return;
      const a = new PIXI.Text(l.label, { ...textStyle(16, PALETTE.text, 0xffffff, 0), fontWeight: '800' });
      a.anchor.set(0, 0.5);
      a.position.set(-pw / 2 + 22, y);
      const b = new PIXI.Text(`+${fmt(l.coins)}`, textStyle(17, 0xf5a91a, 0xffffff, 0));
      b.anchor.set(1, 0.5);
      b.position.set(pw / 2 - 44, y);
      const ic = makeIcon('coin', 20);
      ic.position.set(pw / 2 - 28, y);
      c.addChild(a, b, ic);
      a.alpha = b.alpha = ic.alpha = 0;
      tween(a, { alpha: 1 }, 200); tween(b, { alpha: 1 }, 200); tween(ic, { alpha: 1 }, 200);
      Sfx.coin();
      y += lineH;
      await this.wait(170);
    }
    if (!this.alive) return;
    const sep = new PIXI.Graphics();
    sep.beginFill(PALETTE.pink, 0.35);
    sep.drawRect(-pw / 2 + 20, y - lineH / 2 + 4, pw - 40, 2);
    sep.endFill();
    c.addChild(sep);
    y += 10;
    const tot = new PIXI.Text(`Total  +${fmt(R.coins)}`, textStyle(24, 0xf5a91a, 0xffffff, 0));
    tot.anchor.set(0.5);
    tot.y = y;
    c.addChild(tot);
    tot.scale.set(0);
    tween(tot.scale, { x: 1, y: 1 }, 400, { ease: Ease.backOut });
    // HUD first, so the optional rewarded ×2 can fly coins into it
    this.hud = makeHUD(W);
    this.root.addChild(this.hud);
    const dbl = doubleCoinsButton({ coins: R.coins, hud: this.hud, label: '×2', w: 104, h: 40, fontSize: 20 });
    if (dbl) {
      tot.x = -pw * 0.16;
      dbl.position.set(pw / 2 - 66, y);
      c.addChild(dbl);
    }
    y += 34;
    for (const e of extras) {
      const t = new PIXI.Text(e, textStyle(15, PALETTE.purple, 0xffffff, 0));
      t.anchor.set(0.5);
      t.y = y;
      if (t.width > pw - 30) t.scale.set((pw - 30) / t.width);
      c.addChild(t);
      y += 22;
    }
    // coin flight
    const gp = G.pt(tot.getGlobalPosition());
    const tgt = this.hud.coinTarget();
    coinFly(gp.x, gp.y, tgt.x, tgt.y, Math.min(14, 4 + Math.round(R.coins / 60)), () => this.hud.bumpCoin());
    if (R.won) for (let i = 0; i < 5; i++) delay(i * 200, () => this.alive && floatHearts(rand(0, W), H - 20, 2));

    // buttons
    const by = need / 2 - 44;
    const again = makeButton('Battle again!', {
      w: pw * 0.5, h: 56, color: PALETTE.gold, fontSize: 20,
      onTap: async () => { const { StyleBattleScene } = await import('./scene.js'); G.go(StyleBattleScene); },
    });
    again.position.set(-pw * 0.2, by);
    c.addChild(again);
    tween(again.scale, { x: 1.05, y: 1.05 }, 650, { yoyo: true, repeat: -1, ease: Ease.sineInOut, delay: 600 });
    const home = makeButton('Home', {
      w: pw * 0.26, h: 56, color: PALETTE.purple, fontSize: 18,
      onTap: () => this.scene.goHome(),
    });
    home.position.set(pw * 0.27, by);
    c.addChild(home);
    if (shareH) {
      const n = share.buttons.length;
      share.buttons.forEach((b, i) => {
        const bw = n === 1 ? pw * 0.76 : (pw - 60) / n;
        const sb = makeButton(b.label, { w: bw, h: 48, color: b.color, icon: b.icon, fontSize: 18, onTap: b.onTap });
        sb.position.set(n === 1 ? 0 : (i - (n - 1) / 2) * (bw + 12), by - 60);
        c.addChild(sb);
      });
    }
    const list = iconButton('medal', 44, PALETTE.blue, () => this.standings());
    list.position.set(pw / 2 - 30, -need / 2 + 28);
    c.addChild(list);
    this.panelC = c;
    // Leave time to see the podium and read the payout before quest notices.
    delay(3800, () => this.releaseToasts());
  }

  releaseToasts() {
    if (!this.holding) return;
    this.holding = false;
    holdToasts(false);
  }

  standings() {
    const { W, H } = this.scene;
    const ov = new PIXI.Container();
    const dim = new PIXI.Graphics();
    dim.beginFill(0x20081c, 0.6);
    dim.drawRect(0, 0, W, H);
    dim.endFill();
    dim.eventMode = 'static';
    ov.addChild(dim);
    const pw = Math.min(420, W - 20), rowH = 40, ph = 96 + this.results.length * rowH + 20;
    const box = new PIXI.Container();
    box.position.set(W / 2, H / 2);
    box.scale.set(Math.min(1, (H - 16) / ph));
    ov.addChild(box);
    box.addChild(makePanel(pw, ph, { border: PALETTE.purple }));
    const t = new PIXI.Text('Standings', textStyle(26, PALETTE.purple, 0xffffff, 0));
    t.anchor.set(0.5);
    t.y = -ph / 2 + 32;
    box.addChild(t);
    const hdr = new PIXI.Text('stars  ·  your vote', { ...textStyle(12, 0xa87aa0, 0xffffff, 0), fontWeight: '700' });
    hdr.anchor.set(1, 0.5);
    hdr.position.set(pw / 2 - 18, -ph / 2 + 64);
    box.addChild(hdr);
    const rivals = battleStats().rivals;
    this.results.forEach((r, i) => {
      const p = this.player(r.id);
      const y = -ph / 2 + 90 + i * rowH;
      const bg = new PIXI.Graphics();
      bg.beginFill(p.isMe ? 0xffe0f0 : i % 2 ? 0xffffff : 0xfaf2fa);
      bg.drawRoundedRect(-pw / 2 + 12, y - rowH / 2 + 2, pw - 24, rowH - 4, 12);
      bg.endFill();
      box.addChild(bg);
      const pl = new PIXI.Text(ORD[i], textStyle(15, i === 0 ? 0xc78a00 : PALETTE.text, 0xffffff, 0));
      pl.anchor.set(0, 0.5);
      pl.position.set(-pw / 2 + 22, y);
      box.addChild(pl);
      const tk = playerToken(p, 12);
      tk.position.set(-pw / 2 + 76, y);
      box.addChild(tk);
      const nm = new PIXI.Text(p.isMe ? 'You' : p.name, { ...textStyle(16, PALETTE.text, 0xffffff, 0), fontWeight: '800' });
      nm.anchor.set(0, 0.5);
      nm.position.set(-pw / 2 + 96, y);
      box.addChild(nm);
      if (p.isBot) {
        const rb = squadRibbon(false, 8);
        rb.position.set(nm.x + nm.width + 8 + rb.width / 2, y);
        box.addChild(rb);
        const rv = rivals[p.id];
        if (rv && rv.met > 1) {
          const rec = new PIXI.Text(`you ${rv.beat}–${rv.met - rv.beat}`, { ...textStyle(10, 0xa87aa0, 0xffffff, 0), fontWeight: '700' });
          rec.anchor.set(0, 0.5);
          rec.position.set(rb.x + rb.width / 2 + 6, y);
          if (rec.x + rec.width > pw / 2 - 90) rec.visible = false;
          box.addChild(rec);
        }
      } else if (!p.isMe) {
        const rb = squadRibbon(false, 8, true, p.ribbon);
        const room = pw / 2 - 86 - nm.x - rb.width - 8;
        if (nm.width > room) nm.scale.set(Math.max(0.5, room / nm.width));
        rb.position.set(nm.x + nm.width + 8 + rb.width / 2, y);
        box.addChild(rb);
      }
      const mv = this.room.myVotes[r.id];
      const st = new PIXI.Text(`★${r.total}   ${p.isMe ? '—' : mv ? '★' + mv : '·'}`, textStyle(15, 0xf5a91a, 0xffffff, 0));
      st.anchor.set(1, 0.5);
      st.position.set(pw / 2 - 22, y);
      box.addChild(st);
    });
    const x = iconButton('close', 40, 0xb9a8b8, () => ov.destroy({ children: true }));
    x.position.set(pw / 2 - 28, -ph / 2 + 28);
    box.addChild(x);
    this.scene.top.addChild(ov);
  }

  update(ms) {
    this.t += ms;
    for (const ch of this.chars) if (!ch.destroyed) ch.charUpdate(ms);
  }

  dispose() { this.alive = false; this.releaseToasts(); }
}

