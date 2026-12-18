// Style Battle — the headline mode. You and 7 Glam Squad stylists get one
// THEME, race the clock to dress for it, strut the runway one by one while
// everyone rates everyone with stars, and the most-loved look takes the crown.
//
// This scene only talks to a Room (src/battle/room.js). The phase screens live
// in dressing.js, runway.js and finale.js; lobby + theme reveal are here.

import { G } from '../game.js';
import { save, level } from '../save.js';
import { makeButton, makePanel, makeIcon, iconButton, textStyle, PALETTE } from '../ui.js';
import { sparkleBurst, confetti, floatHearts } from '../effects.js';
import { tween, Ease, delay, killTweensOf } from '../tween.js';
import { Sfx } from '../sound.js';
import { gameplayStart, gameplayStop } from '../portal.js';
import { emit } from '../events.js';
import { shuffle } from '../util.js';
import { THEMES } from './themes.js';
import { createLocalRoom } from './room.js';
import { createOnlineRoom, onlineBattleAvailable } from './onlineroom.js';
import { toast } from '../toast.js';
import { challengerFor } from '../viral/challenge.js';
import { battleStats, themeCrowns, forfeitBattle } from './stats.js';
import { gridFigure, drawStageBg, nameBlock, themePill, stamp } from './widgets.js';
import { DressingUI } from './dressing.js';
import { RunwayUI } from './runway.js';
import { VoteUI, ResultsUI } from './finale.js';

export class StyleBattleScene {
  constructor(params) {
    this.params = params || {};
    this.resizeMode = 'scale';
    this.alive = true;
    this.t = 0;
    this.offs = [];
    this.ui = null;
  }

  build(W, H) {
    this.W = W; this.H = H;
    this.portrait = H > W * 0.95;
    const r = this.root;
    this.bgLayer = new PIXI.Container();
    this.layer = new PIXI.Container();
    this.top = new PIXI.Container();
    r.addChild(this.bgLayer, this.layer, this.top);
    this.setBackdrop(null, false);

    // leave button (always top-left)
    this.backBtn = iconButton('back', 44, PALETTE.pink, () => this.askLeave());
    this.backBtn.position.set(32, 32);
    r.addChild(this.backBtn);

    const st = battleStats();
    // live rooms with real players when a game server is set up (your very
    // first battle is always the friendly offline one)
    // a friend's challenge link (src/viral/challenge.js) is always an offline room with her look in it
    const ch = this.params.challenge || null;
    const makeRoom = !ch && onlineBattleAvailable() && st.played > 0 ? createOnlineRoom : createLocalRoom;
    this.room = makeRoom({
      me: { name: 'You', avatar: { eq: { ...save.eq }, skin: save.skin, look: { ...save.look } } },
      owned: save.owned.slice(),
      level: level(),
      form: st.form,
      firstBattle: st.played === 0,
      recentThemes: st.recent,
      themeId: ch ? ch.theme : undefined,
      challenger: ch ? challengerFor(ch) : null,
    });
    const room = this.room;
    this.offs.push(
      room.on('join', ({ player }) => this.lobby && this.lobby.addPlayer(player)),
      room.on('theme', (e) => this.revealTheme(e)),
      room.on('phase', (e) => this.onPhase(e)),
      room.on('ready', (e) => this.ui && this.ui.onReady && this.ui.onReady(e)),
      room.on('walk', (e) => this.ui && this.ui.onWalk && this.ui.onWalk(e)),
      room.on('voted', (e) => this.ui && this.ui.onVoted && this.ui.onVoted(e)),
      room.on('results', (e) => this.showResults(e)),
      room.on('leave', ({ playerId }) => this.lobby && this.lobby.removePlayer(playerId)),
      room.on('mode', (e) => this.onMode(e)),
    );

    this.lobby = new Lobby(this);
    this.ui = this.lobby;
    this.layer.addChild(this.lobby.root);
    gameplayStart();
    if (st.played === 0) this.showHowTo(() => room.start());
    else delay(450, () => { if (this.alive) room.start(); });
    emit('battle:start', { room });
  }

  // ------------------------------------------------------------ helpers
  wait(ms) { return new Promise((res) => delay(ms, res)); }

