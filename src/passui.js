// Glam Pass screens: the season panel (reward track / quests / titles), the
// new-season and season-leftovers popups, item previews and the title
// nameplate on the home screen. Logic and save live in src/pass.js.

import { G } from './game.js';
import { save, equip } from './save.js';
import { byId, CATS } from './items.js';
import { makePanel, makeButton, makeIcon, iconButton, textStyle, rarityStars, PALETTE } from './ui.js';
import { characterAtHeight, playerOpts } from './character.js';
import { sparkleBurst, confetti, coinFly, floatText, shake } from './effects.js';
import { tween, Ease, killTweensOf } from './tween.js';
import { Sfx } from './sound.js';
import { holdToasts } from './toast.js';
import { darken, lighten, mixColor, fmt, clamp, drawSparkle, starPoints } from './util.js';
import * as P from './pass.js';

const GOLD = 0xf5a91a;
const GOLD_BG = 0xfff1c9;
const INK = 0x5a1f3c;

let openPanel = null;

// ------------------------------ small helpers ------------------------------

function txt(str, size, fill = PALETTE.text, opts = {}) {
  const t = new PIXI.Text(str, { ...textStyle(size, fill, opts.stroke ?? 0xffffff, opts.thick ?? 0), fontWeight: opts.weight || '900', ...(opts.style || {}) });
  t.anchor.set(opts.ax ?? 0.5, opts.ay ?? 0.5);
  if (opts.maxW && t.width > opts.maxW) t.scale.set(opts.maxW / t.width);
  return t;
}

/** Wrap a short name onto at most two lines that fit maxW. */
function twoLines(str, size, fill, maxW) {
  const t = txt(str, size, fill, { style: { wordWrap: true, wordWrapWidth: maxW, align: 'center', lineHeight: size * 1.1 } });
  if (t.height > size * 2.5) t.scale.set((size * 2.4) / t.height);
  if (t.width > maxW) t.scale.set(Math.min(t.scale.x, maxW / t.width));
  return t;
}

function makeDim(alpha = 0.72) {
  const dim = new PIXI.Graphics();
  dim.beginFill(0x1a0a2e, alpha);
  dim.drawRect(0, 0, G.W, G.H);
  dim.endFill();
  dim.eventMode = 'static';
  return dim;
}

function hudOf(scene) { return scene && scene.hud && !scene.hud.destroyed ? scene.hud : null; }
function flyCoins(scene, x, y, n) {
  const hud = hudOf(scene);
  const spot = hud ? hud.coinTarget() : { x: G.W - 100, y: 30 };
  coinFly(x, y, spot.x, spot.y, n, () => { const h = hudOf(scene); if (h) h.bumpCoin(); });
}

function itemColor(it) { return it.p.c1 ?? 0xffc0dd; }

/** Wardrobe-style swatch: the category icon in the item's colours. */
export function itemSwatch(it, r = 28) {
  const c = new PIXI.Container();
  const main = itemColor(it);
  const g = new PIXI.Graphics();
  g.beginFill(lighten(main, 0.55));
  g.drawCircle(0, 0, r);
  g.endFill();
  g.lineStyle({ width: 2.5, color: darken(main, 0.1), alpha: 0.6 });
  g.drawCircle(0, 0, r);
  g.lineStyle(0);
  c.addChild(g);
  const meta = CATS.find((cc) => cc.id === it.cat);
  const pale = ((main >> 16) & 255) + ((main >> 8) & 255) + (main & 255) > 700;
  const ic = makeIcon(meta ? meta.icon : 'dress', r * 1.3, pale ? darken(main, 0.22) : main);
  c.addChild(ic);
  return c;
}

/** Glossy ribbon with a stylist title. */
export function makeNameplate(info, { size = 15, maxW = 260 } = {}) {
  const c = new PIXI.Container();
  const legend = info.legend;
  const col = info.theme.color;
  const t = txt(`✦ ${info.name} ✦`, size, 0xffffff, { stroke: darken(col, 0.45), thick: 3.5 });
  if (t.width > maxW - 40) t.scale.set((maxW - 40) / t.width);
  const w = t.width + 34, h = size * 1.9;
  const g = new PIXI.Graphics();
  // ribbon tails
  g.beginFill(darken(col, 0.3));
  g.drawPolygon([-w / 2 + 6, -h * 0.25, -w / 2 - 14, -h * 0.3, -w / 2 - 6, h * 0.12, -w / 2 - 14, h * 0.55, -w / 2 + 6, h * 0.5]);
  g.drawPolygon([w / 2 - 6, -h * 0.25, w / 2 + 14, -h * 0.3, w / 2 + 6, h * 0.12, w / 2 + 14, h * 0.55, w / 2 - 6, h * 0.5]);
  g.endFill();
  g.beginFill(legend ? GOLD : col);
  g.drawRoundedRect(-w / 2, -h / 2, w, h, h * 0.32);
  g.endFill();
  g.beginFill(0xffffff, 0.28);
  g.drawRoundedRect(-w / 2 + 4, -h / 2 + 3, w - 8, h * 0.38, h * 0.2);
  g.endFill();
  g.lineStyle({ width: 2, color: legend ? 0xfff3c0 : lighten(col, 0.5), alpha: 0.95 });
  g.drawRoundedRect(-w / 2, -h / 2, w, h, h * 0.32);
  g.lineStyle(0);
  c.addChild(g, t);
  c.plateW = w + 28;
  return c;
}

/** A little coin pile. */
function coinPile(size) {
  const c = new PIXI.Container();
  const pos = [[-size * 0.28, size * 0.14], [size * 0.28, size * 0.14], [0, -size * 0.16]];
  for (const [x, y] of pos) { const ic = makeIcon('coin', size * 0.62); ic.position.set(x, y); c.addChild(ic); }
  return c;
}

/** The icon for a reward descriptor. */
function rewardIcon(r, size) {
  switch (r.kind) {
    case 'coins':
    case 'encore':
      return r.kind === 'encore' ? makeIcon('gift', size * 0.85) : coinPile(size);
    case 'item': return byId[r.id] ? itemSwatch(byId[r.id], size * 0.48) : makeIcon('dress', size);
    case 'title': {
      const c = new PIXI.Container();
      const m = makeIcon('medal', size * 0.9);
      c.addChild(m);
      return c;
    }
    case 'capsule': return makeIcon('capsule', size * 0.85, 0xff7ab8);
    case 'dust': {
      const c = new PIXI.Container();
      const a = makeIcon('sparkle', size * 0.7, 0xc39aec); c.addChild(a);
      const b = makeIcon('sparkle', size * 0.36, 0xffd35c); b.position.set(size * 0.32, -size * 0.26); c.addChild(b);
      const d = makeIcon('sparkle', size * 0.28, 0x8ec9f5); d.position.set(-size * 0.3, size * 0.26); c.addChild(d);
      return c;
    }
    default: return makeIcon('star', size);
  }
}

function rewardCaption(r) {
  switch (r.kind) {
    case 'coins': return `+${fmt(r.n)}`;
    case 'encore': return `+${fmt(r.n)}`;
    case 'item': return byId[r.id] ? byId[r.id].name : '';
    case 'title': { const ti = P.titleInfo(r.id); return ti ? `“${ti.name}”` : 'Title'; }
    case 'capsule': return 'Capsule';
    case 'dust': return `+${fmt(r.n)} Dust`;
    default: return '';
  }
}

function rewardKindLabel(r) {
  return { coins: 'COINS', encore: 'GIFT', item: 'OUTFIT', title: 'TITLE', capsule: 'FREE PULL', dust: 'GLITTER' }[r.kind] || '';
}

/** Header band with the season name. */
function drawBand(g, x, y, w, h, th, r = 22) {
  const bands = 10;
  for (let i = 0; i < bands; i++) {
    const t = i / (bands - 1);
    g.beginFill(mixColor(lighten(th.color, 0.12), darken(th.color, 0.25), t));
    g.drawRect(x, y + (h / bands) * i, w, h / bands + 1);
    g.endFill();
  }
  const m = new PIXI.Graphics();
  m.beginFill(0xffffff);
  m.drawRoundedRect(x, y, w, h, r);
  m.endFill();
  return m;
}

function starBadge(n, r, color = GOLD) {
  const c = new PIXI.Container();
  const g = new PIXI.Graphics();
  g.beginFill(darken(color, 0.35), 0.5);
  g.drawPolygon(starPoints(0, 3, 5, r, r * 0.62));
  g.endFill();
  g.beginFill(color);
  g.drawPolygon(starPoints(0, 0, 5, r, r * 0.62));
  g.endFill();
  g.beginFill(0xffffff, 0.3);
  g.drawPolygon(starPoints(0, -r * 0.1, 5, r * 0.75, r * 0.45));
  g.endFill();
  c.addChild(g);
  const t = txt(String(n), r * 0.62, 0xffffff, { stroke: darken(color, 0.45), thick: 4 });
  t.y = r * 0.06;
  c.addChild(t);
  return c;
}

/** Your character in the whole season set (its star gown as the dress). */
function seasonLook(k) {
  const items = P.seasonItems(k);
  const eq = { ...save.eq };
  for (const it of items) if (it.cat !== 'dress' || it === items[0]) eq[it.cat] = it.id;
  return eq;
}

// ------------------------------ item / capsule preview ------------------------------

/**
 * A modal showing your character wearing an item.
 * opts: { head, sub, color, wear (show a Wear-it button), onClose }
 */
