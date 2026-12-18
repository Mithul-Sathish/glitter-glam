// Runway Rhythm: hearts, stars and gems slide down three lanes —
// tap the lane pad when they reach the glowing bar. Perfect timing = big combo.

import { MinigameScene } from '../minigame.js';
import { makeIcon } from '../../ui.js';
import { sparkleBurst, floatText } from '../../effects.js';
import { tween, Ease } from '../../tween.js';
import { Sfx } from '../../sound.js';
import { randi } from '../../util.js';

const LANES = [
  { icon: 'heart', color: 0xff5f9e },
  { icon: 'star', color: 0xf5a91a },
  { icon: 'gem', color: 0x5ba8ec },
];

// Fit whole beats into each seven-second level. The final level lasts
// eight seconds. Targets, animation and audio all share one clock.
const BEATS = [8, 9, 10, 12, 14, 16, 18];
const WARMUP = [7, 8, 9, 10, 11, 12, 14];

export class RhythmScene extends MinigameScene {
  constructor(p) {
    super(p);
    this.id = 'rhythm';
    this.title = 'Runway Rhythm';
    this.icon = 'note';
    this.howTo = 'Hit each lane\'s button exactly when a charm lands on the glowing bar. On a keyboard press 1, 2, 3 (or ← ↓ →, or D F J). The beat gets FASTER every few seconds — keep up to build your combo!';
    this.duration = 50000;
    this.coinRate = 0.26;
    this.bgTop = 0x3a2a5e;
    this.bgBot = 0x8a4a8e;
  }

  setup(W, H) {
    this.notes = [];
    this.combo = 0;
    this.hitY = H - 150;
    this.hitWindow = this.easy ? 225 : 180;
    const laneW = Math.min(110, (W - 40) / 3);
    this.laneX = [W / 2 - laneW - 8, W / 2, W / 2 + laneW + 8].map((x) => x);
    this.laneW = laneW;

    // runway lanes
    const g = new PIXI.Graphics();
    this.laneX.forEach((x) => {
      g.beginFill(0xffffff, 0.08);
      g.drawRoundedRect(x - laneW / 2, 70, laneW, this.hitY - 40, 16);
      g.endFill();
    });
    // hit bar
    g.beginFill(0xffffff, 0.25);
    g.drawRoundedRect(this.laneX[0] - laneW / 2, this.hitY - 8, laneW * 3 + 16 * 2 + (this.laneX[2] - this.laneX[0] - 2 * laneW - 16), 16, 8);
    g.endFill();
    g.lineStyle({ width: 3, color: 0xffe08a, alpha: 0.9 });
    g.drawRoundedRect(this.laneX[0] - laneW / 2 - 4, this.hitY - 12, this.laneX[2] + laneW / 2 + 4 - (this.laneX[0] - laneW / 2 - 4), 24, 12);
    g.lineStyle(0);
    this.playLayer.addChild(g);

    // Pulse the same bar even when sound is disabled.
    const pulse = this.pulse = new PIXI.Graphics();
    pulse.beginFill(0xffe08a);
    pulse.drawRoundedRect(this.laneX[0] - laneW / 2, this.hitY - 8, laneW * 3 + 16, 16, 8);
    pulse.endFill();
    pulse.alpha = 0;
    this.playLayer.addChild(pulse);

    // lane pads
    this.pads = LANES.map((lane, i) => {
      const pad = new PIXI.Container();
      const pg = new PIXI.Graphics();
      pg.beginFill(lane.color);
      pg.drawCircle(0, 0, Math.min(44, laneW * 0.42));
      pg.endFill();
      pg.beginFill(0xffffff, 0.3);
      pg.drawEllipse(0, -10, 26, 12);
      pg.endFill();
      pg.lineStyle({ width: 3, color: 0xffffff, alpha: 0.9 });
      pg.drawCircle(0, 0, Math.min(44, laneW * 0.42));
      pg.lineStyle(0);
      pad.addChild(pg);
      const ic = makeIcon(lane.icon, 34, 0xffffff);
      pad.addChild(ic);
      pad.position.set(this.laneX[i], H - 78);
      pad.eventMode = 'static';
      pad.cursor = 'pointer';
      pad.on('pointerdown', () => this.tapLane(i));
      this.playLayer.addChild(pad);
      return pad;
    });

    this.comboText = new PIXI.Text('', {
      fontFamily: 'GameFont', fontSize: 26, fontWeight: '900',
      fill: 0xffe08a, stroke: 0x5a1f3c, strokeThickness: 5,
    });
    this.comboText.anchor.set(0.5);
    this.comboText.position.set(W / 2, 104);
    this.playLayer.addChild(this.comboText);

    // desktop keys: arrows or D/F/J or 1/2/3
    this.bindKeys({
      ArrowLeft: () => this.tapLane(0), ArrowDown: () => this.tapLane(1), ArrowRight: () => this.tapLane(2),
      d: () => this.tapLane(0), f: () => this.tapLane(1), j: () => this.tapLane(2),
      1: () => this.tapLane(0), 2: () => this.tapLane(1), 3: () => this.tapLane(2),
    });
    // show the keys right on the pads (desktop only — touch players just tap)
    const hasKeys = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (hasKeys) {
      this.pads.forEach((pad, i) => {
        const kb = new PIXI.Graphics();
        kb.beginFill(0x2a1a44, 0.92);
        kb.drawRoundedRect(-13, -13, 26, 26, 7);
        kb.endFill();
        kb.lineStyle({ width: 2, color: 0xffffff, alpha: 0.9 });
        kb.drawRoundedRect(-13, -13, 26, 26, 7);
        kb.lineStyle(0);
        kb.position.set(30, -34);
        pad.addChild(kb);
        const kt = new PIXI.Text(String(i + 1), { fontFamily: 'GameFont', fontSize: 16, fontWeight: '900', fill: 0xffffff });
        kt.anchor.set(0.5);
        kt.position.set(30, -34);
        pad.addChild(kt);
      });
    }
    this.speedLevel = 1;
    this.speedText = new PIXI.Text('Speed 1', {
      fontFamily: 'GameFont', fontSize: 15, fontWeight: '900', fill: 0xffffff, stroke: 0x5a1f3c, strokeThickness: 4,
    });
    this.speedText.anchor.set(0.5);
    this.speedText.position.set(W / 2, 74);
    this.playLayer.addChild(this.speedText);
    const keyHint = new PIXI.Text(hasKeys ? 'keys: 1 · 2 · 3   or   ← ↓ →   or   D · F · J' : 'tap the buttons on the beat', {
      fontFamily: 'GameFont', fontSize: 13, fontWeight: '700', fill: 0xffffff, stroke: 0x5a1f3c, strokeThickness: 3,
    });
    keyHint.anchor.set(0.5);
    keyHint.alpha = 0.65;
    keyHint.position.set(W / 2, H - 18);
    this.playLayer.addChild(keyHint);
  }

