// Shared minigame scaffolding: intro card, 3-2-1 countdown, score/timer header,
// results panel (src/results.js) with coin payout flying into the HUD.
// Subclasses may read this.easy (first round of a game: warm-up difficulty,
// see src/mastery.js) and call this.hitStreak(n, opts) on every streak hit
// (escalating sfx, big call-outs, shakes: src/juice.js).

import { emit } from '../events.js';
import { G } from '../game.js';
import { save, earnCoins, recordScore, level, useBoost } from '../save.js';
import { gameplayStart, gameplayStop, happytime } from '../portal.js';
import { makeButton, makeHUD, makeBackground, makePanel, makeIcon, iconButton, textStyle, PALETTE } from '../ui.js';
import { sparkleBurst, coinFly, confetti, floatText } from '../effects.js';
import { isWarmup, isFeatured, recordRound, claimStarRewards, STAR_SCORES } from '../mastery.js';
import { showResults } from '../results.js';
import { GameHubScene } from './gamehub.js';
import { streakHit } from '../juice.js';
import { tween, Ease, delay } from '../tween.js';
import { Sfx } from '../sound.js';
import { fmt } from '../util.js';
import { submitScore } from '../online.js';
import { holdToasts } from '../toast.js';

export class MinigameScene {
  // subclasses set: id, title, icon, howTo, duration (ms, 0 = untimed), coinRate
  constructor(params) {
    this.params = params;
    this.resizeMode = 'scale'; // don't rebuild mid-run on rotate
    this.score = 0;
    this.running = false;
    this.timeLeft = this.duration || 0;
    this.bestCombo = 0;
  }

  build(W, H) {
    this.W = W; this.H = H;
    this.easy = isWarmup(this.id); // first round of this game: gentler start
    const r = this.root;
    r.addChild(makeBackground(W, H, this.bgTop || 0xdff0ff, this.bgBot || 0xc3ddfb, 0xffffff));

    this.playLayer = new PIXI.Container();
    r.addChild(this.playLayer);

    // header
    const head = new PIXI.Container();
    const pw2 = Math.min(300, W - 140);
    const px = W / 2 - 34; // shifted left so the close button never overlaps
    const hg = new PIXI.Graphics();
    hg.beginFill(0x8a3060, 0.8);
    hg.drawRoundedRect(px - pw2 / 2, 8, pw2, 52, 26);
    hg.endFill();
    head.addChild(hg);
    this.scoreText = new PIXI.Text('0', textStyle(26, 0xffffff, 0x5a1f3c, 4));
    this.scoreText.anchor.set(0.5);
    this.scoreText.position.set(px - pw2 * 0.13, 34);
    head.addChild(this.scoreText);
    const starIc = makeIcon('star', 26);
    starIc.position.set(px - pw2 * 0.36, 34);
    head.addChild(starIc);
    this.timerText = new PIXI.Text(this.duration ? Math.ceil(this.duration / 1000) : '', textStyle(26, 0xffe08a, 0x5a1f3c, 4));
    this.timerText.anchor.set(0.5);
    this.timerText.position.set(px + pw2 * 0.28, 34);
    head.addChild(this.timerText);
    this.head = head;
    this.headerSlot = { x: px + pw2 * 0.28, y: 34 };
    r.addChild(head);

    // G.go ignores navigation during its entrance wipe. Queue even a very
    // early close tap until the wipe clears, but cancel the countdown now.
    const entered = new Promise(resolve => delay(400, resolve));
    const back = iconButton('close', 48, PALETTE.pink, async () => {
      if (this.leaving) return;
      this.leaving = true;
      await entered;
      if (!this.root.destroyed) G.go(GameHubScene);
    });
    back.position.set(W - 38, 34);
    r.addChild(back);

    this.setup(W, H); // subclass builds its board (paused state)
    if (this.params?.replay) {
      // Previous results can otherwise cover Ready! and the board in landscape.
      // Release queued notices on the next results panel or on exit.
      holdToasts(true, 120000);
      this.countdown(true);
    } else this.showIntro();
  }

