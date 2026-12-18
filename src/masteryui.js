// Mastery screens for the game hub: the star track pill, the star-rewards
// sheet, and the "Star rewards!" popup for rewards reached but not yet paid.

import { G } from './game.js';
import { STAR_REWARDS, MAX_STARS, GAMES, starTotal, gameStars, nextReward, masteryState, rewardLabel, claimStarRewards, STAR_SCORES } from './mastery.js';
import { RARITY } from './capsule.js';
import { makeButton, makePanel, makeIcon, iconButton, textStyle, PALETTE } from './ui.js';
import { sparkleBurst, coinFly, confetti } from './effects.js';
import { tween, Ease } from './tween.js';
import { Sfx } from './sound.js';
import { fmt, darken } from './util.js';

/** Bottom pill: "★ 7/18" + a bar to the next star reward. */
export function makeStarTrack(w, h, onTap) {
  const c = new PIXI.Container();
  const total = starTotal();
  const next = nextReward();
  const prevAt = (() => { let p = 0; for (const r of STAR_REWARDS) if (r.at <= masteryState().paid) p = r.at; return p; })();
  const g = new PIXI.Graphics();
  g.beginFill(0x8a3060, 0.85);
  g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
  g.endFill();
  g.lineStyle({ width: 2.5, color: 0xffd35c, alpha: 0.9 });
  g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
  g.lineStyle(0);
  c.addChild(g);
  const si = makeIcon('star', h * 0.72);
  si.position.set(-w / 2 + h * 0.52, 0);
  c.addChild(si);
  const tt = new PIXI.Text(`${total}/${MAX_STARS}`, textStyle(h * 0.42, 0xffe08a, 0x5a1f3c, 3));
  tt.anchor.set(0, 0.5);
  tt.position.set(-w / 2 + h * 0.98, 0);
  c.addChild(tt);
  const bx = tt.x + tt.width + 10;
  const gift = makeIcon('gift', h * 0.6);
  gift.position.set(w / 2 - h * 0.48, 0);
  c.addChild(gift);
  const bw = Math.max(40, gift.x - h * 0.42 - bx);
  const label = new PIXI.Text(next ? `${next.at}★: ${rewardLabel(next)}` : 'All stars earned!', { ...textStyle(Math.max(11, h * 0.27), 0xffffff, 0x5a1f3c, 3) });
  label.anchor.set(0, 0.5);
  label.position.set(bx, -h * 0.17);
  if (label.width > bw) label.scale.set(bw / label.width);
  c.addChild(label);
  const barBg = new PIXI.Graphics();
  barBg.beginFill(0x5a1f3c);
  barBg.drawRoundedRect(bx, h * 0.12, bw, h * 0.2, h * 0.1);
  barBg.endFill();
  c.addChild(barBg);
  const bar = new PIXI.Graphics();
  bar.beginFill(0xffd35c);
  bar.drawRoundedRect(0, 0, bw, h * 0.2, h * 0.1);
  bar.endFill();
  bar.position.set(bx, h * 0.12);
  const frac = next ? (total - prevAt) / Math.max(1, next.at - prevAt) : 1;
  bar.scale.x = Math.max(0.04, Math.min(1, frac));
  c.addChild(bar);
  if (next) tween(gift.scale, { x: 1.12, y: 1.12 }, 650, { ease: Ease.sineInOut, yoyo: true, repeat: -1 });
  c.eventMode = 'static';
  c.cursor = 'pointer';
  c.on('pointerdown', () => { Sfx.tap(); tween(c.scale, { x: 0.95, y: 0.95 }, 70); });
  c.on('pointerupoutside', () => tween(c.scale, { x: 1, y: 1 }, 200, { ease: Ease.backOut }));
  c.on('pointerup', () => { tween(c.scale, { x: 1, y: 1 }, 200, { ease: Ease.backOut }); if (onTap) onTap(); });
  return c;
}