  begin() {
    this.chart = [];
    this.nextAudio = this.nextPulse = 0;
    const counts = this.easy ? WARMUP : BEATS;
    for (let level = 0; level < counts.length; level++) {
      const interval = 7000 / counts[level];
      const travel = (this.easy ? 2150 : 1900) - level * (this.easy ? 125 : 165);
      const start = level * 7000;
      const end = level === counts.length - 1 ? this.duration - this.hitWindow : start + 7000;
      for (let beat = 0; start + beat * interval < end; beat++) {
        const at = start + beat * interval;
        this.chart.push({ at, travel });
      }
    }
    // Three count-in beats before the first playable charm.
    this.nextNote = 3;
    this.lastFrame = performance.now();
  }

  spawn({ at, travel }) {
    const lane = randi(0, 2);
    const c = new PIXI.Container();
    const glow = new PIXI.Graphics();
    glow.beginFill(LANES[lane].color, 0.35);
    glow.drawCircle(0, 0, 34);
    glow.endFill();
    c.addChild(glow);
    const ic = makeIcon(LANES[lane].icon, 44, LANES[lane].color);
    c.addChild(ic);
    c.position.set(this.laneX[lane], 60);
    this.playLayer.addChild(c);
    this.notes.push({ c, lane, at, travel, judged: false });
  }