  showIntro() {
    const { W, H } = this;
    const ov = new PIXI.Container();
    const dim = new PIXI.Graphics();
    dim.beginFill(0x50104a, 0.5);
    dim.drawRect(0, 0, W, H);
    dim.endFill();
    dim.eventMode = 'static';
    ov.addChild(dim);
    const pw = Math.min(400, W - 30);
    const panel = makePanel(pw, 360, { border: PALETTE.pink });
    panel.position.set(W / 2, H / 2);
    ov.addChild(panel);
    const icon = makeIcon(this.icon, 64);
    icon.position.set(W / 2, H / 2 - 134);
    ov.addChild(icon);
    const t = new PIXI.Text(this.title, textStyle(30, PALETTE.pink, 0xffffff, 0));
    t.anchor.set(0.5);
    t.position.set(W / 2, H / 2 - 84);
    ov.addChild(t);
    const how = new PIXI.Text(this.howTo, {
      ...textStyle(16, PALETTE.text, 0xffffff, 0),
      fontWeight: '600',
      wordWrap: true,
      wordWrapWidth: pw - 50,
      lineHeight: 22,
    });
    how.anchor.set(0.5);
    how.position.set(W / 2, H / 2 + 4);
    if (how.height > 150) how.scale.set(150 / how.height);
    ov.addChild(how);
    const best = save.best[this.id];
    const note = best ? 'Best: ' + fmt(best) : this.easy ? '✨ First round: extra easy warm-up! ✨' : '';
    const featured = isFeatured(this.id);
    if (note || featured) {
      const bt = new PIXI.Text(featured ? `★ Featured today: ×2 coins! ★${best ? '   ' + note : ''}` : note,
        textStyle(featured || !best ? 15 : 17, featured ? 0xe0742a : PALETTE.purple, 0xffffff, 0));
      bt.anchor.set(0.5);
      bt.position.set(W / 2, H / 2 + 92);
      if (bt.width > pw - 30) bt.scale.set((pw - 30) / bt.width);
      ov.addChild(bt);
    }
    const go = makeButton("Let's go!", {
      w: 200, h: 62, color: PALETTE.mint,
      onTap: () => {
        go.eventMode = 'none';
        tween(ov, { alpha: 0 }, 200, { onDone: () => {
          if (ov.destroyed) return;
          ov.destroy({ children: true });
          this.countdown();
        } });
      },
    });
    go.position.set(W / 2, H / 2 + 140);
    ov.addChild(go);
    ov.alpha = 0;
    tween(ov, { alpha: 1 }, 250);
    panel.scale.set(0.7);
    tween(panel.scale, { x: 1, y: 1 }, 380, { ease: Ease.backOut });
    this.fitOverlay(ov, 376);
    this.root.addChild(ov);
  }

  /** Shrink a centred overlay so its panel fits short screens (landscape phones). */
  fitOverlay(ov, panelH) {
    const { W, H } = this;
    const k = Math.min(1, (H - 8) / panelH);
    if (k >= 1) return;
    ov.pivot.set(W / 2, H / 2);
    ov.position.set(W / 2, H / 2);
    ov.scale.set(k);
    // the dim layer must still cover the whole screen
    const dim = ov.children[0];
    dim.scale.set(1 / k);
    dim.position.set(W / 2 - W / 2 / k, H / 2 - H / 2 / k);
  }

  countdown(replay = false) {
    const { W, H } = this;
    let n = replay ? 1 : 3;
    const show = () => {
      if (this.leaving || this.root.destroyed || this.running || this.finished) return;
      if (n === 0) {
        const t = new PIXI.Text('GO!', textStyle(90, 0xffe08a, 0xc2447c, 10));
        t.anchor.set(0.5);
        t.position.set(W / 2, H / 2);
        this.root.addChild(t);
        Sfx.go();
        tween(t.scale, { x: 1.6, y: 1.6 }, 400, { ease: Ease.quadOut });
        tween(t, { alpha: 0 }, 400, { onDone: () => !t.destroyed && t.destroy() });
        this.running = true;
        this.timeLeft = this.duration || 0;
        gameplayStart();
        this.begin();
        return;
      }
      const t = new PIXI.Text(replay ? 'Ready!' : String(n),
        textStyle(replay ? Math.min(72, W / 4.5) : 110, 0xffffff, 0xc2447c, 12));
      t.anchor.set(0.5);
      t.position.set(W / 2, H / 2);
      t.scale.set(0.3);
      this.root.addChild(t);
      Sfx.countdown();
      tween(t.scale, { x: 1, y: 1 }, 500, { ease: Ease.backOut });
      tween(t, { alpha: 0 }, 300, { delay: 480, onDone: () => !t.destroyed && t.destroy() });
      n--;
      delay(780, show);
    };
    show();
  }