  setBackdrop(theme, fade = true) {
    const bg = drawStageBg(this.W, this.H, theme);
    this.bgLayer.addChild(bg);
    const old = this.bgLayer.children.slice(0, -1);
    if (fade) {
      bg.alpha = 0;
      tween(bg, { alpha: 1 }, 600, { onDone: () => old.forEach((o) => !o.destroyed && o.destroy({ children: true })) });
    } else old.forEach((o) => o.destroy({ children: true }));
  }

  setUI(ui) {
    const old = this.ui;
    if (old) {
      old.alive = false;
      if (old.dispose) old.dispose();
      const oldRoot = old.root;
      tween(oldRoot, { alpha: 0 }, 260, { onDone: () => !oldRoot.destroyed && oldRoot.destroy({ children: true }) });
    }
    this.ui = ui;
    if (ui) {
      this.layer.addChild(ui.root);
      ui.root.alpha = 0;
      tween(ui.root, { alpha: 1 }, 280);
    }
    this.top.parent.addChild(this.top);
    if (this.backBtn && !this.backBtn.destroyed) this.backBtn.parent.addChild(this.backBtn);
  }

  me() { return this.room.players.find((p) => p.isMe); }

  /** Online room status changed (src/battle/onlineroom.js). */
  onMode({ online, reason }) {
    if (!this.alive) return;
    if (this.lobby) this.lobby.setMode(online);
    if (reason === 'lost') toast('Connection lost', { icon: 'sparkle', color: 0x7a4ab0, sub: 'Finishing this battle offline', dur: 3200 });
  }

  // ------------------------------------------------------------ flow
  onPhase({ phase }) {
    if (!this.alive) return;
    if (phase === 'dress') {
      this.clearTop();
      this.lobby = null;
      this.setUI(new DressingUI(this));
      Sfx.go();
      stamp(this.top, this.W / 2, this.H * 0.42, 'DRESS UP!', { size: 52, hold: 650 });
    } else if (phase === 'runway') {
      const wasReady = this.ui && this.ui.lockedIn;
      if (!wasReady && this.ui instanceof DressingUI) {
        Sfx.bad();
        stamp(this.top, this.W / 2, this.H * 0.4, "TIME'S UP!", { size: 50, fill: 0xffffff, stroke: 0xe8263f, hold: 800 });
      }
      delay(wasReady ? 200 : 900, () => { if (this.alive) this.setUI(new RunwayUI(this)); });
    } else if (phase === 'vote') {
      this.setUI(new VoteUI(this));
    }
  }

  showResults({ results }) {
    if (!this.alive) return;
    this.backBtn.visible = false;
    gameplayStop();
    this.setUI(new ResultsUI(this, results));
  }

  clearTop() { this.top.removeChildren().forEach((c) => c.destroy({ children: true })); }