  tapLane(i) {
    if (!this.running) return;
    const pad = this.pads[i];
    tween(pad.scale, { x: 0.85, y: 0.85 }, 60, { onDone: () => tween(pad.scale, { x: 1, y: 1 }, 160, { ease: Ease.backOut }) });
    // Match the clock between rendered frames, capped like main.js.
    const elapsed = this.duration - this.timeLeft + Math.min(100, performance.now() - this.lastFrame);
    let bestNote = null, bestDist = 1e9;
    for (const n of this.notes) {
      if (n.judged || n.lane !== i) continue;
      const d = Math.abs(n.at - elapsed);
      if (d < bestDist) { bestDist = d; bestNote = n; }
    }
    if (!bestNote || bestDist > this.hitWindow) {
      Sfx.miss();
      this.combo = 0;
      this.comboText.text = '';
      this.addScore(-2, this.laneX[i], this.hitY - 30);
      return;
    }
    bestNote.judged = true;
    const gp = { x: this.laneX[i], y: this.hitY };
    let pts, label, color;
    // first round (warm-up): wider timing windows
    const perfectWin = this.easy ? 105 : 75, goodWin = this.easy ? 170 : 135;
    if (bestDist < perfectWin) {
      this.combo++;
      pts = 30; label = 'PERFECT'; color = 0xffe08a;
      // rising-pitch streak note; every 10 a big "×20 COMBO!" + shake
      this.hitStreak(this.combo, { every: 10, word: 'COMBO', shakePower: 4 });
      sparkleBurst(gp.x, gp.y, { n: 14, colors: [0xffe08a, 0xffffff, LANES[i].color] });
    } else if (bestDist < goodWin) {
      this.combo++;
      pts = 15; label = 'good'; color = 0xbef0d8;
      this.hitStreak(this.combo, { every: 10, word: 'COMBO', shakePower: 4 });
      sparkleBurst(gp.x, gp.y, { n: 7 });
    } else {
      this.combo = 0;
      pts = 5; label = 'ok'; color = 0xdddddd;
      Sfx.tap();
    }
    const mult = 1 + Math.min(4, Math.floor(this.combo / 8));
    this.addScore(pts * mult);
    floatText(gp.x, gp.y - 40, label, { size: 24, fill: color, stroke: 0x5a1f3c });
    this.comboText.text = this.combo >= 4 ? `${this.combo} combo ×${mult}` : '';
    tween(bestNote.c.scale, { x: 1.6, y: 1.6 }, 140);
    tween(bestNote.c, { alpha: 0 }, 140, { onDone: () => !bestNote.c.destroyed && bestNote.c.destroy() });
  }

  tick() {
    this.lastFrame = performance.now();
    // The show speeds up in clear steps: a new speed level every 7 seconds.
    const elapsed = this.duration - this.timeLeft;
    const lvl = Math.min(7, 1 + Math.floor(elapsed / 7000));
    if (lvl !== this.speedLevel) {
      this.speedLevel = lvl;
      this.speedText.text = 'Speed ' + lvl;
      Sfx.go();
      floatText(this.W / 2, this.H * 0.4, lvl >= 7 ? 'MAX SPEED!' : 'Speed up!', { size: 34, fill: 0xffe08a, stroke: 0x5a1f3c, dur: 1000 });
      tween(this.speedText.scale, { x: 1.5, y: 1.5 }, 160, { onDone: () => tween(this.speedText.scale, { x: 1, y: 1 }, 260) });
    }
    // Look ahead by one capped frame so the sound lands between frames.
    const chart = this.chart;
    const audio = chart[this.nextAudio];
    if (audio && audio.at <= elapsed + 100) {
      this.beatSource = Sfx.runwayBeat(this.nextAudio++, audio.at - elapsed);
    }
    if (chart[this.nextPulse]?.at <= elapsed) this.nextPulse++;
    const lastBeat = chart[this.nextPulse - 1];
    this.pulse.alpha = lastBeat ? Math.max(0, 0.65 * (1 - (elapsed - lastBeat.at) / 180)) : 0;
    const next = chart[this.nextNote];
    if (next && elapsed >= next.at - next.travel) {
      this.spawn(next);
      this.nextNote++;
    }
    for (let i = this.notes.length - 1; i >= 0; i--) {
      const n = this.notes[i];
      if (n.c.destroyed) { this.notes.splice(i, 1); continue; }
      if (n.judged) continue;
      const offset = elapsed - n.at;
      // Limit overshoot so late charms never obscure the buttons.
      n.c.y = this.hitY + (offset < 0 ? (this.hitY - 60) * offset / n.travel : 20 * offset / this.hitWindow);
      if (offset > this.hitWindow) {
        n.judged = true;
        this.combo = 0;
        this.comboText.text = '';
        Sfx.miss();
        floatText(n.c.x, this.hitY, 'miss', { size: 20, fill: 0xffb0b0, stroke: 0x5a1f3c });
        tween(n.c, { alpha: 0 }, 200, { onDone: () => !n.c.destroyed && n.c.destroy() });
      }
    }
  }

  dispose() {
    super.dispose();
    this.cleanup();
  }

  cleanup() {
    this.beatSource?.stop();
    this.beatSource = null;
    for (const n of this.notes) if (!n.c.destroyed) n.c.destroy();
    this.notes = [];
  }
}
