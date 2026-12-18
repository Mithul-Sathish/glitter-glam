// Weekly Style Leagues: screens (logic in src/league.js).
//   leagueBadge(tier, size)          the tier shield (bigger tiers get a crown, wings, rays)
//   openLeaguePanel(scene, opts)     standings of the 20-stylist group, zones, rewards
//   openResultPopup(scene, done)     week end: promotion / demotion animation + reward
//   openNudgePopup(scene, info, done) "Bella overtook you!" / last-day push
//   addHudBadge(scene)               small tier badge + place next to the HUD level pill

import { G } from './game.js';
import * as L from './league.js';
import { save, persist } from './save.js';
import { SKINS, DYES, EYE_COLORS, FEATURES, CATS, byCat, isMythic, isCapsule, isPassItem } from './items.js';
import { createCharacter } from './character.js';
import { stylistLook, stylistSignature, seededRng } from './battle/stylists.js';
import { squadRibbon } from './battle/widgets.js';
import { makePanel, makeButton, makeIcon, iconButton, textStyle, PALETTE } from './ui.js';
import { tween, Ease } from './tween.js';
import { Sfx } from './sound.js';
import { confetti, sparkleBurst, coinFly, floatText } from './effects.js';
import { darken, lighten, fmt, drawSparkle, starPoints, drawDiamond } from './util.js';
import { holdToasts } from './toast.js';
import { on } from './events.js';
import { happytime } from './portal.js';

const GREEN = 0x2fae76, RED = 0xe0405a, GOLD = 0xf0a414;

// keep the HUD badge's place fresh after every round
on('league:points', () => {
  setTimeout(() => {
    const sc = G.scene;
    if (!sc || !sc.root || sc.root.destroyed) return;
    if (sc.hud && sc.hud.leagueChip && !sc.hud.leagueChip.destroyed) addHudBadge(sc);
    if (sc.buildSideButtons && sc.constructor.name === 'MenuScene') sc.buildSideButtons();
  }, 1600);
});

// ------------------------------ small helpers ------------------------------

function txt(str, size, fill = PALETTE.text, opts = {}) {
  const t = new PIXI.Text(str, { ...textStyle(size, fill, opts.stroke ?? 0xffffff, opts.thick ?? 0), fontWeight: opts.weight || '900', ...(opts.style || {}) });
  t.anchor.set(opts.ax ?? 0.5, opts.ay ?? 0.5);
  if (opts.maxW && t.width > opts.maxW) t.scale.set(opts.maxW / t.width);
  return t;
}

function makeDim(alpha = 0.7) {
  const dim = new PIXI.Graphics();
  dim.beginFill(0x1a0a2e, alpha);
  dim.drawRect(0, 0, G.W, G.H);
  dim.endFill();
  dim.eventMode = 'static';
  return dim;
}

function sfx(name, arg) { try { Sfx[name](arg); } catch (e) { /* audio locked */ } }

/** The home screen re-adds its side rail + HUD on top when a label changes;
 *  keep this overlay above them while it is open. */
function keepOnTop(scene, ov) {
  const tick = () => {
    if (ov.destroyed || !ov.parent) { G.app.ticker.remove(tick); return; }
    const kids = ov.parent.children;
    const top = kids[kids.length - 1];
    if (top !== ov && (top === scene.sideBox || top === scene.hud)) ov.parent.addChild(ov);
  };
  G.app.ticker.add(tick);
}

function shieldPath(g, x, y, w, h) {
  g.moveTo(x - w, y - h * 0.72);
  g.quadraticCurveTo(x, y - h * 1.08, x + w, y - h * 0.72);
  g.lineTo(x + w, y + h * 0.02);
  g.quadraticCurveTo(x + w * 0.85, y + h * 0.68, x, y + h);
  g.quadraticCurveTo(x - w * 0.85, y + h * 0.68, x - w, y + h * 0.02);
  g.closePath();
}

const RAINBOW = [0xff5f9e, 0xffb347, 0xffe066, 0x6fe3a1, 0x6fc8ff, 0xb48cff];

/** The tier shield. size = overall height. Returns a Container (.rays for spinning). */
export function leagueBadge(tier, size = 64) {
  const T = L.tierInfo(tier);
  const c = new PIXI.Container();
  const s = size / 2;
  const w = s * 0.74, h = s * 0.86;
  // light rays behind the top tiers
  if (tier >= 5) {
    const rays = new PIXI.Graphics();
    rays.beginFill(tier === 6 ? 0xffe6ff : T.light, 0.55);
    rays.drawPolygon(starPoints(0, 0, 12, s * 1.15, s * 0.55));
    rays.endFill();
    c.addChild(rays);
    c.rays = rays;
  }
  // wings from Pink Diamond up
  if (tier >= 3) {
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const f = new PIXI.Graphics();
        f.beginFill(i === 1 ? lighten(T.color, 0.55) : 0xffffff, 0.95);
        f.drawEllipse(0, 0, s * (0.42 - i * 0.07), s * 0.14);
        f.endFill();
        f.lineStyle({ width: 1.2, color: darken(T.color, 0.2), alpha: 0.6 });
        f.drawEllipse(0, 0, s * (0.42 - i * 0.07), s * 0.14);
        f.position.set(side * (w + s * 0.18), -h * 0.2 + i * s * 0.2);
        f.rotation = side * (-0.55 + i * 0.4);
        c.addChild(f);
      }
    }
  }
  const g = new PIXI.Graphics();
  g.beginFill(darken(T.color, 0.5), 0.45); shieldPath(g, 0, s * 0.06, w, h); g.endFill();
  g.beginFill(darken(T.color, 0.28)); shieldPath(g, 0, 0, w, h); g.endFill();
  g.beginFill(T.color); shieldPath(g, 0, h * 0.02, w * 0.84, h * 0.84); g.endFill();
  g.beginFill(0xffffff, 0.28); g.drawEllipse(0, -h * 0.46, w * 0.6, h * 0.2); g.endFill();
  // Mythic Glam: a rainbow band across the shield
  if (tier === 6) {
    RAINBOW.forEach((col, i) => {
      g.beginFill(col, 0.55);
      g.drawRect(-w * 0.72 + (i * w * 1.44) / RAINBOW.length, h * 0.3, (w * 1.44) / RAINBOW.length + 0.5, h * 0.16);
      g.endFill();
    });
  }
  // the gem
  const gr = s * 0.34;
  g.beginFill(darken(T.gem, 0.25)); drawDiamond(g, 0, -h * 0.04, gr * 1.08); g.endFill();
  g.beginFill(T.gem); drawDiamond(g, 0, -h * 0.04, gr); g.endFill();
  g.beginFill(0xffffff, 0.75); g.drawPolygon([0, -h * 0.04 - gr, gr * 0.42, -h * 0.04 - gr * 0.18, 0, -h * 0.04, -gr * 0.42, -h * 0.04 - gr * 0.18]); g.endFill();
  g.beginFill(0xffffff, 0.9); drawSparkle(g, gr * 0.42, -h * 0.04 - gr * 0.5, gr * 0.26); g.endFill();
  // tier pips along the bottom
  const pips = tier + 1;
  for (let i = 0; i < pips; i++) {
    const px = (i - (pips - 1) / 2) * s * 0.17;
    g.beginFill(0xffffff, 0.9);
    g.drawCircle(px, h * 0.6 - Math.abs(i - (pips - 1) / 2) * s * 0.035, s * 0.055);
    g.endFill();
  }
  c.addChild(g);
  // crown from Gold up
  if (tier >= 2) {
    const cr = new PIXI.Graphics();
    const cw = s * 0.48, cy = -h * 0.98;
    cr.beginFill(darken(0xffc83a, 0.3));
    cr.drawPolygon([-cw, cy + s * 0.2, -cw, cy - s * 0.12, -cw * 0.5, cy + s * 0.03, 0, cy - s * 0.26, cw * 0.5, cy + s * 0.03, cw, cy - s * 0.12, cw, cy + s * 0.2]);
    cr.endFill();
    cr.beginFill(0xffd35c);
    cr.drawPolygon([-cw * 0.9, cy + s * 0.16, -cw * 0.9, cy - s * 0.06, -cw * 0.5, cy + s * 0.06, 0, cy - s * 0.19, cw * 0.5, cy + s * 0.06, cw * 0.9, cy - s * 0.06, cw * 0.9, cy + s * 0.16]);
    cr.endFill();
    cr.beginFill(tier === 6 ? 0xff7ad9 : T.color === 0xf0a414 ? 0xd1274b : T.color);
    cr.drawCircle(0, cy + s * 0.04, s * 0.06);
    cr.endFill();
    c.addChild(cr);
  }
  if (tier === 6) {
    // orbiting rainbow sparkles
    const sp = new PIXI.Graphics();
    RAINBOW.forEach((col, i) => {
      const a = (i / RAINBOW.length) * Math.PI * 2;
      sp.beginFill(col);
      drawSparkle(sp, Math.cos(a) * s * 1.02, Math.sin(a) * s * 0.95, s * 0.09);
      sp.endFill();
    });
    c.addChild(sp);
    c.sparks = sp;
  }
  return c;
}

