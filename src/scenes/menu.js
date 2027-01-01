// Boutique hub: your character under a spotlight on a sparkling pedestal,
// framed by two button rails (plug-in features from src/features.js), with
// the ONE "next goal" banner (src/goals.js) above the mode cards: the Style
// Battle hero card, Minigames, Wardrobe and Fashion Show.
//
// Layout (all sizes are logical px; G.S scales the stage):
//   portrait   title / [left rail | character + pet | right rail] / goal / cards
//   landscape  [left rail | title + character | goal + cards | right rail]
// Rails grow extra columns outward only when they run out of rows, and the
// character shrinks to stay clear of them, so nothing overlaps at any size.

import { G } from '../game.js';
import { emit } from '../events.js';
import { sideButtons, runMenuPopups, popupsHeld } from '../features.js';
import { save } from '../save.js';
import { dailyState, dailyPending, openDailyPanel, todayStr } from '../daily.js';
import { openRankings } from '../rankings.js';
import { openSettings } from '../settings.js';
import { nextGoal } from '../goals.js';
import { holdToasts } from '../toast.js';
import { ITEMS, byId } from '../items.js';
import { affordableCount } from '../mastery.js';
import { isNight, nite, niteSoft } from '../theme.js';
import { makeHUD, makeBackground, makeIcon, iconButton, textStyle, PALETTE } from '../ui.js';
import { characterAtHeight, playerOpts } from '../character.js';
import { sparkleBurst } from '../effects.js';
import { tween, Ease, killTweensOf } from '../tween.js';
import { Sfx } from '../sound.js';
import { rand, choice, darken, fmt } from '../util.js';
import { battleStats, themeCrowns, firstWinAvailable, FIRST_WIN_TODAY } from '../battle/stats.js';
import { onlineBattleAvailable } from '../battle/onlineroom.js';

/** Live subtitle for the Style Battle hero card. */
function battleCardSub() {
  const st = battleStats();
  if (!st.played) return 'NEW! Dress for the theme';
  if (st.streak >= 2) return `🔥 ${st.streak} wins in a row!`;
  if (onlineBattleAvailable()) return `LIVE online rooms • ${fmt(st.wins)} win${st.wins === 1 ? '' : 's'}`;
  const cr = themeCrowns();
  return `${fmt(st.wins)} wins • ${cr.won}/${cr.total} crowns`;
}

// Which rail each button lives on (portrait: either side of the character;
// landscape: far left / far right). Unknown plug-ins join the shorter rail.
const LEFT_RAIL = ['daily', 'pass', 'league', 'ranks', 'friends'];
const RIGHT_RAIL = ['capsule', 'boutique', 'pets', 'covers', 'settings'];

const BTN = 50;        // rail button size (>= 44 px tap target)
const BTN_SMALL = 46;  // when rows are tight
const BTN_MIN = 44;    // tightest rows (short landscape phones)
const STEP_MIN = 64;   // closest row spacing (button + label; badged buttons pulse a little)
const STEP_MAX = 78;
const COL_W = 60;

/** A small red count badge (used on rail buttons and cards). */
export function redBadge(n) {
  const c = new PIXI.Container();
  const g = new PIXI.Graphics();
  g.beginFill(0xe8263f); g.drawCircle(0, 0, 11); g.endFill();
  g.lineStyle({ width: 2, color: 0xffffff }); g.drawCircle(0, 0, 11); g.lineStyle(0);
  c.addChild(g);
  const t = new PIXI.Text(n > 9 ? '9+' : String(n), textStyle(n > 9 ? 11 : 13, 0xffffff, 0xe8263f, 0));
  t.anchor.set(0.5);
  c.addChild(t);
  c.eventMode = 'none';
  return c;
}

export class MenuScene {
  constructor(params) { this.params = params; this.ambient = true; this.t = 0; this.goalT = 0; }

