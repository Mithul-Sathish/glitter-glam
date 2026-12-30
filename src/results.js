// Minigame results panel: built for "one more round".
//
// Title, this round's mastery stars popping in, a count-up score, near-miss
// messaging against the best score, the coin payout (+ the optional rewarded
// x2 from adui.js), bonus lines (featured game, welcome boost, level up, star
// rewards), the next-unlock goal bar, then a giant PLAY AGAIN with Games and
// Wardrobe underneath. Enter / Space also plays again on desktop.

import { G } from './game.js';
import { save, level } from './save.js';
import { midgameAd } from './portal.js';
import { placeDoubleCoins } from './adui.js';
import { CATS } from './items.js';
import { STAR_SCORES, MAX_STARS, unlockGoal, affordableCount, rewardLabel } from './mastery.js';
import { RARITY } from './capsule.js';
import { makeButton, makePanel, makeIcon, textStyle, PALETTE } from './ui.js';
import { sparkleBurst, coinFly, confetti, prizeGlow } from './effects.js';
import { tween, Ease, delay } from './tween.js';
import { Sfx } from './sound.js';
import { holdToasts } from './toast.js';
import { fmt, choice, darken, lighten } from './util.js';

const NICE = ['Fabulous!', 'Gorgeous!', 'Stunning!', 'So stylish!'];

function line(text, size, fill, stroke = 0xffffff, thick = 0) {
  const t = new PIXI.Text(text, textStyle(size, fill, stroke, thick));
  t.anchor.set(0.5);
  return t;
}

function fitW(obj, maxW) {
  if (obj.width > maxW) obj.scale.set((maxW / obj.width) * obj.scale.x);
  return obj;
}

/**
 * d = { score, prevBest, isRecord, coins, boosted, featured, leveledUp, lvBonus,
 *       mastery: { got, prevStars, stars, newStars, total }, rewards, bestCombo, coinsBefore }
 */