/** Spin a badge's rays while it lives. */
function animateBadge(b) {
  if (!b.rays && !b.sparks) return;
  const tick = () => {
    if (b.destroyed) { G.app.ticker.remove(tick); return; }
    const t = performance.now();
    if (b.rays) b.rays.rotation = t / 4000;
    if (b.sparks) b.sparks.rotation = -t / 6000;
  };
  G.app.ticker.add(tick);
}

// ------------------------------ portraits ------------------------------

const faceCache = new Map();

function poolOf(cat, lv) {
  return byCat(cat).filter((i) => i.lvl <= lv && !isMythic(i) && !isCapsule(i) && !isPassItem(i));
}

/** A rival's fixed look: { eq, skin, look }. */
function rivalLook(r) {
  if (r.squad) {
    const sig = stylistSignature(r.squad, 6);
    return { eq: { hair: sig.hair, dress: sig.dress, hat: sig.hat }, skin: r.squad.skin % SKINS.length, look: stylistLook(r.squad) };
  }
  const rng = seededRng('league-look:' + r.id);
  const look = { hairDye: (r.dye || 0) % DYES.length, eyeColor: Math.floor(rng() * EYE_COLORS.length) };
  for (const f of FEATURES) look[f.key] = Math.floor(rng() * f.opts.length);
  if (rng() < 0.5) look.marks = 0;
  if (look.blush === 3) look.blush = 0;
  const pick = (cat) => { const p = poolOf(cat, 7); return p.length ? p[Math.floor(rng() * p.length)].id : null; };
  const eq = { hair: pick('hair'), dress: pick('dress'), hat: rng() < 0.4 ? pick('hat') : null };
  return { eq, skin: (r.skin || 0) % SKINS.length, look };
}

function faceTexture(key, eq, skin, look, bg) {
  if (faceCache.has(key)) return faceCache.get(key);
  const R = 40;
  const wrap = new PIXI.Container();
  const back = new PIXI.Graphics();
  back.beginFill(bg); back.drawCircle(R, R, R); back.endFill();
  back.beginFill(0xffffff, 0.3); back.drawCircle(R, R * 0.8, R * 0.75); back.endFill();
  wrap.addChild(back);
  const ch = createCharacter({ hair: eq.hair || null, dress: eq.dress || null, shoes: null, hat: eq.hat || null, neck: null, bag: null, special: null }, skin, { look });
  // head + shoulders: head centre is at y = -384 in character units (character.js anchors)
  const k = (R * 2) / 205;
  ch.scale.set(k);
  ch.position.set(R, R + 374 * k);
  const m = new PIXI.Graphics();
  m.beginFill(0xffffff); m.drawCircle(R, R, R - 0.5); m.endFill();
  wrap.addChild(ch, m);
  ch.mask = m;
  let tex = null;
  try {
    tex = G.app.renderer.generateTexture(wrap, { region: new PIXI.Rectangle(0, 0, R * 2, R * 2), resolution: 2 });
  } catch (e) { tex = null; }
  wrap.destroy({ children: true });
  if (tex) faceCache.set(key, tex);
  return tex;
}

/** Round face for a standings row (rivals and you get a portrait, real players an initial). */
export function faceFor(row, r = 17) {
  const c = new PIXI.Container();
  const ring = new PIXI.Graphics();
  const rc = row.kind === 'you' ? PALETTE.pink : row.kind === 'real' ? 0x1f9e8a : row.color;
  ring.beginFill(darken(rc, 0.35), 0.45); ring.drawCircle(0, 2, r + 2); ring.endFill();
  ring.beginFill(0xffffff); ring.drawCircle(0, 0, r + 2); ring.endFill();
  ring.beginFill(rc); ring.drawCircle(0, 0, r + 0.5); ring.endFill();
  c.addChild(ring);
  let tex = null;
  if (row.kind === 'you') {
    const eq = save.eq || {};
    const key = 'me:' + JSON.stringify([eq.hair, eq.dress, eq.hat, save.skin, save.look]);
    tex = faceTexture(key, eq, save.skin || 0, save.look || {}, lighten(PALETTE.pink, 0.55));
  } else if (row.kind === 'rival') {
    const info = L.rivalInfo(row.id);
    if (info) {
      const lk = rivalLook(info);
      tex = faceTexture('rival:' + row.id, lk.eq, lk.skin, lk.look, lighten(info.color, 0.55));
    }
  }
  if (tex) {
    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5);
    sp.width = sp.height = r * 2;
    c.addChild(sp);
  } else {
    const t = txt((row.name || '?')[0].toUpperCase(), r * 1.1, 0xffffff, { stroke: darken(rc, 0.4), thick: 3 });
    c.addChild(t);
  }
  return c;
}

/** A finished-week top-3 entry ({ id, name, kind, color }) as a standings-like row. */
function rowLike(e) { return { id: e.id, name: e.name, kind: e.kind, color: e.color || PALETTE.purple }; }

// ------------------------------ HUD badge ------------------------------

/** Tier badge + "#4" next to the HUD level pill (menu and minigame hub). */
export function addHudBadge(scene) {
  const hud = scene && scene.hud;
  if (!hud || hud.destroyed || !scene.root || scene.root.destroyed) return;
  if (hud.leagueChip && !hud.leagueChip.destroyed) hud.leagueChip.destroy({ children: true });
  hud.leagueChip = null;
  const left = 12 + 168, right = G.W - 162; // between the level and coin pills
  if (right - left < 40) return;
  const st = L.leagueState();
  const chip = new PIXI.Container();
  const b = leagueBadge(st.tier, 36);
  b.y = -3;
  chip.addChild(b);
  animateBadge(b);
  if (st.joined) {
    const s = L.myStanding();
    const z = s.zone;
    const t = txt(`#${s.rank}`, 11, 0xffffff, { stroke: 0x000000, thick: 0 });
    const pw = Math.max(26, t.width + 10);
    const pg = new PIXI.Graphics();
    pg.beginFill(z === 'up' ? GREEN : z === 'down' ? RED : 0x8a3060);
    pg.drawRoundedRect(-pw / 2, -8, pw, 16, 8);
    pg.endFill();
    pg.lineStyle({ width: 1.5, color: 0xffffff, alpha: 0.9 });
    pg.drawRoundedRect(-pw / 2, -8, pw, 16, 8);
    const pill = new PIXI.Container();
    pill.addChild(pg, t);
    pill.y = 17;
    chip.addChild(pill);
  }
  chip.position.set(right - left < 64 ? (left + right) / 2 : left + 26, 32);
  chip.eventMode = 'static';
  chip.cursor = 'pointer';
  chip.hitArea = new PIXI.Rectangle(-22, -24, 44, 50);
  chip.on('pointertap', () => {
    sfx('tap');
    openLeaguePanel(scene, { onClose: () => { if (scene.buildSideButtons) scene.buildSideButtons(); addHudBadge(scene); } });
  });
  hud.addChild(chip);
  hud.leagueChip = chip;
  chip.scale.set(0);
  tween(chip.scale, { x: 1, y: 1 }, 380, { delay: 250, ease: Ease.backOut });
}