  // ------------------------------------------------------------ first-time guide
  showHowTo(onGo) {
    const { W, H } = this;
    const ov = new PIXI.Container();
    const dim = new PIXI.Graphics();
    dim.beginFill(0x20081c, 0.55);
    dim.drawRect(0, 0, W, H);
    dim.endFill();
    dim.eventMode = 'static';
    ov.addChild(dim);
    const pw = Math.min(420, W - 24), ph = 410; // (tall enough that the note clears the last step)
    const box = new PIXI.Container();
    box.position.set(W / 2, H / 2);
    box.scale.set(Math.min(1, (H - 20) / ph));
    ov.addChild(box);
    box.addChild(makePanel(pw, ph, { border: PALETTE.gold }));
    const title = new PIXI.Text('How Style Battle works', textStyle(26, PALETTE.pink, 0xffffff, 0));
    title.anchor.set(0.5);
    title.y = -ph / 2 + 40;
    if (title.width > pw - 30) title.scale.set((pw - 30) / title.width);
    box.addChild(title);
    const steps = [
      ['sparkle', 'A surprise THEME is revealed'],
      ['dress', 'Dress to match it before time runs out'],
      ['crown', 'Strut the runway, one by one'],
      ['star', 'Rate every rival 1 to 5 stars'],
      ['trophy', 'Most stars wins the crown!'],
    ];
    steps.forEach(([ic, txt], i) => {
      const y = -ph / 2 + 92 + i * 46;
      const badge = new PIXI.Graphics();
      badge.beginFill([PALETTE.pink, PALETTE.purple, PALETTE.gold, PALETTE.blue, PALETTE.mint][i]);
      badge.drawCircle(0, 0, 19);
      badge.endFill();
      badge.position.set(-pw / 2 + 44, y);
      box.addChild(badge);
      const icon = makeIcon(ic, 22, 0xffffff);
      icon.position.set(-pw / 2 + 44, y);
      box.addChild(icon);
      const t = new PIXI.Text(txt, { ...textStyle(17, PALETTE.text, 0xffffff, 0), fontWeight: '800', align: 'left' });
      t.anchor.set(0, 0.5);
      t.position.set(-pw / 2 + 74, y);
      if (t.width > pw - 104) t.scale.set((pw - 104) / t.width);
      box.addChild(t);
    });
    const note = new PIXI.Text('Your rivals are the Glam Squad — in-game stylists.', { ...textStyle(12, 0xa87aa0, 0xffffff, 0), fontWeight: '700' });
    note.anchor.set(0.5);
    note.y = ph / 2 - 88;
    if (note.width > pw - 30) note.scale.set((pw - 30) / note.width);
    box.addChild(note);
    const go = makeButton("Let's battle!", {
      w: 240, h: 60, color: PALETTE.gold, fontSize: 24,
      onTap: () => tween(ov, { alpha: 0 }, 220, { onDone: () => { ov.destroy({ children: true }); if (this.alive) onGo(); } }),
    });
    go.y = ph / 2 - 46;
    box.addChild(go);
    const s0 = box.scale.x;
    box.scale.set(s0 * 0.7);
    tween(box.scale, { x: s0, y: s0 }, 380, { ease: Ease.backOut });
    this.top.addChild(ov);
  }

  // ------------------------------------------------------------ leaving
  askLeave() {
    const phase = this.room.phase;
    if (phase === 'results' || phase === 'closed') return this.goHome();
    const forfeits = phase !== 'lobby';
    const { W, H } = this;
    const ov = new PIXI.Container();
    const dim = new PIXI.Graphics();
    dim.beginFill(0x20081c, 0.55);
    dim.drawRect(0, 0, W, H);
    dim.endFill();
    dim.eventMode = 'static';
    ov.addChild(dim);
    const pw = Math.min(360, W - 30), ph = 220;
    const box = new PIXI.Container();
    box.position.set(W / 2, H / 2);
    ov.addChild(box);
    box.addChild(makePanel(pw, ph, { border: PALETTE.pink }));
    const t = new PIXI.Text('Leave the battle?', textStyle(26, PALETTE.pink, 0xffffff, 0));
    t.anchor.set(0.5);
    t.y = -60;
    box.addChild(t);
    const st = battleStats();
    const sub = new PIXI.Text(forfeits ? (st.streak > 0 ? `You'll forfeit this round\nand your ${st.streak}-win streak.` : "You'll forfeit this round.") : 'The battle hasn\'t started yet.',
      { ...textStyle(16, PALETTE.purple, 0xffffff, 0), fontWeight: '700', lineHeight: 22 });
    sub.anchor.set(0.5);
    sub.y = -14;
    box.addChild(sub);
    const stay = makeButton('Stay', { w: pw * 0.4, h: 52, color: PALETTE.mint, fontSize: 20, onTap: () => ov.destroy({ children: true }) });
    stay.position.set(-pw * 0.22, 60);
    box.addChild(stay);
    const leave = makeButton('Leave', {
      w: pw * 0.4, h: 52, color: 0xb9a8b8, fontSize: 20,
      onTap: () => {
        if (forfeits) forfeitBattle();
        this.goHome();
      },
    });
    leave.position.set(pw * 0.22, 60);
    box.addChild(leave);
    this.root.addChild(ov);
  }

  async goHome() {
    this.alive = false;
    if (this.room.phase !== 'closed') this.room.leave();
    const { MenuScene } = await import('../scenes/menu.js');
    G.go(MenuScene);
  }