  addScore(n, x, y) {
    this.score = Math.max(0, this.score + n);
    this.scoreText.text = fmt(this.score);
    tween(this.scoreText.scale, { x: 1.25, y: 1.25 }, 90, {
      ease: Ease.quadOut,
      onDone: () => tween(this.scoreText.scale, { x: 1, y: 1 }, 150),
    });
    if (x !== undefined) {
      floatText(x, y, (n > 0 ? '+' : '') + n, {
        size: 26,
        fill: n > 0 ? 0xffffff : 0xffb0b0,
        stroke: n > 0 ? 0xc2447c : 0x8a2030,
      });
    }
  }

  /** A streak/combo hit (n = new streak length): rising-pitch sfx, milestone call-outs. */
  hitStreak(n, opts) {
    if (!this.running) return false;
    return streakHit(this, n, opts);
  }

  update(ms) {
    if (this.running && this.duration) {
      this.timeLeft -= ms;
      const s = Math.max(0, Math.ceil(this.timeLeft / 1000));
      if (String(s) !== this.timerText.text) {
        this.timerText.text = String(s);
        if (s <= 5 && s > 0) {
          Sfx.tick();
          this.timerText.style.fill = s <= 3 ? 0xff8080 : 0xffe08a;
          tween(this.timerText.scale, { x: 1.3, y: 1.3 }, 100, { onDone: () => tween(this.timerText.scale, { x: 1, y: 1 }, 160) });
        }
      }
      if (this.timeLeft <= 0) {
        this.running = false;
        this.finish();
        return;
      }
    }
    if (this.running) this.tick(ms);
  }

  finish() {
    if (!this.root || this.root.destroyed || this.finished) return;
    this.finished = true;
    this.running = false;
    gameplayStop();
    if (this.cleanup) this.cleanup();
    // XP / league toasts wait until the results' stars have popped in (results.js releases them)
    holdToasts(true, 4000);
    const coinsBefore = save.coins;
    const prevBest = save.best[this.id] || 0;
    let coins = Math.max(5, Math.round(this.score * (this.coinRate || 0.5)));
    // soft cap: past a great round (1.4x the 3-star score) extra points pay a quarter,
    // so an auto-clicker can't flood the economy (a real 3-star round is never touched)
    const top = (STAR_SCORES[this.id] || [])[2];
    if (top) {
      const cap = Math.round(top * 1.4 * (this.coinRate || 0.5));
      if (coins > cap) coins = cap + Math.round((coins - cap) * 0.25);
    }
    const featured = isFeatured(this.id);
    if (featured) coins *= 2;
    const boosted = useBoost();
    if (boosted) coins *= 2;
    // stars first: recordScore raises save.best, which gameStars() also reads
    const mastery = recordRound(this.id, this.score, this.bestCombo);
    const isRecord = recordScore(this.id, this.score);
    submitScore(this.id, this.score);
    const { leveledUp, levels } = earnCoins(coins);
    const lvBonus = levels.reduce((a, l) => a + l.reward, 0);
    if (leveledUp || isRecord || mastery.newStars > 0) happytime();
    emit('game:end', { gameId: this.id, score: this.score, coins, isRecord, stars: mastery.stars, newStars: mastery.newStars, featured });
    const rewards = claimStarRewards();
    this.resultsOv = showResults(this, {
      score: this.score, prevBest, isRecord, coins, coinsBefore, boosted, featured,
      leveledUp, lvBonus, mastery, rewards, bestCombo: this.bestCombo,
    });
  }

  /** Bind keyboard keys (desktop support). Map of e.key -> fn; cleaned up on scene switch. */
  bindKeys(map) {
    this.keyHandler = (e) => {
      const fn = map[e.key];
      if (fn && this.running) { e.preventDefault(); fn(); }
    };
    window.addEventListener('keydown', this.keyHandler);
  }

  dispose() {
    this.leaving = true;
    this.running = false;
    if (this.params?.replay || this.finished) holdToasts(false);
    if (this.keyHandler) window.removeEventListener('keydown', this.keyHandler);
    if (this.resultKeys) window.removeEventListener('keydown', this.resultKeys);
  }

  // subclass hooks
  setup(W, H) {}
  begin() {}
  tick(ms) {}
}