export function openItemPreview(scene, it, opts = {}) {
  const W = G.W, H = G.H;
  const ov = new PIXI.Container();
  ov.addChild(makeDim(0.6));
  const pw = Math.min(360, W - 24), ph = Math.min(H - 20, 520);
  const box = new PIXI.Container();
  box.position.set(W / 2, H / 2);
  ov.addChild(box);
  const color = opts.color || 0x7a4fd0;
  box.addChild(makePanel(pw, ph, { border: color }));
  const top = -ph / 2;
  const head = txt(opts.head || it.name, 22, darken(color, 0.2), { maxW: pw - 80 });
  head.position.set(0, top + 32);
  box.addChild(head);
  if (opts.sub) {
    const sub = txt(opts.sub, 13, 0xa07aa0, { weight: '800', maxW: pw - 40 });
    sub.position.set(0, top + 58);
    box.addChild(sub);
  }
  // stage
  const stH = ph - 190;
  const st = new PIXI.Graphics();
  st.beginFill(lighten(color, 0.82));
  st.drawRoundedRect(-pw / 2 + 18, top + 74, pw - 36, stH, 20);
  st.endFill();
  st.beginFill(0xffffff, 0.6);
  st.drawEllipse(0, top + 74 + stH - 22, pw * 0.26, 12);
  st.endFill();
  box.addChild(st);
  const eq = { ...save.eq, [it.cat]: it.id };
  const ch = characterAtHeight(eq, save.skin, stH - 34, playerOpts());
  ch.position.set(0, top + 74 + stH - 20);
  box.addChild(ch);
  const mask = new PIXI.Graphics();
  mask.beginFill(0xffffff);
  mask.drawRoundedRect(-pw / 2 + 18, top + 74, pw - 36, stH, 20);
  mask.endFill();
  box.addChild(mask);
  ch.mask = mask;
  const stars = rarityStars(it.rar, 14);
  stars.position.set(0, top + 74 + stH + 16);
  box.addChild(stars);
  const nm = txt(it.name, 18, PALETTE.text, { maxW: pw - 40 });
  nm.position.set(0, top + 74 + stH + 40);
  box.addChild(nm);
  const tick = () => { if (ch.destroyed) { G.app.ticker.remove(tick); return; } ch.charUpdate(G.app.ticker.deltaMS); };
  G.app.ticker.add(tick);

  const close = () => {
    if (ov.destroyed) return;
    G.app.ticker.remove(tick);
    tween(ov, { alpha: 0 }, 160, { onDone: () => { if (!ov.destroyed) ov.destroy({ children: true }); if (opts.onClose) opts.onClose(); } });
  };
  const by = ph / 2 - 40;
  if (opts.wear && save.owned.includes(it.id)) {
    const wearing = save.eq[it.cat] === it.id;
    const b = makeButton(wearing ? 'Wearing it!' : 'Wear it now', {
      w: Math.min(190, pw * 0.55), h: 50, color: PALETTE.mint, fontSize: 18, enabled: !wearing,
      onTap: () => {
        equip(it.cat, it.id);
        Sfx.equip();
        sparkleBurst(W / 2, H / 2, { n: 18 });
        const nm = scene && scene.constructor && scene.constructor.name;
        if (nm === 'MenuScene') import('./scenes/menu.js').then((m) => G.go(m.MenuScene));
        else if (nm === 'WardrobeScene' && scene.renderChar) { scene.renderChar(); if (scene.buildGridKeepScroll) scene.buildGridKeepScroll(); }
        close();
      },
    });
    b.position.set(-pw * 0.17, by);
    box.addChild(b);
    const ok = makeButton('OK', { w: Math.min(100, pw * 0.27), h: 50, color, fontSize: 18, onTap: close });
    ok.position.set(pw * 0.3, by);
    box.addChild(ok);
  } else {
    const ok = makeButton('OK', { w: 150, h: 50, color, fontSize: 18, onTap: close });
    ok.position.set(0, by);
    box.addChild(ok);
  }
  const x = iconButton('close', 38, 0xb9a8b8, close);
  x.position.set(pw / 2 - 28, top + 28);
  box.addChild(x);

  const fit = Math.min(1, (H - 12) / ph);
  box.scale.set(fit * 0.7);
  tween(box.scale, { x: fit, y: fit }, 320, { ease: Ease.backOut });
  ov.alpha = 0;
  tween(ov, { alpha: 1 }, 180);
  (scene && scene.root && !scene.root.destroyed ? scene.root : G.app.stage).addChild(ov);
  return ov;
}

// ------------------------------ the main panel ------------------------------