function modal(scene, pw, ph, border = PALETTE.gold) {
  const W = G.W, H = G.H;
  const ov = new PIXI.Container();
  const dim = new PIXI.Graphics();
  dim.beginFill(0x50104a, 0.6);
  dim.drawRect(0, 0, W, H);
  dim.endFill();
  dim.eventMode = 'static';
  ov.addChild(dim);
  const box = new PIXI.Container();
  box.position.set(W / 2, H / 2);
  box.addChild(makePanel(pw, ph, { border }));
  ov.addChild(box);
  const fit = Math.min(1, (H - 12) / (ph + 8), (W - 8) / (pw + 8));
  box.scale.set(fit * 0.7);
  tween(box.scale, { x: fit, y: fit }, 360, { ease: Ease.backOut });
  ov.alpha = 0;
  tween(ov, { alpha: 1 }, 200);
  scene.root.addChild(ov);
  const close = () => { if (!ov.destroyed) tween(ov, { alpha: 0 }, 180, { onDone: () => !ov.destroyed && ov.destroy({ children: true }) }); };
  return { ov, box, close };
}

/** Sheet: every star reward, and each game's stars and next target. */
export function openStarRewards(scene) {
  const pw = Math.min(400, G.W - 16);
  const rowH = 40;
  const gameH = 30;
  const ph = 120 + STAR_REWARDS.length * rowH + 40 + GAMES.length * gameH + 20;
  const { box, close } = modal(scene, pw, ph);
  const top = -ph / 2;
  const total = starTotal();
  const paid = masteryState().paid;
  const head = new PIXI.Text('Minigame Stars', textStyle(28, PALETTE.gold, 0xffffff, 0));
  head.anchor.set(0.5);
  head.position.set(0, top + 34);
  box.addChild(head);
  const sub = new PIXI.Text(`You have ${total} of ${MAX_STARS} ★. Earn up to 3 per game!`, { ...textStyle(14, PALETTE.purple, 0xffffff, 0), fontWeight: '800' });
  sub.anchor.set(0.5);
  sub.position.set(0, top + 66);
  if (sub.width > pw - 40) sub.scale.set((pw - 40) / sub.width);
  box.addChild(sub);
  const x0 = -pw / 2 + 22, x1 = pw / 2 - 22;
  let y = top + 96;
  for (const r of STAR_REWARDS) {
    const got = r.at <= paid;
    const can = !got && r.at <= total;
    const g = new PIXI.Graphics();
    g.beginFill(got ? 0xeafff4 : can ? 0xfff6d6 : 0xfaf2f8);
    g.drawRoundedRect(x0, y, x1 - x0, rowH - 6, 12);
    g.endFill();
    box.addChild(g);
    const st = makeIcon('star', 22, got || can ? 0xffc21a : 0xd8c8de);
    st.position.set(x0 + 20, y + (rowH - 6) / 2);
    box.addChild(st);
    const at = new PIXI.Text(String(r.at), textStyle(16, got || can ? 0xc77a00 : 0xa08aa8, 0xffffff, 0));
    at.anchor.set(0, 0.5);
    at.position.set(x0 + 36, st.y);
    box.addChild(at);
    const lb = new PIXI.Text(rewardLabel(r), { ...textStyle(15, PALETTE.text, 0xffffff, 0), fontWeight: '800' });
    lb.anchor.set(0, 0.5);
    lb.position.set(x0 + 66, st.y);
    const room = x1 - 90 - lb.x;
    if (lb.width > room) lb.scale.set(room / lb.width);
    box.addChild(lb);
    const status = got ? '✓ Got it' : `${r.at - total} more ★`;
    const s2 = new PIXI.Text(status, { ...textStyle(13, got ? 0x2f9e57 : 0xa08aa8, 0xffffff, 0), fontWeight: '800' });
    s2.anchor.set(1, 0.5);
    s2.position.set(x1 - 12, st.y);
    box.addChild(s2);
    y += rowH;
  }
  y += 8;
  const gh = new PIXI.Text('Your games', textStyle(17, PALETTE.pink, 0xffffff, 0));
  gh.anchor.set(0.5);
  gh.position.set(0, y + 12);
  box.addChild(gh);
  y += 30;
  for (const game of GAMES) {
    const n = gameStars(game.id);
    const nm = new PIXI.Text(game.name, { ...textStyle(15, PALETTE.text, 0xffffff, 0), fontWeight: '800' });
    nm.anchor.set(0, 0.5);
    nm.position.set(x0 + 6, y + gameH / 2);
    box.addChild(nm);
    for (let i = 0; i < 3; i++) {
      const s = makeIcon('star', 18, i < n ? 0xffc21a : 0xeadcf0);
      s.position.set(x0 + 150 + i * 21, y + gameH / 2);
      box.addChild(s);
    }
    const t = STAR_SCORES[game.id];
    const nt = new PIXI.Text(n >= 3 ? 'Mastered!' : `next ★ at ${fmt(t[n])}`, { ...textStyle(13, n >= 3 ? 0xc77a00 : 0xa08aa8, 0xffffff, 0), fontWeight: '800' });
    nt.anchor.set(1, 0.5);
    nt.position.set(x1 - 6, y + gameH / 2);
    box.addChild(nt);
    y += gameH;
  }
  const x = iconButton('close', 44, PALETTE.pink, close);
  x.position.set(pw / 2 - 18, top + 18);
  box.addChild(x);
}