  // ------------------------------------------------------------ theme reveal
  revealTheme({ theme, revealMs }) {
    if (!this.alive) return;
    const { W, H } = this;
    if (this.lobby) this.lobby.setStatus('Drawing the theme…');
    const ov = new PIXI.Container();
    const dim = new PIXI.Graphics();
    dim.beginFill(0x14061a, 0.6);
    dim.drawRect(0, 0, W, H);
    dim.endFill();
    dim.eventMode = 'static';
    ov.addChild(dim);
    dim.alpha = 0;
    tween(dim, { alpha: 1 }, 300);
    this.top.addChild(ov);

    const pw = Math.min(380, W - 24);
    const ph = 250;
    // room for the 3-2-1 under the marquee too (sideways phones: centre box + countdown)
    const fit = Math.min(1, (H - 20) / (ph + 180));
    const box = new PIXI.Container();
    box.position.set(W / 2, this.portrait ? H * 0.45 : H / 2 - 44 * fit);
    box.scale.set(fit * 0.6);
    ov.addChild(box);
    tween(box.scale, { x: fit, y: fit }, 400, { ease: Ease.backOut });

    // marquee panel with chaser bulbs
    const pg = new PIXI.Graphics();
    pg.beginFill(0x2a0f3a, 0.95);
    pg.drawRoundedRect(-pw / 2, -ph / 2, pw, ph, 30);
    pg.endFill();
    pg.lineStyle({ width: 5, color: PALETTE.gold });
    pg.drawRoundedRect(-pw / 2, -ph / 2, pw, ph, 30);
    pg.lineStyle(0);
    box.addChild(pg);
    const bulbs = [];
    const per = 2 * (pw + ph) / 22;
    for (let i = 0; i < 2 * (pw + ph) / per; i++) {
      let d = i * per, x, y;
      if (d < pw) { x = -pw / 2 + d; y = -ph / 2; }
      else if ((d -= pw) < ph) { x = pw / 2; y = -ph / 2 + d; }
      else if ((d -= ph) < pw) { x = pw / 2 - d; y = ph / 2; }
      else { d -= pw; x = -pw / 2; y = ph / 2 - d; }
      const b = new PIXI.Graphics();
      b.beginFill(0xfff3c0);
      b.drawCircle(0, 0, 4.5);
      b.endFill();
      b.position.set(x, y);
      box.addChild(b);
      bulbs.push(b);
    }
    this.bulbs = bulbs;

    const head = new PIXI.Text('THE THEME IS…', textStyle(22, 0xffe08a, 0x5a1f3c, 5));
    head.anchor.set(0.5);
    head.y = -ph / 2 + 36;
    box.addChild(head);

    // the reel
    const rw = pw - 40, rh = 86, ry = 6;
    const win = new PIXI.Graphics();
    win.beginFill(0xffffff, 0.96);
    win.drawRoundedRect(-rw / 2, ry - rh / 2, rw, rh, 18);
    win.endFill();
    box.addChild(win);
    const mask = new PIXI.Graphics();
    mask.beginFill(0xffffff);
    mask.drawRoundedRect(-rw / 2, ry - rh / 2, rw, rh, 18);
    mask.endFill();
    box.addChild(mask);
    const strip = new PIXI.Container();
    strip.mask = mask;
    box.addChild(strip);
    const others = shuffle(THEMES.filter((t) => t.id !== theme.id));
    // Reserve time to read the hint and count down. A shorter offline spin
    // needs fewer rows to keep the same animation speed and ticking sound.
    const spinMs = Math.min(2900, revealMs * 0.47, Math.max(1000, revealMs - 2800));
    const rows = Math.max(1, Math.round(spinMs / 112));
    const seq = [];
    for (let i = 0; i < rows; i++) seq.push(others[i % others.length]);
    seq.push(theme);
    seq.push(others[0]);
    seq.forEach((th, i) => {
      const row = new PIXI.Container();
      const ic = makeIcon(th.icon, 34, th.accent);
      const tx = new PIXI.Text(th.name, textStyle(28, th.accent, 0xffffff, 0));
      tx.anchor.set(0, 0.5);
      const maxTx = rw - 80;
      if (tx.width > maxTx) tx.scale.set(maxTx / tx.width);
      const total = 44 + tx.width;
      ic.x = -total / 2 + 17;
      tx.x = -total / 2 + 44;
      row.addChild(ic, tx);
      row.y = ry + i * rh;
      strip.addChild(row);
    });
    // glossy window edges
    const gloss = new PIXI.Graphics();
    gloss.beginFill(0x2a0f3a, 0.35);
    gloss.drawRect(-rw / 2, ry - rh / 2, rw, 12);
    gloss.drawRect(-rw / 2, ry + rh / 2 - 12, rw, 12);
    gloss.endFill();
    gloss.lineStyle({ width: 4, color: PALETTE.pink });
    gloss.drawRoundedRect(-rw / 2, ry - rh / 2, rw, rh, 18);
    box.addChild(gloss);
    // pointer arrows
    const arrows = new PIXI.Graphics();
    arrows.beginFill(PALETTE.gold);
    arrows.drawPolygon([-rw / 2 - 16, ry - 12, -rw / 2 - 2, ry, -rw / 2 - 16, ry + 12]);
    arrows.drawPolygon([rw / 2 + 16, ry - 12, rw / 2 + 2, ry, rw / 2 + 16, ry + 12]);
    arrows.endFill();
    box.addChild(arrows);

    const hint = new PIXI.Text('', { ...textStyle(16, 0xffffff, 0x5a1f3c, 4) });
    hint.anchor.set(0.5);
    hint.y = ph / 2 - 52;
    box.addChild(hint);

    const target = (seq.length - 2) * rh;
    let lastIdx = -1;
    const st = { p: 0 };
    tween(st, { p: 1 }, spinMs, {
      ease: (t) => 1 - Math.pow(1 - t, 3.2),
      onUpdate: () => {
        if (strip.destroyed) return;
        const off = st.p * target;
        strip.y = -off;
        const idx = Math.round(off / rh);
        if (idx !== lastIdx) { lastIdx = idx; Sfx.reel(); }
      },
      onDone: () => {
        if (!this.alive || box.destroyed) return;
        strip.y = -target;
        Sfx.fanfare();
        confetti(W, 90);
        sparkleBurst(W / 2, box.y + ry * fit, { n: 30, power: 1.6 });
        const flash = new PIXI.Graphics();
        flash.beginFill(0xffffff);
        flash.drawRect(0, 0, W, H);
        flash.endFill();
        ov.addChild(flash);
        tween(flash, { alpha: 0 }, 420, { onDone: () => !flash.destroyed && flash.destroy() });
        killTweensOf(box.scale);
        box.scale.set(fit * 1.12);
        tween(box.scale, { x: fit, y: fit }, 500, { ease: Ease.elasticOut });
        head.text = 'TODAY\'S THEME';
        if (this.lobby) this.lobby.setStatus('Get ready to dress up!');
        hint.text = 'Think: ' + theme.hint;
        if (hint.width > pw - 30) hint.scale.set((pw - 30) / hint.width);
        hint.alpha = 0;
        tween(hint, { alpha: 1 }, 300);
        this.theme = theme;
        this.setBackdrop(theme);
        this.countdown(box, ph, Math.max(1500, revealMs - spinMs - 600));
      },
    });
    this.revealBox = ov;
  }