// ------------------------------ standings panel ------------------------------

let panelOpen = null;

export function openLeaguePanel(scene, opts = {}) {
  if (panelOpen && !panelOpen.destroyed) return panelOpen;
  if (!scene || !scene.root || scene.root.destroyed) return null;
  const st = L.leagueState();
  st.opened = true;
  persist();
  L.markSeen();
  const W = G.W, H = G.H;
  const wide = W >= 660 && W > H * 1.2;
  const pw = wide ? Math.min(860, W - 24) : Math.min(440, W - 14);
  const ph = Math.max(330, wide ? Math.min(620, H - 16) : Math.min(740, H - 14));
  const fit = Math.min(1, (H - 8) / ph, (W - 8) / pw);
  const T = L.tierInfo(st.tier);
  const openWeek = st.week;

  const ov = new PIXI.Container();
  ov.addChild(makeDim(0.66));
  const box = new PIXI.Container();
  box.position.set(W / 2, H / 2);
  ov.addChild(box);
  panelOpen = ov;

  const timers = [];
  const tickers = [];
  let wheelFn = null;
  let closed = false;
  const cleanup = () => {
    timers.forEach(clearInterval);
    tickers.forEach((f) => G.app.ticker.remove(f));
    if (wheelFn) G.app.view.removeEventListener('wheel', wheelFn);
    wheelFn = null;
  };
  const close = () => {
    if (closed) return;
    closed = true;
    cleanup();
    tween(ov, { alpha: 0 }, 170, {
      onDone: () => {
        if (!ov.destroyed) ov.destroy({ children: true });
        if (panelOpen === ov) panelOpen = null;
        if (opts.onClose) opts.onClose();
      },
    });
  };

  const Lx = -pw / 2, Tp = -ph / 2;
  box.addChild(makePanel(pw, ph, { border: T.color }));

  // ---------- header band ----------
  const short = ph < 480;
  const bandH = wide ? (short ? 78 : 104) : Math.min(112, ph * 0.17);
  const band = new PIXI.Graphics();
  band.beginFill(T.color);
  band.drawRoundedRect(Lx + 6, Tp + 6, pw - 12, bandH, 22);
  band.endFill();
  band.beginFill(darken(T.color, 0.18));
  band.drawRoundedRect(Lx + 6, Tp + 6 + bandH * 0.62, pw - 12, bandH * 0.38, 22);
  band.drawRect(Lx + 6, Tp + 6 + bandH * 0.62, pw - 12, bandH * 0.2);
  band.endFill();
  for (let i = 0; i < 16; i++) {
    band.beginFill(0xffffff, i % 3 ? 0.3 : 0.7);
    drawSparkle(band, Lx + 24 + ((i * 89) % (pw - 48)), Tp + 14 + ((i * 37) % Math.max(10, bandH - 20)), 2.5 + (i % 4));
    band.endFill();
  }
  box.addChild(band);
  const bsz = Math.min(bandH * 0.86, 92);
  const badge = leagueBadge(st.tier, bsz);
  badge.position.set(Lx + 18 + bsz * 0.55, Tp + 6 + bandH / 2 + 2);
  box.addChild(badge);
  animateBadge(badge);
  tween(badge.scale, { x: 1.06, y: 1.06 }, 900, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
  const hx = Lx + 30 + bsz * 1.1;
  const hw = pw - (hx - Lx) - 56;
  const title = txt(`${T.name.toUpperCase()} LEAGUE`, wide && !short ? 28 : 22, 0xffffff, { stroke: darken(T.color, 0.5), thick: 5, ax: 0, maxW: hw });
  title.position.set(hx, Tp + 6 + bandH * 0.3);
  box.addChild(title);
  const timer = txt('', 13, 0xffffff, { stroke: darken(T.color, 0.55), thick: 3, ax: 0, weight: '800' });
  timer.position.set(hx, Tp + 6 + bandH * 0.55);
  box.addChild(timer);
  const rule = txt(st.tier === 0 ? `Top ${L.ZONE} move up · nobody drops out of Bronze`
    : st.tier === L.TOP ? `Top ${L.ZONE} are champions · bottom ${L.ZONE} move down`
      : `Top ${L.ZONE} move up · bottom ${L.ZONE} move down`, 11, lighten(T.color, 0.8), { ax: 0, weight: '800', maxW: hw });
  rule.position.set(hx, Tp + 6 + bandH * 0.8);
  box.addChild(rule);
  const setTimer = () => { if (!timer.destroyed) { timer.text = `Week ends in ${L.timeLeftStr(L.weekLeft())}`; if (timer.width > hw) timer.scale.set(hw / (timer.width / timer.scale.x)); } };
  setTimer();
  const x = iconButton('close', 38, darken(T.color, 0.3), () => { sfx('tap'); close(); });
  x.position.set(-Lx - 28, Tp + 30);
  box.addChild(x);

  // ---------- columns ----------
  const top = Tp + 6 + bandH + 8;
  const colW = wide ? Math.min(320, pw * 0.4) : pw;
  const listX = wide ? Lx + colW : Lx;
  const listW = wide ? pw - colW - 14 : pw;

  // tier ladder
  const ladder = new PIXI.Container();
  const lw = colW - 40;
  const step = lw / (L.TIERS.length - 1);
  const line = new PIXI.Graphics();
  line.lineStyle({ width: 4, color: 0xe8d3e2 });
  line.moveTo(-lw / 2, 0); line.lineTo(lw / 2, 0);
  line.lineStyle({ width: 4, color: T.color });
  line.moveTo(-lw / 2, 0); line.lineTo(-lw / 2 + step * st.tier, 0);
  ladder.addChild(line);
  const bmax = Math.min(34, step * 0.92);
  L.TIERS.forEach((tt, i) => {
    const bb = leagueBadge(i, i === st.tier ? bmax * 1.3 : bmax * 0.86);
    bb.position.set(-lw / 2 + i * step, 0);
    if (i > Math.max(st.bestTier || 0, st.tier)) bb.alpha = 0.38;
    ladder.addChild(bb);
    if (i === st.tier) {
      const you = txt('YOU', 9, 0xffffff, { stroke: darken(T.color, 0.5), thick: 3 });
      you.position.set(bb.x, bmax * 0.88);
      ladder.addChild(you);
    }
  });
  const ladderY = top + (wide ? 34 : 26);
  ladder.position.set(wide ? Lx + colW / 2 : 0, ladderY);
  box.addChild(ladder);

  // info lines
  const infoX = wide ? Lx + colW / 2 : 0;
  let infoY = ladderY + (wide ? 44 : 38);
  const infoW = colW - 30;
  const boostStr = (b) => (b > 0 ? `⚡ ×2 Glam Points on your next ${b} round${b > 1 ? 's' : ''} today` : '⚡ Daily ×2 boost used · back tomorrow');
  const boost = L.boostLeft();
  const boostT = txt(boostStr(boost), 12, boost > 0 ? 0xd9480f : 0x9a8aa8, { weight: '800', maxW: infoW });
  boostT.position.set(infoX, infoY);
  let shownBoost = boost;
  const setBoost = () => { // (a new day refills the boost while the panel is open)
    const b = L.boostLeft();
    if (b === shownBoost || boostT.destroyed) return;
    shownBoost = b;
    boostT.text = boostStr(b);
    boostT.style.fill = b > 0 ? 0xd9480f : 0x9a8aa8;
    boostT.scale.set(1);
    if (boostT.width > infoW) boostT.scale.set(infoW / boostT.width);
  };
  box.addChild(boostT);
  infoY += 18;
  const whoT = txt('', 11, 0x9a6ab0, { weight: '800', maxW: infoW });
  whoT.position.set(infoX, infoY);
  box.addChild(whoT);
  const setWho = () => {
    if (whoT.destroyed) return;
    const real = L.realCount();
    whoT.text = real > 0 ? `${real} real player${real > 1 ? 's' : ''} + Glam Squad rivals (in-game stylists)` : 'Your rivals are the Glam Squad: in-game stylists';
    whoT.scale.set(1);
    if (whoT.width > infoW) whoT.scale.set(infoW / whoT.width);
  };
  setWho();
  infoY += 14;

  // ---------- standings list ----------
  const listTop = wide ? top + 4 : infoY + 10;
  const footH = wide ? 0 : 64;
  const listBottom = ph / 2 - 10 - footH;
  const vpH = Math.max(80, listBottom - listTop);
  const vpW = listW - 24;
  const vp = new PIXI.Container();
  vp.position.set(listX + 12, listTop);
  box.addChild(vp);
  const vpMask = new PIXI.Graphics();
  vpMask.beginFill(0xffffff); vpMask.drawRoundedRect(0, 0, vpW, vpH, 14); vpMask.endFill();
  vp.addChild(vpMask);
  const vpBg = new PIXI.Graphics();
  vpBg.beginFill(0xfbf3f9); vpBg.drawRoundedRect(0, 0, vpW, vpH, 14); vpBg.endFill();
  vp.addChildAt(vpBg, 0);
  const content = new PIXI.Container();
  content.mask = vpMask;
  vp.addChild(content);
  const bar = new PIXI.Graphics();
  vp.addChild(bar);

  const RH = 46, DIV = 26;
  let contentH = 0, myY = 0, scrollY = 0, liveDots = [];
  const maxScroll = () => Math.max(0, contentH - vpH);
  const applyScroll = () => {
    scrollY = Math.max(0, Math.min(maxScroll(), scrollY));
    content.y = -scrollY;
    bar.clear();
    if (maxScroll() > 0) {
      const bh = Math.max(30, (vpH * vpH) / contentH);
      const by = (scrollY / maxScroll()) * (vpH - bh);
      bar.beginFill(T.color, 0.55);
      bar.drawRoundedRect(vpW - 6, by + 2, 4, bh - 4, 2);
      bar.endFill();
    }
  };

  const divider = (y, label, color, up) => {
    const g = new PIXI.Graphics();
    g.lineStyle({ width: 2, color, alpha: 0.7 });
    for (let xx = 10; xx < vpW - 10; xx += 12) { g.moveTo(xx, y + DIV / 2); g.lineTo(xx + 6, y + DIV / 2); }
    content.addChild(g);
    const t = txt(`${up ? '▲' : '▼'} ${label} ${up ? '▲' : '▼'}`, 11, 0xffffff, { stroke: 0x000000, thick: 0, style: { letterSpacing: 1 } });
    const tw = t.width + 18;
    const pg = new PIXI.Graphics();
    pg.beginFill(color); pg.drawRoundedRect(-tw / 2, -9, tw, 18, 9); pg.endFill();
    const pill = new PIXI.Container();
    pill.addChild(pg, t);
    pill.position.set(vpW / 2, y + DIV / 2);
    content.addChild(pill);
  };

  const renderRows = () => {
    content.removeChildren().forEach((ch) => ch.destroy({ children: true }));
    liveDots = [];
    const rows = L.standings();
    let y = 6;
    const upLabel = st.tier === L.TOP ? 'CHAMPIONS' : `PROMOTION ZONE · ${L.tierInfo(st.tier + 1).name.toUpperCase()}`;
    rows.forEach((row, i) => {
      if (i === L.ZONE) { divider(y, upLabel, st.tier === L.TOP ? GOLD : GREEN, true); y += DIV; }
      if (i === L.GROUP_SIZE - L.ZONE && st.tier > 0) { divider(y, `DEMOTION ZONE · ${L.tierInfo(st.tier - 1).name.toUpperCase()}`, RED, false); y += DIV; }
      const zone = L.zoneFor(row.rank, st.tier);
      const you = row.kind === 'you';
      const rw = vpW - 16;
      const c = new PIXI.Container();
      c.position.set(8, y);
      const g = new PIXI.Graphics();
      const fill = you ? 0xffefc2 : zone === 'up' ? (st.tier === L.TOP ? 0xfff4d6 : 0xe4f8ee) : zone === 'down' ? 0xffe8ec : 0xffffff;
      g.beginFill(fill);
      g.drawRoundedRect(0, 0, rw, RH - 6, 12);
      g.endFill();
      g.lineStyle({ width: you ? 2.5 : 1.5, color: you ? GOLD : zone === 'up' ? lighten(GREEN, 0.4) : zone === 'down' ? lighten(RED, 0.45) : 0xf0d6e6 });
      g.drawRoundedRect(0, 0, rw, RH - 6, 12);
      g.lineStyle(0);
      c.addChild(g);
      const cy = (RH - 6) / 2;
      if (row.rank <= 3) {
        const m = makeIcon('medal', 24, [0xf5c518, 0xb8c2d0, 0xd08a4e][row.rank - 1]);
        m.position.set(20, cy);
        c.addChild(m);
      } else {
        const rk = txt(`${row.rank}`, 15, you ? 0xb07800 : 0x9a8aa8);
        rk.position.set(20, cy);
        c.addChild(rk);
      }
      const face = faceFor(row, 15);
      face.position.set(54, cy);
      c.addChild(face);
      const nm = txt(row.name, 15, you ? 0xb05a00 : PALETTE.text, { ax: 0, maxW: rw - 190 });
      nm.position.set(76, cy - 8);
      c.addChild(nm);
      const rb = squadRibbon(you, 8, row.kind === 'real');
      rb.position.set(76 + rb.width / 2, cy + 10);
      c.addChild(rb);
      const sub = row.kind === 'rival' ? row.title : row.kind === 'you' ? (row.title || '') : '';
      if (sub) {
        const stt = txt(sub, 10, 0xa88aa8, { ax: 0, weight: '800', maxW: Math.max(20, rw - 190 - rb.width) });
        stt.position.set(76 + rb.width + 5, cy + 10);
        c.addChild(stt);
      }
      const gp = txt(fmt(row.gp), 17, you ? 0xb05a00 : PALETTE.purple, { ax: 1 });
      gp.position.set(rw - 34, cy - 1);
      c.addChild(gp);
      const gpl = txt('GP', 10, 0xb9a8b8, { ax: 1, weight: '800' });
      gpl.position.set(rw - 12, cy + 1);
      c.addChild(gpl);
      if (row.live) {
        const dot = new PIXI.Graphics();
        dot.beginFill(GREEN); dot.drawCircle(0, 0, 4); dot.endFill();
        dot.position.set(rw - 40 - gp.width - 8, cy);
        c.addChild(dot);
        liveDots.push(dot);
      }
      content.addChild(c);
      if (you) myY = y;
      y += RH;
    });
    contentH = y + 4;
    applyScroll();
    return rows;
  };
  let sig = '';
  const rowsNow = renderRows();
  sig = rowsNow.map((r) => r.id + r.gp).join();

  // scroll: drag + wheel; start at the top, then glide to your row
  let drag = null;
  vp.eventMode = 'static';
  vp.hitArea = new PIXI.Rectangle(0, 0, vpW, vpH);
  vp.on('pointerdown', (e) => { drag = { y: e.global.y / G.S, s: scrollY }; });
  vp.on('globalpointermove', (e) => { if (drag) { scrollY = drag.s - (e.global.y / G.S - drag.y) / fit; applyScroll(); } });
  const endDrag = () => { drag = null; };
  vp.on('pointerup', endDrag);
  vp.on('pointerupoutside', endDrag);
  wheelFn = (ev) => { if (ov.destroyed || content.destroyed) return; scrollY += ev.deltaY * 0.6; applyScroll(); };
  G.app.view.addEventListener('wheel', wheelFn, { passive: true });
  const target = Math.max(0, Math.min(maxScroll(), myY - vpH / 2 + RH / 2));
  if (target > 0) {
    const sObj = { v: 0 };
    tween(sObj, { v: target }, 900, { delay: 450, ease: Ease.quadInOut, onUpdate: () => { if (!drag && !content.destroyed) { scrollY = sObj.v; applyScroll(); } } });
  }
  // live dots pulse
  const pulseTick = () => {
    if (ov.destroyed) { cleanup(); return; } // the scene changed under the panel
    const a = 0.45 + 0.55 * Math.abs(Math.sin(performance.now() / 380));
    for (const d of liveDots) if (!d.destroyed) d.alpha = a;
  };
  G.app.ticker.add(pulseTick);
  tickers.push(pulseTick);

  // live updates: rivals keep playing while the panel is open
  const refresh = () => {
    if (ov.destroyed) { cleanup(); return; }
    if (L.leagueState().week !== openWeek) {
      // the week ended while the panel was open: rebuild it for the new week
      // (new tier, rewards and boost line), keeping the same onClose
      closed = true;
      cleanup();
      if (panelOpen === ov) panelOpen = null;
      ov.destroy({ children: true });
      openLeaguePanel(scene, opts);
      return;
    }
    setTimer();
    setBoost();
    setWho();
    const rows = L.standings();
    const s2 = rows.map((r) => r.id + r.gp).join();
    if (s2 !== sig) { sig = s2; renderRows(); }
  };
  timers.push(setInterval(refresh, 10000));
  L.syncOnline(st.joined).then((changed) => { if (changed) refresh(); });

  // ---------- rewards ----------
  const nextName = st.tier < L.TOP ? L.tierInfo(st.tier + 1).name : null;
  const prevName = st.tier > 0 ? L.tierInfo(st.tier - 1).name : null;
  const rewardLines = () => {
    const r1 = L.rewardFor(st.tier, 1), r2 = L.rewardFor(st.tier, 2), r3 = L.rewardFor(st.tier, 3);
    const r5 = L.rewardFor(st.tier, 5), r10 = L.rewardFor(st.tier, 10), r20 = L.rewardFor(st.tier, 20);
    return [
      { medal: 0xf5c518, head: '#1', text: `${fmt(r1.coins)} coins + Glam Capsule + ${r1.dust} Dust` },
      { medal: 0xb8c2d0, head: '#2', text: `${fmt(r2.coins)} coins + ${r2.dust} Dust` },
      { medal: 0xd08a4e, head: '#3', text: `${fmt(r3.coins)} coins + ${r3.dust} Dust` },
      { color: st.tier === L.TOP ? GOLD : GREEN, head: '#4-5', text: `${fmt(r5.coins)} coins${nextName ? ` · move up to ${nextName}` : ' · champion bonus'}` },
      { color: 0xb9a8b8, head: `#6-${L.GROUP_SIZE - L.ZONE}`, text: `${fmt(r10.coins)} coins` },
      { color: prevName ? RED : 0xb9a8b8, head: `#${L.GROUP_SIZE - L.ZONE + 1}-${L.GROUP_SIZE}`, text: `${fmt(r20.coins)} coins${prevName ? ` · move down to ${prevName}` : ''}` },
    ];
  };
  const drawRewards = (parent, x0, y0, w, rowH) => {
    rewardLines().forEach((ln, i) => {
      const y = y0 + i * rowH;
      const g = new PIXI.Graphics();
      g.beginFill(i % 2 ? 0xfdf6fb : 0xfaeef7);
      g.drawRoundedRect(x0, y - rowH / 2 + 2, w, rowH - 4, 10);
      g.endFill();
      parent.addChild(g);
      if (ln.medal) {
        const m = makeIcon('medal', 20, ln.medal);
        m.position.set(x0 + 16, y);
        parent.addChild(m);
      } else {
        const d = new PIXI.Graphics();
        d.beginFill(ln.color); d.drawCircle(0, 0, 6); d.endFill();
        d.position.set(x0 + 16, y);
        parent.addChild(d);
      }
      const h = txt(ln.head, 12, PALETTE.text, { ax: 0 });
      h.position.set(x0 + 32, y);
      parent.addChild(h);
      const t = txt(ln.text, 11, 0x9a6ab0, { ax: 0, weight: '800', maxW: w - 86 });
      t.position.set(x0 + 76, y);
      parent.addChild(t);
    });
  };
  const playBtn = (w, h, label = 'Earn points!') => makeButton(label, {
    w, h, color: PALETTE.pink, fontSize: Math.min(20, h * 0.4), icon: 'star',
    onTap: async () => {
      close();
      const { GameHubScene } = await import('./scenes/gamehub.js');
      if (!(G.scene instanceof GameHubScene)) G.go(GameHubScene);
    },
  });

  const openRewards = () => {
    // rewards sheet over the panel
    const sheet = new PIXI.Container();
    const rowH = Math.max(28, Math.min(38, (ph - 140) / 6));
    const sw = Math.min(420, pw - 30), sh = 6 * rowH + 124; // room for the button under the last row
    const dim = new PIXI.Graphics();
    dim.beginFill(0x1a0a2e, 0.35); dim.drawRoundedRect(Lx, Tp, pw, ph, 28); dim.endFill();
    dim.eventMode = 'static';
    sheet.addChild(dim);
    sheet.addChild(makePanel(sw, sh, { border: GOLD }));
    const st2 = txt('WEEK-END REWARDS', 16, darken(GOLD, 0.2), { style: { letterSpacing: 2 } });
    st2.position.set(0, -sh / 2 + 26);
    sheet.addChild(st2);
    const sub = txt(`${T.name} League · paid when the week ends`, 11, 0x9a6ab0, { weight: '800', maxW: sw - 40 });
    sub.position.set(0, -sh / 2 + 46);
    sheet.addChild(sub);
    drawRewards(sheet, -sw / 2 + 12, -sh / 2 + 62 + rowH / 2, sw - 24, rowH);
    const shut = () => { if (!sheet.destroyed) sheet.destroy({ children: true }); };
    const ok = makeButton('Got it', { w: 140, h: 42, color: GOLD, fontSize: 18, onTap: shut });
    ok.position.set(0, sh / 2 - 28);
    sheet.addChild(ok);
    dim.on('pointertap', shut);
    box.addChild(sheet);
    sheet.scale.set(0.8);
    tween(sheet.scale, { x: 1, y: 1 }, 260, { ease: Ease.backOut });
  };
  const rewardsBtn = (w, h) => makeButton('Rewards', { w, h, color: GOLD, fontSize: Math.min(17, h * 0.38), icon: 'gift', onTap: openRewards });

  const roomForList = wide && (ph / 2 - 76) - (infoY + 36) >= 6 * 24;
  if (wide && !roomForList) {
    // short landscape screens: two buttons instead of the reward list
    const bw = (colW - 36) / 2;
    const rb = rewardsBtn(bw, 46);
    rb.position.set(Lx + 12 + bw / 2, ph / 2 - 36);
    box.addChild(rb);
    const pb = playBtn(bw + 6, 46, 'Play!');
    pb.position.set(Lx + 24 + bw * 1.5, ph / 2 - 36);
    box.addChild(pb);
  } else if (wide) {
    const ry = infoY + 22;
    const head = txt('WEEK-END REWARDS', 12, T.color === 0x98a6bb ? 0x6a778c : darken(T.color, 0.15), { style: { letterSpacing: 2 } });
    head.position.set(Lx + colW / 2, ry);
    box.addChild(head);
    const rowH = Math.max(24, Math.min(32, (ph / 2 - 80 - (ry + 16)) / 6));
    drawRewards(box, Lx + 14, ry + 14 + rowH / 2, colW - 22, rowH);
    const pb = playBtn(Math.min(230, colW - 40), 52);
    pb.position.set(Lx + colW / 2, ph / 2 - 40);
    box.addChild(pb);
  } else {
    const pb = playBtn(Math.min(200, pw * 0.5), 50);
    pb.position.set(pw * 0.2, ph / 2 - 40);
    box.addChild(pb);
    const rbBtn = rewardsBtn(Math.min(140, pw * 0.34), 46);
    rbBtn.position.set(-pw * 0.26, ph / 2 - 40);
    box.addChild(rbBtn);
  }

  box.scale.set(fit * 0.8);
  tween(box.scale, { x: fit, y: fit }, 340, { ease: Ease.backOut });
  ov.alpha = 0;
  tween(ov, { alpha: 1 }, 200);
  scene.root.addChild(ov);
  keepOnTop(scene, ov);
  return ov;
}

// ------------------------------ week results ------------------------------

function swatchFor(it, r) {
  const c = new PIXI.Container();
  const main = it.p && it.p.c1 != null ? it.p.c1 : 0xffc0dd;
  const g = new PIXI.Graphics();
  g.beginFill(lighten(main, 0.55)); g.drawCircle(0, 0, r); g.endFill();
  g.lineStyle({ width: 2.5, color: darken(main, 0.1), alpha: 0.7 }); g.drawCircle(0, 0, r);
  c.addChild(g);
  const meta = CATS.find((cc) => cc.id === it.cat);
  const pale = ((main >> 16) & 255) + ((main >> 8) & 255) + (main & 255) > 700;
  c.addChild(makeIcon(meta ? meta.icon : 'dress', r * 1.3, pale ? darken(main, 0.22) : main));
  return c;
}

export function openResultPopup(scene, done) {
  const st = L.leagueState();
  const p = st.pending;
  if (!p || !scene.root || scene.root.destroyed) { done(); return; }
  holdToasts(true, 60000);
  const W = G.W, H = G.H;
  const from = L.tierInfo(p.from), to = L.tierInfo(p.to);
  const ov = new PIXI.Container();
  ov.addChild(makeDim(0.74));
  // phones in landscape: badge on the left, standings + rewards on the right
  const land = W > H * 1.2 && H < 600 && W >= 600;
  const pw = land ? Math.min(740, W - 20) : Math.min(400, W - 20);
  const ph = land ? 384 : 600 + (p.rank > 3 ? 34 : 0); // room for your own row under the top 3
  const cw = land ? pw / 2 : pw;
  const lx = land ? -pw / 4 : 0, rx = land ? pw / 4 - 6 : 0;
  const fit = Math.min(1, (H - 10) / ph, (W - 10) / pw);
  const box = new PIXI.Container();
  box.position.set(W / 2, H / 2);
  ov.addChild(box);
  const Tp = -ph / 2;
  const frame = makePanel(pw, ph, { border: to.color });
  box.addChild(frame);

  const up = p.result === 'up', down = p.result === 'down';
  const kick = txt('WEEK RESULTS', 13, to.color === 0x98a6bb ? 0x6a778c : to.color, { style: { letterSpacing: 4 } });
  kick.position.set(lx, Tp + 26);
  box.addChild(kick);
  const head = txt(up ? 'PROMOTED!' : down ? 'New week, new chance' : p.rank === 1 ? 'WINNER!' : 'Week complete!', 30, 0xffffff, { stroke: darken(up ? to.color : from.color, 0.45), thick: 6, maxW: cw - 40 });
  head.position.set(lx, Tp + 60);
  box.addChild(head);
  const sub = txt(`You finished #${p.rank} of ${L.GROUP_SIZE} in ${from.name} League · ${fmt(p.gp)} GP`, 13, PALETTE.text, { weight: '800', maxW: cw - 30 });
  sub.position.set(lx, Tp + 92);
  box.addChild(sub);

  // badge stage
  const stageY = Tp + 190;
  const glow = new PIXI.Graphics();
  glow.beginFill(lighten(from.color, 0.6), 0.6); glow.drawCircle(0, 0, 82); glow.endFill();
  glow.position.set(lx, stageY);
  box.addChild(glow);
  const stage = new PIXI.Container();
  stage.position.set(lx, stageY);
  box.addChild(stage);
  let badge = leagueBadge(p.from, 120);
  stage.addChild(badge);
  animateBadge(badge);
  badge.scale.set(0);
  tween(badge.scale, { x: 1, y: 1 }, 420, { ease: Ease.backOut, delay: 150 });
  const verdict = txt(`${from.name} League`, 17, darken(from.color, 0.2), { maxW: cw - 40 });
  verdict.position.set(lx, stageY + 92);
  box.addChild(verdict);

  const swap = () => {
    if (ov.destroyed) return;
    if (up || down) {
      const old = badge;
      const nb = leagueBadge(p.to, 120);
      animateBadge(nb);
      stage.addChild(nb);
      if (up) {
        tween(old, { rotation: 0.25 }, 80, { yoyo: true, repeat: 3 });
        const flash = new PIXI.Graphics();
        flash.beginFill(0xffffff); flash.drawCircle(0, 0, 70); flash.endFill();
        flash.scale.set(0.2);
        stage.addChild(flash);
        nb.scale.set(0);
        setTimeout(() => {
          if (ov.destroyed) return;
          tween(old.scale, { x: 0, y: 0 }, 220, { ease: Ease.quadIn, onDone: () => !old.destroyed && old.destroy({ children: true }) });
          tween(flash.scale, { x: 2.2, y: 2.2 }, 380, { ease: Ease.quadOut });
          tween(flash, { alpha: 0 }, 420, { onDone: () => !flash.destroyed && flash.destroy() });
          tween(nb.scale, { x: 1.18, y: 1.18 }, 420, { delay: 160, ease: Ease.backOut, onDone: () => tween(nb.scale, { x: 1, y: 1 }, 300, { ease: Ease.quadOut }) });
          glow.clear(); glow.beginFill(lighten(to.color, 0.5), 0.7); glow.drawCircle(0, 0, 86); glow.endFill();
          tween(glow.scale, { x: 1.12, y: 1.12 }, 900, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
          const gp = box.toGlobal(new PIXI.Point(lx, stageY));
          sparkleBurst(gp.x / G.S, gp.y / G.S, { n: 26, power: 1.4 });
          confetti(G.W, 90);
          sfx('fanfare');
          happytime();
          verdict.text = `Welcome to ${to.name} League!`;
          verdict.style.fill = darken(to.color, 0.2);
          verdict.scale.set(1);
          if (verdict.width > cw - 40) verdict.scale.set((cw - 40) / verdict.width);
        }, 380);
      } else {
        nb.y = -130; nb.alpha = 0;
        tween(old, { y: 60, alpha: 0 }, 420, { ease: Ease.quadIn, onDone: () => !old.destroyed && old.destroy({ children: true }) });
        tween(nb, { y: 0, alpha: 1 }, 700, { delay: 250, ease: Ease.bounceOut });
        sfx('whoosh');
        glow.clear(); glow.beginFill(lighten(to.color, 0.6), 0.6); glow.drawCircle(0, 0, 82); glow.endFill();
        verdict.text = `${to.name} League · you'll climb back!`;
        verdict.style.fill = darken(to.color, 0.2);
        verdict.scale.set(1);
        if (verdict.width > cw - 40) verdict.scale.set((cw - 40) / verdict.width);
      }
      badge = nb;
    } else {
      tween(badge.scale, { x: 1.15, y: 1.15 }, 180, { yoyo: true, ease: Ease.quadOut });
      sfx(p.rank <= 3 ? 'perfect' : 'good');
      if (p.rank <= 3) { confetti(G.W, 50); happytime(); }
      verdict.text = p.rank <= L.ZONE && p.to === L.TOP ? `${to.name} Champion!` : `You stay in ${to.name} League`;
      verdict.scale.set(1);
      if (verdict.width > cw - 40) verdict.scale.set((cw - 40) / verdict.width);
    }
  };
  setTimeout(swap, 900);

  // final top 3 (+ you)
  let y = land ? Tp + 32 : stageY + 126;
  const ft = txt('FINAL STANDINGS', 11, 0x9a6ab0, { style: { letterSpacing: 2 } });
  ft.position.set(rx, y);
  box.addChild(ft);
  y += 22;
  const entries = (p.top || []).map((e, i) => ({ ...rowLike(e), gp: e.gp, rank: i + 1 }));
  if (p.rank > 3) entries.push({ id: 'me', name: 'You', kind: 'you', color: PALETTE.pink, gp: p.gp, rank: p.rank });
  const rw = cw - 50;
  entries.forEach((e, i) => {
    const ry = y + i * 34;
    const g = new PIXI.Graphics();
    g.beginFill(e.kind === 'you' ? 0xffefc2 : 0xfaf1f8);
    g.drawRoundedRect(rx - rw / 2, ry - 15, rw, 30, 10);
    g.endFill();
    box.addChild(g);
    if (e.rank <= 3) {
      const m = makeIcon('medal', 20, [0xf5c518, 0xb8c2d0, 0xd08a4e][e.rank - 1]);
      m.position.set(rx - rw / 2 + 16, ry);
      box.addChild(m);
    } else {
      const rk = txt(`#${e.rank}`, 12, 0xb07800);
      rk.position.set(rx - rw / 2 + 16, ry);
      box.addChild(rk);
    }
    const f = faceFor(e, 12);
    f.position.set(rx - rw / 2 + 44, ry);
    box.addChild(f);
    const nm = txt(e.name, 14, e.kind === 'you' ? 0xb05a00 : PALETTE.text, { ax: 0, maxW: rw - 150 });
    nm.position.set(rx - rw / 2 + 62, ry);
    box.addChild(nm);
    const g2 = txt(`${fmt(e.gp)} GP`, 13, PALETTE.purple, { ax: 1 });
    g2.position.set(rx + rw / 2 - 10, ry);
    box.addChild(g2);
  });
  y += entries.length * 34 + 8;

  // rewards
  const rew = p.reward;
  const slots = [{ icon: 'coin', label: `+${fmt(rew.coins)}`, color: 0xc78a00 }];
  if (rew.dust > 0) slots.push({ icon: 'sparkle', iconColor: 0xb48cff, label: `+${rew.dust} Dust`, color: 0x8a5ad0 });
  if (rew.capsule) slots.push({ icon: 'capsule', iconColor: 0xff5f9e, label: 'Capsule', color: PALETTE.pink, capsule: true });
  const sw = Math.min(110, (cw - 40) / slots.length);
  const rewardY = y + 32;
  const slotViews = slots.map((sl, i) => {
    const c = new PIXI.Container();
    const g = new PIXI.Graphics();
    g.beginFill(0xfff6e0); g.drawRoundedRect(-sw / 2 + 4, -36, sw - 8, 72, 16); g.endFill();
    g.lineStyle({ width: 2, color: 0xffd98a }); g.drawRoundedRect(-sw / 2 + 4, -36, sw - 8, 72, 16);
    c.addChild(g);
    const ic = makeIcon(sl.icon, 30, sl.iconColor);
    ic.y = -10;
    c.addChild(ic);
    const t = txt(sl.label, 13, sl.color, { maxW: sw - 14 });
    t.y = 20;
    c.addChild(t);
    c.position.set(rx + (i - (slots.length - 1) / 2) * sw, rewardY);
    c.scale.set(0);
    tween(c.scale, { x: 1, y: 1 }, 320, { delay: 1500 + i * 140, ease: Ease.backOut });
    box.addChild(c);
    c.slot = sl;
    return c;
  });

  let stage2 = false, finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    L.dismissPending();
    tween(ov, { alpha: 0 }, 180, {
      onDone: () => {
        if (!ov.destroyed) ov.destroy({ children: true });
        holdToasts(false);
        if (scene.hud && !scene.hud.destroyed) { scene.hud.refresh(); addHudBadge(scene); }
        done();
      },
    });
  };
  let btn = null;
  const placeBtn = (label, color, fn) => {
    if (btn && !btn.destroyed) btn.destroy({ children: true });
    btn = makeButton(label, { w: Math.min(230, cw * 0.62), h: land ? 52 : 58, color, fontSize: 22, onTap: fn });
    btn.position.set(rx, ph / 2 - (land ? 40 : 46));
    box.addChild(btn);
    tween(btn.scale, { x: 1.05, y: 1.05 }, 600, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
  };
  placeBtn('Collect', to.color === 0x98a6bb ? 0x7a879c : to.color, () => {
    if (stage2) return;
    stage2 = true;
    const out = L.claimPending() || { coins: rew.coins, dust: 0, capsule: null };
    const g0 = box.toGlobal(new PIXI.Point(slotViews[0].x, rewardY));
    const hud = scene.hud && !scene.hud.destroyed ? scene.hud : null;
    const spot = hud ? hud.coinTarget() : { x: G.W - 100, y: 30 };
    coinFly(g0.x / G.S, g0.y / G.S, spot.x, spot.y, 12, () => { if (hud && !hud.destroyed) hud.bumpCoin(); });
    floatText(g0.x / G.S, g0.y / G.S - 40, `+${fmt(out.coins)}`, { size: 26, fill: 0xffe08a });
    const capView = slotViews.find((v) => v.slot.capsule);
    if (capView && out.capsule) {
      const it = out.capsule.item;
      capView.removeChildren().forEach((ch) => ch.destroy({ children: true }));
      const g = new PIXI.Graphics();
      g.beginFill(lighten(out.capsule.color, 0.75)); g.drawRoundedRect(-sw / 2 + 4, -36, sw - 8, 72, 16); g.endFill();
      g.lineStyle({ width: 2.5, color: out.capsule.color }); g.drawRoundedRect(-sw / 2 + 4, -36, sw - 8, 72, 16);
      capView.addChild(g);
      const s = swatchFor(it, 17);
      s.y = -12;
      capView.addChild(s);
      const nm = txt(out.capsule.dup ? `+${out.capsule.dust} Dust` : it.name, 10, darken(out.capsule.color, 0.3), { maxW: sw - 14 });
      nm.y = 14;
      capView.addChild(nm);
      const rr = txt(out.capsule.rarityName, 9, out.capsule.color, { maxW: sw - 14, weight: '800' });
      rr.y = 27;
      capView.addChild(rr);
      capView.scale.set(0.4);
      tween(capView.scale, { x: 1, y: 1 }, 380, { ease: Ease.backOut });
      const cg = box.toGlobal(new PIXI.Point(capView.x, rewardY));
      sparkleBurst(cg.x / G.S, cg.y / G.S, { n: 18 });
      sfx('rarityUp', out.capsule.rarity === 'legendary' ? 2 : out.capsule.rarity === 'epic' ? 1 : 0);
    } else {
      sfx('coin');
    }
    setTimeout(() => placeBtn(up ? 'Yay!' : 'Let\'s go!', PALETTE.pink, finish), 500);
  });
  const fitBox = () => { box.scale.set(fit * 0.7); tween(box.scale, { x: fit, y: fit }, 420, { ease: Ease.backOut }); };
  fitBox();
  ov.alpha = 0;
  tween(ov, { alpha: 1 }, 220);
  scene.root.addChild(ov);
  keepOnTop(scene, ov);
}

// ------------------------------ overtaken / last-day nudge ------------------------------

export function openNudgePopup(scene, info, done) {
  if (!scene.root || scene.root.destroyed) { done(); return; }
  const W = G.W, H = G.H;
  const s = L.myStanding();
  const T = L.tierInfo(s.tier);
  const ov = new PIXI.Container();
  ov.addChild(makeDim(0.66));
  const pw = Math.min(380, W - 20), ph = 336;
  const fit = Math.min(1, (H - 10) / ph, (W - 10) / pw);
  const box = new PIXI.Container();
  box.position.set(W / 2, H / 2);
  ov.addChild(box);
  box.addChild(makePanel(pw, ph, { border: T.color }));
  const Tp = -ph / 2;
  const passed = info.passed || [];
  let title;
  if (info.kind === 'passed') {
    title = passed.length === 1 ? `${passed[0].name} overtook you!`
      : passed.length === 2 ? `${passed[0].name} & ${passed[1].name} overtook you!`
        : `${passed[0].name} +${passed.length - 1} overtook you!`;
  } else {
    title = `Last day in ${T.name} League!`;
  }
  const kick = txt(`${T.name.toUpperCase()} LEAGUE · ENDS IN ${L.timeLeftStr(info.left).toUpperCase()}`, 11, T.color === 0x98a6bb ? 0x6a778c : T.color, { style: { letterSpacing: 2 }, maxW: pw - 90 });
  kick.position.set(0, Tp + 24);
  box.addChild(kick);
  const ht = txt(title, 22, 0xffffff, { stroke: darken(T.color, 0.45), thick: 5, maxW: pw - 30 });
  ht.position.set(0, Tp + 54);
  box.addChild(ht);

  // race strip: rivals zoom past your face
  const laneY = Tp + 128;
  const lane = new PIXI.Graphics();
  lane.beginFill(lighten(T.color, 0.8)); lane.drawRoundedRect(-pw / 2 + 20, laneY - 34, pw - 40, 68, 34); lane.endFill();
  box.addChild(lane);
  const meRow = { id: 'me', name: 'You', kind: 'you', color: PALETTE.pink };
  const me = faceFor(meRow, 22);
  me.position.set(-pw * 0.14, laneY);
  box.addChild(me);
  const rk = txt(`#${s.rank}`, 13, 0xffffff, { stroke: darken(PALETTE.pink, 0.4), thick: 3 });
  rk.position.set(me.x, laneY + 28);
  box.addChild(rk);
  if (info.kind === 'passed') {
    passed.slice(0, 3).forEach((r, i) => {
      const f = faceFor(r, 18);
      f.position.set(-pw / 2 + 50, laneY + 10);
      box.addChild(f);
      const tx = me.x + 62 + (Math.min(3, passed.length) - 1 - i) * 42;
      tween(f, { x: tx }, 650, { delay: 450 + i * 260, ease: Ease.cubicOut, onUpdate: (e) => { f.y = laneY + 10 - Math.sin(e * Math.PI) * 26; } });
      setTimeout(() => sfx('whoosh'), 450 + i * 260);
    });
    if (passed.length > 3) {
      const more = txt(`+${passed.length - 3}`, 15, darken(T.color, 0.3));
      more.position.set(me.x + 62 + 3 * 42 - 6, laneY + 10);
      more.alpha = 0;
      tween(more, { alpha: 1 }, 300, { delay: 1400 });
      box.addChild(more);
    }
  } else {
    // the stylist on the line you need to cross, with the gap in between
    const line = s.zone === 'down' ? s.rows[L.GROUP_SIZE - L.ZONE - 1] : s.rows[L.ZONE - 1];
    if (line && line.kind !== 'you') {
      const f = faceFor(line, 18);
      f.position.set(me.x + 120, laneY);
      box.addChild(f);
      const lr = txt(`#${line.rank}`, 12, 0xffffff, { stroke: darken(line.color, 0.4), thick: 3 });
      lr.position.set(f.x, laneY + 25);
      box.addChild(lr);
      const ar = new PIXI.Graphics();
      ar.lineStyle({ width: 3, color: darken(T.color, 0.15), cap: PIXI.LINE_CAP.ROUND });
      for (let xx = me.x + 30; xx < f.x - 30; xx += 10) { ar.moveTo(xx, laneY); ar.lineTo(xx + 5, laneY); }
      ar.moveTo(f.x - 30, laneY - 6); ar.lineTo(f.x - 24, laneY); ar.lineTo(f.x - 30, laneY + 6);
      box.addChild(ar);
      const gap = txt(`+${fmt(Math.max(1, line.gp - s.gp + 1))} GP`, 12, darken(T.color, 0.3));
      gap.position.set((me.x + f.x) / 2, laneY - 14);
      box.addChild(gap);
    }
    tween(me.scale, { x: 1.1, y: 1.1 }, 500, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
  }

  // what it takes
  const rows = s.rows;
  let need;
  if (s.zone === 'down') {
    const safe = rows[L.GROUP_SIZE - L.ZONE - 1];
    need = `${fmt(Math.max(1, safe.gp - s.gp + 1))} GP gets you out of the demotion zone`;
  } else if (s.rank > L.ZONE && s.tier < L.TOP) {
    need = `${fmt(s.toZone)} GP to reach the promotion zone`;
  } else if (s.ahead) {
    need = `${fmt(s.toNext)} GP to pass ${s.ahead.name}`;
  } else {
    need = 'You are #1. Keep your crown!';
  }
  const l1 = txt(`You're #${s.rank} in ${T.name} League now`, 15, PALETTE.text, { weight: '900', maxW: pw - 40 });
  l1.position.set(0, laneY + 62);
  box.addChild(l1);
  const l2 = txt(need, 13, s.zone === 'down' ? RED : 0x9a6ab0, { weight: '800', maxW: pw - 40 });
  l2.position.set(0, laneY + 84);
  box.addChild(l2);
  const boost = L.boostLeft();
  if (boost > 0) {
    const l3 = txt(`⚡ Your next ${boost} round${boost > 1 ? 's' : ''} today count double`, 12, 0xd9480f, { weight: '800', maxW: pw - 40 });
    l3.position.set(0, laneY + 104);
    box.addChild(l3);
  }

  let closed = false;
  // then() runs first (it may switch scenes); the popup queue goes on after it.
  // keepQueue: then() calls done() itself (the league panel, when it closes).
  const finish = (then, keepQueue = false) => {
    if (closed) return;
    closed = true;
    tween(ov, { alpha: 0 }, 160, {
      onDone: () => {
        if (!ov.destroyed) ov.destroy({ children: true });
        Promise.resolve()
          .then(() => (then ? then() : null))
          .catch((e) => console.warn('[league] nudge', e))
          .finally(() => { if (!keepQueue) done(); });
      },
    });
  };
  const go = makeButton(info.kind === 'passed' ? 'Win it back!' : 'Go for it!', {
    w: Math.min(200, pw * 0.55), h: 54, color: PALETTE.pink, fontSize: 20,
    onTap: () => finish(async () => { const { GameHubScene } = await import('./scenes/gamehub.js'); G.go(GameHubScene); }),
  });
  go.position.set(-pw * 0.17, ph / 2 - 42);
  box.addChild(go);
  tween(go.scale, { x: 1.06, y: 1.06 }, 560, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
  const see = makeButton('League', {
    w: Math.min(120, pw * 0.32), h: 48, color: T.color === 0x98a6bb ? 0x7a879c : T.color, fontSize: 17,
    onTap: () => finish(() => {
      const busy = panelOpen && !panelOpen.destroyed;
      const pan = !busy && scene.root && !scene.root.destroyed ? openLeaguePanel(scene, { onClose: () => { if (scene.buildSideButtons) scene.buildSideButtons(); done(); } }) : null;
      if (!pan) done();
    }, true),
  });
  see.position.set(pw * 0.3, ph / 2 - 42);
  box.addChild(see);
  const x = iconButton('close', 34, 0xb9a8b8, () => finish(null));
  x.position.set(pw / 2 - 24, Tp + 24);
  box.addChild(x);

  box.scale.set(fit * 0.7);
  tween(box.scale, { x: fit, y: fit }, 380, { ease: Ease.backOut });
  ov.alpha = 0;
  tween(ov, { alpha: 1 }, 200);
  scene.root.addChild(ov);
  keepOnTop(scene, ov);
}