/** Open the Glam Pass panel over a scene. opts: { tab: 'rewards'|'quests'|'titles', onClose } */
export function openPassPanel(scene, opts = {}) {
  if (openPanel && !openPanel.destroyed && openPanel.parent) return openPanel;
  P.checkOutfitQuests();
  const W = G.W, H = G.H;
  const portrait = H > W * 0.95;
  const pw = Math.min(W - 10, portrait ? 540 : 1000);
  const ph = Math.min(H - 10, portrait ? 820 : 660);
  const short = ph < 470;
  const ov = new PIXI.Container();
  openPanel = ov;
  ov.addChild(makeDim());
  const box = new PIXI.Container();
  box.position.set(W / 2, H / 2);
  ov.addChild(box);

  const sum0 = P.passSummary();
  let tab = opts.tab || (sum0.rewards || sum0.prevLeft ? 'rewards' : sum0.quests ? 'quests' : 'rewards');
  let scrollX = null; // remembered between re-renders
  let tickers = [];
  let wheelFn = null;
  let timerText = null;
  let busy = false;

  const clearTickers = () => { for (const fn of tickers) G.app.ticker.remove(fn); tickers = []; };
  // (a panel destroyed with its scene, e.g. the home screen rebuilt on resize,
  // drops its tickers and wheel listener on the next frame)
  const addTicker = (fn) => {
    const w = () => { if (ov.destroyed) { clearTickers(); setWheel(null); return; } fn(); };
    tickers.push(w);
    G.app.ticker.add(w);
  };
  const setWheel = (fn) => {
    if (wheelFn) G.app.view.removeEventListener('wheel', wheelFn);
    wheelFn = fn;
    if (fn) G.app.view.addEventListener('wheel', fn, { passive: true });
  };

  const close = () => {
    if (ov.destroyed || ov.closing) return;
    ov.closing = true;
    clearTickers();
    setWheel(null);
    clearInterval(timer);
    tween(ov, { alpha: 0 }, 180, {
      onDone: () => {
        if (!ov.destroyed) ov.destroy({ children: true });
        if (openPanel === ov) openPanel = null;
        if (scene && scene.root && !scene.root.destroyed) {
          if (scene.buildSideButtons) scene.buildSideButtons();
          if (scene.hud && !scene.hud.destroyed) scene.hud.refresh();
          if (scene.constructor && scene.constructor.name === 'MenuScene') addMenuNameplate(scene);
        }
        if (opts.onClose) opts.onClose();
      },
    });
  };

  // live countdown in the header
  let shownSeason = P.seasonInfo().num;
  const timer = setInterval(() => {
    if (ov.destroyed) { clearInterval(timer); return; }
    // the season ended while the panel was open: show the new one
    if (P.seasonInfo().num !== shownSeason && !busy) { shownSeason = P.seasonInfo().num; render(); return; }
    if (timerText && !timerText.destroyed) timerText.text = `Ends in ${P.timeLeftStr(P.seasonInfo().left)}`;
  }, 30000);

  const render = () => {
    clearTickers();
    setWheel(null);
    box.removeChildren().forEach((c) => c.destroy({ children: true }));
    const st = P.passState();
    const se = P.seasonInfo();
    const th = se.theme;
    const sum = P.passSummary();
    const L = -pw / 2, T = -ph / 2;

    box.addChild(makePanel(pw, ph, { border: th.color }));

    // ---------------- header band ----------------
    const hh = short ? 52 : 84;
    const band = new PIXI.Graphics();
    const bandMask = drawBand(band, L + 6, T + 6, pw - 12, hh, th);
    box.addChild(band, bandMask);
    band.mask = bandMask;
    const deco = new PIXI.Graphics();
    for (let i = 0; i < 14; i++) {
      const x = L + 20 + ((i * 97) % (pw - 40)), y = T + 12 + ((i * 53) % Math.max(10, hh - 16));
      deco.beginFill(i % 3 ? 0xffffff : th.accent, i % 3 ? 0.35 : 0.8);
      drawSparkle(deco, x, y, 3 + (i % 4));
      deco.endFill();
    }
    deco.mask = bandMask;
    box.addChild(deco);
    const closeX = iconButton('close', short ? 34 : 40, darken(th.color, 0.25), close);
    closeX.position.set(pw / 2 - (short ? 26 : 32), T + 6 + hh / 2);
    box.addChild(closeX);
    // countdown pill
    // (narrow portrait panels put it on its own line under the season name)
    const narrow = !short && pw < 620;
    const cdW = short ? 124 : narrow ? 136 : 150;
    const cdH = narrow ? 24 : 28;
    const cd = new PIXI.Graphics();
    cd.beginFill(darken(th.color, 0.45), 0.6);
    cd.drawRoundedRect(-cdW / 2, -cdH / 2, cdW, cdH, cdH / 2);
    cd.endFill();
    if (narrow) cd.position.set(L + 22 + cdW / 2, T + 6 + 70);
    else cd.position.set(pw / 2 - (short ? 54 : 66) - cdW / 2, T + 6 + hh / 2);
    box.addChild(cd);
    timerText = txt(`Ends in ${P.timeLeftStr(se.left)}`, 13, 0xffffff, { stroke: darken(th.color, 0.5), thick: 3, maxW: cdW - 12 });
    timerText.position.copyFrom(cd.position);
    box.addChild(timerText);
    const titleRoom = narrow ? pw - 110 : pw - cdW - (short ? 120 : 140);
    if (short) {
      const k = txt(`GLAM PASS · SEASON ${se.num}`, 11, th.accent, { ax: 0, stroke: darken(th.color, 0.5), thick: 3, maxW: titleRoom, style: { letterSpacing: 1.5 } });
      k.position.set(L + 22, T + 6 + 15);
      const n = txt(th.name, 21, 0xffffff, { ax: 0, stroke: darken(th.color, 0.5), thick: 5, maxW: titleRoom });
      n.position.set(L + 22, T + 6 + 35);
      box.addChild(k, n);
    } else {
      const k = txt(`GLAM PASS · SEASON ${se.num}${se.rerun ? ' · ENCORE RUN' : ''}`, 13, th.accent, { ax: 0, stroke: darken(th.color, 0.5), thick: 3, maxW: titleRoom, style: { letterSpacing: 2 } });
      k.position.set(L + 24, T + 6 + 20);
      const n = txt(th.name, 30, 0xffffff, { ax: 0, stroke: darken(th.color, 0.5), thick: 6, maxW: titleRoom });
      n.position.set(L + 24, T + 6 + (narrow ? 44 : 48));
      box.addChild(k, n);
      if (!narrow) {
        const b = txt(`${th.blurb} · free for everyone`, 12, lighten(th.color, 0.75), { ax: 0, weight: '800', maxW: titleRoom });
        b.position.set(L + 24, T + 6 + 72);
        box.addChild(b);
      } else {
        const b = txt('free for everyone', 12, lighten(th.color, 0.75), { ax: 0, weight: '800', maxW: pw - cdW - 70 });
        b.position.set(L + 30 + cdW, T + 6 + 70);
        box.addChild(b);
      }
    }

    // ---------------- progress row ----------------
    let y = T + 6 + hh + (short ? 8 : 12);
    const prH = short ? 40 : 54;
    const pr = P.tierProgress(st.xp);
    const badge = starBadge(pr.tier, short ? 21 : 27, GOLD);
    badge.position.set(L + 20 + (short ? 21 : 27), y + prH / 2);
    box.addChild(badge);
    // tabs sit on this row in the short layout
    const tabsW = short ? Math.min(300, pw * 0.38) : 0;
    const barX = L + 24 + (short ? 42 : 54) + 10;
    const claimAllN = sum.rewards;
    const caW = tab === 'rewards' && claimAllN >= 2 ? (short ? 118 : 150) : 0;
    const barW = Math.max(90, pw - (barX - L) - 22 - tabsW - (caW ? caW + 12 : 0));
    const lab = pr.max
      ? `TIER ${P.TIERS} · MAX!  Encore Gift ${fmt(pr.into)} / ${fmt(pr.need)} XP`
      : `TIER ${pr.tier} → ${pr.tier + 1}   ${fmt(pr.into)} / ${fmt(pr.need)} XP`;
    const lt = txt(lab, short ? 12 : 14, darken(th.color, 0.2), { ax: 0, maxW: barW });
    lt.position.set(barX, y + prH * 0.3);
    box.addChild(lt);
    const bar = new PIXI.Graphics();
    const bh = short ? 10 : 13;
    bar.beginFill(lighten(th.color, 0.8));
    bar.drawRoundedRect(barX, y + prH * 0.62 - bh / 2, barW, bh, bh / 2);
    bar.endFill();
    box.addChild(bar);
    const fill = new PIXI.Graphics();
    fill.beginFill(GOLD);
    fill.drawRoundedRect(0, 0, barW, bh, bh / 2);
    fill.endFill();
    fill.beginFill(0xffffff, 0.4);
    fill.drawRoundedRect(3, 2, barW - 6, bh * 0.35, bh * 0.2);
    fill.endFill();
    fill.position.set(barX, y + prH * 0.62 - bh / 2);
    fill.scale.x = Math.max(0.03, pr.frac);
    box.addChild(fill);
    if (sum.boost > 1) {
      const chip = txt('×1.5 XP catch-up', 11, 0xffffff, { stroke: 0xe0742a, thick: 3 });
      chip.position.set(barX + barW - chip.width / 2 - 2, y + prH * 0.3);
      if (lt.width + chip.width + 10 < barW) box.addChild(chip);
      tween(chip.scale, { x: 1.08, y: 1.08 }, 500, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
    }
    if (caW) {
      const ca = makeButton(`Claim all (${claimAllN})`, { w: caW, h: short ? 36 : 44, color: PALETTE.mint, fontSize: short ? 14 : 16, onTap: () => claimAll() });
      ca.position.set(barX + barW + 12 + caW / 2, y + prH / 2);
      box.addChild(ca);
      tween(ca.scale, { x: 1.05, y: 1.05 }, 600, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
    }

    // ---------------- tabs ----------------
    const tabDefs = [
      { id: 'rewards', label: 'Rewards', n: sum.rewards + (sum.prevLeft ? 1 : 0) },
      { id: 'quests', label: 'Quests', n: sum.quests },
      { id: 'titles', label: 'Titles', n: 0 },
    ];
    let tabY, tabX0, tabW;
    if (short) {
      tabW = tabsW / 3;
      tabX0 = pw / 2 - 16 - tabsW;
      tabY = y + prH / 2;
      y += prH + 8;
    } else {
      y += prH + 6;
      tabW = Math.min(150, (pw - 40) / 3);
      tabX0 = -tabW * 1.5;
      tabY = y + 18;
      y += 44;
    }
    tabDefs.forEach((td, i) => {
      const c = new PIXI.Container();
      const on = td.id === tab;
      const g = new PIXI.Graphics();
      const tw = tabW - 8, tH = short ? 32 : 36;
      g.beginFill(on ? th.color : 0xffffff);
      g.drawRoundedRect(-tw / 2, -tH / 2, tw, tH, tH / 2);
      g.endFill();
      g.lineStyle({ width: 2.5, color: th.color, alpha: on ? 1 : 0.5 });
      g.drawRoundedRect(-tw / 2, -tH / 2, tw, tH, tH / 2);
      g.lineStyle(0);
      c.addChild(g);
      const l = txt(td.label, short ? 14 : 16, on ? 0xffffff : darken(th.color, 0.15), { maxW: tw - 16 });
      c.addChild(l);
      if (td.n > 0) {
        const bd = new PIXI.Graphics();
        bd.beginFill(0xe8263f); bd.drawCircle(0, 0, 10); bd.endFill();
        bd.lineStyle({ width: 2, color: 0xffffff }); bd.drawCircle(0, 0, 10); bd.lineStyle(0);
        bd.position.set(tw / 2 - 6, -tH / 2 + 4);
        c.addChild(bd);
        const bt = txt(String(td.n), 12, 0xffffff);
        bt.position.copyFrom(bd.position);
        c.addChild(bt);
      }
      c.position.set(tabX0 + tabW * i + tabW / 2, tabY);
      c.eventMode = 'static';
      c.cursor = 'pointer';
      c.on('pointertap', () => {
        if (tab === td.id) return;
        Sfx.tap();
        tab = td.id;
        render();
      });
      box.addChild(c);
    });

    // ---------------- content ----------------
    const area = { x: L + 14, y, w: pw - 28, h: T + ph - 12 - y };
    if (tab === 'rewards') buildRewards(area, st, se, sum);
    else if (tab === 'quests') buildQuests(area, st, se);
    else buildTitles(area, st, se);
  };

  // ---------------- rewards tab ----------------
  const buildRewards = (area, st, se, sum) => {
    const th = se.theme;
    const track = P.trackFor(se.k);
    const tier = P.tierFor(st.xp);
    let { x, y, w, h } = area;

    // last season's leftovers banner
    if (st.prev && sum.prevLeft) {
      const bh = 40;
      const g = new PIXI.Graphics();
      g.beginFill(0xfff0b8); g.drawRoundedRect(x, y, w, bh, 14); g.endFill();
      g.lineStyle({ width: 2, color: GOLD }); g.drawRoundedRect(x, y, w, bh, 14); g.lineStyle(0);
      box.addChild(g);
      const left = st.prev.end + P.GRACE_DAYS * P.DAY - Date.now();
      const t1 = txt(`Season ${st.prev.season} ended: ${sum.prevLeft} reward${sum.prevLeft > 1 ? 's' : ''} left · ${P.timeLeftStr(left)} to claim`, 13, darken(GOLD, 0.35), { ax: 0, maxW: w - 150 });
      t1.position.set(x + 12, y + bh / 2);
      box.addChild(t1);
      const b = makeButton('Claim all', { w: 120, h: 32, color: GOLD, fontSize: 15, onTap: () => claimPrev() });
      b.position.set(x + w - 68, y + bh / 2);
      box.addChild(b);
      y += bh + 8; h -= bh + 8;
    }

    // showcase column / strip
    const wideShow = w >= 760 && h >= 300;
    const tallShow = !wideShow && h >= 560;
    let show = null;
    if (wideShow) { show = { x, y, w: 220, h }; x += 232; w -= 232; }
    const labW = 30;
    const hintH = 24;
    const nodeH = short ? 26 : 32;
    const trackH = tallShow ? Math.min(h - 230, 2 * 150 + nodeH + hintH) : h;
    if (tallShow) show = { x, y: y + trackH + 10, w, h: h - trackH - 10 };
    const rowH = clamp(Math.floor((trackH - nodeH - hintH - 6) / 2), 92, 150);
    const cardW = clamp(Math.round(rowH * 0.74), 80, 112);
    const step = cardW + 10;

    // row labels (vertical pills)
    const lab = (label, yy, col, icon) => {
      const g = new PIXI.Graphics();
      g.beginFill(col); g.drawRoundedRect(x, yy + 4, labW - 4, rowH - 8, 12); g.endFill();
      g.beginFill(0xffffff, 0.25); g.drawRoundedRect(x + 3, yy + 7, 8, rowH - 14, 4); g.endFill();
      box.addChild(g);
      const t = txt(label, 12, 0xffffff, { stroke: darken(col, 0.4), thick: 3, style: { letterSpacing: 2 } });
      t.rotation = -Math.PI / 2;
      t.position.set(x + (labW - 4) / 2, yy + rowH / 2 + 10);
      if (t.width > rowH - 40) t.scale.set((rowH - 40) / t.width);
      box.addChild(t);
      const ic = makeIcon(icon, 16, icon === 'lock' ? 0xffffff : undefined);
      ic.position.set(x + (labW - 4) / 2, yy + 20);
      box.addChild(ic);
    };
    const rowY1 = y, rowY2 = y + rowH + nodeH;
    lab('FREE', rowY1, th.color, 'heart');
    lab('GOLDEN', rowY2, st.gold ? GOLD : 0xb7a6c0, st.gold ? 'crown' : 'lock');

    // scroller
    const sx = x + labW + 4, sw = w - labW - 4, sh = rowH * 2 + nodeH;
    const holder = new PIXI.Container();
    holder.position.set(sx, y);
    holder.eventMode = 'static';
    holder.hitArea = new PIXI.Rectangle(0, 0, sw, sh);
    box.addChild(holder);
    const mask = new PIXI.Graphics();
    mask.beginFill(0xffffff); mask.drawRect(0, -4, sw, sh + 8); mask.endFill();
    holder.addChild(mask);
    const content = new PIXI.Container();
    content.mask = mask;
    holder.addChild(content);

    // node line
    const totalW = 10 + P.TIERS * step + cardW * 1.3 + 20;
    const ny = rowH + nodeH / 2;
    const line = new PIXI.Graphics();
    line.beginFill(lighten(th.color, 0.78));
    line.drawRoundedRect(10, ny - 4, P.TIERS * step, 8, 4);
    line.endFill();
    const pr = P.tierProgress(st.xp);
    const fillW = tier >= P.TIERS ? P.TIERS * step : Math.max(0, (tier - 1) * step + cardW / 2 + (tier > 0 ? pr.frac * step : pr.frac * (cardW / 2)));
    line.beginFill(GOLD);
    line.drawRoundedRect(10, ny - 4, Math.max(8, fillW), 8, 4);
    line.endFill();
    content.addChild(line);

    const cards = [];
    for (const row of track) {
      const i = row.t - 1;
      const cx = 10 + i * step + cardW / 2;
      // node
      const reached = row.t <= tier;
      const node = new PIXI.Container();
      const ng = new PIXI.Graphics();
      const nr = short ? 11 : 13;
      ng.beginFill(reached ? GOLD : 0xffffff);
      ng.drawCircle(0, 0, nr);
      ng.endFill();
      ng.lineStyle({ width: 2.5, color: reached ? darken(GOLD, 0.2) : lighten(th.color, 0.5) });
      ng.drawCircle(0, 0, nr);
      ng.lineStyle(0);
      node.addChild(ng);
      const nt = txt(String(row.t), short ? 10 : 12, reached ? 0xffffff : darken(th.color, 0.1), { stroke: reached ? darken(GOLD, 0.4) : 0xffffff, thick: reached ? 2.5 : 0 });
      node.addChild(nt);
      node.position.set(cx, ny);
      if (row.t === tier + 1) {
        const ring = new PIXI.Graphics();
        ring.lineStyle({ width: 3, color: th.color });
        ring.drawCircle(0, 0, nr + 5);
        node.addChildAt(ring, 0);
        tween(ring.scale, { x: 1.2, y: 1.2 }, 700, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
      }
      content.addChild(node);
      // cards
      for (const which of ['free', 'gold']) {
        const r = row[which];
        const claimed = which === 'gold' ? st.gclaimed.includes(row.t) : st.claimed.includes(row.t);
        const goldLocked = which === 'gold' && !st.gold;
        const state = claimed ? 'claimed' : reached && !goldLocked ? 'ready' : 'locked';
        const card = rewardCard(r, which, row.t, cardW, rowH - 8, state, goldLocked, th);
        card.position.set(cx, (which === 'free' ? 0 : rowH + nodeH) + rowH / 2);
        content.addChild(card);
        cards.push(card);
      }
    }
    // encore column
    const enc = P.encoreReady(st);
    {
      const cx = 10 + P.TIERS * step + cardW * 0.65 + 6;
      const card = encoreCard(cardW * 1.3, sh - 8, enc, st, th);
      card.position.set(cx, sh / 2);
      content.addChild(card);
    }

    // drag / wheel scrolling
    const maxS = Math.max(0, totalW - sw);
    const focusT = (() => {
      const un = P.unclaimedOf(st).filter((u) => u.row !== 'encore');
      if (un.length) return un[0].t;
      return Math.min(P.TIERS, tier + 1);
    })();
    if (scrollX == null) scrollX = clamp(10 + (focusT - 1) * step + cardW / 2 - sw / 2, 0, maxS);
    scrollX = clamp(scrollX, 0, maxS);
    content.x = -scrollX;
    let dragging = false, sx0 = 0, s0 = 0, vel = 0, lastX = 0;
    holder.dragged = false;
    holder.on('pointerdown', (e) => {
      dragging = true; holder.dragged = false;
      sx0 = e.global.x / G.S; lastX = sx0; s0 = scrollX; vel = 0;
      killTweensOf(content);
    });
    holder.on('globalpointermove', (e) => {
      if (!dragging) return;
      const px = e.global.x / G.S;
      const dx = px - sx0;
      vel = px - lastX; lastX = px;
      if (Math.abs(dx) > 8) holder.dragged = true;
      if (holder.dragged) {
        scrollX = clamp(s0 - dx, -50, maxS + 50);
        content.x = -scrollX;
        paintArrows();
      }
    });
    const end = () => {
      if (!dragging) return;
      dragging = false;
      const target = clamp(Math.abs(vel) > 2 ? scrollX - vel * 14 : scrollX, 0, maxS);
      scrollX = target;
      tween(content, { x: -target }, Math.abs(vel) > 2 ? 480 : 260, { ease: Ease.cubicOut });
      paintArrows();
      setTimeout(() => { holder.dragged = false; }, 0);
    };
    holder.on('pointerup', end);
    holder.on('pointerupoutside', end);
    const scrollBy = (dx) => {
      scrollX = clamp(scrollX + dx, 0, maxS);
      killTweensOf(content);
      tween(content, { x: -scrollX }, 300, { ease: Ease.cubicOut });
      paintArrows();
    };
    setWheel((ev) => {
      if (ov.destroyed || tab !== 'rewards') return;
      const d = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY;
      scrollX = clamp(scrollX + d * 0.9, 0, maxS);
      killTweensOf(content);
      content.x = -scrollX;
      paintArrows();
    });
    // arrows
    const arrows = [];
    for (const dir of [-1, 1]) {
      const a = iconButton('back', short ? 32 : 38, th.color, () => scrollBy(dir * sw * 0.8));
      if (dir > 0) a.rotation = Math.PI;
      a.position.set(dir < 0 ? sx + 18 : sx + sw - 18, y + rowH + nodeH / 2);
      box.addChild(a);
      arrows.push(a);
    }
    const paintArrows = () => {
      arrows[0].visible = scrollX > 6;
      arrows[1].visible = scrollX < maxS - 6;
    };
    paintArrows();

    // hint under the track
    const hy = y + sh + hintH / 2 + 2;
    let hint;
    if (st.gold) hint = `Golden Row unlocked! Every golden reward up to Tier ${tier} is yours to claim.`;
    else hint = `Finish ${P.GOLD_NEED} weekly quests to unlock the Golden Row — ${st.wq}/${P.GOLD_NEED} done (free, no purchase)`;
    const ht = txt(hint, short ? 11 : 13, st.gold ? darken(GOLD, 0.35) : darken(th.color, 0.1), { weight: '800', maxW: area.w - 20 });
    ht.position.set(area.x + area.w / 2 + (wideShow ? 116 : 0), hy);
    if (wideShow && ht.width > w) ht.scale.set(Math.min(ht.scale.x, w / ht.width * ht.scale.x));
    box.addChild(ht);
    if (!st.gold) {
      ht.eventMode = 'static';
      ht.cursor = 'pointer';
      ht.on('pointertap', () => { tab = 'quests'; render(); });
    }

    if (show) buildShowcase(show, st, se, track, tier);
  };

  const rewardCard = (r, row, t, w, h, state, goldLocked, th) => {
    const c = new PIXI.Container();
    const gold = row === 'gold';
    const g = new PIXI.Graphics();
    const base = gold ? GOLD_BG : 0xffffff;
    g.beginFill(darken(gold ? GOLD : th.color, 0.4), 0.22);
    g.drawRoundedRect(-w / 2 + 2, -h / 2 + 4, w, h, 16);
    g.endFill();
    g.beginFill(state === 'locked' ? mixColor(base, 0xe9e0ee, 0.45) : base);
    g.drawRoundedRect(-w / 2, -h / 2, w, h, 16);
    g.endFill();
    if (gold) {
      g.beginFill(0xffffff, 0.45);
      g.drawPolygon([-w / 2 + 10, -h / 2, -w / 2 + 26, -h / 2, -w / 2 + 2, h / 2 - 20, -w / 2, h / 2 - 40]);
      g.endFill();
    }
    g.lineStyle({ width: state === 'ready' ? 3.5 : 2.5, color: state === 'ready' ? (gold ? GOLD : PALETTE.mint) : gold ? 0xf0c860 : lighten(th.color, 0.55) });
    g.drawRoundedRect(-w / 2, -h / 2, w, h, 16);
    g.lineStyle(0);
    c.addChild(g);
    if (state === 'ready') {
      const glow = new PIXI.Graphics();
      glow.beginFill(gold ? 0xffd35c : 0x9be8c8, 0.5);
      glow.drawRoundedRect(-w / 2 - 5, -h / 2 - 5, w + 10, h + 10, 20);
      glow.endFill();
      c.addChildAt(glow, 0);
      tween(glow, { alpha: 0.2 }, 650, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
    }
    const inner = new PIXI.Container();
    c.addChild(inner);
    const kind = txt(rewardKindLabel(r), 9.5, gold ? darken(GOLD, 0.3) : darken(th.color, 0.05), { weight: '900', style: { letterSpacing: 1 }, maxW: w - 10 });
    kind.position.set(0, -h / 2 + 11);
    inner.addChild(kind);
    // vertical slots: kind label | icon (+stars) | caption | claim pill / check
    const isItem = r.kind === 'item' && byId[r.id];
    const big = r.kind === 'coins' || r.kind === 'dust';
    const cap = twoLines(rewardCaption(r), big ? 14 : 11, r.kind === 'coins' ? 0xc78a00 : PALETTE.text, w - 10);
    const footH = state === 'locked' ? 6 : 30;
    const capBottom = h / 2 - footH;
    const top = -h / 2 + 20;
    let room = capBottom - cap.height - 2 - top - (isItem ? 11 : 0);
    // short cards (sideways phones) with a CLAIM pill: no rarity stars and a
    // smaller icon, so it doesn't land on the label and the name
    const squeezed = room < 26 && !big;
    if (squeezed) room = capBottom - cap.height - 2 - top;
    cap.position.set(0, capBottom - cap.height / 2);
    const isz = Math.max(squeezed ? 18 : 24, Math.min(w * 0.56, room));
    const ic = rewardIcon(r, isz);
    ic.position.set(0, top + room / 2 + (isItem && !squeezed ? 0 : 2));
    inner.addChild(ic);
    if (isItem && !squeezed) {
      const stars = rarityStars(byId[r.id].rar, 8);
      stars.position.set(0, ic.y + isz * 0.5 + 6);
      inner.addChild(stars);
    }
    inner.addChild(cap);
    if (state === 'locked') {
      inner.alpha = goldLocked && t > P.tierFor(P.passState().xp) ? 0.55 : 0.72;
      const lk = makeIcon('lock', 16, goldLocked ? 0xc9a24a : 0xb9a8c8);
      lk.position.set(w / 2 - 13, -h / 2 + 13);
      c.addChild(lk);
    } else if (state === 'claimed') {
      inner.alpha = 0.5;
      const ok = makeIcon('check', 26);
      ok.position.set(0, h / 2 - 16);
      c.addChild(ok);
    } else {
      const pill = new PIXI.Container();
      const pg = new PIXI.Graphics();
      const pwid = w - 16, phh = 24;
      pg.beginFill(gold ? GOLD : PALETTE.mint);
      pg.drawRoundedRect(-pwid / 2, -phh / 2, pwid, phh, phh / 2);
      pg.endFill();
      pg.beginFill(0xffffff, 0.35);
      pg.drawRoundedRect(-pwid / 2 + 4, -phh / 2 + 2, pwid - 8, phh * 0.4, 6);
      pg.endFill();
      pill.addChild(pg);
      pill.addChild(txt('CLAIM', 13, 0xffffff, { stroke: darken(gold ? GOLD : PALETTE.mint, 0.4), thick: 3 }));
      pill.position.set(0, h / 2 - 15);
      c.addChild(pill);
      tween(pill.scale, { x: 1.08, y: 1.08 }, 520, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
    }
    c.eventMode = 'static';
    c.cursor = 'pointer';
    c.on('pointertap', () => {
      const holder = c.parent && c.parent.parent;
      if (holder && holder.dragged) return;
      onCardTap(c, r, row, t, state, goldLocked);
    });
    return c;
  };

  const encoreCard = (w, h, n, st, th) => {
    const c = new PIXI.Container();
    const g = new PIXI.Graphics();
    g.beginFill(darken(th.color, 0.4), 0.22);
    g.drawRoundedRect(-w / 2 + 2, -h / 2 + 4, w, h, 18);
    g.endFill();
    g.beginFill(lighten(th.color, 0.86));
    g.drawRoundedRect(-w / 2, -h / 2, w, h, 18);
    g.endFill();
    g.lineStyle({ width: 3, color: n > 0 ? GOLD : th.color, alpha: 0.8 });
    g.drawRoundedRect(-w / 2, -h / 2, w, h, 18);
    g.lineStyle(0);
    c.addChild(g);
    const t1 = twoLines('ENCORE GIFTS', 13, darken(th.color, 0.2), w - 14);
    t1.position.set(0, -h / 2 + 22);
    c.addChild(t1);
    const ic = makeIcon('gift', Math.min(54, w * 0.5));
    ic.position.set(0, -h * 0.12);
    c.addChild(ic);
    const t2 = twoLines(`After Tier ${P.TIERS}: +${P.ENCORE_COINS} coins every ${P.ENCORE_XP} XP`, 11, PALETTE.text, w - 14);
    t2.position.set(0, h * 0.14);
    c.addChild(t2);
    if (n > 0) {
      const b = makeButton(`Claim ${n > 1 ? '×' + n : ''}`.trim(), {
        w: w - 16, h: 36, color: GOLD, fontSize: 15,
        onTap: () => {
          if (busy) return;
          const gp = G.pt(c.getGlobalPosition());
          let coins = 0;
          for (let i = 0; i < n; i++) { const res = P.claimTier(0, 'encore'); if (res) coins += res.coins; }
          Sfx.fanfare();
          sparkleBurst(gp.x, gp.y, { n: 20 });
          flyCoins(scene, gp.x, gp.y, 10);
          floatText(gp.x, gp.y - 40, `+${fmt(coins)} coins`, { size: 26, fill: 0xffe08a });
          render();
        },
      });
      b.position.set(0, h / 2 - 28);
      c.addChild(b);
    } else {
      const t3 = txt(P.tierFor(st.xp) >= P.TIERS ? `Next in ${fmt(P.ENCORE_XP - P.tierProgress(st.xp).into)} XP` : 'Reach Tier 30 first', 11, 0xa08aa8, { weight: '800', maxW: w - 12 });
      t3.position.set(0, h / 2 - 22);
      c.addChild(t3);
    }
    return c;
  };

  const onCardTap = (card, r, row, t, state, goldLocked) => {
    if (busy) return;
    if (state === 'ready') return claimOne(card, t, row);
    const gp = G.pt(card.getGlobalPosition());
    if (r.kind === 'item' && byId[r.id]) {
      Sfx.tap();
      const it = byId[r.id];
      const own = save.owned.includes(it.id);
      openItemPreview(scene, it, {
        head: it.name,
        sub: state === 'claimed' || own ? 'Yours! Glam Pass reward' : `Glam Pass reward · ${row === 'gold' ? 'Golden' : 'Free'} row, Tier ${t}`,
        color: row === 'gold' ? GOLD : P.seasonInfo().theme.color,
        wear: own,
      });
      return;
    }
    if (r.kind === 'title') {
      Sfx.tap();
      tab = 'titles';
      render();
      return;
    }
    if (state === 'locked') {
      Sfx.miss();
      shake(card, 4, 200);
      floatText(gp.x, gp.y - 20, goldLocked && t <= P.tierFor(P.passState().xp) ? 'Unlock the Golden Row!' : `Reach Tier ${t}`, { size: 18, fill: 0xffffff, stroke: 0x7a4fd0 });
    }
  };

  /** Claim one reward with a little show. */
  const claimOne = (card, t, row) => {
    const gp = G.pt(card.getGlobalPosition());
    const res = P.claimTier(t, row);
    if (!res) return;
    busy = true;
    killTweensOf(card.scale);
    tween(card.scale, { x: 1.18, y: 1.18 }, 140, { ease: Ease.quadOut, onDone: () => tween(card.scale, { x: 1, y: 1 }, 260, { ease: Ease.backOut }) });
    sparkleBurst(gp.x, gp.y, { n: 22, power: 1.2, colors: row === 'gold' ? [0xffd35c, 0xffffff, 0xffe9a8] : undefined });
    celebrate(res, gp, () => { busy = false; render(); });
  };

  /** Feedback for one claimed result, then cb(). */
  const celebrate = (res, gp, cb) => {
    if (res.item) {
      Sfx.fanfare();
      confetti(G.W, 70);
      setTimeout(() => {
        if (ov.destroyed) return cb();
        openItemPreview(scene, res.item, { head: 'NEW! Glam Pass exclusive', sub: res.item.name, color: 0x7a4fd0, wear: true, onClose: () => {} });
        cb();
      }, 380);
      return;
    }
    if (res.capsule) {
      Sfx.fanfare();
      const cap = res.capsule;
      setTimeout(() => {
        if (ov.destroyed) return cb();
        openItemPreview(scene, cap.item, {
          head: `Capsule: ${cap.rarityName}!`,
          sub: cap.dup ? `Already yours · +${cap.dust} Glitter Dust` : 'A new capsule piece for your wardrobe',
          color: cap.color, wear: !cap.dup,
        });
        cb();
      }, 300);
      return;
    }
    if (res.title) {
      Sfx.perfect();
      floatText(gp.x, gp.y - 30, `Title: ${res.title.name}!`, { size: 22, fill: 0xffe08a, dur: 1600 });
      setTimeout(cb, 500);
      return;
    }
    if (res.dust) {
      Sfx.sparkle();
      floatText(gp.x, gp.y - 30, `+${fmt(res.dust)} Glitter Dust`, { size: 22, fill: 0xe6d4fa, stroke: 0x7a4fd0 });
      setTimeout(cb, 400);
      return;
    }
    if (res.coins) {
      Sfx.buy();
      flyCoins(scene, gp.x, gp.y, Math.min(12, 4 + Math.round(res.coins / 60)));
      floatText(gp.x, gp.y - 30, res.converted ? `Already yours: +${fmt(res.coins)} coins` : `+${fmt(res.coins)} coins`, { size: 22, fill: 0xffe08a });
      setTimeout(cb, 400);
      return;
    }
    cb();
  };

  const summarize = (list, head, cb) => {
    let coins = 0, dust = 0;
    const items = [], titles = [], caps = [];
    for (const r of list) {
      coins += r.coins || 0; dust += r.dust || 0;
      if (r.item) items.push(r.item);
      if (r.title) titles.push(r.title);
      if (r.capsule) { caps.push(r.capsule); if (r.capsule.dup) dust += r.capsule.dust || 0; }
    }
    Sfx.fanfare();
    confetti(G.W, 90);
    if (coins) flyCoins(scene, G.W / 2, G.H / 2, 12);
    openSummary(scene, head, { coins, dust, items, titles, caps }, cb);
  };

  const claimAll = () => {
    if (busy) return;
    const list = P.claimAllCurrent();
    if (!list.length) return;
    busy = true;
    // re-focus the track on what's next once the summary closes
    summarize(list, `${list.length} rewards claimed!`, () => { busy = false; scrollX = null; render(); });
  };

  const claimPrev = () => {
    if (busy) return;
    const list = P.claimPrevAll();
    if (!list.length) { render(); return; }
    busy = true;
    summarize(list, 'Last season\'s rewards!', () => { busy = false; render(); });
  };

  // ---------------- showcase ----------------
  const buildShowcase = (a, st, se, track, tier) => {
    const th = se.theme;
    // the next outfit reward still ahead of you (free row first), else the season's star piece
    const cands = [];
    for (const row of track) {
      for (const which of ['free', 'gold']) {
        const r = row[which];
        if (r.kind !== 'item' || save.owned.includes(r.id)) continue;
        const claimed = which === 'gold' ? st.gclaimed.includes(row.t) : st.claimed.includes(row.t);
        if (!claimed) cands.push({ t: row.t, which, id: r.id });
      }
    }
    // free-row pieces come first while the Golden Row is still locked
    const pool = !st.gold && cands.some((c) => c.which === 'free') ? cands.filter((c) => c.which === 'free') : cands;
    let pick = pool.length ? pool[0] : null;
    if (!pick) pick = { t: P.TIERS, which: 'gold', id: track[P.TIERS - 1].gold.id };
    const it = byId[pick.id];
    const g = new PIXI.Graphics();
    g.beginFill(th.deep);
    g.drawRoundedRect(a.x, a.y, a.w, a.h, 20);
    g.endFill();
    g.beginFill(th.color, 0.45);
    g.drawEllipse(a.x + a.w / 2, a.y + a.h * 0.25, a.w * 0.6, a.h * 0.4);
    g.endFill();
    g.beginFill(0xfff6d8, 0.12);
    g.drawPolygon([a.x + a.w / 2 - 20, a.y, a.x + a.w / 2 + 20, a.y, a.x + a.w / 2 + a.w * 0.36, a.y + a.h - 30, a.x + a.w / 2 - a.w * 0.36, a.y + a.h - 30]);
    g.endFill();
    for (let i = 0; i < 16; i++) {
      g.beginFill(i % 3 ? 0xffffff : th.accent, 0.6);
      drawSparkle(g, a.x + 12 + ((i * 71) % (a.w - 24)), a.y + 12 + ((i * 37) % (a.h * 0.6)), 2 + (i % 3));
      g.endFill();
    }
    const stage = new PIXI.Container();
    box.addChild(stage);
    stage.addChild(g);
    const mask = new PIXI.Graphics();
    mask.beginFill(0xffffff); mask.drawRoundedRect(a.x, a.y, a.w, a.h, 20); mask.endFill();
    box.addChild(mask);
    stage.mask = mask;
    const wide = a.w > a.h * 1.1;
    const pieces = P.seasonItems(se.k);
    const have = pieces.filter((x) => save.owned.includes(x.id)).length;
    const head = txt(`FULL SEASON LOOK · ${have}/${pieces.length}`, 13, th.accent, { stroke: darken(th.deep, 0.3), thick: 3, style: { letterSpacing: 1.5 }, maxW: (wide ? a.w * 0.48 : a.w) - 20 });
    const nm = txt(have >= pieces.length ? 'Complete! Iconic.' : `Next: ${it.name}`, wide ? 19 : 17, 0xffffff, { stroke: darken(th.deep, 0.3), thick: 4, maxW: (wide ? a.w * 0.48 : a.w) - 20 });
    const where = txt(have >= pieces.length ? 'Every piece is yours' : `${pick.which === 'gold' ? 'Golden' : 'Free'} row · Tier ${pick.t}`, 12, lighten(th.color, 0.7), { weight: '800', maxW: (wide ? a.w * 0.48 : a.w) - 20 });
    const charH = wide ? a.h - 24 : a.h - 96;
    const eq = seasonLook(se.k);
    const ch = characterAtHeight(eq, save.skin, charH, playerOpts());
    const ped = new PIXI.Graphics();
    ped.beginFill(0xffffff, 0.22);
    if (wide) {
      ch.position.set(a.x + a.w * 0.28, a.y + a.h - 14);
      ped.drawEllipse(ch.x, ch.y, charH * 0.22, 9);
      head.anchor.set(0, 0.5); nm.anchor.set(0, 0.5); where.anchor.set(0, 0.5);
      head.position.set(a.x + a.w * 0.52, a.y + a.h * 0.36);
      nm.position.set(a.x + a.w * 0.52, a.y + a.h * 0.36 + 26);
      where.position.set(a.x + a.w * 0.52, a.y + a.h * 0.36 + 50);
    } else {
      ch.position.set(a.x + a.w / 2, a.y + a.h - 70);
      ped.drawEllipse(ch.x, ch.y, charH * 0.22, 9);
      head.position.set(a.x + a.w / 2, a.y + a.h - 52);
      nm.position.set(a.x + a.w / 2, a.y + a.h - 32);
      where.position.set(a.x + a.w / 2, a.y + a.h - 13);
    }
    ped.endFill();
    stage.addChild(ped, ch);
    box.addChild(head, nm, where);
    if (wide) {
      const b = makeButton('Preview', {
        w: 130, h: 40, color: th.color, fontSize: 16,
        onTap: () => openItemPreview(scene, it, { head: it.name, sub: `Glam Pass reward · ${pick.which === 'gold' ? 'Golden' : 'Free'} row, Tier ${pick.t}`, color: th.color, wear: save.owned.includes(it.id) }),
      });
      b.position.set(a.x + a.w * 0.52 + 65, a.y + a.h * 0.36 + 86);
      box.addChild(b);
    } else {
      ch.eventMode = 'static';
      ch.cursor = 'pointer';
      ch.on('pointertap', () => openItemPreview(scene, it, { head: it.name, sub: `Glam Pass reward · ${pick.which === 'gold' ? 'Golden' : 'Free'} row, Tier ${pick.t}`, color: th.color }));
    }
    addTicker(() => { if (!ch.destroyed) ch.charUpdate(G.app.ticker.deltaMS); });
  };

  // ---------------- quests tab ----------------
  const buildQuests = (area, st, se) => {
    const th = se.theme;
    const { x, w } = area;
    let { y, h } = area;
    // golden row progress
    const gh = short ? 34 : 44;
    const g = new PIXI.Graphics();
    g.beginFill(st.gold ? GOLD_BG : 0xf7f0fb);
    g.drawRoundedRect(x, y, w, gh, 14);
    g.endFill();
    g.lineStyle({ width: 2, color: st.gold ? GOLD : 0xe0cfe8 });
    g.drawRoundedRect(x, y, w, gh, 14);
    g.lineStyle(0);
    box.addChild(g);
    const ic = makeIcon(st.gold ? 'crown' : 'lock', short ? 18 : 22, st.gold ? undefined : 0xc9a24a);
    ic.position.set(x + 20, y + gh / 2);
    box.addChild(ic);
    const pipsW = P.GOLD_NEED * 22;
    const gt = txt(st.gold ? 'Golden Row unlocked for this season!' : `Golden Row: finish ${P.GOLD_NEED} weekly quests this season`, short ? 12 : 14, darken(GOLD, 0.35), { ax: 0, maxW: w - pipsW - 60 });
    gt.position.set(x + 38, y + gh / 2);
    box.addChild(gt);
    for (let i = 0; i < P.GOLD_NEED; i++) {
      const p = new PIXI.Graphics();
      const on = i < st.wq;
      p.beginFill(on ? GOLD : 0xffffff);
      p.drawPolygon(starPoints(0, 0, 5, 9, 4.5));
      p.endFill();
      p.lineStyle({ width: 1.5, color: on ? darken(GOLD, 0.25) : 0xd8c8e0 });
      p.drawPolygon(starPoints(0, 0, 5, 9, 4.5));
      p.lineStyle(0);
      p.position.set(x + w - pipsW + i * 22 + 2, y + gh / 2);
      box.addChild(p);
    }
    y += gh + 8; h -= gh + 8;

    const week = P.quests('week'), day = P.quests('day');
    const side = w >= 640;
    const colW = side ? (w - 12) / 2 : w;
    const headH = short ? 22 : 28;
    const nRows = side ? 5 : 8;
    const rowsRoom = side ? h - headH : h - headH * 2 - 6;
    // short phones: tighter gaps and slimmer rows so all 8 quests stay inside the panel
    const gap = Math.floor(rowsRoom / nRows) < 48 ? 4 : 6;
    const rowH = clamp(Math.floor(rowsRoom / nRows) - gap, side ? 26 : 34, 66);
    const sec = (label, sub, list, sx, sy) => {
      const lt = txt(label, short ? 13 : 15, darken(th.color, 0.15), { ax: 0, style: { letterSpacing: 1.5 } });
      lt.position.set(sx + 4, sy + headH / 2);
      box.addChild(lt);
      const stt = txt(sub, 11, 0xa08aa8, { ax: 1, weight: '800' });
      stt.position.set(sx + colW - 4, sy + headH / 2);
      box.addChild(stt);
      let yy = sy + headH;
      for (const q of list) { box.addChild(questRow(q, sx, yy, colW, rowH, th)); yy += rowH + gap; }
      return yy;
    };
    const wl = `ends in ${P.timeLeftStr(P.weekLeft())}`;
    const dl = `new ones in ${P.timeLeftStr(P.dayLeft())}`;
    if (side) {
      sec('THIS WEEK', wl, week, x, y);
      sec('TODAY', dl, day, x + colW + 12, y);
      if (h - headH - 3 * (rowH + 6) > 70) {
        const tip = twoLines('Weekly quests give big XP and count toward the Golden Row. Finished quests you forget to claim are paid when they reset.', 12, 0xa08aa8, colW - 30);
        tip.position.set(x + colW + 12 + colW / 2, y + headH + 3 * (rowH + 6) + 40);
        box.addChild(tip);
      }
    } else {
      const yy = sec('THIS WEEK', wl, week, x, y);
      sec('TODAY', dl, day, x, yy + gap);
    }
  };

  const questRow = (q, x, y, w, h, th) => {
    const c = new PIXI.Container();
    const g = new PIXI.Graphics();
    const week = q.scope === 'week';
    g.beginFill(q.claimed ? 0xe9f8ef : week ? 0xfbf5ff : 0xfff6fa);
    g.drawRoundedRect(x, y, w, h, 14);
    g.endFill();
    g.lineStyle({ width: 2, color: q.claimed ? 0x46c791 : q.done ? PALETTE.mint : week ? lighten(th.color, 0.6) : 0xf0c4de });
    g.drawRoundedRect(x, y, w, h, 14);
    g.lineStyle(0);
    c.addChild(g);
    const btnW = short ? 84 : 96;
    const room = w - btnW - 30;
    const small = h < 50, tiny = h < 32;
    const name = txt(q.text, tiny ? 12 : small ? 13 : 15, PALETTE.text, { ax: 0, weight: '800', maxW: room });
    name.position.set(x + 12, y + h * (tiny ? 0.29 : small ? 0.3 : 0.32));
    c.addChild(name);
    const bw = room;
    const by = y + h * (tiny ? 0.7 : 0.66);
    const bg = new PIXI.Graphics();
    bg.beginFill(0xe8d3e2);
    bg.drawRoundedRect(x + 12, by - 4, bw * 0.62, 8, 4);
    bg.endFill();
    bg.beginFill(q.done ? 0x46c791 : week ? th.color : PALETTE.pink);
    bg.drawRoundedRect(x + 12, by - 4, Math.max(8, bw * 0.62 * (q.have / q.need)), 8, 4);
    bg.endFill();
    c.addChild(bg);
    const isOutfit = q.k === 'wear' || q.k === 'wearAll';
    const pt = txt(isOutfit ? (q.done ? 'done!' : q.hint || 'change in Wardrobe') : `${fmt(q.have)} / ${fmt(q.need)}`, 10.5, 0xa08aa8, { ax: 0, weight: '800', maxW: bw * 0.38 - 6 });
    pt.position.set(x + 12 + bw * 0.62 + 6, by);
    c.addChild(pt);
    const bx = x + w - btnW / 2 - 8, cy = y + h / 2;
    if (q.claimed) {
      const ok = makeIcon('check', 26);
      ok.position.set(bx, cy);
      c.addChild(ok);
    } else if (q.done) {
      const bh = Math.max(22, Math.min(40, h - 10));
      const b = makeButton(`+${q.xp}`, {
        w: btnW, h: bh, color: PALETTE.mint, fontSize: bh < 30 ? 14 : 16, icon: 'star',
        onTap: () => {
          if (busy) return;
          const gp = G.pt(b.getGlobalPosition());
          const res = P.claimQuest(q.id);
          if (!res) return;
          Sfx.buy();
          sparkleBurst(gp.x, gp.y, { n: 16, colors: [0xffd35c, 0xffffff, 0xc39aec] });
          floatText(gp.x, gp.y - 26, `+${res.xp} Glam XP`, { size: 22, fill: 0xe6d4fa, stroke: 0x7a4fd0 });
          if (res.gold) {
            Sfx.fanfare();
            confetti(G.W, 110);
            floatText(G.W / 2, G.H / 2 - 40, 'GOLDEN ROW UNLOCKED!', { size: 30, fill: 0xffe08a, dur: 2200 });
          }
          render();
        },
      });
      b.position.set(bx, cy);
      // slim rows (sideways phones): the whole row height still counts as the button
      b.hitArea = new PIXI.Rectangle(-btnW / 2 - 4, -Math.max(h, 40) / 2, btnW + 8, Math.max(h, 40));
      c.addChild(b);
      tween(b.scale, { x: 1.06, y: 1.06 }, 520, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
    } else {
      const rc = new PIXI.Container();
      const si = makeIcon('star', 18);
      rc.addChild(si);
      const rt = txt(`+${q.xp} XP`, 13, 0x8a5fc0, { ax: 0 });
      rt.x = 12;
      rc.addChild(rt);
      rc.position.set(bx - rc.width / 2 + 9, cy);
      c.addChild(rc);
    }
    return c;
  };

  // ---------------- titles tab ----------------
  const buildTitles = (area, st, se) => {
    const th = se.theme;
    const { x, y, w, h } = area;
    const cur = P.equippedTitle();
    // preview of how it shows on the home screen
    const ph2 = short ? 56 : 78;
    const g = new PIXI.Graphics();
    g.beginFill(lighten(th.color, 0.88));
    g.drawRoundedRect(x, y, w, ph2, 16);
    g.endFill();
    box.addChild(g);
    const l1 = txt('Your stylist title shows under your character on the home screen', 12, darken(th.color, 0.1), { weight: '800', maxW: w - 20 });
    l1.position.set(x + w / 2, y + (short ? 13 : 16));
    box.addChild(l1);
    if (cur) {
      const np = makeNameplate(cur, { size: short ? 14 : 17, maxW: w - 40 });
      np.position.set(x + w / 2, y + ph2 * (short ? 0.64 : 0.62));
      box.addChild(np);
    } else {
      const none = txt('No title yet: reach Tier 2 for your first one!', 14, 0xa08aa8, { maxW: w - 20 });
      none.position.set(x + w / 2, y + ph2 * 0.62);
      box.addChild(none);
    }
    const all = P.allTitles();
    const list = all.filter((tt) => tt.owned || tt.k === se.k);
    const cols = w >= 700 ? 4 : w >= 440 ? 3 : 2;
    const cw = (w - (cols - 1) * 8) / cols;
    const gy = y + ph2 + 10;
    // titles of coming seasons fill the rest of the grid when there's room
    const fitRows = Math.floor((h - ph2 - 10 - 24 + 8) / (52 + 8));
    const later = all.filter((tt) => !tt.owned && tt.k !== se.k)
      .map((tt) => ({ ...tt, next: se.num + (((tt.k - se.k) % P.THEMES.length + P.THEMES.length) % P.THEMES.length) }))
      .sort((a, b) => a.next - b.next);
    for (const tt of later) { if (Math.ceil((list.length + 2) / cols) > fitRows) break; list.push(tt); }
    const rows = Math.ceil((list.length + 1) / cols);
    const chh = clamp(Math.floor((h - ph2 - 10 - 24) / rows) - 8, 40, 64);
    const cells = [{ none: true }, ...list];
    cells.forEach((tt, i) => {
      const cx = x + (i % cols) * (cw + 8), cy = gy + Math.floor(i / cols) * (chh + 8);
      const c = new PIXI.Container();
      const on = tt.none ? !cur : cur && cur.id === tt.id;
      const owned = tt.none || tt.owned;
      const tg = new PIXI.Graphics();
      tg.beginFill(on ? 0xfff0b8 : owned ? 0xffffff : 0xf3edf6);
      tg.drawRoundedRect(cx, cy, cw, chh, 14);
      tg.endFill();
      tg.lineStyle({ width: on ? 3 : 2, color: on ? GOLD : owned ? lighten(P.THEMES[tt.k ?? se.k].color, 0.4) : 0xddd0e4 });
      tg.drawRoundedRect(cx, cy, cw, chh, 14);
      tg.lineStyle(0);
      c.addChild(tg);
      const nameStr = tt.none ? 'No title' : tt.name;
      const nt = txt(nameStr, chh < 50 ? 13 : 15, owned ? (tt.legend ? darken(GOLD, 0.3) : darken(P.THEMES[tt.k ?? se.k].color, 0.1)) : 0xa898b0, { maxW: cw - 16 });
      nt.position.set(cx + cw / 2, cy + chh * (owned && !on ? 0.5 : 0.38));
      c.addChild(nt);
      if (on) {
        const s = txt('★ Equipped', 10.5, 0xc78a00, { weight: '900' });
        s.position.set(cx + cw / 2, cy + chh * 0.72);
        c.addChild(s);
      } else if (!owned) {
        const s = txt(tt.next ? `Season ${tt.next}: ${P.THEMES[tt.k].name}` : `${tt.row === 'gold' ? 'Golden' : 'Free'} Tier ${tt.tier}`, 10.5, 0xa898b0, { weight: '800', maxW: cw - 30 });
        s.position.set(cx + cw / 2, cy + chh * 0.72);
        c.addChild(s);
        const lk = makeIcon('lock', 13, 0xc0b0c8);
        lk.position.set(cx + 14, cy + 14);
        c.addChild(lk);
      }
      c.eventMode = 'static';
      c.cursor = 'pointer';
      c.on('pointertap', () => {
        if (!owned) {
          Sfx.miss();
          floatText(W / 2, H / 2 - 20, tt.next ? `Arrives in Season ${tt.next}` : `Reach ${tt.row === 'gold' ? 'Golden ' : ''}Tier ${tt.tier} to unlock`, { size: 18, fill: 0xffffff, stroke: 0x7a4fd0 });
          return;
        }
        if (on) return;
        P.setTitle(tt.none ? null : tt.id);
        Sfx.equip();
        sparkleBurst(W / 2, H / 2 - ph / 2 + 160, { n: 14 });
        render();
      });
      box.addChild(c);
    });
    const foot = txt('New titles arrive with every season. Legend titles shine gold.', 11, 0xa08aa8, { weight: '800', maxW: w - 20 });
    foot.position.set(x + w / 2, Math.min(y + h - 8, gy + rows * (chh + 8) + 6));
    box.addChild(foot);
  };

  render();
  const fit = Math.min(1, (H - 6) / ph, (W - 6) / pw);
  box.scale.set(fit * 0.82);
  tween(box.scale, { x: fit, y: fit }, 340, { ease: Ease.backOut });
  ov.alpha = 0;
  tween(ov, { alpha: 1 }, 200);
  scene.root.addChild(ov);
  Sfx.sparkle();
  return ov;
}

// ------------------------------ reward summary ------------------------------

function openSummary(scene, head, s, cb) {
  const W = G.W, H = G.H;
  const ov = new PIXI.Container();
  ov.addChild(makeDim(0.55));
  const chips = [];
  if (s.coins) chips.push({ icon: () => makeIcon('coin', 30), label: `+${fmt(s.coins)} coins` });
  if (s.dust) chips.push({ icon: () => makeIcon('sparkle', 28, 0xc39aec), label: `+${fmt(s.dust)} Glitter Dust` });
  for (const it of s.items) chips.push({ icon: () => itemSwatch(it, 16), label: it.name, item: it });
  for (const c of s.caps) if (!c.dup) chips.push({ icon: () => itemSwatch(c.item, 16), label: `${c.item.name} (${c.rarityName})`, item: c.item });
  for (const t of s.titles) chips.push({ icon: () => makeIcon('medal', 28), label: `Title: ${t.name}` });
  const pw = Math.min(380, W - 24);
  const rowH = 40;
  const ph = Math.min(H - 20, 130 + chips.length * rowH + 20);
  const box = new PIXI.Container();
  box.position.set(W / 2, H / 2);
  ov.addChild(box);
  box.addChild(makePanel(pw, ph, { border: GOLD }));
  const t = txt(head, 24, PALETTE.pink, { maxW: pw - 40 });
  t.position.set(0, -ph / 2 + 34);
  box.addChild(t);
  const avail = ph - 130;
  const k = Math.min(1, avail / Math.max(1, chips.length * rowH));
  chips.forEach((c, i) => {
    const yy = -ph / 2 + 70 + (i + 0.5) * rowH * k;
    const ic = c.icon();
    ic.scale.set(Math.min(1, k + 0.15));
    ic.position.set(-pw / 2 + 40, yy);
    box.addChild(ic);
    const l = txt(c.label, 16 * Math.max(0.75, k), PALETTE.text, { ax: 0, weight: '800', maxW: pw - 90 });
    l.position.set(-pw / 2 + 64, yy);
    box.addChild(l);
    ic.alpha = 0; l.alpha = 0;
    tween(ic, { alpha: 1 }, 200, { delay: 120 + i * 90 });
    tween(l, { alpha: 1 }, 200, { delay: 120 + i * 90 });
  });
  const close = () => {
    if (ov.destroyed) return;
    tween(ov, { alpha: 0 }, 160, { onDone: () => { if (!ov.destroyed) ov.destroy({ children: true }); if (cb) cb(); } });
  };
  const b = makeButton('Yay!', { w: 160, h: 50, color: PALETTE.pink, fontSize: 20, onTap: close });
  b.position.set(0, ph / 2 - 38);
  box.addChild(b);
  const fit = Math.min(1, (H - 10) / ph);
  box.scale.set(fit * 0.7);
  tween(box.scale, { x: fit, y: fit }, 320, { ease: Ease.backOut });
  (scene && scene.root && !scene.root.destroyed ? scene.root : G.app.stage).addChild(ov);
}

// ------------------------------ popups ------------------------------

/** "NEW SEASON!" reveal (first: the player's first Glam Pass ever). done() fires when the player moves on. */
export function openSeasonPopup(scene, done, { first = false } = {}) {
  const W = G.W, H = G.H;
  const se = P.seasonInfo();
  const th = se.theme;
  const ov = new PIXI.Container();
  ov.addChild(makeDim(0.7));
  const portrait = H > W * 0.95;
  const pw = Math.min(portrait ? 380 : 640, W - 20);
  const ph = Math.min(portrait ? 600 : 420, H - 16);
  const box = new PIXI.Container();
  box.position.set(W / 2, H / 2);
  ov.addChild(box);
  box.addChild(makePanel(pw, ph, { border: th.color }));
  const T = -ph / 2, L = -pw / 2;
  // band
  const bandH = 96;
  const band = new PIXI.Graphics();
  const m = drawBand(band, L + 6, T + 6, pw - 12, bandH, th);
  box.addChild(band, m);
  band.mask = m;
  const k1 = txt(first ? 'NEW! THE GLAM PASS' : se.rerun ? 'ENCORE SEASON!' : 'NEW SEASON!', 15, th.accent, { stroke: darken(th.color, 0.5), thick: 4, style: { letterSpacing: 3 }, maxW: pw - 40 });
  k1.position.set(0, T + 28);
  const k2 = txt(`Season ${se.num}: ${th.name}`, 26, 0xffffff, { stroke: darken(th.color, 0.5), thick: 6, maxW: pw - 40 });
  k2.position.set(0, T + 60);
  const k3 = txt(th.blurb, 12, lighten(th.color, 0.75), { weight: '800', maxW: pw - 40 });
  k3.position.set(0, T + 87);
  box.addChild(k1, k2, k3);
  tween(k2.scale, { x: k2.scale.x * 1.05, y: k2.scale.y * 1.05 }, 700, { yoyo: true, repeat: -1, ease: Ease.sineInOut });

  // star piece on your character + the other pieces
  const items = P.seasonItems(se.k);
  const bodyTop = T + bandH + 16, bodyH = ph - bandH - 16 - 76;
  const charW = portrait ? pw : pw * 0.42;
  const charH = portrait ? bodyH * 0.56 : bodyH - 10;
  const stageC = new PIXI.Container();
  const stage = new PIXI.Graphics();
  stage.beginFill(th.deep);
  stage.drawRoundedRect(L + 16, bodyTop, charW - 32, charH, 18);
  stage.endFill();
  stage.beginFill(th.color, 0.5);
  stage.drawEllipse(L + charW / 2, bodyTop + charH * 0.3, charW * 0.4, charH * 0.4);
  stage.endFill();
  for (let i = 0; i < 12; i++) {
    stage.beginFill(i % 3 ? 0xffffff : th.accent, 0.7);
    drawSparkle(stage, L + 28 + ((i * 67) % (charW - 56)), bodyTop + 10 + ((i * 41) % (charH * 0.6)), 2 + (i % 3));
    stage.endFill();
  }
  stageC.addChild(stage);
  box.addChild(stageC);
  const sm = new PIXI.Graphics();
  sm.beginFill(0xffffff); sm.drawRoundedRect(L + 16, bodyTop, charW - 32, charH, 18); sm.endFill();
  box.addChild(sm);
  stageC.mask = sm;
  const ch = characterAtHeight(seasonLook(se.k), save.skin, charH - 16, playerOpts());
  ch.position.set(L + charW / 2, bodyTop + charH - 8);
  stageC.addChild(ch);
  const tag = txt(`The full ${th.name} look`, 12, 0xffffff, { stroke: th.deep, thick: 3, maxW: charW - 50 });
  tag.position.set(L + charW / 2, bodyTop + charH - 14);
  box.addChild(tag);
  const tick = () => { if (ch.destroyed) { G.app.ticker.remove(tick); return; } ch.charUpdate(G.app.ticker.deltaMS); };
  G.app.ticker.add(tick);
  // facts + item strip
  const fx = portrait ? 0 : L + charW + (pw - charW) / 2 - 8;
  const fw = portrait ? pw - 40 : pw - charW - 30;
  // Keep the swatches clear of the action row on short landscape phones.
  const factsH = portrait ? bodyH - charH : bodyH;
  const compact = factsH < 158;
  let fy = bodyTop + (portrait ? charH : 0) + (compact ? 10 : 20);
  const facts = [
    `${P.TIERS} tiers · ${items.length} exclusive pieces · 4 titles`,
    'Earn Glam XP from every game, battle and show',
    `Weekly quests unlock the Golden Row · free`,
    `Ends in ${P.timeLeftStr(se.left)}`,
  ];
  for (const f of facts) {
    const t = txt(f, portrait ? 13 : 14, f.startsWith('Ends') ? th.color : PALETTE.text, { weight: '800', maxW: fw });
    t.position.set(fx, fy);
    box.addChild(t);
    fy += Math.min(portrait ? 21 : 26, (factsH - 44) / facts.length);
  }
  const n = Math.min(items.length, portrait ? 7 : 8);
  const sw = Math.min(42, fw / n);
  items.slice(0, n).forEach((it, i) => {
    const s = itemSwatch(it, sw * 0.42);
    s.position.set(fx - (n - 1) * sw / 2 + i * sw, fy + 14);
    s.scale.set(0);
    tween(s.scale, { x: 1, y: 1 }, 300, { delay: 250 + i * 80, ease: Ease.backOut });
    box.addChild(s);
  });

  let closed = false;
  const finish = (openIt) => {
    if (closed) return;
    closed = true;
    G.app.ticker.remove(tick);
    tween(ov, { alpha: 0 }, 160, {
      onDone: () => {
        if (!ov.destroyed) ov.destroy({ children: true });
        if (openIt && scene.root && !scene.root.destroyed) openPassPanel(scene, { onClose: done });
        else done();
      },
    });
  };
  const goW = Math.min(210, pw * 0.52), laterW = Math.min(110, pw * 0.27);
  const center = portrait ? 0 : Math.max(0, (pw - goW - laterW) / 2 - 30);
  const go = makeButton("Let's go!", { w: goW, h: 56, color: th.color, fontSize: 21, onTap: () => finish(true) });
  go.position.set(center - laterW / 2 - 10, ph / 2 - 42);
  box.addChild(go);
  tween(go.scale, { x: 1.06, y: 1.06 }, 560, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
  const later = makeButton('Later', { w: laterW, h: 48, color: 0xb9a8b8, fontSize: 17, onTap: () => finish(false) });
  later.position.set(center + goW / 2 + 10, ph / 2 - 42);
  box.addChild(later);

  const fit = Math.min(1, (H - 10) / ph, (W - 10) / pw);
  box.scale.set(fit * 0.6);
  tween(box.scale, { x: fit, y: fit }, 420, { ease: Ease.backOut });
  ov.alpha = 0;
  tween(ov, { alpha: 1 }, 220);
  scene.root.addChild(ov);
  // A pending daily XP toast can cover the season name on portrait phones.
  holdToasts(true);
  ov.once('destroyed', () => holdToasts(false));
  setTimeout(() => { if (!ov.destroyed) { confetti(W, 60); try { Sfx.fanfare(); } catch (e) { /* audio locked */ } } }, 350);
}

/** "Season N is over! Claim your leftovers." done() when closed. */
export function openLeftoversPopup(scene, done) {
  const W = G.W, H = G.H;
  const st = P.passState();
  const p = st.prev;
  if (!p) { done(); return; }
  const list = P.unclaimedOf(p);
  const pse = P.seasonByNum(p.season);
  const th = pse.theme;
  const ov = new PIXI.Container();
  ov.addChild(makeDim(0.66));
  const pw = Math.min(380, W - 24), ph = Math.min(H - 16, 400);
  const box = new PIXI.Container();
  box.position.set(W / 2, H / 2);
  ov.addChild(box);
  box.addChild(makePanel(pw, ph, { border: GOLD }));
  const T = -ph / 2;
  const badge = starBadge(P.tierFor(p.xp), 34, GOLD);
  badge.position.set(0, T + 50);
  box.addChild(badge);
  const t1 = txt(`Season ${p.season}: ${th.name} is over!`, 20, th.color, { maxW: pw - 30 });
  t1.position.set(0, T + 104);
  const t2 = txt(`You reached Tier ${P.tierFor(p.xp)} and have ${list.length} reward${list.length > 1 ? 's' : ''} left to claim.`, 13, PALETTE.text, { weight: '800', maxW: pw - 30 });
  t2.position.set(0, T + 132);
  const left = p.end + P.GRACE_DAYS * P.DAY - Date.now();
  const t3 = txt(`Claim them within ${P.timeLeftStr(left)}!`, 13, 0xd1274b, { maxW: pw - 30 });
  t3.position.set(0, T + 154);
  box.addChild(t1, t2, t3);
  const n = Math.min(6, list.length);
  const sw = Math.min(54, (pw - 40) / n);
  list.slice(0, n).forEach((u, i) => {
    const ic = rewardIcon(u.reward, sw * 0.8);
    ic.position.set(-(n - 1) * sw / 2 + i * sw, T + 200);
    box.addChild(ic);
  });
  if (list.length > n) {
    const more = txt(`+${list.length - n} more`, 12, 0xa08aa8, { weight: '800' });
    more.position.set(0, T + 236);
    box.addChild(more);
  }
  let closed = false;
  const finish = () => {
    if (closed) return;
    closed = true;
    tween(ov, { alpha: 0 }, 160, { onDone: () => { if (!ov.destroyed) ov.destroy({ children: true }); done(); } });
  };
  const claim = makeButton('Claim all', {
    w: 190, h: 54, color: GOLD, fontSize: 20,
    onTap: () => {
      const res = P.claimPrevAll();
      if (!res.length) return finish();
      let coins = 0, dust = 0;
      const items = [], titles = [], caps = [];
      for (const r of res) {
        coins += r.coins || 0; dust += r.dust || 0;
        if (r.item) items.push(r.item);
        if (r.title) titles.push(r.title);
        if (r.capsule) { caps.push(r.capsule); if (r.capsule.dup) dust += r.capsule.dust || 0; }
      }
      Sfx.fanfare();
      confetti(W, 90);
      if (coins) flyCoins(scene, W / 2, H / 2, 12);
      if (!ov.destroyed) ov.visible = false;
      openSummary(scene, 'Leftovers claimed!', { coins, dust, items, titles, caps }, () => {
        if (scene.hud && !scene.hud.destroyed) scene.hud.refresh();
        if (scene.buildSideButtons) scene.buildSideButtons();
        finish();
      });
    },
  });
  claim.position.set(0, ph / 2 - 90);
  box.addChild(claim);
  tween(claim.scale, { x: 1.06, y: 1.06 }, 560, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
  const later = makeButton('Later', { w: 120, h: 42, color: 0xb9a8b8, fontSize: 16, onTap: finish });
  later.position.set(0, ph / 2 - 36);
  box.addChild(later);
  const fit = Math.min(1, (H - 10) / ph);
  box.scale.set(fit * 0.7);
  tween(box.scale, { x: fit, y: fit }, 360, { ease: Ease.backOut });
  ov.alpha = 0;
  tween(ov, { alpha: 1 }, 200);
  scene.root.addChild(ov);
}

// ------------------------------ home-screen nameplate ------------------------------

/** The equipped title under the character on the home screen (tap: Titles tab). */
export function addMenuNameplate(scene) {
  if (!scene || !scene.root || scene.root.destroyed || !scene.char || scene.char.destroyed) return;
  if (scene.passPlate && !scene.passPlate.destroyed) scene.passPlate.destroy({ children: true });
  scene.passPlate = null;
  const info = P.equippedTitle();
  if (!info) return;
  const plate = makeNameplate(info, { size: 13, maxW: Math.min(260, G.W * 0.6) });
  const y = (scene.floorY || scene.char.y) + 6;
  plate.position.set(scene.char.x, y);
  plate.eventMode = 'static';
  plate.cursor = 'pointer';
  plate.on('pointertap', () => { Sfx.tap(); openPassPanel(scene, { tab: 'titles' }); });
  // sit above the character but below cards / HUD / popups
  const r = scene.root;
  const idx = r.getChildIndex(scene.char) + 1;
  r.addChildAt(plate, Math.min(idx, r.children.length));
  plate.scale.set(0);
  tween(plate.scale, { x: 1, y: 1 }, 380, { delay: 300, ease: Ease.backOut });
  scene.passPlate = plate;
}