  countdown(box, ph, startIn) {
    const steps = ['3', '2', '1'];
    steps.forEach((s, i) => {
      delay(startIn + i * 520 - 1560 + 520, () => {
        if (!this.alive || box.destroyed) return;
        Sfx.countdown();
        const t = new PIXI.Text(s, textStyle(54, 0xffffff, PALETTE.pinkDark, 8));
        t.anchor.set(0.5);
        t.y = ph / 2 + 54;
        t.scale.set(1.8);
        box.addChild(t);
        tween(t.scale, { x: 1, y: 1 }, 260, { ease: Ease.backOut });
        tween(t, { alpha: 0 }, 220, { delay: 300, onDone: () => !t.destroyed && t.destroy() });
      });
    });
  }

  update(ms) {
    this.t += ms;
    if (this.room) this.room.update(ms);
    if (this.bulbs) {
      const k = Math.floor(this.t / 120);
      this.bulbs.forEach((b, i) => { if (!b.destroyed) b.alpha = (i + k) % 3 === 0 ? 1 : 0.35; });
    }
    if (this.ui && this.ui.update) this.ui.update(ms);
  }

  dispose() {
    this.alive = false;
    if (this.ui) { this.ui.alive = false; if (this.ui.dispose) this.ui.dispose(); }
    this.offs.forEach((off) => off());
    if (this.room && this.room.phase !== 'closed') this.room.leave();
    gameplayStop();
  }
}