  build(W, H) {
    const r = this.root;
    const night = isNight();
    const L = this.layout(W, H);
    this.L = L;
    const portrait = L.portrait;
    this.portrait = portrait;
    // A single notice can use the title band or the gap between HUD pills.
    // Neither region contains the next goal, mode cards or side buttons.
    this.toastSlot = portrait
      ? { x: (L.railInnerL + L.railInnerR) / 2, y: 64, w: L.railInnerR - L.railInnerL - 8 }
      : { x: W / 2 + 28, y: 9, w: W - 406 };
    r.addChild(makeBackground(W, H, 0xffd9ec, 0xffabd3));

    // ---------- night sky extras ----------
    if (night) {
      const sky = new PIXI.Graphics();
      // portrait: right of the subtitle; landscape: up in the sky beside her head
      const mx = portrait ? W * 0.5 + Math.min(W * 0.36, 150) : L.charX + L.charColW * 0.4;
      const my = portrait ? L.title.y + 50 : L.title.y + L.title.fs * 1.5 + 30;
      sky.beginFill(0xfff3c0, 0.95);
      sky.drawCircle(mx, my, 22);
      sky.endFill();
      sky.beginFill(nite(0xffd9ec));
      sky.drawCircle(mx + 9, my - 6, 18);
      sky.endFill();
      sky.beginFill(0xfff3c0, 0.9);
      for (let i = 0; i < 8; i++) {
        const sx = rand(0, W), sy = rand(0, H * 0.5);
        sky.drawPolygon([sx, sy - 5, sx + 1.6, sy - 1.6, sx + 5, sy, sx + 1.6, sy + 1.6, sx, sy + 5, sx - 1.6, sy + 1.6, sx - 5, sy, sx - 1.6, sy - 1.6]);
      }
      sky.endFill();
      r.addChild(sky);
    }

    // ---------- drifting bokeh ----------
    this.bokeh = new PIXI.Container();
    this.bokehDots = [];
    for (let i = 0; i < 14; i++) {
      const g = new PIXI.Graphics();
      const col = choice(night ? [0xffffff, 0xb8a8e8, 0x8a7ab8] : [0xffffff, 0xffc7e4, 0xf3d9ff]);
      g.beginFill(col, rand(0.08, night ? 0.12 : 0.18));
      g.drawCircle(0, 0, rand(26, 100));
      g.endFill();
      g.x = rand(0, W); g.y = rand(0, H);
      g.meta = { vy: rand(0.08, 0.35), sway: rand(0.1, 0.5), ph: rand(0, 9) };
      this.bokeh.addChild(g);
      this.bokehDots.push(g);
    }
    r.addChild(this.bokeh);

    // ---------- boutique floor (landscape) ----------
    const floorY = L.floorY;
    this.floorY = floorY;
    if (!portrait) {
      const floor = new PIXI.Graphics();
      floor.beginFill(niteSoft(0xf7b7d9));
      floor.drawRect(0, floorY, W, H - floorY);
      floor.endFill();
      for (let i = 0; i < 9; i++) {
        floor.beginFill(niteSoft(i % 2 ? 0xf9c3e0 : 0xf3abd2), 0.8);
        const t0 = i / 9, t1 = (i + 1) / 9;
        floor.drawPolygon([
          W * (0.5 - 0.75 * t0), floorY + (H - floorY) * t0,
          W * (0.5 + 0.75 * t0), floorY + (H - floorY) * t0,
          W * (0.5 + 0.75 * t1), floorY + (H - floorY) * t1,
          W * (0.5 - 0.75 * t1), floorY + (H - floorY) * t1,
        ]);
        floor.endFill();
      }
      floor.beginFill(0xffffff, night ? 0.18 : 0.35);
      floor.drawRect(0, floorY, W, 4);
      floor.endFill();
      r.addChild(floor);
    }

    // ---------- title ----------
    const title = new PIXI.Container();
    const glow = new PIXI.Graphics();
    glow.beginFill(night ? 0xb89ae0 : 0xffffff, 0.28);
    glow.drawEllipse(0, 6, Math.min(L.title.fs * 4.6, 250), L.title.fs * 0.85);
    glow.endFill();
    title.addChild(glow);
    this.titleGlow = glow;
    const t1 = new PIXI.Text('Glitter & Glam', {
      ...textStyle(L.title.fs, 0xffffff, 0xc2447c, Math.max(5, L.title.fs * 0.15)),
      fill: ['#ffffff', '#ffe3f2', '#ffc7e4'],
      fillGradientType: 0,
    });
    t1.anchor.set(0.5);
    if (t1.width > L.title.maxW) t1.scale.set(L.title.maxW / t1.width);
    title.addChild(t1);
    const t2 = new PIXI.Text(night ? '🌙 dress up & shine 🌙' : '✨ dress up & shine ✨', textStyle(Math.max(15, L.title.fs * 0.38), 0xfff3fa, 0xd66d9e, 4));
    t2.anchor.set(0.5);
    t2.y = t1.height * 0.66;
    t2.visible = !L.noSub;
    if (t2.width > L.title.maxW) t2.scale.set(L.title.maxW / t2.width);
    title.addChild(t2);
    this.orbitStars = [];
    for (const s of [-1, 1]) {
      const st = makeIcon('star', 22);
      st.meta = { ph: s > 0 ? 0 : Math.PI, rx: t1.width * 0.6, ry: 24 };
      title.addChild(st);
      this.orbitStars.push(st);
    }
    title.position.set(L.title.x, L.title.y);
    title.visible = !L.noTitle;
    if (portrait && title.visible) this.toastSlot.title = title;
    r.addChild(title);
    this.title = title;

    // ---------- character on pedestal ----------
    const charX = L.charX;
    const charH = L.charH;
    if (!portrait) {
      const cone = new PIXI.Graphics();
      cone.beginFill(0xfff6d8, night ? 0.22 : 0.16);
      cone.drawPolygon([charX - 30, 0, charX + 30, 0, charX + charH * 0.42, floorY + 12, charX - charH * 0.42, floorY + 12]);
      cone.endFill();
      r.addChild(cone);
    }
    const ped = new PIXI.Graphics();
    ped.beginFill(niteSoft(0xdf7fb2), 0.55);
    ped.drawEllipse(charX, floorY + 8, charH * 0.30, charH * 0.062);
    ped.endFill();
    ped.beginFill(0xffffff, night ? 0.3 : 0.5);
    ped.drawEllipse(charX, floorY + 4, charH * 0.26, charH * 0.05);
    ped.endFill();
    r.addChild(ped);
    this.ring = [];
    this.ringC = { x: charX, y: floorY + 6, rx: charH * 0.30, ry: charH * 0.06 };
    for (let i = 0; i < 10; i++) {
      const s = new PIXI.Graphics();
      s.beginFill(choice([0xffffff, 0xffe08a, 0xffc7e4]));
      s.drawPolygon([0, -5, 1.6, -1.6, 5, 0, 1.6, 1.6, 0, 5, -1.6, 1.6, -5, 0, -1.6, -1.6]);
      s.endFill();
      s.meta = { ph: (i / 10) * Math.PI * 2 };
      r.addChild(s);
      this.ring.push(s);
    }

    const ch = characterAtHeight(save.eq, save.skin, charH, { ...playerOpts(), pose: 'hip' });
    ch.position.set(charX, floorY + 4);
    r.addChild(ch);
    this.char = ch;
    this.charScale = charH / 560;
    // the companion pet (src/pets.js homePet) stands in the gap between her and the rail
    this.petSpot = (size) => {
      if (portrait) {
        const s = Math.min(size, 92);
        const x = Math.max(L.railInnerL + s * 0.42 + 2, charX - charH * 0.27);
        return { x, side: -1, size: s };
      }
      const s = Math.min(size, Math.max(64, (L.cardsL - (charX + charH * 0.2)) * 1.2));
      const x = Math.min(charX + charH * 0.3 + s * 0.2, L.cardsL - s * 0.45 - 6);
      return { x, side: 1, size: s };
    };

    // ---------- mode cards ----------
    const owned = save.owned.filter((id) => byId[id]).length; // retired ids in old saves don't count
    const total = ITEMS.length;
    const cardDefs = [
      {
        label: 'Style Battle', sub: battleCardSub(), icon: 'trophy', color: 0xff3d8a, hero: true,
        ribbon: battleStats().played && firstWinAvailable() ? `+${FIRST_WIN_TODAY} FIRST WIN TODAY` : null,
        go: async () => (await import('../battle/scene.js')).StyleBattleScene,
      },
      {
        label: 'Minigames', sub: '6 sparkly games • earn coins', tileSub: 'earn coins', icon: 'star', color: PALETTE.pink,
        go: async () => (await import('./gamehub.js')).GameHubScene,
      },
      {
        label: 'Wardrobe', sub: `${owned}/${total} styles collected`, tileSub: `${owned}/${total} styles`, icon: 'dress', color: PALETTE.purple,
        badge: affordableCount(),
        go: async () => (await import('./wardrobe.js')).WardrobeScene,
      },
      {
        label: 'Fashion Show', sub: save.wins > 0 ? `${save.wins}× Best Dressed 🏆` : 'strut the red carpet!', tileSub: save.wins > 0 ? `${save.wins}× winner 🏆` : 'red carpet!', icon: 'crown', color: PALETTE.gold,
        go: async () => (await import('./fashionshow.js')).FashionShowScene,
      },
    ];
    this.cards = [];
    cardDefs.forEach((def, i) => {
      const box = L.cards[i];
      // portrait: the hero card is full width, the other three sit side by side as tiles
      const card = box.w && box.h >= 72 ? this.makeTile(def, box.w, box.h) : this.makeCard(def, box.w || L.cw, box.h);
      card.position.set(box.x != null ? box.x : L.cardsX, box.y);
      r.addChild(card);
      card.cardId = def.label; // identifies the mode for plug-ins
      this.cards.push(card);
      card.scale.set(0);
      tween(card.scale, { x: 1, y: 1 }, 420, { delay: 120 + i * 100, ease: Ease.backOut });
    });

    // ---------- next goal banner + side rails ----------
    this.goalKey = null;
    this.refreshGoal(true);
    this.buildSideButtons();

    this.hud = makeHUD(W);
    r.addChild(this.hud);

    // Once a day, greet the player with their attendance reward.
    if (popupsHeld()) {
      // A quiet debut should not defer the greeting to the next activity's
      // return. The Daily button still works and the gift stays unclaimed.
      MenuScene.greeted = todayStr();
    } else if (dailyState().claimable && MenuScene.greeted !== todayStr()) {
      MenuScene.greeted = todayStr();
      holdToasts(true, 60000); // (released when the popup queue after it is done)
      openDailyPanel(this, () => { this.buildSideButtons(); runMenuPopups(this, { shown: 1 }); });
    } else {
      runMenuPopups(this);
    }
    emit('menu:built', { scene: this });
  }