export function showResults(scene, d) {
  const { W, H } = scene;
  const ov = new PIXI.Container();
  const dim = new PIXI.Graphics();
  dim.beginFill(0x50104a, 0.55);
  dim.drawRect(0, 0, W, H);
  dim.endFill();
  dim.eventMode = 'static';
  ov.addChild(dim);

  // wide screens (landscape phones, desktop): two columns, so the panel stays
  // short, readable and mostly clear of the toasts under the HUD
  const wide = W >= 760 && W > H;
  const pw = wide ? Math.min(780, W - 24) : Math.min(400, W - 24);
  const inner = wide ? Math.min(360, (pw - 60) / 2) : pw - 40;
  const box = new PIXI.Container();
  ov.addChild(box);
  const colA = new PIXI.Container(), colB = new PIXI.Container();
  box.addChild(colA, colB);
  let col = colA;
  const m = d.mastery;
  let y = 0;

  // ---- title ----
  const close = d.prevBest > 0 && d.score < d.prevBest && d.prevBest - d.score <= Math.max(30, d.prevBest * 0.15);
  let title, tcol = PALETTE.pink;
  if (d.isRecord) { title = '★ New Record! ★'; tcol = PALETTE.gold; }
  else if (m.newStars > 0) { title = m.newStars > 1 ? `${m.newStars} New Stars!` : 'New Star!'; tcol = PALETTE.gold; }
  else if (close) title = 'Sooo close!';
  else if (!d.prevBest) title = 'Great start!';
  else title = choice(NICE);
  const tt = fitW(line(title, 31, tcol), inner);
  tt.y = y + 36;
  col.addChild(tt);
  y += 62;

  // ---- this round's stars ----
  const sy = y + 24;
  const stars = [];
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 56;
    const empty = makeIcon('star', 46, 0xeadcf0);
    empty.position.set(x, sy + (i === 1 ? -6 : 0));
    col.addChild(empty);
    if (i < m.got) {
      const s = makeIcon('star', 46, i < m.prevStars ? 0xffd35c : 0xffc21a);
      s.position.copyFrom(empty.position);
      s.scale.set(0);
      col.addChild(s);
      stars.push({ s, i, isNew: i >= m.prevStars });
    }
  }
  const t3 = STAR_SCORES[scene.id] || [0, 0, 0];
  let starNote;
  if (m.newStars > 0) starNote = line(`NEW STAR! ${m.total}/${MAX_STARS} stars`, 15, PALETTE.gold, 0xffffff, 0);
  else if (m.got >= 3) starNote = line('3 stars! Mastered!', 15, PALETTE.gold, 0xffffff, 0);
  else starNote = line(`${fmt(t3[m.got] - d.score)} more points for ${m.got + 1} ★`, 14, 0xa08aa8, 0xffffff, 0);
  starNote.y = sy + 40;
  fitW(starNote, inner);
  col.addChild(starNote);
  y = sy + 56;

  // ---- score (counts up) + near miss ----
  const st = line('Score: 0', 27, PALETTE.text);
  st.y = y + 18;
  col.addChild(st);
  const counter = { v: 0 };
  tween(counter, { v: d.score }, Math.min(900, 300 + d.score / 2), {
    delay: 250,
    ease: Ease.quadOut,
    onUpdate: () => { if (!st.destroyed) st.text = 'Score: ' + fmt(Math.round(counter.v)); },
    onDone: () => { if (!st.destroyed) { st.text = 'Score: ' + fmt(d.score); tween(st.scale, { x: 1.15, y: 1.15 }, 110, { yoyo: true }); } },
  });
  let miss, mcol = PALETTE.purple;
  if (!d.prevBest) miss = d.score > 0 ? `First score: ${fmt(d.score)}! Now beat it!` : 'Warm-up done! Now go for points!';
  else if (d.isRecord) { miss = `You beat your old best by ${fmt(d.score - d.prevBest)}!`; mcol = 0xe0742a; }
  else if (d.score === d.prevBest) miss = `You tied your best: ${fmt(d.prevBest)}!`;
  else { miss = `Best: ${fmt(d.prevBest)} · you're ${fmt(d.prevBest - d.score)} away!`; if (close) mcol = 0xe0596d; }
  const mt = fitW(line(miss, 16, mcol), inner);
  mt.y = y + 48;
  col.addChild(mt);
  if (close || d.isRecord) tween(mt.scale, { x: mt.scale.x * 1.06, y: mt.scale.y * 1.06 }, 500, { ease: Ease.sineInOut, yoyo: true, repeat: -1 });
  y += 64;

  // ---- coins ----
  const coinRow = new PIXI.Container();
  const ci = makeIcon('coin', 38);
  coinRow.addChild(ci);
  const ct = new PIXI.Text('+' + fmt(d.coins), textStyle(32, 0xf5a91a, 0xffffff, 0));
  ct.anchor.set(0, 0.5);
  ct.x = 27;
  coinRow.addChild(ct);
  coinRow.position.set(-coinRow.width / 2 + 10, y + 24);
  col.addChild(coinRow);
  // optional "watch a video: x2 coins" (only where a rewarded ad exists)
  placeDoubleCoins(col, coinRow, { coins: d.coins, maxW: inner, onDone: () => { ct.text = '+' + fmt(d.coins * 2); } });
  y += 50;

  // ---- bonus lines ----
  const extras = [];
  if (d.featured) extras.push(['★ Featured game today: ×2 coins! ★', 16, 0xffffff, 0xe0742a, 4, true]);
  if (d.boosted) extras.push(['✨ ×2 welcome bonus! ✨', 16, 0xffffff, 0xe0742a, 4, true]);
  if (d.leveledUp) extras.push([`LEVEL UP! Lv ${level()}  +${fmt(d.lvBonus)} bonus coins`, 17, 0xffffff, PALETTE.purple, 4, true]);
  for (const r of d.rewards || []) {
    let txt = `🎁 ${r.at}★ STAR REWARD: ${rewardLabel(r.reward)}`;
    extras.push([txt, 15, 0xffffff, 0xc2447c, 4, true]);
    for (const c of r.capsules) {
      const rc = RARITY[c.rarity] || RARITY.common;
      extras.push([c.dup ? `Capsule: ${c.item.name} (+${c.dust} Dust)` : `Capsule: NEW ${rc.name} ${c.item.name}!`, 14, 0xffffff, darken(rc.color, 0.25), 4, false]);
    }
  }
  if ((d.bestCombo || 0) >= 5 && extras.length < 3) extras.push([`Best streak this round: ×${d.bestCombo}`, 14, 0xa08aa8, 0xffffff, 0, false]);
  for (const [txt, size, fill, stroke, thick, pulse] of extras) {
    const t = fitW(line(txt, size, fill, stroke, thick), inner);
    t.y = y + 13;
    col.addChild(t);
    if (pulse) tween(t.scale, { x: t.scale.x * 1.06, y: t.scale.y * 1.06 }, 480, { ease: Ease.sineInOut, yoyo: true, repeat: -1 });
    y += 26;
  }
  y += 8;
  const yA = y;
  if (wide) {
    // right column: the goal and the buttons
    col = colB;
    y = 18;
    colA.x = -(inner / 2 + 10);
    colB.x = inner / 2 + 10;
  }

  // ---- next unlock goal ----
  let leaving = false; // one exit per results panel
  const goal = unlockGoal();
  // opens the wardrobe on the goal's tab with the piece tried on (focus)
  const goWardrobe = async (it) => {
    const { WardrobeScene } = await import('./scenes/wardrobe.js');
    G.go(WardrobeScene, it ? { cat: it.cat, focus: it.id } : {});
  };
  if (goal) {
    const gh = 68;
    const card = new PIXI.Container();
    card.position.set(0, y + gh / 2);
    const it = goal.item;
    const bg = new PIXI.Graphics();
    bg.beginFill(goal.ready ? 0xeafff4 : 0xfff0f7);
    bg.drawRoundedRect(-inner / 2, -gh / 2, inner, gh, 18);
    bg.endFill();
    bg.lineStyle({ width: 2.5, color: goal.ready ? PALETTE.mint : 0xf3c8e2 });
    bg.drawRoundedRect(-inner / 2, -gh / 2, inner, gh, 18);
    bg.lineStyle(0);
    card.addChild(bg);
    const main = it.p.c1 ?? 0xffc0dd;
    const sw = new PIXI.Graphics();
    sw.beginFill(lighten(main, 0.55));
    sw.drawCircle(0, 0, 25);
    sw.endFill();
    sw.lineStyle({ width: 2, color: darken(main, 0.1), alpha: 0.5 });
    sw.drawCircle(0, 0, 25);
    sw.lineStyle(0);
    sw.position.set(-inner / 2 + 36, 0);
    card.addChild(sw);
    const pale = ((main >> 16) & 255) + ((main >> 8) & 255) + (main & 255) > 700;
    const catMeta = CATS.find((c) => c.id === it.cat) || CATS[1];
    const ic = makeIcon(catMeta.icon, 32, pale ? darken(main, 0.22) : main);
    ic.position.copyFrom(sw.position);
    card.addChild(ic);
    const tx = -inner / 2 + 70;
    const tw = inner / 2 - 14 - tx;
    const head = new PIXI.Text(goal.ready ? 'You can unlock it now!' : `${fmt(goal.need)} more coins to unlock`, { ...textStyle(13, goal.ready ? 0x2f9e57 : 0xa08aa8, 0xffffff, 0), fontWeight: '800' });
    head.anchor.set(0, 0.5);
    head.position.set(tx, -gh / 2 + 15);
    if (head.width > tw) head.scale.set(tw / head.width);
    card.addChild(head);
    const nm = new PIXI.Text(it.name, textStyle(18, PALETTE.text, 0xffffff, 0));
    nm.anchor.set(0, 0.5);
    nm.position.set(tx, -1);
    if (nm.width > tw) nm.scale.set(tw / nm.width);
    card.addChild(nm);
    const bw = tw, by = gh / 2 - 17;
    const barBg = new PIXI.Graphics();
    barBg.beginFill(0xf3d6e6);
    barBg.drawRoundedRect(tx, by, bw, 10, 5);
    barBg.endFill();
    card.addChild(barBg);
    const bar = new PIXI.Graphics();
    bar.beginFill(goal.ready ? PALETTE.mint : PALETTE.pink);
    bar.drawRoundedRect(0, 0, bw, 10, 5);
    bar.endFill();
    bar.position.set(tx, by);
    const from = Math.max(0.03, Math.min(1, (d.coinsBefore ?? goal.have) / it.price));
    bar.scale.x = from;
    card.addChild(bar);
    tween(bar.scale, { x: Math.max(0.03, Math.min(1, goal.have / it.price)) }, 900, { delay: 500, ease: Ease.cubicOut });
    if (goal.ready) {
      const pill = makeButton('Get it!', { w: 82, h: 32, color: PALETTE.mint, fontSize: 15 });
      pill.eventMode = 'none';
      pill.position.set(inner / 2 - 50, -gh / 2 + 15);
      card.addChild(pill);
      tween(pill.scale, { x: 1.08, y: 1.08 }, 520, { ease: Ease.sineInOut, yoyo: true, repeat: -1 });
      head.visible = false;
      nm.position.y = -gh / 2 + 18;
      if (nm.width > tw - 96) nm.scale.set(nm.scale.x * (tw - 96) / nm.width);
    }
    card.eventMode = 'static';
    card.cursor = 'pointer';
    card.on('pointertap', () => { if (leaving) return; leaving = true; Sfx.tap(); goWardrobe(it); });
    col.addChild(card);
    y += gh + 14;
  }

  // ---- PLAY AGAIN ----
  const again = async () => {
    if (leaving) return;
    leaving = true;
    await midgameAd();
    if (G.scene === scene) G.go(scene.constructor, { replay: true });
  };
  const bh = 72;
  const wrap = new PIXI.Container();
  wrap.position.set(0, y + bh / 2);
  const big = makeButton('PLAY AGAIN', { w: inner, h: bh, color: PALETTE.mint, fontSize: 30, onTap: again });
  wrap.addChild(big);
  if (d.featured) {
    const tag = new PIXI.Container();
    const tg = new PIXI.Graphics();
    tg.beginFill(0xffd35c);
    tg.drawRoundedRect(-34, -13, 68, 26, 13);
    tg.endFill();
    tg.lineStyle({ width: 2, color: 0xffffff });
    tg.drawRoundedRect(-34, -13, 68, 26, 13);
    tg.lineStyle(0);
    tag.addChild(tg);
    const tl = new PIXI.Text('×2 coins', textStyle(13, 0xffffff, 0xc77a00, 3));
    tl.anchor.set(0.5);
    tag.addChild(tl);
    tag.position.set(inner / 2 - 30, -bh / 2 + 2);
    tag.rotation = 0.12;
    tag.eventMode = 'none';
    wrap.addChild(tag);
  }
  col.addChild(wrap);
  tween(wrap.scale, { x: 1.045, y: 1.045 }, 620, { ease: Ease.sineInOut, yoyo: true, repeat: -1, delay: 900 });
  y += bh + 14;

  // ---- Games + Wardrobe ----
  const sh = 50, half = (inner - 12) / 2;
  const games = makeButton('Games', {
    w: half, h: sh, color: PALETTE.blue, fontSize: 19,
    onTap: async () => {
      if (leaving) return;
      leaving = true;
      const { GameHubScene } = await import('./scenes/gamehub.js');
      G.go(GameHubScene);
    },
  });
  games.position.set(-half / 2 - 6, y + sh / 2);
  col.addChild(games);
  const shop = makeButton('Wardrobe', {
    w: half, h: sh, color: PALETTE.purple, fontSize: 19, icon: 'dress',
    onTap: () => { if (!leaving) { leaving = true; goWardrobe(goal && goal.ready ? goal.item : null); } },
  });
  shop.position.set(half / 2 + 6, y + sh / 2);
  col.addChild(shop);
  const nAfford = affordableCount();
  if (nAfford > 0) {
    const b = new PIXI.Container();
    const bg = new PIXI.Graphics();
    bg.beginFill(0xff3d5a);
    bg.drawCircle(0, 0, 13);
    bg.endFill();
    bg.lineStyle({ width: 2.5, color: 0xffffff });
    bg.drawCircle(0, 0, 13);
    bg.lineStyle(0);
    b.addChild(bg);
    const bt = new PIXI.Text(nAfford > 9 ? '9+' : String(nAfford), textStyle(13, 0xffffff, 0xa01a30, 2));
    bt.anchor.set(0.5);
    b.addChild(bt);
    b.position.set(half / 2 - 4, -sh / 2 + 4);
    b.eventMode = 'none';
    shop.addChild(b);
  }
  y += sh + 22;

  // ---- panel behind, centred ----
  let ph = y;
  if (wide) {
    ph = Math.max(yA, y);
    // centre the shorter column
    if (yA < y) colA.y = (y - yA) / 2;
    else colB.y = (yA - y) / 2;
  }
  const panel = makePanel(pw, ph, { border: PALETTE.gold });
  panel.position.set(0, ph / 2);
  box.addChildAt(panel, 0);
  box.pivot.set(0, ph / 2);
  // tall screens: sit lower so the XP / league toasts under the HUD don't cover the title and stars
  const top = Math.max((H - ph) / 2, Math.min(H - ph - 10, 196));
  box.position.set(W / 2, top + ph / 2);
  ov.alpha = 0;
  tween(ov, { alpha: 1 }, 300);
  box.scale.set(0.7);
  tween(box.scale, { x: 1, y: 1 }, 400, { ease: Ease.backOut });
  scene.fitOverlay(ov, ph + 16);
  scene.root.addChild(ov);

  // stars pop in one by one
  stars.forEach(({ s, i, isNew }, k) => {
    delay(450 + k * 260, () => {
      if (s.destroyed) return;
      Sfx.star(i + (isNew ? 2 : 0));
      tween(s.scale, { x: 1, y: 1 }, 380, { ease: Ease.backOut });
      const gp = G.pt(s.getGlobalPosition());
      sparkleBurst(gp.x, gp.y, { n: 6, power: 0.8, colors: [0xffd35c, 0xffffff, 0xffe9a8] });
      if (isNew) {
        prizeGlow(s, 52);
        tween(s, { rotation: Math.PI * 2 }, 520, { ease: Ease.cubicOut });
      }
    });
  });

  // toasts held back by MinigameScene.finish() slide in once the stars are shown
  delay(1100 + stars.length * 260, () => {
    if (!ov.destroyed) holdToasts(false);
  });

  // celebration
  if (d.isRecord || m.newStars > 0 || (d.rewards && d.rewards.length)) { confetti(W, 50); Sfx.fanfare(); }
  else if (d.leveledUp) { confetti(W, 60); Sfx.fanfare(); }
  else Sfx.good();
  // This panel has no HUD. Land the coins in the actual payout row,
  // including the two-column layout and the optional rewarded video.
  delay(420, () => {
    if (ci.destroyed) return;
    const spot = G.pt(ci.getGlobalPosition());
    const start = Math.max(18, spot.x - 80);
    coinFly(start, spot.y + 44, spot.x, spot.y, Math.min(8, Math.ceil(d.coins / 10)));
  });

  // keyboard: Enter / Space plays again
  scene.resultKeys = (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) again(); }
  };
  window.addEventListener('keydown', scene.resultKeys);
  return ov;
}