// ------------------------------------------------------------------ lobby
class Lobby {
  constructor(scene) {
    this.scene = scene;
    this.root = new PIXI.Container();
    this.slots = [];
    this.chars = [];
    this.shown = [];
    this.added = [];
    const { W, H, portrait } = scene;
    const r = this.root;

    const short = H < 520;
    const title = new PIXI.Text('STYLE BATTLE', {
      ...textStyle(portrait ? Math.min(46, W * 0.11) : (short ? 34 : 50), 0xffffff, PALETTE.pinkDark, 8),
      fill: ['#fff7c2', '#ffd35c', '#ffb02e'], fillGradientType: 0,
    });
    title.anchor.set(0.5);
    title.position.set(W / 2, portrait ? 96 : (short ? 34 : 60));
    r.addChild(title);
    this.title = title;
    const connecting = scene.room.status === 'connecting';
    const sub = new PIXI.Text(connecting ? 'Finding a live room…' : scene.room.challenger ? `You  vs  ${scene.room.challenger.name}  + the Glam Squad` : 'You  vs  the Glam Squad', textStyle(portrait ? 17 : (short ? 14 : 19), 0xffffff, 0x5a1f3c, 4));
    sub.anchor.set(0.5);
    sub.position.set(W / 2, title.y + title.height * 0.5 + 14);
    r.addChild(sub);
    this.sub = sub;

    // 8 booths
    const cols = portrait || W / 8 < 92 ? 4 : 8;
    const rows = 8 / cols;
    const top = sub.y + 26;
    const bottomReserve = short ? 64 : 120;
    const availH = H - top - bottomReserve;
    const slotW = Math.min(150, (W - 24) / cols);
    const slotH = Math.min(availH / rows, slotW * 2.2);
    this.slotH = slotH;
    for (let i = 0; i < 8; i++) {
      const cx = W / 2 + ((i % cols) - (cols - 1) / 2) * slotW;
      const cy = top + Math.floor(i / cols) * slotH + slotH / 2;
      const booth = new PIXI.Graphics();
      booth.beginFill(0xffffff, 0.1);
      booth.drawRoundedRect(-slotW / 2 + 4, -slotH / 2 + 4, slotW - 8, slotH - 8, 16);
      booth.endFill();
      booth.beginFill(0xffffff, 0.18);
      booth.drawEllipse(0, slotH * 0.26, slotW * 0.32, slotW * 0.07);
      booth.endFill();
      booth.position.set(cx, cy);
      const q = new PIXI.Text('?', textStyle(slotW * 0.32, 0xffffff, 0x5a1f3c, 3));
      q.anchor.set(0.5);
      q.alpha = 0.4;
      q.y = -slotH * 0.08;
      booth.addChild(q);
      booth.q = q;
      r.addChild(booth);
      this.slots.push({ x: cx, y: cy, w: slotW, h: slotH, booth });
    }

    // record chips
    const st = battleStats();
    const cr = themeCrowns();
    const chipsTxt = st.played
      ? `Wins ${st.wins}   ·   Streak ${st.streak}${st.streak >= 2 ? ' 🔥' : ''}   ·   Theme crowns ${cr.won}/${cr.total}`
      : `Win themes to collect crowns  ·  ${cr.total} themes`;
    const chips = new PIXI.Text(chipsTxt, textStyle(short ? 13 : 15, 0xffe08a, 0x5a1f3c, 4));
    chips.anchor.set(0.5);
    chips.position.set(W / 2, H - (short ? 44 : 84));
    if (chips.width > W - 30) chips.scale.set((W - 30) / chips.width);
    r.addChild(chips);
    this.status = new PIXI.Text(connecting ? 'Connecting…' : 'The Glam Squad is arriving…', textStyle(short ? 15 : 18, 0xffffff, 0x5a1f3c, 4));
    this.status.anchor.set(0.5);
    this.status.position.set(W / 2, H - (short ? 18 : 44));
    r.addChild(this.status);
    this.t = 0;
  }