  /** Every region of the home screen for this size (see the header comment). */
  layout(W, H) {
    const portrait = H > W * 0.95;
    const L = { portrait };
    // which buttons go where (counts only: buildSideButtons fills them in)
    const ids = ['daily', 'ranks', 'settings', ...sideButtons.map((b) => b.id)];
    let nL = 0, nR = 0;
    for (const id of ids) {
      if (LEFT_RAIL.includes(id)) nL++;
      else if (RIGHT_RAIL.includes(id)) nR++;
      else if (nL <= nR) nL++; else nR++;
    }
    const rail = (top, bottom) => {
      const span = Math.max(0, bottom - top);
      const rows = Math.max(1, Math.floor(span / STEP_MIN + 0.001) + 1);
      const maxN = Math.max(nL, nR);
      const perCol = Math.min(rows, maxN);
      const step = perCol > 1 ? Math.min(STEP_MAX, span / (perCol - 1)) : 0;
      const size = !step || step >= 70 ? BTN : step >= 62 ? BTN_SMALL : BTN_MIN;
      return { top, bottom, rows, step, size, colsL: Math.ceil(nL / rows), colsR: Math.ceil(nR / rows), perCol };
    };

    if (portrait) {
      const short = H < 720, tiny = H < 660, compact = H < 544;
      const cw = Math.min(400, W - 24);
      // Reserve three rows for the side buttons. Two rows would push a third
      // column from each side onto the same touch targets at the centre.
      const heroH = H < 480 ? 48 : compact ? 60 : tiny ? 74 : short ? 80 : 92;
      const tileH = H < 480 ? 44 : compact ? 72 : tiny ? 82 : short ? 88 : 100, gap = short ? 12 : 14;
      const stack = heroH + gap + tileH;
      const cardsTop = H - (short ? 10 : 14) - stack;
      const bh = short ? 48 : 56;
      const bannerY = cardsTop - (short ? 14 : 18) - bh / 2;
      const floorY = bannerY - bh / 2 - (short ? 26 : 32);
      const fs = Math.min(tiny ? 36 : short ? 40 : 50, W * 0.105);
      const titleY = (tiny ? 56 : 62) + fs * 0.62;
      L.noSub = tiny; // tiny phones drop the "dress up & shine" line for room
      L.noTitle = compact;
      const titleBottom = compact ? 58 : titleY + fs * 0.62 + (tiny ? 0 : fs * 0.38 + 6);
      // rails run from under the title down to just above the goal banner
      const R = rail(titleBottom + 30, bannerY - bh / 2 - (compact ? 48 : 44));
      const railX = (side, col) => (side < 0 ? 32 + col * COL_W : W - 32 - col * COL_W);
      const innerL = railX(-1, Math.max(0, R.colsL - 1)) + 30;
      const innerR = railX(1, Math.max(0, R.colsR - 1)) - 30;
      // the character stays between the rails (her width is about 0.46 x height)
      const charH = Math.max(120, Math.min(470, floorY - titleBottom - 6, ((innerR - innerL) / 0.46) * 0.98));
      const tw = (cw - 2 * 10) / 3;
      const cards = [{ y: cardsTop + heroH / 2, h: heroH }];
      for (let i = 0; i < 3; i++) cards.push({ x: W / 2 - cw / 2 + tw / 2 + i * (tw + 10), y: cardsTop + heroH + gap + tileH / 2, w: tw, h: tileH });
      Object.assign(L, {
        W, H, cw, cardsX: W / 2, cards, cardsL: W / 2 - cw / 2,
        banner: { x: W / 2, y: bannerY, w: cw, h: bh },
        floorY, charX: W / 2, charH, charColW: W,
        title: { x: W / 2, y: titleY, fs, maxW: W - 24 },
        rail: R, railX, railInnerL: innerL, railInnerR: innerR,
      });
      return L;
    }

    // landscape / desktop
    const short = H < 480;
    const R = rail(short ? 88 : 96, H - (short ? 40 : 52));
    const railX = (side, col) => (side < 0 ? 34 + col * COL_W : W - 34 - col * COL_W);
    const bandL = railX(-1, Math.max(0, R.colsL - 1)) + 30 + 10;
    const bandR = railX(1, Math.max(0, R.colsR - 1)) - 30 - 10;
    const bandW = bandR - bandL;
    // Use spare room around the character for the mode labels and bonus ribbon.
    const charColW = Math.min(bandW * 0.44, Math.max(134, bandW - 260));
    const cw = Math.min(420, bandW - charColW - 14);
    const cardsX = bandR - cw / 2;
    const narrow = cw < 220;
    const tight = H < 350;
    const bh = tight ? 44 : short ? 48 : 58;
    const top0 = short ? 64 : 72, bot0 = H - (short ? 8 : 18);
    const bGap = tight ? 10 : short ? 14 : 22;
    const base = tight ? [44, 44, 44, 44] : short ? [88, 64, 64, 64] : [104, 78, 78, 78];
    const gap0 = tight ? 6 : short ? 9 : 14;
    const extra = tight ? 0 : 5;
    const stack = base.reduce((a, b) => a + b, 0) + gap0 * 3 + extra;
    const avail = bot0 - top0 - bh - bGap;
    const k = Math.max(0.6, Math.min(1, avail / stack));
    // the goal banner and the cards are one group, centred in the free height
    const bannerTop = top0 + Math.max(0, avail - stack * k) / 2;
    let y = bannerTop + bh + bGap;
    const cards = base.map((h0, i) => { const h = h0 * k; const c = { y: y + h / 2, h }; y += h + (gap0 + (i ? 0 : extra)) * k; return c; });
    const charX = bandL + charColW / 2;
    const fs = Math.min(58, charColW / 5.2, H * 0.1);
    const titleY = (short ? 64 : 80) + fs * 0.5;
    const titleBottom = titleY + fs * 0.5 + fs * 0.42 + 8;
    const floorY = H - (short ? 34 : 62);
    const charH = Math.max(140, Math.min(560, floorY - titleBottom - 8, charColW * 1.9));
    Object.assign(L, {
      W, H, cw, cardsX, cards, cardsL: cardsX - cw / 2,
      // A narrow landscape banner borrows the title space to keep its goal legible.
      noTitle: narrow,
      banner: { x: narrow ? bandL + bandW / 2 : cardsX, y: bannerTop + bh / 2, w: narrow ? bandW : cw, h: bh },
      floorY, charX, charH, charColW,
      title: { x: charX, y: titleY, fs, maxW: charColW + 20 },
      rail: R, railX, railInnerL: bandL - 10, railInnerR: bandR + 10,
    });
    return L;
  }