/** Pay star rewards that are due and show what arrived. Returns true if any. */
export function collectStarRewards(scene) {
  const got = claimStarRewards();
  if (!got.length) return false;
  const lines = [];
  for (const r of got) {
    lines.push([`${r.at}★ reward: ${rewardLabel(r.reward)}`, PALETTE.text]);
    for (const c of r.capsules) {
      const rc = RARITY[c.rarity] || RARITY.common;
      lines.push([c.dup ? `Capsule: ${c.item.name} (+${c.dust} Dust)` : `Capsule: NEW ${rc.name} ${c.item.name}!`, darken(rc.color, 0.2)]);
    }
  }
  const pw = Math.min(380, G.W - 20);
  const ph = 190 + lines.length * 26;
  const { box, close } = modal(scene, pw, ph);
  const top = -ph / 2;
  const gift = makeIcon('gift', 54);
  gift.position.set(0, top + 42);
  box.addChild(gift);
  tween(gift.scale, { x: 1.15, y: 1.15 }, 420, { ease: Ease.sineInOut, yoyo: true, repeat: -1 });
  const head = new PIXI.Text('Star Rewards!', textStyle(28, PALETTE.gold, 0xffffff, 0));
  head.anchor.set(0.5);
  head.position.set(0, top + 92);
  box.addChild(head);
  let y = top + 126;
  for (const [txt, col] of lines) {
    const t = new PIXI.Text(txt, { ...textStyle(15, col, 0xffffff, 0), fontWeight: '800' });
    t.anchor.set(0.5);
    t.position.set(0, y);
    if (t.width > pw - 30) t.scale.set((pw - 30) / t.width);
    box.addChild(t);
    y += 26;
  }
  const coins = got.reduce((a, r) => a + (r.reward.coins || 0), 0);
  const btn = makeButton('Collect!', {
    w: 180, h: 56, color: PALETTE.mint, fontSize: 22,
    onTap: () => {
      const hud = scene.hud;
      if (coins > 0 && hud && !hud.destroyed) {
        const p = G.pt(btn.getGlobalPosition());
        const spot = hud.coinTarget();
        coinFly(p.x, p.y, spot.x, spot.y, Math.min(12, Math.ceil(coins / 50)), () => hud.bumpCoin && hud.bumpCoin());
      }
      if (scene.track && !scene.track.destroyed) {
        // refresh the star track with the next goal
        const { x: tx, y: ty } = scene.track.position;
        const w = scene.track.width, h = scene.track.height;
        const nt = makeStarTrack(w, h, () => openStarRewards(scene));
        nt.position.set(tx, ty);
        scene.track.parent.addChild(nt);
        scene.track.destroy({ children: true });
        scene.track = nt;
      }
      close();
    },
  });
  btn.position.set(0, ph / 2 - 46);
  box.addChild(btn);
  confetti(G.W, 50);
  Sfx.fanfare();
  const gp = G.pt(gift.getGlobalPosition());
  sparkleBurst(gp.x, gp.y, { n: 18, power: 1.2 });
  return true;
}