  setStatus(s) {
    if (this.status.destroyed || this.status.text === s) return;
    this.status.text = s;
    this.status.scale.set(1);
    if (this.status.width > this.scene.W - 24) this.status.scale.set((this.scene.W - 24) / this.status.width);
  }

  setMode(online) {
    if (this.sub.destroyed) return;
    this.sub.text = online ? 'LIVE ROOM  ·  real players + Glam Squad' : 'You  vs  the Glam Squad';
    if (!online) this.setStatus('The Glam Squad is arriving…');
  }

  /** A real player left before the match: rebuild the booths without her. */
  removePlayer(id) {
    const players = this.scene.room.players.filter((p) => this.shown.some((q) => q.id === p.id) && p.id !== id);
    for (const o of this.added) if (!o.destroyed) o.destroy({ children: true });
    this.added = [];
    for (const s of this.slots) { s.booth.q.visible = true; if (s.glow && !s.glow.destroyed) s.glow.destroy(); s.glow = null; }
    this.chars = [];
    this.shown = [];
    for (const p of players) this.addPlayer(p, true);
  }

  addPlayer(p, quiet = false) {
    const i = this.chars.length;
    const slot = this.slots[i];
    if (!slot || this.root.destroyed) return;
    this.shown.push(p);
    const { booth } = slot;
    booth.q.visible = false;
    const ch = gridFigure(p, slot.h * 0.66);
    ch.position.set(slot.x, slot.y + slot.h * 0.27);
    const s = ch.scale.x;
    ch.scale.set(0);
    tween(ch.scale, { x: s, y: s }, 420, { ease: Ease.backOut });
    this.root.addChild(ch);
    this.chars.push(ch);
    const nb = nameBlock(p, Math.min(16, slot.w * 0.15));
    nb.position.set(slot.x, slot.y + slot.h * 0.33);
    if (nb.width > slot.w - 6) nb.scale.set((slot.w - 6) / nb.width);
    this.root.addChild(nb);
    this.added.push(ch, nb);
    if (p.isMe) {
      const crown = makeIcon('heart', 22, PALETTE.pink);
      crown.position.set(slot.x, slot.y - slot.h * 0.42);
      this.root.addChild(crown);
      this.added.push(crown);
      tween(crown, { y: crown.y - 5 }, 600, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
    }
    const glow = new PIXI.Graphics();
    glow.beginFill(p.color, 0.35);
    glow.drawRoundedRect(-slot.w / 2 + 4, -slot.h / 2 + 4, slot.w - 8, slot.h - 8, 16);
    glow.endFill();
    booth.addChildAt(glow, 0);
    slot.glow = glow;
    if (quiet) return;
    Sfx.pop();
    sparkleBurst(slot.x, slot.y, { n: 8, power: 0.7 });
    floatHearts(slot.x, slot.y - slot.h * 0.2, 1, p.color);
    if (i === 7) this.setStatus('Everyone is here!');
  }

  update(ms) {
    this.t += ms;
    if (this.title && !this.title.destroyed) this.title.scale.set(1 + Math.sin(this.t / 420) * 0.03);
    const live = this.scene.room.lobbyInfo && this.scene.room.lobbyInfo();
    if (live && live.filling) this.setStatus(live.real >= 8 ? 'A full room of real players!' : live.real > 1 ? `${live.real} real players  ·  the Glam Squad takes the empty seats` : 'The Glam Squad takes the empty seats…');
    else if (live) {
      const others = live.real - 1;
      this.setStatus(`Waiting for stylists…  ${Math.ceil(live.endsIn / 1000)}s` + (others > 0 ? `  ·  ${others} other real player${others > 1 ? 's' : ''}` : ''));
    }
    for (const ch of this.chars) if (!ch.destroyed) ch.charUpdate?.(ms);
  }
}