  /** Rail entries: the core buttons plus every plug-in side button. */
  railItems() {
    const streak = dailyState().streak;
    const items = [
      { id: 'daily', icon: 'calendar', color: 0xe0596d, label: streak >= 2 ? `DAY ${streak}` : 'DAILY', badge: dailyPending(), onTap: () => openDailyPanel(this, () => this.buildSideButtons()) },
      { id: 'ranks', icon: 'medal', color: PALETTE.purple, label: 'RANKS', badge: 0, onTap: () => openRankings(this) },
      { id: 'settings', icon: 'gear', color: 0x8f7ab8, label: 'SETTINGS', badge: 0, onTap: () => openSettings(this, { onTheme: () => G.go(MenuScene) }) },
    ];
    for (const b of sideButtons) {
      let label = '', badge = 0;
      try { label = b.label(); badge = b.badge(); } catch (e) { /* ignore */ }
      items.push({ id: b.id, icon: b.icon, color: b.color, label, badge, onTap: () => b.onTap(this) });
    }
    const left = [], right = [];
    const rank = (list, id) => { const i = list.indexOf(id); return i < 0 ? 99 : i; };
    for (const it of items) {
      if (LEFT_RAIL.includes(it.id)) left.push(it);
      else if (RIGHT_RAIL.includes(it.id)) right.push(it);
      else (left.length <= right.length ? left : right).push(it);
    }
    left.sort((a, b) => rank(LEFT_RAIL, a.id) - rank(LEFT_RAIL, b.id));
    right.sort((a, b) => rank(RIGHT_RAIL, a.id) - rank(RIGHT_RAIL, b.id));
    return { left, right };
  }

  buildSideButtons() {
    if (!this.root || this.root.destroyed || !this.L) return;
    // a rebuild keeps the rail's place in the scene, so it never pops over an open popup
    const prevAt = this.sideBox && !this.sideBox.destroyed && this.sideBox.parent === this.root ? this.root.getChildIndex(this.sideBox) : -1;
    if (this.sideBox && !this.sideBox.destroyed) this.sideBox.destroy({ children: true });
    const L = this.L, R = L.rail;
    const night = isNight();
    const box = new PIXI.Container();
    const { left, right } = this.railItems();
    this.pendingIcons = [];
    // Keep badges quiet during the first visit.
    const quiet = popupsHeld();
    for (const [side, list] of [[-1, left], [1, right]]) {
      if (!list.length) continue;
      const rows = Math.min(R.rows, list.length);
      const cols = Math.ceil(list.length / R.rows);
      const used = Math.min(R.perCol, Math.max(rows, 1));
      // centre the column(s) in the rail's span
      const y0 = R.top + Math.max(0, (R.bottom - R.top) - (used - 1) * R.step) / 2;
      // frosted shelf behind the rail
      const xs = [L.railX(side, 0), L.railX(side, cols - 1)];
      const sx0 = Math.min(...xs) - 30, sx1 = Math.max(...xs) + 30;
      const sy0 = y0 - R.size / 2 - 10, sy1 = y0 + (rows - 1) * R.step + R.size / 2 + 22;
      const shelf = new PIXI.Graphics();
      shelf.beginFill(night ? 0x2a1640 : 0xffffff, night ? 0.32 : 0.28);
      shelf.drawRoundedRect(sx0, sy0, sx1 - sx0, sy1 - sy0, 30);
      shelf.endFill();
      shelf.lineStyle({ width: 2, color: 0xffffff, alpha: night ? 0.22 : 0.55 });
      shelf.drawRoundedRect(sx0, sy0, sx1 - sx0, sy1 - sy0, 30);
      shelf.lineStyle(0);
      box.addChild(shelf);
      list.forEach((it, i) => {
        const col = Math.floor(i / R.rows), row = i % R.rows;
        const x = L.railX(side, col), y = y0 + row * R.step;
        const b = iconButton(it.icon, R.size, it.color, it.onTap);
        b.position.set(x, y);
        b.railId = it.id;
        if (G.app.renderer.type === PIXI.RENDERER_TYPE.CANVAS) this.pendingIcons.push(b);
        box.addChild(b);
        const t = new PIXI.Text(it.label, textStyle(11, 0xffffff, darken(it.color, 0.35), 3));
        t.anchor.set(0.5);
        if (t.width > COL_W - 2) t.scale.set((COL_W - 2) / t.width);
        t.position.set(x, y + R.size / 2 + (R.size < BTN_SMALL ? 8 : 9));
        box.addChild(t);
        if (it.badge > 0 && !quiet) {
          const bd = redBadge(it.badge);
          bd.position.set(x + R.size * 0.38, y - R.size * 0.38);
          box.addChild(bd);
          tween(b.scale, { x: 1.1, y: 1.1 }, 600, { ease: Ease.sineInOut, yoyo: true, repeat: -1 });
        }
      });
    }
    if (prevAt >= 0) this.root.addChildAt(box, Math.min(prevAt, this.root.children.length));
    else this.root.addChild(box);
    this.sideBox = box;
    if (this.hud && prevAt < 0) this.root.addChild(this.hud);
    // the rail changes when something was claimed: the goal may have moved on too
    if (prevAt >= 0) this.refreshGoal();
  }

  // ---------- next goal ----------

  /** Rebuild the goal banner when the most urgent goal changed (force: always). */
  refreshGoal(force = false) {
    if (!this.root || this.root.destroyed || !this.L) return;
    const goal = nextGoal();
    const key = goal ? `${goal.id}|${goal.title}|${goal.sub || ''}|${goal.progress != null ? Math.round(goal.progress * 20) : ''}` : '';
    if (!force && key === this.goalKey) return;
    const animate = this.goalKey !== null && (!this.goalBanner || this.goalBanner.goalId !== (goal && goal.id));
    this.goalKey = key;
    const prevAt = this.goalBanner && !this.goalBanner.destroyed && this.goalBanner.parent === this.root ? this.root.getChildIndex(this.goalBanner) : -1;
    if (this.goalBanner && !this.goalBanner.destroyed) this.goalBanner.destroy({ children: true });
    this.goalBanner = null;
    if (!goal) return;
    const B = this.L.banner;
    const banner = this.makeGoalBanner(goal, B.w, B.h);
    banner.position.set(B.x, B.y);
    banner.goalId = goal.id;
    if (prevAt >= 0) this.root.addChildAt(banner, Math.min(prevAt, this.root.children.length));
    else {
      // just above the cards, below the rails / HUD / popups
      const first = this.cards && this.cards[0];
      const at = first && first.parent === this.root ? this.root.getChildIndex(first) : this.root.children.length;
      this.root.addChildAt(banner, at);
    }
    this.goalBanner = banner;
    if (prevAt < 0 || animate) {
      banner.scale.set(0.6);
      banner.alpha = 0;
      tween(banner, { alpha: 1 }, 220, { delay: prevAt < 0 ? 520 : 0 });
      tween(banner.scale, { x: 1, y: 1 }, 420, { delay: prevAt < 0 ? 520 : 0, ease: Ease.backOut });
    }
  }

  makeGoalBanner(goal, w, h) {
    const c = new PIXI.Container();
    const col = goal.color || PALETTE.pink;
    const urgent = goal.score >= 90;
    const rad = h / 2;
    const g = new PIXI.Graphics();
    g.beginFill(darken(col, 0.45), 0.35);
    g.drawRoundedRect(-w / 2 + 2, -h / 2 + 5, w, h, rad);
    g.endFill();
    g.beginFill(0xffffff, 0.97);
    g.drawRoundedRect(-w / 2, -h / 2, w, h, rad);
    g.endFill();
    g.beginFill(col, urgent ? 0.2 : 0.12);
    g.drawRoundedRect(-w / 2, -h / 2, w, h, rad);
    g.endFill();
    g.lineStyle({ width: 3, color: col, alpha: 0.9 });
    g.drawRoundedRect(-w / 2, -h / 2, w, h, rad);
    g.lineStyle(0);
    c.addChild(g);

    // icon disc
    const ir = h * 0.36;
    const disc = new PIXI.Graphics();
    disc.beginFill(col); disc.drawCircle(0, 0, ir); disc.endFill();
    disc.beginFill(0xffffff, 0.3); disc.drawEllipse(0, -ir * 0.32, ir * 0.66, ir * 0.38); disc.endFill();
    disc.position.set(-w / 2 + rad, 0);
    c.addChild(disc);
    const ic = makeIcon(goal.icon || 'star', ir * 1.15, goal.icon === 'coin' ? undefined : 0xffffff);
    ic.position.copyFrom(disc.position);
    c.addChild(ic);

    // "NEXT GOAL" tab on the top edge
    const tagT = new PIXI.Text(goal.tag || (urgent ? 'READY!' : 'NEXT GOAL'), textStyle(10, 0xffffff, darken(col, 0.4), 2));
    tagT.anchor.set(0.5);
    const tw = tagT.width + 14;
    const tag = new PIXI.Container();
    const tg = new PIXI.Graphics();
    tg.beginFill(urgent && !goal.tag ? 0xe8263f : col);
    tg.drawRoundedRect(-tw / 2, -8, tw, 16, 8);
    tg.endFill();
    tg.lineStyle({ width: 1.5, color: 0xffffff });
    tg.drawRoundedRect(-tw / 2, -8, tw, 16, 8);
    tag.addChild(tg, tagT);
    tag.position.set(-w / 2 + rad * 2 + tw / 2 + 2, -h / 2);
    c.addChild(tag);

    // GO pill
    const pw = Math.min(64, h * 1.15), ph = h * 0.56;
    const go = new PIXI.Container();
    const pg = new PIXI.Graphics();
    pg.beginFill(darken(col, 0.35), 0.5); pg.drawRoundedRect(-pw / 2, -ph / 2 + 3, pw, ph, ph / 2); pg.endFill();
    pg.beginFill(col); pg.drawRoundedRect(-pw / 2, -ph / 2, pw, ph, ph / 2); pg.endFill();
    pg.beginFill(0xffffff, 0.32); pg.drawRoundedRect(-pw / 2 + 5, -ph / 2 + 3, pw - 10, ph * 0.38, ph * 0.19); pg.endFill();
    go.addChild(pg);
    const gt = new PIXI.Text('GO', textStyle(ph * 0.5, 0xffffff, darken(col, 0.4), 3));
    gt.anchor.set(0.5);
    gt.x = -4;
    go.addChild(gt);
    const chev = new PIXI.Graphics();
    chev.lineStyle({ width: 3, color: 0xffffff, cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND });
    chev.moveTo(-3, -5); chev.lineTo(2, 0); chev.lineTo(-3, 5);
    chev.x = pw / 2 - 11;
    go.addChild(chev);
    go.position.set(w / 2 - pw / 2 - h * 0.14, 0);
    c.addChild(go);
    tween(go.scale, { x: 1.08, y: 1.08 }, 650, { yoyo: true, repeat: -1, ease: Ease.sineInOut });

    // text
    const compact = w < 240;
    if (compact) {
      disc.visible = ic.visible = false;
      tag.x = -w / 2 + tw / 2 + 14;
    }
    const tx0 = -w / 2 + (compact ? 14 : rad * 2 + 6);
    const maxW = (w / 2 - pw - h * 0.14 - 8) - tx0;
    const hasSub = !!goal.sub;
    const title = new PIXI.Text(goal.title, { ...textStyle(Math.min(19, h * 0.34), darken(col, 0.38), 0xffffff, 0), fontWeight: '900' });
    title.anchor.set(0, 0.5);
    title.position.set(tx0, hasSub ? -h * 0.14 : 0);
    if (title.width > maxW) title.scale.set(maxW / title.width);
    c.addChild(title);
    if (hasSub) {
      const sub = new PIXI.Text(goal.sub, { ...textStyle(Math.min(13, h * 0.23), 0x9a6a90, 0xffffff, 0), fontWeight: '700' });
      sub.anchor.set(0, 0.5);
      sub.position.set(tx0, h * 0.2);
      if (sub.width > maxW) sub.scale.set(maxW / sub.width);
      c.addChild(sub);
    }
    if (goal.progress != null && goal.progress >= 0) {
      const bw = maxW, by = h / 2 - 7;
      const bar = new PIXI.Graphics();
      bar.beginFill(darken(col, 0.2), 0.18); bar.drawRoundedRect(tx0, by - 2, bw, 5, 2.5); bar.endFill();
      bar.beginFill(col); bar.drawRoundedRect(tx0, by - 2, Math.max(5, bw * Math.min(1, goal.progress)), 5, 2.5); bar.endFill();
      c.addChild(bar);
    }
    if (urgent) {
      // a soft shine sweeping across, and a little wiggle now and then
      const shine = new PIXI.Graphics();
      shine.beginFill(0xffffff, 0.45);
      shine.drawPolygon([-10, -h / 2, 14, -h / 2, 4, h / 2, -20, h / 2]);
      shine.endFill();
      const mask = new PIXI.Graphics();
      mask.beginFill(0xffffff); mask.drawRoundedRect(-w / 2, -h / 2, w, h, rad); mask.endFill();
      c.addChild(mask);
      shine.mask = mask;
      c.addChild(shine);
      c.shine = shine;
      c.shineW = w;
    }
    c.urgent = urgent;

    c.eventMode = 'static';
    c.cursor = 'pointer';
    c.on('pointerover', () => { killTweensOf(c.scale); tween(c.scale, { x: 1.03, y: 1.03 }, 140, { ease: Ease.quadOut }); });
    c.on('pointerout', () => { killTweensOf(c.scale); tween(c.scale, { x: 1, y: 1 }, 180, { ease: Ease.quadOut }); });
    c.on('pointerdown', () => { Sfx.tap(); killTweensOf(c.scale); tween(c.scale, { x: 0.95, y: 0.95 }, 70); });
    c.on('pointerupoutside', () => tween(c.scale, { x: 1, y: 1 }, 180));
    c.on('pointerup', (e) => {
      tween(c.scale, { x: 1, y: 1 }, 160);
      const lp = G.ev(e);
      sparkleBurst(lp.x, lp.y, { n: 10, power: 0.9 });
      try { goal.go(this); } catch (err) { console.warn('[goals] go', goal.id, err); }
    });
    return c;
  }

  /** Portrait: a compact square-ish tile (icon on top, name, one short line). */
  makeTile(def, w, h) {
    const c = new PIXI.Container();
    const rad = Math.min(24, h * 0.26);
    const g = new PIXI.Graphics();
    g.beginFill(darken(def.color, 0.45), 0.4);
    g.drawRoundedRect(-w / 2 + 2, -h / 2 + 6, w, h, rad);
    g.endFill();
    g.beginFill(0xffffff, 0.97);
    g.drawRoundedRect(-w / 2, -h / 2, w, h, rad);
    g.endFill();
    g.beginFill(def.color, 0.13);
    g.drawRoundedRect(-w / 2, -h / 2, w, h, rad);
    g.endFill();
    g.lineStyle({ width: 3, color: def.color, alpha: 0.8 });
    g.drawRoundedRect(-w / 2, -h / 2, w, h, rad);
    g.lineStyle(0);
    c.addChild(g);
    const br = Math.min(h * 0.22, 22);
    const iy = -h / 2 + br + (h < 82 ? 5 : 9);
    const disc = new PIXI.Graphics();
    disc.beginFill(def.color); disc.drawCircle(0, 0, br); disc.endFill();
    disc.beginFill(0xffffff, 0.32); disc.drawEllipse(0, -br * 0.32, br * 0.66, br * 0.4); disc.endFill();
    disc.position.set(0, iy);
    c.addChild(disc);
    const ic = makeIcon(def.icon, br * 1.15, def.icon === 'star' ? 0xffffff : undefined);
    ic.position.set(0, iy);
    c.addChild(ic);
    if (def.badge > 0) {
      const rb = redBadge(def.badge);
      rb.position.set(br * 0.85, iy - br * 0.8);
      c.addChild(rb);
      tween(rb.scale, { x: 1.15, y: 1.15 }, 600, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
    }
    const name = new PIXI.Text(def.label, { ...textStyle(Math.min(17, h * 0.19), darken(def.color, 0.35), 0xffffff, 0), fontWeight: '900' });
    name.anchor.set(0.5);
    name.position.set(0, iy + br + (h < 82 ? 11 : 14));
    if (name.width > w - 12) name.scale.set((w - 12) / name.width);
    c.addChild(name);
    const sub = new PIXI.Text(def.tileSub || def.sub, { ...textStyle(11, 0xa87aa0, 0xffffff, 0), fontWeight: '700' });
    sub.anchor.set(0.5);
    sub.position.set(0, Math.min(h / 2 - 11, name.y + 17));
    if (sub.width > w - 12) sub.scale.set((w - 12) / sub.width);
    c.addChild(sub);
    this.wireCard(c, def);
    return c;
  }

  /** Hover / press / tap behaviour shared by cards and tiles. */
  wireCard(c, def) {
    c.eventMode = 'static';
    c.cursor = 'pointer';
    c.on('pointerover', () => { killTweensOf(c.scale); tween(c.scale, { x: 1.035, y: 1.035 }, 140, { ease: Ease.quadOut }); });
    c.on('pointerout', () => { killTweensOf(c.scale); tween(c.scale, { x: 1, y: 1 }, 180, { ease: Ease.quadOut }); });
    c.on('pointerdown', () => { Sfx.tap(); killTweensOf(c.scale); tween(c.scale, { x: 0.95, y: 0.95 }, 70); });
    c.on('pointerupoutside', () => tween(c.scale, { x: 1, y: 1 }, 180));
    c.on('pointerup', async (e) => {
      tween(c.scale, { x: 1, y: 1 }, 160);
      const lp = G.ev(e);
      sparkleBurst(lp.x, lp.y, { n: 8, power: 0.8 });
      const SceneClass = await def.go();
      G.go(SceneClass);
    });
  }

  makeCard(def, w, h) {
    const c = new PIXI.Container();
    const g = new PIXI.Graphics();
    g.beginFill(darken(def.color, 0.45), 0.4);
    g.drawRoundedRect(-w / 2 + 3, -h / 2 + 7, w, h, h / 2.6);
    g.endFill();
    g.beginFill(0xffffff, 0.97);
    g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2.6);
    g.endFill();
    g.beginFill(def.color, 0.13);
    g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2.6);
    g.endFill();
    g.lineStyle({ width: 3, color: def.color, alpha: 0.8 });
    g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2.6);
    g.lineStyle(0);
    c.addChild(g);

    // icon badge
    const br = h * 0.34;
    const badge = new PIXI.Graphics();
    badge.beginFill(def.color);
    badge.drawCircle(0, 0, br);
    badge.endFill();
    badge.beginFill(0xffffff, 0.32);
    badge.drawEllipse(0, -br * 0.32, br * 0.66, br * 0.4);
    badge.endFill();
    badge.position.set(-w / 2 + h * 0.5, 0);
    c.addChild(badge);
    const ic = makeIcon(def.icon, br * 1.15, def.icon === 'star' ? 0xffffff : undefined);
    ic.position.set(-w / 2 + h * 0.5, 0);
    c.addChild(ic);
    if (def.badge > 0) {
      // something to buy / claim inside: red count on the icon
      const rb = redBadge(def.badge);
      if (w < 140) rb.position.set(-w / 2 + 6, -h / 2 + 6);
      else rb.position.set(-w / 2 + h * 0.5 + br * 0.78, -br * 0.78);
      c.addChild(rb);
      tween(rb.scale, { x: 1.15, y: 1.15 }, 600, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
    }

    const name = new PIXI.Text(def.label, { ...textStyle(h * 0.3, darken(def.color, 0.35), 0xffffff, 0), fontWeight: '900' });
    name.anchor.set(0, 0.5);
    name.position.set(-w / 2 + h * 0.95, -h * 0.17);
    c.addChild(name);
    const compact = w < 190 || h < 46;
    const sub = new PIXI.Text(compact ? def.ribbon || def.tileSub || def.sub : def.sub, { ...textStyle(Math.max(11, h * 0.18), 0xa87aa0, 0xffffff, 0), fontWeight: '700' });
    sub.anchor.set(0, 0.5);
    sub.position.set(-w / 2 + h * 0.95, h * 0.19);
    c.addChild(sub);

    // chevron
    const chev = new PIXI.Graphics();
    chev.lineStyle({ width: 4, color: def.color, cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND });
    chev.moveTo(-6, -10); chev.lineTo(5, 0); chev.lineTo(-6, 10);
    chev.position.set(w / 2 - h * 0.34, 0);
    c.addChild(chev);

    let textMaxW = w / 2 - h * 0.6 - (-w / 2 + h * 0.95);
    if (compact) {
      chev.visible = false;
      if (w < 140) {
        badge.visible = ic.visible = false;
        name.anchor.x = sub.anchor.x = 0.5;
        name.x = sub.x = 0;
      }
      textMaxW = w - (w < 140 ? 12 : h * 0.95 + 8);
      if (sub.width * 0.8 > textMaxW) { sub.visible = false; name.y = 0; }
      // The featured game plug-in adds a ribbon across this card's top edge.
      if (def.label === 'Minigames' && w < 190) {
        name.y = 0;
        sub.y = h * 0.29;
      }
    } else if (def.hero) {
      // the headline mode: glowing halo + a bouncing PLAY pill instead of the chevron
      chev.visible = false;
      const halo = new PIXI.Graphics();
      halo.beginFill(def.color, 0.45);
      halo.drawRoundedRect(-w / 2 - 7, -h / 2 - 7, w + 14, h + 14, h / 2.6 + 7);
      halo.endFill();
      c.addChildAt(halo, 0);
      tween(halo, { alpha: 0.25 }, 800, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
      const pw = h * 0.8, ph = h * 0.38;
      const play = new PIXI.Container();
      const pg = new PIXI.Graphics();
      pg.beginFill(darken(PALETTE.gold, 0.35), 0.6);
      pg.drawRoundedRect(-pw / 2, -ph / 2 + 3, pw, ph, ph / 2);
      pg.endFill();
      pg.beginFill(PALETTE.gold);
      pg.drawRoundedRect(-pw / 2, -ph / 2, pw, ph, ph / 2);
      pg.endFill();
      pg.beginFill(0xffffff, 0.35);
      pg.drawRoundedRect(-pw / 2 + 5, -ph / 2 + 3, pw - 10, ph * 0.4, ph * 0.2);
      pg.endFill();
      play.addChild(pg);
      const pt = new PIXI.Text('PLAY', textStyle(ph * 0.55, 0xffffff, darken(PALETTE.gold, 0.4), 3));
      pt.anchor.set(0.5);
      play.addChild(pt);
      play.position.set(w / 2 - pw / 2 - h * 0.16, 0);
      tween(play.scale, { x: 1.1, y: 1.1 }, 600, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
      c.addChild(play);
      const heroMaxW = w / 2 - pw - h * 0.22 - (-w / 2 + h * 0.95);
      // a narrow card (crowded landscape phones) keeps its title readable: chevron instead of the pill
      if (heroMaxW < name.width * 0.7) { play.visible = false; chev.visible = true; } else textMaxW = heroMaxW;
    }
    if (name.width > textMaxW) name.scale.set(textMaxW / name.width);
    if (sub.width > textMaxW) sub.scale.set(textMaxW / sub.width);
    if (def.ribbon && !compact) {
      // a little gold ribbon on the top edge (e.g. today's first-win bonus)
      const rt = new PIXI.Text(def.ribbon, textStyle(11, 0xffffff, darken(PALETTE.gold, 0.4), 3));
      rt.anchor.set(0.5);
      const rw = rt.width + 18;
      const rg = new PIXI.Graphics();
      rg.beginFill(darken(PALETTE.gold, 0.4), 0.45); rg.drawRoundedRect(-rw / 2 + 1, -10 + 3, rw, 20, 10); rg.endFill();
      rg.beginFill(PALETTE.gold); rg.drawRoundedRect(-rw / 2, -10, rw, 20, 10); rg.endFill();
      rg.lineStyle({ width: 2, color: 0xffffff }); rg.drawRoundedRect(-rw / 2, -10, rw, 20, 10);
      const rib = new PIXI.Container();
      rib.addChild(rg, rt);
      rib.position.set(-w / 2 + h * 0.95 + rw / 2 + 6, -h / 2 - 1);
      rib.rotation = -0.04;
      rib.eventMode = 'none';
      c.addChild(rib);
    }
    this.wireCard(c, def);
    return c;
  }

  update(ms) {
    this.t += ms;
    const t = this.t;
    // Cache one static button face per frame after the entrance animation.
    // Pixi manages the texture lifetime. Scale pulses, badges and labels stay live.
    if (t > 950 && this.pendingIcons.length) {
      const b = this.pendingIcons.pop();
      // Bitmap caching would make the corners tappable. Use iconButton's
      // original round background in button-local coordinates for hit testing.
      const face = b.children[0].geometry;
      b.hitArea = { contains: (x, y) => face.containsPoint({ x, y }) };
      b.interactiveChildren = false;
      b.cacheAsBitmapResolution = 2;
      b.cacheAsBitmap = true;
    }
    if (this.title && !this.title.destroyed) {
      this.title.scale.set(1 + Math.sin(t / 650) * 0.018);
      this.title.rotation = Math.sin(t / 1600) * 0.01;
      this.titleGlow.alpha = 0.7 + Math.sin(t / 500) * 0.3;
      for (const st of this.orbitStars) {
        const a = t / 1400 + st.meta.ph;
        st.x = Math.cos(a) * st.meta.rx;
        st.y = 4 + Math.sin(a) * st.meta.ry;
        st.scale.set(0.7 + 0.3 * Math.sin(a * 2));
        st.alpha = 0.55 + 0.45 * Math.sin(a * 2);
      }
    }
    if (this.char && !this.char.destroyed) {
      this.char.charUpdate(ms);
    }
    for (const s of this.ring) {
      if (s.destroyed) continue;
      const a = t / 1900 + s.meta.ph;
      s.x = this.ringC.x + Math.cos(a) * this.ringC.rx;
      s.y = this.ringC.y + Math.sin(a) * this.ringC.ry;
      s.alpha = 0.35 + 0.65 * (0.5 + Math.sin(a * 3 + t / 300) / 2);
    }
    for (const b of this.bokehDots) {
      if (b.destroyed) continue;
      b.y -= b.meta.vy * (ms / 16.7);
      b.x += Math.sin(t / 1200 + b.meta.ph) * b.meta.sway * (ms / 16.7) * 0.3;
      if (b.y < -110) b.y = G.H + 110;
    }
    // the goal banner: shine sweep when something is ready, re-check every few seconds
    const gb = this.goalBanner;
    if (gb && !gb.destroyed && gb.shine) {
      const p = (t % 2600) / 2600;
      gb.shine.x = -gb.shineW / 2 - 40 + p * (gb.shineW + 80) * 1.6;
      gb.rotation = p > 0.9 ? Math.sin((p - 0.9) * 10 * Math.PI * 3) * 0.02 : 0;
    }
    this.goalT += ms;
    if (this.goalT > 3000) { this.goalT = 0; this.refreshGoal(); }
  }
}
