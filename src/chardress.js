// Character DRESSES and SHOES in the flat-cute "sticker" style. Used by
// src/character.js (buildDress / drawShoes / drawBareToes).
//
// Every piece is drawn in the girl's own figure units (origin = ground between
// the feet, y up is negative) on the anchors of charkit.js (GEO, NECK_Y, WAIST).
//
// SKIRTS are parametric surfaces P(t, v) (STYLE.md §6.2): t in [0,1] runs left
// to right, v in [0,1] from the waist (y -182, half-width 26) to the hem.
//   x = (2t-1)·w(v) + cx(v)
//   y = top + (hem-top)·v + sag·(1-(2t-1)²)·v² + panel scallop near the hem
// The silhouette, folds (lines of constant t), satin streak, hem trims and
// EVERY deco are placed in (t, v) and mapped through P, so patterns follow the
// silhouette of every style and can never spill over the legs or past the hem.
// No masks are used.
//
// buildDress(p) -> {
//   front:  Container for the upper-body container (petticoat, skirt, bodice,
//           waist band, collar / straps / neckline trims, bodice motifs),
//   back:   Graphics or null, drawn BEHIND the legs with the upper body's
//           transform (high-low back panel),
//   skirt:  the skirt Container (pivot at the waist) for charUpdate's sway
//           (ball / gown only, else null),
//   long:   true when the hem hides the feet (ball, gown, mermaid) -> toe caps,
//   sleeve(g, s, poseName): draws side s's sleeve / puff over that arm (call
//           it after the arm, in the same layer as the arm).
// }
// drawShoes(p, toeCaps) -> Graphics (both feet; toe caps peeking in front of
//   a long hem when toeCaps is true).
// drawBareToes(skin) -> Graphics (bare toes in front of a long hem).
//
// Rules (STYLE.md §4): one shade + one highlight per shape, a tinted outline
// (outlineOf, never black), outline width getLW() (small trims LW*0.75).
// "Printed" decos have no outline; appliqués (roses, bows, pearls) do.

import { starPoints } from './util.js';
import {
  NECK_Y, WAIST, GEO, ARM_POSES,
  M, ell, sym, rotPts,
  shape, skinShape, stroke, polyline, sparkle, heart,
  outlineOf, shadeOf, hiOf, skinHi, lum, mix, darken, lighten, getLW, hashStr,
} from './charkit.js';

const WHITE = 0xffffff;
const GOLD = 0xffd35c;
const TOP = WAIST + 2; // -182 skirt top

// ------------------------------------------------------------------ small helpers
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const smooth = (x) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
/** First colour that reads on the fabric (luminance gap), else a darker shade of it. */
function ink(c1, prefs, gap = 0.2, fallback) {
  for (const c of prefs) if (Math.abs(lum(c) - lum(c1)) >= gap) return c;
  if (fallback !== undefined) return fallback;
  return lum(c1) > 0.6 ? darken(c1, 0.32) : lighten(c1, 0.55);
}
const L = () => getLW();

// ------------------------------------------------------------------ skirt surface
function mermaidW(v) {
  if (v < 0.2) return 26 + 11 * Math.sin((v / 0.2) * Math.PI / 2);   // waist -> hips (37)
  if (v < 0.56) return 37 - 2 * ((v - 0.2) / 0.36);                    // fitted to the knee (35)
  return 35 + 52 * Math.pow((v - 0.56) / 0.44, 1.7);                   // fin flare (87)
}

/** Skirt frames (STYLE.md §6.2). k = deco column growth (5 short, 8 long). */
const SKIRTS = {
  mini: { hem: -104, w: (v) => 26 + 42 * (1 - Math.pow(1 - v, 1.4)), sag: 6, panels: 8, amp: 2.5, folds: 5, rows: 3, k: 5 },
  aline: { hem: -64, w: (v) => 26 + 58 * (1 - Math.pow(1 - v, 1.5)), sag: 8, panels: 7, amp: 4.5, folds: 3, rows: 4, k: 5 },
  tutu: { hem: -128, w: (v) => 26 + 72 * (1 - Math.pow(1 - v, 2.4)), sag: 8, panels: 10, amp: 5.5, folds: 0, rows: 2, k: 6 },
  ball: { hem: -18, w: (v) => 26 + 80 * (1 - Math.pow(1 - v, 2.3)), sag: 8, panels: 6, amp: 7, folds: 6, rows: 4, k: 7 },
  gown: { hem: -8, w: (v) => 26 + 20 * v + 34 * v * v * v, sag: 5, panels: 5, amp: 3, folds: 4, rows: 4, k: 6 },
  mermaid: { hem: -11, w: mermaidW, cx: (v) => 3 * smooth(v / 0.5), sag: 4, panels: 5, amp: 8, folds: 0, rows: 5, k: 6 },
  // high-low front: short in the middle, the hem falls toward the sides (negative sag)
  highlow: { hem: -46, w: (v) => 26 + 46 * (1 - Math.pow(1 - v, 1.5)), sag: -48, panels: 7, amp: 3.5, folds: 3, rows: 3, k: 5 },
};
const HIGHLOW_BACK = { hem: -10, w: (v) => 26 + 78 * (1 - Math.pow(1 - v, 1.8)), sag: 4, panels: 6, amp: 6 };

function skirtFn(cfg) {
  const top = cfg.top != null ? cfg.top : TOP;
  return (t, v) => {
    const s = 2 * t - 1;
    const f = (t * cfg.panels) % 1;
    const wave = cfg.amp * Math.sin(Math.PI * f) * Math.pow(v, 8);
    const cx = cfg.cx ? cfg.cx(v) : 0;
    return [cx + s * cfg.w(v), top + (cfg.hem - top) * v + cfg.sag * (1 - s * s) * v * v + wave];
  };
}
/** Closed (t, v) rectangle mapped through P. */
function region(Pf, t0, t1, v0, v1, nv = 14) {
  const nt = Math.max(2, Math.ceil((t1 - t0) * 110));
  const o = [];
  for (let i = 0; i <= nv; i++) o.push(...Pf(t0, v0 + ((v1 - v0) * i) / nv));
  for (let i = 1; i <= nt; i++) o.push(...Pf(t0 + ((t1 - t0) * i) / nt, v1));
  for (let i = nv - 1; i >= 0; i--) o.push(...Pf(t1, v0 + ((v1 - v0) * i) / nv));
  for (let i = nt - 1; i >= 1; i--) o.push(...Pf(t0 + ((t1 - t0) * i) / nt, v0));
  return o;
}
/** Band between v = fa(t) (top) and v = fb(t) (bottom), t in [t0,t1]. */
function band(Pf, fa, fb, t0 = 0, t1 = 1, n = 90) {
  const o = [];
  for (let i = 0; i <= n; i++) { const t = t0 + ((t1 - t0) * i) / n; o.push(...Pf(t, fb(t))); }
  for (let i = n; i >= 0; i--) { const t = t0 + ((t1 - t0) * i) / n; o.push(...Pf(t, fa(t))); }
  return o;
}
/** Region between t = fa(v) (left) and t = fb(v) (right), v in [v0,v1]. */
function vband(Pf, fa, fb, v0, v1, n = 24) {
  const o = [];
  for (let i = 0; i <= n; i++) { const v = v0 + ((v1 - v0) * i) / n; o.push(...Pf(fa(v), v)); }
  for (let i = n; i >= 0; i--) { const v = v0 + ((v1 - v0) * i) / n; o.push(...Pf(fb(v), v)); }
  return o;
}
const lineT = (Pf, t, v0, v1, n = 14) => { const o = []; for (let i = 0; i <= n; i++) o.push(...Pf(t, v0 + ((v1 - v0) * i) / n)); return o; };
const lineV = (Pf, v, t0, t1, n = 60) => { const o = []; for (let i = 0; i <= n; i++) o.push(...Pf(t0 + ((t1 - t0) * i) / n, v)); return o; };
/** Scalloped top edge for trims: bumps rising above v0 (n bumps across t). */
const scallopTop = (v0, h, n) => (t) => v0 - h * Math.pow(Math.abs(Math.sin(Math.PI * t * n)), 0.6);

// ------------------------------------------------------------------ motifs (printed: no outline)
function puffyStar(x, y, R, r, rot = 0, N = 50) {
  const out = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const f = Math.pow((1 + Math.cos(5 * (a - rot + Math.PI / 2))) / 2, 1.6);
    const rr = r + (R - r) * f;
    out.push(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  return out;
}
function flower(g, x, y, r, col, centre, a = 0.95, rot = 0) {
  g.beginFill(col, a);
  for (let k = 0; k < 5; k++) {
    const b = rot + (k / 5) * Math.PI * 2 - Math.PI / 2;
    g.drawPolygon(ell(x + Math.cos(b) * r * 0.62, y + Math.sin(b) * r * 0.62, r * 0.5, r * 0.4, b, 16));
  }
  g.endFill();
  g.beginFill(centre, 1); g.drawCircle(x, y, r * 0.3); g.endFill();
}
function snowflake(g, x, y, r, col, a = 0.95) {
  stroke(g, Math.max(1.6, r * 0.2), col, a);
  for (let k = 0; k < 6; k++) {
    const b = (k / 6) * Math.PI * 2 + Math.PI / 6;
    const ex = x + Math.cos(b) * r, ey = y + Math.sin(b) * r;
    g.moveTo(x, y); g.lineTo(ex, ey);
    const mx = x + Math.cos(b) * r * 0.58, my = y + Math.sin(b) * r * 0.58;
    for (const d of [-0.7, 0.7]) { g.moveTo(mx, my); g.lineTo(mx + Math.cos(b + d) * r * 0.32, my + Math.sin(b + d) * r * 0.32); }
  }
  g.lineStyle(0);
  g.beginFill(col, a); g.drawCircle(x, y, Math.max(1.4, r * 0.18)); g.endFill();
}
function moon(g, x, y, r, col, a = 0.95) {
  // crescent polygon (outer circle minus an offset circle), opening to the upper right
  const out = [];
  const ox = r * 0.42, oy = -r * 0.32, rr = r * 0.82;
  for (let i = 0; i <= 24; i++) {
    const b = -0.2 + (i / 24) * (Math.PI * 2 - 1.6) + 0.95;
    out.push(x + Math.cos(b) * r, y + Math.sin(b) * r);
  }
  for (let i = 24; i >= 0; i--) {
    const b = 0.6 + (i / 24) * (Math.PI * 1.55) + 0.55;
    out.push(x + ox + Math.cos(b) * rr, y + oy + Math.sin(b) * rr);
  }
  g.beginFill(col, a); g.drawPolygon(out); g.endFill();
}
function lollipop(g, x, y, r, col) {
  g.beginFill(col, 0.95); g.drawCircle(x, y, r); g.endFill();
  stroke(g, Math.max(1.6, r * 0.24), WHITE, 0.95);
  const turns = 2, steps = 22;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, a = t * turns * Math.PI * 2, rr = t * r * 0.82;
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
  }
  g.lineStyle(0);
}
function bubble(g, x, y, r) {
  g.beginFill(WHITE, 0.2); g.drawCircle(x, y, r); g.endFill();
  stroke(g, Math.max(1.4, r * 0.2), WHITE, 0.9); g.drawCircle(x, y, r); g.lineStyle(0);
  g.beginFill(WHITE, 0.95); g.drawEllipse(x - r * 0.36, y - r * 0.38, r * 0.28, r * 0.2); g.endFill();
}

/** Draw one tiled motif at (x, y) with size factor s. */
function motif(g, ctx, x, y, s, i) {
  if (ctx.inkShadow != null && !ctx._sh && (ctx.deco === 'dots' || ctx.deco === 'hearts' || ctx.deco === 'petals' || ctx.deco === 'sparkle' || ctx.deco === 'ice')) {
    const sh = { ...ctx, inkA: ctx.inkShadow, inkB: ctx.inkShadow, flowerMid: ctx.inkShadow, _sh: true, rnd: () => 0.5 };
    motif(g, sh, x + 1.4 * s, y + 1.6 * s, s, i);
  }
  const { deco, c1, c2, rnd } = ctx;
  switch (deco) {
    case 'dots': {
      g.beginFill(ctx.inkA, 0.95); g.drawCircle(x, y, 4.6 * s); g.endFill();
      break;
    }
    case 'hearts': heart(g, x, y, 6 * s, ctx.inkA, 0.95); break;
    case 'stars': {
      g.beginFill(ctx.starCol, 1); g.drawPolygon(puffyStar(x, y, 7.4 * s, 3.6 * s, (rnd() - 0.5) * 0.5)); g.endFill();
      g.beginFill(WHITE, 0.8); g.drawCircle(x - 1.8 * s, y - 2 * s, 1.3 * s); g.endFill();
      break;
    }
    case 'sparkle': {
      const big = i % 3 === 0;
      sparkle(g, x, y, (big ? 7 : 4.2 + rnd() * 1.8) * s, i % 2 ? ctx.inkA : ctx.inkB, 0.95);
      if (!big) { g.beginFill(ctx.inkA, 0.85); g.drawCircle(x + 8 * s, y - 6 * s, 1.5 * s); g.endFill(); }
      break;
    }
    case 'galaxy': {
      if (i % 3 === 0) sparkle(g, x, y, 6 * s, 0xffb3e0, 0.95);
      else if (i % 3 === 1) { g.beginFill(WHITE, 0.95); g.drawCircle(x, y, 2.4 * s); g.endFill(); }
      else { g.beginFill(GOLD, 1); g.drawPolygon(puffyStar(x, y, 5 * s, 2.4 * s)); g.endFill(); }
      g.beginFill(WHITE, 0.75); g.drawCircle(x + 7 * s, y + 5 * s, 1.2 * s); g.endFill();
      break;
    }
    case 'petals': flower(g, x, y, 8.5 * s, ctx.inkA, ctx.flowerMid, 0.95, rnd()); break;
    case 'ice': snowflake(g, x, y, 7.5 * s, ctx.inkA, 0.95); break;
    case 'moons': {
      if (i % 2 === 0) moon(g, x, y, 8 * s, 0xfff1b8, 0.97);
      else sparkle(g, x, y, 4.6 * s, WHITE, 0.95);
      break;
    }
    case 'bubbles': bubble(g, x, y, (5 + (i % 3) * 2.4) * s); break;
    case 'swirls': lollipop(g, x, y, 8.5 * s, [0xff5f9e, 0x5fc8f5, 0xa66ae0, 0x46c791, 0xffb347][i % 5]); break;
    default: break;
  }
}
const TILED = new Set(['dots', 'hearts', 'stars', 'sparkle', 'galaxy', 'petals', 'ice', 'moons', 'bubbles', 'swirls']);

/** Grid of (t, v) motif points (STYLE.md §6.3). */
function decoGrid(cfg, ctx, v0, v1, rows) {
  const pts = [];
  for (let r = 0; r < rows; r++) {
    const v = v0 + ((v1 - v0) * (r + 0.5)) / rows;
    const cols = Math.round(3 + v * cfg.k);
    for (let c = 0; c < cols; c++) {
      const t = ((c + (r % 2 ? 0.72 : 0.28)) / cols) * 0.88 + 0.06 + (ctx.rnd() - 0.5) * 0.02;
      pts.push([t, v + (ctx.rnd() - 0.5) * 0.04]);
    }
  }
  return pts;
}

// ------------------------------------------------------------------ the dress
export function buildDress(p) {
  const st = SKIRTS[p.style] ? p.style : 'aline';
  const c1 = p.c1;
  const c2 = p.c2 != null ? p.c2 : lighten(c1, 0.45);
  const deco = p.deco || 'none';
  const rnd = rng(hashStr(`${st}|${deco}|${c1}|${c2}`));
  const ctx = {
    p, st, c1, c2, deco, rnd,
    inkA: lum(c1) > 0.74 ? ink(c1, [c2, WHITE], 0.22, -1) : ink(c1, [WHITE, c2]),
    // light fabrics: white motifs get a soft sticker drop-shadow so they still read
    inkShadow: null,
    inkB: ink(c1, [lighten(c2, 0.35), c2, WHITE, GOLD], 0.12),
    starCol: ink(c1, [lum(c2) > 0.55 && (c2 >> 16) > 0xd0 && ((c2 >> 8) & 255) > 0xb0 && (c2 & 255) < 0xb0 ? c2 : 0xffe08a, 0xffe08a, darken(GOLD, 0.25)], 0.15),
    flowerMid: 0xffd35c,
    trim: ink(c1, [c2, WHITE], 0.1),
  };
  if (ctx.inkA === -1) { ctx.inkA = WHITE; ctx.inkShadow = mix(shadeOf(shadeOf(c1)), c2, 0.25); }
  if (deco === 'petals' && Math.abs(lum(ctx.inkA) - lum(0xffd35c)) < 0.05) ctx.flowerMid = 0xff8fb8;
  const front = new PIXI.Container();
  let back = null;

  // ---------- skirt ----------
  const skirt = new PIXI.Container();
  skirt.pivot.set(0, TOP); skirt.position.set(0, TOP);
  const sg = new PIXI.Graphics();
  skirt.addChild(sg);
  if (st === 'tutu') drawTutu(sg, ctx);
  else {
    if (st === 'ball') drawPetticoat(sg, ctx);
    if (st === 'highlow') { back = new PIXI.Graphics(); drawHighlowBack(back, ctx); }
    drawSkirt(sg, ctx);
  }
  front.addChild(skirt);

  // ---------- bodice, waist, neckline ----------
  const bg = new PIXI.Graphics();
  drawBodice(bg, ctx);
  front.addChild(bg);

  return {
    front, back,
    skirt: st === 'ball' || st === 'gown' ? skirt : null,
    long: st === 'ball' || st === 'gown' || st === 'mermaid',
    sleeve: (g, s, poseName) => drawSleeve(g, s, poseName, ctx),
  };
}

// ---------- generic skirt (mini, aline, ball, gown, mermaid, highlow front)
function drawSkirt(g, ctx) {
  const { st, c1, c2, deco } = ctx;
  const cfg = SKIRTS[st];
  const Pf = skirtFn(cfg);
  ctx.Pf = Pf;
  const sil = region(Pf, 0, 1, 0, 1, 24);
  const band0 = st === 'ball' || st === 'gown' || st === 'mermaid' ? 11 : 9;
  shape(g, sil, c1, {
    band: band0, fx: 0.34, fy: 0.04,
    inner: (h) => {
      // gown: princess underskirt panel (c2) opening in an inverted V
      if (st === 'gown') {
        const dv = (v) => 0.03 + 0.17 * Math.pow(v, 1.25);
        const vp = vband(Pf, (v) => 0.5 - dv(v), (v) => 0.5 + dv(v), 0.06, 1, 28);
        shape(h, vp, c2, { band: 5, fx: 0.3, fy: 0.1, lw: L() * 0.7, ol: outlineOf(c1), inner: (h2) => {
          // ruffled underskirt tiers
          stroke(h2, 2.4, shadeOf(c2), 0.8);
          for (const v of [0.45, 0.68, 0.88]) {
            const f = scallopTop(v, -0.025, 7), o = [];
            for (let i = 0; i <= 30; i++) { const t = 0.5 - dv(v) + 0.012 + ((dv(v) - 0.012) * 2 * i) / 30; o.push(...Pf(t, f(t))); }
            polyline(h2, o);
          }
          h2.lineStyle(0);
        } });
      }
      // mermaid: lighter fin flare with fin ribs
      if (st === 'mermaid') {
        const fin = band(Pf, (t) => 0.6 + 0.025 * Math.sin(t * Math.PI * 10), () => 1);
        h.beginFill(mix(c1, c2, 0.4), 0.9); h.drawPolygon(fin); h.endFill();
        stroke(h, 2.6, shadeOf(c1), 0.75);
        for (let k = 1; k < 10; k++) { if (k % 2) polyline(h, lineT(Pf, k / 10, 0.66, 0.985, 10)); }
        h.lineStyle(0);
        stroke(h, 2.6, outlineOf(c1), 0.55);
        const edge = []; for (let i = 0; i <= 90; i++) { const t = i / 90; edge.push(...Pf(t, 0.6 + 0.025 * Math.sin(t * Math.PI * 10))); }
        polyline(h, edge); h.lineStyle(0);
      }
      // gathers just under the waist band
      stroke(h, 2.2, shadeOf(c1), 0.75);
      for (let k = 1; k < 8; k++) { if (k === 4 && st === 'gown') continue; polyline(h, lineT(Pf, k / 8, 0.02, 0.1, 3)); }
      h.lineStyle(0);
      // soft folds (lines of constant t)
      if (cfg.folds) {
        stroke(h, 3, shadeOf(c1), 0.9);
        for (let k = 1; k <= cfg.folds; k++) {
          const t = k / (cfg.folds + 1) + (k % 2 ? 0.012 : -0.012);
          if (st === 'gown' && Math.abs(t - 0.5) < 0.25) continue;
          polyline(h, lineT(Pf, t, st === 'mini' ? 0.12 : 0.3, 0.985, 12));
        }
        h.lineStyle(0);
      }
      // satin streak down the left (light from the upper left)
      const tc = st === 'gown' ? 0.2 : 0.24;
      const w = st === 'mini' ? 0.035 : 0.03;
      h.beginFill(hiOf(c1), 0.45);
      h.drawPolygon(vband(Pf, (v) => tc - w * Math.sin(Math.PI * (v - 0.1) / 0.75), (v) => tc + w * Math.sin(Math.PI * (v - 0.1) / 0.75), 0.1, 0.85));
      h.endFill();
      h.beginFill(WHITE, 0.45);
      h.drawPolygon(vband(Pf, (v) => tc - 0.008 * Math.sin(Math.PI * (v - 0.16) / 0.3), (v) => tc + 0.008 * Math.sin(Math.PI * (v - 0.16) / 0.3), 0.16, 0.46));
      h.endFill();
      // pattern
      drawSkirtDeco(h, ctx, cfg, Pf);
      // hem trims
      drawHemTrim(h, ctx, cfg, Pf);
    },
  });
  // roses / gems where the ball-gown swags meet
  if (st === 'ball') {
    for (let k = 1; k < cfg.panels; k++) {
      const [x, y] = Pf(k / cfg.panels, 0.985);
      hemOrnament(g, ctx, x, y - 3, k);
    }
  }
}

function hemOrnament(g, ctx, x, y, k) {
  const { deco, c2 } = ctx;
  const lw = L() * 0.7;
  if (deco === 'galaxy' || deco === 'zodiac' || deco === 'moons' || deco === 'stars') {
    const col = deco === 'stars' ? 0xffe08a : mix(c2, GOLD, 0.6);
    shape(g, puffyStar(x, y, 8.5, 4.4, 0.1 * k), col, { band: 1.5, lw });
    g.beginFill(WHITE, 0.85); g.drawCircle(x - 2, y - 2.5, 1.6); g.endFill();
  } else if (deco === 'ice' || deco === 'prism') {
    const col = deco === 'ice' ? 0xe6f7ff : 0xf4efff;
    shape(g, [x, y - 9, x + 6.5, y, x, y + 8, x - 6.5, y], col, { band: 1.5, lw, ol: outlineOf(mix(c2, 0x7fb8f0, 0.4)) });
    g.beginFill(WHITE, 0.95); g.drawPolygon([x - 1, y - 6, x + 2, y - 1, x - 3, y - 1]); g.endFill();
  } else if (deco === 'swirls') {
    shape(g, ell(x, y, 7, 7), [0xff5f9e, 0x5fc8f5, 0xa66ae0, 0x46c791, 0xffb347][k % 5], { band: 1.5, lw, inner: (h) => {
      stroke(h, 1.8, WHITE, 0.95); h.arc(x, y, 3.6, 0, Math.PI * 1.5); h.lineStyle(0);
    } });
  } else {
    const rose = mix(c2, 0xff6fa8, lum(c2) > 0.75 ? 0.55 : 0.3);
    for (const sd of [-1, 1]) shape(g, ell(x + sd * 8, y + 3, 5.5, 3.2, sd * 0.5), 0x7fd39a, { band: 1.2, lw: lw * 0.9 });
    shape(g, ell(x, y, 7.2, 7), rose, { band: 2, lw, inner: (h) => {
      stroke(h, 1.7, darken(rose, 0.25), 0.9); h.arc(x + 0.5, y + 0.5, 3.4, 0.3, Math.PI * 1.7); h.lineStyle(0);
      h.beginFill(WHITE, 0.6); h.drawEllipse(x - 3, y - 3.4, 2, 1.3); h.endFill();
    } });
  }
}

function drawSkirtDeco(h, ctx, cfg, Pf) {
  const { deco, st, c1, c2 } = ctx;
  const trimmed = st === 'aline' || st === 'highlow' || deco === 'lace' || deco === 'bowline';
  const vEnd = trimmed ? 0.8 : st === 'mermaid' ? 0.92 : 0.93;
  if (TILED.has(deco)) {
    const sc = st === 'mini' || st === 'tutu' ? 0.85 : st === 'ball' ? 1.05 : 1;
    if (deco === 'galaxy') {
      // a soft milky-way band sweeping across the skirt
      h.beginFill(mix(c1, 0xff8fd0, 0.35), 0.35);
      h.drawPolygon(band(Pf, (t) => 0.3 + 0.35 * t - 0.09, (t) => 0.3 + 0.35 * t + 0.07, 0.02, 0.98));
      h.endFill();
      h.beginFill(mix(c1, 0x9fd8ff, 0.4), 0.3);
      h.drawPolygon(band(Pf, (t) => 0.62 - 0.25 * t - 0.05, (t) => 0.62 - 0.25 * t + 0.05, 0.1, 0.9));
      h.endFill();
    }
    decoGrid(cfg, ctx, 0.2, vEnd, cfg.rows).forEach(([t, v], i) => {
      if (st === 'gown' && Math.abs(t - 0.5) < 0.05 + 0.17 * Math.pow(v, 1.25)) return; // keep the underskirt panel clean
      if ((deco === 'swirls' || deco === 'bubbles') && i % 2) return;                 // big motifs: half density
      const [x, y] = Pf(t, v);
      motif(h, ctx, x, y, (0.6 + 0.6 * v) * sc, i);
    });
    return;
  }
  switch (deco) {
    case 'stripes': {
      const n = st === 'mini' ? 7 : 9;
      const col = ink(c1, [c2, WHITE], 0.05);
      h.beginFill(col, 0.88);
      for (let k = 0; k < n; k++) {
        const t0 = (k + 0.25) / n, t1 = (k + 0.62) / n;
        h.drawPolygon(region(Pf, t0, t1, 0.03, 0.999, 16));
      }
      h.endFill();
      break;
    }
    case 'rainbow': {
      const cols = [0xff7aa2, 0xffb36b, 0xffe27a, 0x86e0ad, 0x86c4f5, 0xb99cf0];
      const vs = 0.3, dv = 0.105;
      cols.forEach((col, k) => {
        const a = vs + k * dv;
        const wv = (t) => 0.018 * Math.sin(t * Math.PI * 4 + k * 0.6);
        h.beginFill(col, 0.92);
        h.drawPolygon(band(Pf, (t) => a + wv(t), (t) => (k === cols.length - 1 ? 1 : a + dv + wv(t) * (k === cols.length - 1 ? 0 : 1)), 0, 1));
        h.endFill();
      });
      h.beginFill(WHITE, 0.9);
      for (const [t, v] of [[0.2, 0.18], [0.75, 0.22], [0.45, 0.12]]) { const [x, y] = Pf(t, v); sparkle(h, x, y, 6); }
      h.endFill();
      break;
    }
    case 'dragonscale': {
      // overlapping scale plates laid in (t, v): crimson at the waist, ember at the hem
      let row = 0;
      for (let v = 0.06; v <= 0.99; v += 0.055, row++) {
        const tt = 1 - v; // 1 at the waist
        const [, y] = Pf(0.5, v);
        const halfW = cfg.w(v);
        const r = 6 + v * 6;
        const n = Math.max(1, Math.round((halfW * 2) / (r * 1.6)));
        for (let i = 0; i < n; i++) {
          const t = (i + (row % 2 ? 0.75 : 0.25)) / n;
          if (t < 0.03 || t > 0.97) continue;
          const [x, yy] = Pf(t, v);
          const col = mix(0xff8c2a, 0x6a0f22, tt * 0.85);
          h.lineStyle({ width: 1.6, color: darken(col, 0.45), alpha: 0.7 });
          h.beginFill(col, 0.98);
          h.moveTo(x, yy - r);
          h.bezierCurveTo(x + r * 0.98, yy - r * 0.45, x + r * 0.82, yy + r * 0.8, x, yy + r * 0.9);
          h.bezierCurveTo(x - r * 0.82, yy + r * 0.8, x - r * 0.98, yy - r * 0.45, x, yy - r);
          h.closePath(); h.endFill(); h.lineStyle(0);
          h.beginFill(mix(0xffd35c, 0xc42a1e, tt), 0.85); h.drawEllipse(x, yy - r * 0.05, r * 0.48, r * 0.42); h.endFill();
          h.beginFill(0xfff3b0, 0.75 - tt * 0.4); h.drawEllipse(x - r * 0.18, yy - r * 0.36, r * 0.22, r * 0.16); h.endFill();
        }
        if (y > 1) break;
      }
      // molten seam
      const seam = []; for (let i = 0; i <= 12; i++) { const v = 0.04 + (i / 12) * 0.9; seam.push(...Pf(0.5 + (i % 2 ? 0.035 : -0.035), v)); }
      stroke(h, 6, 0xff5a1a, 0.5); polyline(h, seam);
      stroke(h, 2.4, 0xfff3b0, 0.95); polyline(h, seam); h.lineStyle(0);
      for (const [t, v, r] of [[0.2, 0.9, 5], [0.82, 0.86, 4.5], [0.1, 0.97, 4], [0.9, 0.97, 3.5]]) { const [x, y] = Pf(t, v); sparkle(h, x, y, r, 0xffd35c, 0.95); }
      break;
    }
    case 'zodiac': {
      // star-chart rings drawn in (t, v), so they wrap around the skirt
      const ring = (tc, vc, rt, rv, col, w, a) => {
        stroke(h, w, col, a);
        const o = []; for (let i = 0; i <= 64; i++) { const b = (i / 64) * Math.PI * 2; o.push(...Pf(tc + Math.cos(b) * rt, vc + Math.sin(b) * rv)); }
        polyline(h, o); h.lineStyle(0);
      };
      ring(0.5, 0.55, 0.42, 0.26, 0x9bd7f5, 2.6, 0.6);
      ring(0.5, 0.52, 0.24, 0.36, 0xc8b8ff, 2.2, 0.5);
      ring(0.5, 0.55, 0.15, 0.15, 0xffe08a, 2, 0.45);
      for (let i = 0; i < 12; i++) {
        const b = (i / 12) * Math.PI * 2;
        const [x, y] = Pf(0.5 + Math.cos(b) * 0.42, 0.55 + Math.sin(b) * 0.26);
        const big = i % 3 === 0;
        h.beginFill(big ? 0xffe08a : WHITE, 0.97);
        h.drawPolygon(big ? puffyStar(x, y, 7, 3.4) : starPoints(x, y, 4, 4.4, 1.6));
        h.endFill();
      }
      const [sx, sy] = Pf(0.5, 0.55);
      h.beginFill(0xffe08a, 0.25); h.drawCircle(sx, sy, 20); h.endFill();
      h.beginFill(0xfff3b0, 0.97); h.drawCircle(sx, sy, 10); h.endFill();
      h.beginFill(WHITE, 0.9); h.drawCircle(sx - 3, sy - 3, 3); h.endFill();
      const [mx, my] = Pf(0.66, 0.24);
      moon(h, mx, my, 8, 0xdff3fb, 0.97);
      h.beginFill(WHITE, 0.85);
      for (const [t, v] of [[0.12, 0.25], [0.86, 0.4], [0.3, 0.92], [0.72, 0.93], [0.2, 0.62], [0.4, 0.2]]) { const [x, y] = Pf(t, v); h.drawCircle(x, y, 1.8); }
      h.endFill();
      break;
    }
    case 'prism': {
      // rainbow fan of constant-t bands spreading from the gem at the waist
      const cols = [0xff5f9e, 0xf5a91a, 0xffd35c, 0x46c791, 0x5ba8ec, 0x8a5fc0];
      const t0 = 0.2, t1 = 0.8, dt = (t1 - t0) / cols.length;
      cols.forEach((col, k) => {
        h.beginFill(col, 0.5);
        h.drawPolygon(vband(Pf, (v) => 0.5 + (t0 + k * dt - 0.5) * smooth(v / 0.35 + 0.15), (v) => 0.5 + (t0 + (k + 1) * dt - 0.5) * smooth(v / 0.35 + 0.15), 0.1, 0.995, 24));
        h.endFill();
      });
      for (const [t, v, r] of [[0.12, 0.5, 6], [0.88, 0.55, 5], [0.3, 0.88, 5], [0.7, 0.9, 6], [0.5, 0.7, 4]]) { const [x, y] = Pf(t, v); sparkle(h, x, y, r, WHITE, 0.95); }
      break;
    }
    case 'sakura': {
      // a blossom branch across the front panel
      const br = []; for (let i = 0; i <= 20; i++) { const u = i / 20; br.push(...Pf(0.04 + u * 0.8, 0.78 - u * 0.5 + 0.08 * Math.sin(u * Math.PI))); }
      stroke(h, 4, 0x7a4f3a, 0.9); polyline(h, br);
      const tw = (u, du, dv) => { const [x0, y0] = Pf(0.04 + u * 0.8, 0.78 - u * 0.5 + 0.08 * Math.sin(u * Math.PI)); return [x0, y0, x0 + du, y0 + dv]; };
      for (const [u, du, dv] of [[0.35, -6, -14], [0.6, 10, 10]]) { const [a, b, c, d] = tw(u, du, dv); h.moveTo(a, b); h.lineTo(c, d); }
      h.lineStyle(0);
      for (const [u, r] of [[0.05, 8], [0.25, 10], [0.45, 8.5], [0.62, 10], [0.85, 9], [1, 7]]) {
        const [x, y] = Pf(0.04 + u * 0.8, 0.78 - u * 0.5 + 0.08 * Math.sin(u * Math.PI));
        flower(h, x, y, r, u * 7 % 2 > 1 ? 0xffe3ef : WHITE, 0xff5f9e, 0.97, u * 3);
      }
      h.beginFill(0xffd1dc, 0.95);
      for (const [t, v] of [[0.2, 0.3], [0.7, 0.75], [0.85, 0.5], [0.4, 0.9]]) { const [x, y] = Pf(t, v); h.drawEllipse(x, y, 4.5, 2.8); }
      h.endFill();
      break;
    }
    case 'bowline': {
      // sailor stripes above the hem
      const col = ink(c1, [WHITE, c2]);
      for (const [a, b] of [[0.74, 0.78], [0.82, 0.86]]) { h.beginFill(col, 0.95); h.drawPolygon(region(Pf, 0, 1, a, b, 4)); h.endFill(); }
      break;
    }
    default: break;
  }
}

function drawHemTrim(h, ctx, cfg, Pf) {
  const { st, deco, c1, c2 } = ctx;
  const trimEdge = (v0, hgt, n, col, ol) => {
    const top = scallopTop(v0, hgt, n);
    const pts = band(Pf, top, () => 1.002, 0, 1, 140);
    h.beginFill(col, 1); h.drawPolygon(pts); h.endFill();
    stroke(h, L() * 0.6, ol, 1);
    const e = []; for (let i = 0; i <= 140; i++) { const t = i / 140; e.push(...Pf(t, top(t))); }
    polyline(h, e); h.lineStyle(0);
  };
  if (deco === 'lace') {
    const lc = ink(c1, [c2, WHITE], 0.15);
    trimEdge(0.88, 0.05, st === 'ball' || st === 'gown' ? 16 : 12, lc, outlineOf(lc));
    // eyelets + a dotted row above the lace
    h.beginFill(mix(lc, c1, 0.45), 0.9);
    const n = st === 'ball' || st === 'gown' ? 16 : 12;
    for (let k = 0; k < n; k++) { const [x, y] = Pf((k + 0.5) / n, 0.9); h.drawCircle(x, y + 1, 2.2); }
    for (let k = 0; k < n * 2; k++) { const [x, y] = Pf((k + 0.5) / (n * 2), 0.955); h.drawCircle(x, y, 1.3); }
    h.endFill();
    h.beginFill(lc, 0.95);
    for (let k = 0; k < n; k++) { const [x, y] = Pf((k + 0.5) / n, 0.79); h.drawCircle(x, y, 2); }
    h.endFill();
    return;
  }
  if (st === 'aline') trimEdge(0.9, 0.04, 9, ctx.trim, outlineOf(ctx.trim));
  else if (st === 'mini') {
    const col = ctx.trim;
    h.beginFill(col, 1); h.drawPolygon(band(Pf, () => 0.9, () => 1.002, 0, 1, 80)); h.endFill();
    stroke(h, L() * 0.6, outlineOf(col), 1); polyline(h, lineV(Pf, 0.9, 0, 1)); h.lineStyle(0);
  } else if (st === 'highlow') {
    // ruffle: a gathered frill of c2 along the hem
    const col = ctx.trim;
    trimEdge(0.88, 0.02, 14, col, outlineOf(col));
    stroke(h, 2, shadeOf(col), 0.9);
    for (let k = 1; k < 14; k++) polyline(h, lineT(Pf, k / 14, 0.9, 0.985, 3));
    h.lineStyle(0);
  } else if (st === 'gown' && deco !== 'lace') {
    // a thin c2 piping along the hem
    stroke(h, L() * 0.9, ctx.trim, 0.95); polyline(h, lineV(Pf, 0.975, 0.01, 0.99)); h.lineStyle(0);
  }
}

function drawPetticoat(g, ctx) {
  const { c2 } = ctx;
  const cfg = { ...SKIRTS.ball, hem: -13, w: (v) => SKIRTS.ball.w(v) + 3 * v, panels: 14, amp: 7, sag: 8 };
  const Pp = skirtFn(cfg);
  const col = mix(c2, WHITE, 0.25);
  shape(g, region(Pp, 0, 1, 0.5, 1, 10), col, { band: 4, fy: 0.2, lw: L() * 0.85, inner: (h) => {
    stroke(h, 2, shadeOf(col), 0.8);
    for (let k = 1; k < 14; k++) polyline(h, lineT(Pp, k / 14, 0.9, 0.99, 3));
    h.lineStyle(0);
  } });
}

function drawHighlowBack(g, ctx) {
  const { c1, c2, deco } = ctx;
  const Pb = skirtFn(HIGHLOW_BACK);
  const col = mix(darken(c1, 0.16), 0x8a1f5c, 0.1);
  shape(g, region(Pb, 0, 1, 0, 1, 20), col, { band: 8, fx: 0.3, fy: 0.05, inner: (h) => {
    // lining in c2 peeking at the hem
    h.beginFill(mix(c2, col, 0.3), 1); h.drawPolygon(band(Pb, scallopTop(0.93, 0.015, 12), () => 1.002)); h.endFill();
    stroke(h, 3, darken(col, 0.12), 0.8);
    for (const t of [0.1, 0.22, 0.78, 0.9]) polyline(h, lineT(Pb, t, 0.35, 0.97, 10));
    h.lineStyle(0);
    if (deco === 'sakura' || deco === 'petals') {
      for (const [t, v] of [[0.08, 0.75], [0.92, 0.7], [0.14, 0.92], [0.86, 0.9]]) { const [x, y] = Pb(t, v); flower(h, x, y, 7, 0xffe3ef, 0xff5f9e, 0.95, t * 5); }
    } else if (deco === 'sparkle') {
      for (const [t, v, r] of [[0.08, 0.7, 5], [0.92, 0.66, 5], [0.12, 0.9, 4], [0.88, 0.88, 4.5]]) { const [x, y] = Pb(t, v); sparkle(h, x, y, r, WHITE, 0.95); }
    }
  } });
}

// ---------- tutu: three stacked tulle layers, each with a scalloped edge
function drawTutu(g, ctx) {
  const { c1, c2, deco } = ctx;
  const base = SKIRTS.tutu;
  const layers = [
    { col: c2 === c1 ? lighten(c1, 0.3) : mix(c2, c1, 0.25), hem: -122, w: 98, sag: 10, panels: 12 },
    { col: c1, hem: -132, w: 90, sag: 9, panels: 11 },
    { col: mix(c1, WHITE, 0.3), hem: -146, w: 76, sag: 7, panels: 10 },
  ];
  layers.forEach((Ly, li) => {
    const cfg = { ...base, hem: Ly.hem, w: (v) => 27 + (Ly.w - 27) * (1 - Math.pow(1 - v, 2.4)), sag: Ly.sag, panels: Ly.panels, amp: 6 };
    const Pf = skirtFn(cfg);
    shape(g, region(Pf, 0, 1, 0, 1, 16), Ly.col, { band: 5, fx: 0.32, fy: 0.05, lw: L() * (li === 0 ? 1 : 0.85), inner: (h) => {
      // tulle crinkle lines
      stroke(h, 2, shadeOf(Ly.col), 0.75);
      for (let k = 1; k < Ly.panels; k++) polyline(h, lineT(Pf, k / Ly.panels, 0.55, 0.97, 5));
      h.lineStyle(0);
      if (li === 2) {
        h.beginFill(hiOf(Ly.col), 0.5);
        h.drawPolygon(vband(Pf, (v) => 0.22 - 0.04 * Math.sin(Math.PI * v), (v) => 0.22 + 0.04 * Math.sin(Math.PI * v), 0.15, 0.85, 12));
        h.endFill();
      }
      // pattern on the visible band of each layer
      if (TILED.has(deco) || deco === 'stripes') {
        const v0 = li === 2 ? 0.35 : 0.8, v1 = li === 2 ? 0.85 : 0.94;
        const n = li === 2 ? 6 : 9;
        for (let k = 0; k < n; k++) {
          const t = (k + (li % 2 ? 0.3 : 0.7)) / n * 0.9 + 0.05;
          const v = v0 + (v1 - v0) * ((k * 7 + li * 3) % 5) / 5;
          const [x, y] = Pf(t, v);
          motif(h, { ...ctx, deco: deco === 'stripes' ? 'dots' : deco }, x, y, 0.65, k + li);
        }
      }
      // glitter specks
      h.beginFill(WHITE, 0.8);
      for (let k = 0; k < 7; k++) { const [x, y] = Pf((k + 0.5) / 7, 0.45 + ((k * 3) % 4) * 0.12); h.drawCircle(x, y, 1.4); }
      h.endFill();
    } });
  });
}

// ---------- bodice
function bodicePts(neck) {
  const right = M(0, neck === 'scoop' ? NECK_Y + 12 : neck === 'straight' ? NECK_Y + 16 : NECK_Y + 22);
  if (neck === 'scoop') right.Q(12, NECK_Y + 12, 16, NECK_Y - 1).L(26, NECK_Y - 1).C(36, NECK_Y + 1, 39, NECK_Y + 10, 37, NECK_Y + 24);
  else if (neck === 'straight') right.L(30, NECK_Y + 15).Q(37, NECK_Y + 17, 36, NECK_Y + 26);
  else if (neck === 'off') right.Q(10, NECK_Y + 16, 24, NECK_Y + 16).Q(36, NECK_Y + 16, 37, NECK_Y + 26);
  else right.Q(6, NECK_Y + 8, 18, NECK_Y + 10).Q(32, NECK_Y + 12, 35, NECK_Y + 22);
  right.C(33, WAIST + 30, 28, WAIST + 12, 30, WAIST + 2).Q(0, WAIST + 6, 0, WAIST + 6);
  return sym(right.pts);
}
const NECKS = { aline: 'scoop', mini: 'straight', tutu: 'straight', ball: 'sweet', gown: 'sweet', mermaid: 'sweet', highlow: 'off' };
/** Points along the neckline (left -> right) for trims. */
function necklinePts(neck) {
  const pts = bodicePts(neck);
  // the neckline is the top part of the polygon: right half starts at index 0
  const n = pts.length / 2; const right = [], left = [];
  for (let i = 0; i < n; i++) {
    const x = pts[i * 2], y = pts[i * 2 + 1];
    if (y > NECK_Y + 24) continue;
    if (x >= 0 && i < n / 2) right.push([x, y]);
    else if (x < 0 && i >= n / 2) left.push([x, y]);
  }
  return left.concat(right.slice(1));
}

function drawBodice(g, ctx) {
  const { st, c1, c2, deco } = ctx;
  const neck = NECKS[st];
  const lw = L();
  // straps (behind the bodice top edge so they tuck in)
  if (st === 'mini' || st === 'tutu' || st === 'gown') {
    for (const s of [-1, 1]) {
      const pts = [s * 21, NECK_Y + 20, s * 24, NECK_Y - 2];
      stroke(g, 5 + lw, outlineOf(c1)); g.moveTo(pts[0], pts[1]); g.lineTo(pts[2], pts[3]);
      stroke(g, 5, c1); g.moveTo(pts[0], pts[1]); g.lineTo(pts[2], pts[3]); g.lineStyle(0);
    }
  }
  shape(g, bodicePts(neck), c1, { band: 5, fx: 0.3, fy: 0.15, inner: (h) => {
    // princess seams + soft highlight
    stroke(h, 2.2, shadeOf(c1), 0.7);
    for (const s of [-1, 1]) { h.moveTo(s * 14, NECK_Y + 30); h.quadraticCurveTo(s * 11, WAIST - 20, s * 13, WAIST + 2); }
    h.lineStyle(0);
    h.beginFill(hiOf(c1), 0.5); h.drawEllipse(-17, NECK_Y + 30, 4, 7); h.endFill();
    // bodice motifs
    if (TILED.has(deco) && deco !== 'swirls' && deco !== 'bubbles') {
      [[-19, NECK_Y + 44], [17, NECK_Y + 36], [3, NECK_Y + 52]].forEach(([x, y], i) => motif(h, ctx, x, y, 0.62, i + 1));
    } else if (deco === 'stripes') {
      h.beginFill(ink(c1, [c2, WHITE], 0.05), 0.88);
      for (const x of [-20, 0, 20]) h.drawPolygon([x - 3.5, NECK_Y + 22, x + 3.5, NECK_Y + 22, x + 3.5, WAIST + 2, x - 3.5, WAIST + 2]);
      h.endFill();
    } else if (deco === 'dragonscale') {
      for (const [x, y] of [[-12, NECK_Y + 40], [12, NECK_Y + 40], [0, NECK_Y + 52], [-20, NECK_Y + 54], [20, NECK_Y + 54]]) {
        h.beginFill(0x8a1a2a, 0.9); h.drawEllipse(x, y, 6, 5.5); h.endFill();
        h.beginFill(0xff7a3a, 0.6); h.drawEllipse(x, y + 1, 3, 2.6); h.endFill();
      }
    } else if (deco === 'zodiac') {
      h.beginFill(0xffe08a, 0.95); h.drawPolygon(puffyStar(0, NECK_Y + 44, 6, 3)); h.endFill();
      h.beginFill(WHITE, 0.9); for (const [x, y] of [[-14, NECK_Y + 36], [16, NECK_Y + 50], [-18, NECK_Y + 54]]) h.drawCircle(x, y, 1.6); h.endFill();
    }
    if (st === 'mini') heart(h, 0, NECK_Y + 34, 6.5, ink(c1, [WHITE, c2]), 0.95);
  } });

  // neckline trims
  if (st === 'ball' || deco === 'lace') {
    // scalloped lace along the neckline
    const nl = necklinePts(neck);
    const lc = ink(c1, [c2, WHITE], 0.12);
    for (let i = 0; i < nl.length; i += 3) {
      const [x, y] = nl[i];
      if (Math.abs(x) > 36) continue;
      g.beginFill(lc, 1); g.drawCircle(x, y + 1.5, 3.4); g.endFill();
    }
    stroke(g, lw * 0.5, outlineOf(lc), 0.9);
    for (let i = 0; i < nl.length; i += 3) { const [x, y] = nl[i]; if (Math.abs(x) <= 36) { g.arc(x, y + 1.5, 3.4, 0.15, Math.PI - 0.15); g.moveTo(nl[Math.min(nl.length - 1, i + 3)][0] + 3.4, nl[Math.min(nl.length - 1, i + 3)][1] + 1.5); } }
    g.lineStyle(0);
  }
  if (st === 'mermaid') {
    // shell + pearls at the sweetheart point
    const sx = 0, sy = NECK_Y + 26;
    const shell = [];
    for (let i = 0; i <= 20; i++) { const a = Math.PI + (i / 20) * Math.PI; const r = 9 + 1.3 * Math.abs(Math.sin(a * 5)); shell.push(sx + Math.cos(a) * r, sy + Math.sin(a) * r * 0.9); }
    shell.push(sx + 3, sy + 4, sx - 3, sy + 4);
    const sc = mix(c2, 0xfff0f5, 0.5);
    shape(g, shell, sc, { band: 2, lw: lw * 0.75, inner: (h) => {
      stroke(h, 1.6, shadeOf(sc), 0.9);
      for (const a of [-2.4, -2.0, -1.57, -1.14, -0.74]) { h.moveTo(sx, sy + 2); h.lineTo(sx + Math.cos(a) * 8, sy + Math.sin(a) * 7.5); }
      h.lineStyle(0);
    } });
    for (const [x, y] of [[-14, NECK_Y + 22], [-24, NECK_Y + 20], [14, NECK_Y + 22], [24, NECK_Y + 20]]) {
      shape(g, ell(x, y, 3.4, 3.4, 0, 16), 0xfff7fb, { band: 1, lw: lw * 0.55, ol: 0xc9a7c0, inner: (h) => { h.beginFill(WHITE, 1); h.drawCircle(x - 1, y - 1, 1.1); h.endFill(); } });
    }
  }

  // waist band + bow
  {
    const wb = ctx.trim;
    const band0 = M(-31, WAIST - 4).Q(0, WAIST, 31, WAIST - 4).L(31, WAIST + 6).Q(0, WAIST + 10, -31, WAIST + 6).pts;
    shape(g, band0, wb, { band: 2.5, lw: lw * 0.75, ol: outlineOf(st === 'gown' || st === 'mermaid' ? wb : mix(wb, c1, 0.4)) });
    if (deco === 'bowline') {
      // anchor button instead of a bow; the sailor bow sits on the collar
    } else if (st !== 'mini' && st !== 'mermaid') {
      const bx = st === 'ball' ? 0 : 18, by = WAIST + 2;
      const k = st === 'ball' ? 1.1 : st === 'tutu' ? 0.8 : 0.9;
      if (st === 'ball' || st === 'gown') {
        for (const s of [-1, 1]) {
          shape(g, M(bx + s * 2, by + 5).Q(bx + s * 12 * k, by + 16 * k, bx + s * 14 * k, by + (st === 'gown' ? 46 : 30) * k)
            .L(bx + s * 8 * k, by + (st === 'gown' ? 42 : 26) * k).L(bx + s * 3 * k, by + (st === 'gown' ? 47 : 31) * k)
            .Q(bx + s * 4 * k, by + 16 * k, bx - s * 2, by + 6).pts, wb, { band: 2, lw: lw * 0.75 });
        }
      }
      for (const s of [-1, 1]) {
        shape(g, M(bx, by).C(bx + s * 20 * k, by - 16 * k, bx + s * 22 * k, by + 12 * k, bx, by + 2).pts, wb, { band: 3, lw: lw * 0.75, inner: (h) => {
          h.beginFill(WHITE, 0.55); h.drawEllipse(bx + s * 9 * k, by - 4 * k, 3, 1.8); h.endFill();
        } });
      }
      shape(g, ell(bx, by + 1, 5 * k, 5 * k), darken(wb, 0.08), { band: 1.5, lw: lw * 0.7 });
    }
  }

  // collars
  if (deco === 'bowline') {
    // sailor collar: white flaps meeting in a V, with a stripe, and a red bow
    const col = ink(c1, [WHITE, c2]);
    for (const s of [-1, 1]) {
      const flap = M(0, NECK_Y + 30).L(s * 8, NECK_Y + 30).Q(s * 18, NECK_Y + 14, s * 32, NECK_Y + 6).Q(s * 37, NECK_Y - 1, s * 26, NECK_Y - 3).L(s * 16, NECK_Y - 2).Q(s * 9, NECK_Y + 10, 0, NECK_Y + 22).pts;
      shape(g, flap, col, { band: 2, lw: lw * 0.8, ol: outlineOf(c1), inner: (h) => {
        stroke(h, 2.2, c1, 0.95);
        h.moveTo(s * 6, NECK_Y + 26); h.quadraticCurveTo(s * 17, NECK_Y + 11, s * 29, NECK_Y + 5);
        h.lineStyle(0);
      } });
    }
    const red = 0xe8435f;
    for (const s of [-1, 1]) shape(g, M(0, NECK_Y + 30).C(s * 15, NECK_Y + 18, s * 17, NECK_Y + 40, 0, NECK_Y + 32).pts, red, { band: 2, lw: lw * 0.75 });
    for (const s of [-1, 1]) shape(g, M(s * 1, NECK_Y + 33).Q(s * 6, NECK_Y + 42, s * 8, NECK_Y + 52).L(s * 3, NECK_Y + 50).Q(s * 2, NECK_Y + 42, -s * 1, NECK_Y + 34).pts, red, { band: 1.5, lw: lw * 0.7 });
    shape(g, ell(0, NECK_Y + 31.5, 3.6, 3.6), darken(red, 0.08), { band: 1, lw: lw * 0.65 });
  } else if (st === 'aline') {
    // Peter Pan collar
    const col = lum(c1) > 0.85 ? ink(c1, [c2], 0.08) : WHITE;
    for (const s of [-1, 1]) {
      shape(g, M(0, NECK_Y + 12).Q(s * 8, NECK_Y + 2, s * 16, NECK_Y - 1).Q(s * 24, NECK_Y + 4, s * 22, NECK_Y + 12).Q(s * 16, NECK_Y + 22, 0, NECK_Y + 14).pts,
        col, { band: 2.5, lw: lw * 0.8, ol: outlineOf(lum(c1) > 0.85 ? col : c1) });
    }
  }
}

// ---------- sleeves
const DOWN_ANG = Math.atan2(ARM_POSES.down.e[1] - GEO.shoulder[1], ARM_POSES.down.e[0] - GEO.shoulder[0]);
function drawSleeve(g, s, poseName, ctx) {
  const { st, c1, c2 } = ctx;
  const P = ARM_POSES[poseName] || ARM_POSES.down;
  const [sx, sy] = GEO.shoulder;
  const ang = Math.atan2(P.e[1] - sy, P.e[0] - sx);
  const d = ang - DOWN_ANG;
  // right-side geometry, rotated about the shoulder with the upper arm, then mirrored
  const at = (x, y) => { const [rx, ry] = rotPts([x, y], sx, sy, d); return [s * rx, ry]; };
  const lw = L();
  if (st === 'aline') {
    const [cx, cy] = at(37, NECK_Y + 14);
    const rot = s * (0.25 + d);
    shape(g, ell(cx, cy, 17, 14, rot), c1, { band: 4, inner: (h) => {
      stroke(h, 2.4, shadeOf(c1), 0.85);
      const [a1, b1] = at(31, NECK_Y + 4), [a2, b2] = at(41, NECK_Y + 14), [a3, b3] = at(35, NECK_Y + 26);
      h.moveTo(a1, b1); h.quadraticCurveTo(a2, b2, a3, b3);
      h.lineStyle(0);
      const [hx, hy] = at(32, NECK_Y + 7);
      h.beginFill(WHITE, 0.6); h.drawEllipse(hx, hy, 5, 3); h.endFill();
    } });
    // cuff ring around the arm, just below the puff (perpendicular to the upper arm)
    const ux = Math.cos(ang), uy = Math.sin(ang);
    const [px, py] = at(37, NECK_Y + 14);
    shape(g, ell(px + s * ux * 11, py + uy * 11, 12.5, 4.5, s * (ang - Math.PI / 2)), ctx.trim, { band: 1.5, lw: lw * 0.75 });
  } else if (st === 'ball' || st === 'highlow') {
    const [cx, cy] = at(41, NECK_Y + 23);
    const rot = s * (0.25 + d);
    const col = st === 'ball' ? c1 : c1;
    shape(g, ell(cx, cy, 16, 12.5, rot), col, { band: 4, inner: (h) => {
      stroke(h, 2.2, shadeOf(col), 0.85);
      const [a1, b1] = at(36, NECK_Y + 14), [a2, b2] = at(44, NECK_Y + 22), [a3, b3] = at(40, NECK_Y + 33);
      h.moveTo(a1, b1); h.quadraticCurveTo(a2, b2, a3, b3);
      h.lineStyle(0);
      const [hx, hy] = at(37, NECK_Y + 17);
      h.beginFill(WHITE, 0.55); h.drawEllipse(hx, hy, 5, 2.8); h.endFill();
    } });
    if (st === 'highlow') {
      // ruffle trim under the puff
      const tc = ctx.trim;
      for (let k = -2; k <= 2; k++) {
        const [fx, fy] = at(41 + k * 5.5, NECK_Y + 35 - Math.abs(k) * 1.2);
        shape(g, ell(fx, fy, 4, 3.6, rot), tc, { band: 1, lw: lw * 0.6 });
      }
    } else {
      const [kx, ky] = at(41, NECK_Y + 34);
      shape(g, ell(kx, ky, 12, 3.8, rot), ink(c1, [c2, WHITE], 0.1), { band: 1.2, lw: lw * 0.7 });
    }
  }
}

// ------------------------------------------------------------------ shoes
function shoeBody(cx, s, w, h, lift = 0) {
  return rotPts(M(cx - w + 3, -lift).L(cx + w - 3, -lift).Q(cx + w + 2, -lift, cx + w, -9 - lift)
    .C(cx + w - 1, -h + 4 - lift, cx + 8, -h - lift, cx, -h - lift).C(cx - 8, -h - lift, cx - w + 1, -h + 4 - lift, cx - w, -9 - lift)
    .Q(cx - w - 2, -lift, cx - w + 3, -lift).pts, cx, -8, s * 0.06);
}

/** Both shoes. toeCaps: only the toes, peeking in front of a long hem. */
export function drawShoes(p, toeCaps = false) {
  const g = new PIXI.Graphics();
  const c = p.c1;
  const style = p.style;
  const glass = !!p.glass || style === 'crystal';
  const c2 = p.c2 != null ? p.c2 : (lum(c) > 0.8 ? 0xff8fb8 : lighten(c, 0.45));
  const lw = L();
  const glassFill = (pts, o = {}) => shape(g, pts, c, { shade: false, alpha: 0.6, ol: outlineOf(darken(c, 0.05)), ...o });
  for (const [cx, s] of [[GEO.feet[0][0], -1], [GEO.feet[1][0], 1]]) {
    if (toeCaps) {
      const x = cx + (s > 0 ? -3 : 2);
      const big = style === 'sneaker' ? 1.12 : 1;
      const w = 13 * big;
      const pts = M(x - w, 3).L(x + w, 3).Q(x + w + 4, 3, x + w + 2, -4).C(x + w - 1, -13 * big, x - w + 1, -13 * big, x - w - 2, -4).Q(x - w - 4, 3, x - w, 3).pts;
      const inner = (h) => {
        if (style === 'sneaker') { h.beginFill(lum(c) > 0.9 ? lighten(c2, 0.55) : WHITE, 1); h.drawRoundedRect(x - w - 1, -2, w * 2 + 2, 5, 2.5); h.endFill(); }
        if (style === 'flat') { h.beginFill(c2, 1); h.drawCircle(x + s * 6, -7, 2.6); h.endFill(); }
        h.beginFill(WHITE, 0.8); h.drawEllipse(x - 5, -7, 4.5, 2.2); h.endFill();
        if (glass || style === 'heel') sparkle(h, x + 6, -5, 4);
      };
      if (glass) glassFill(pts, { inner });
      else shape(g, pts, c, { band: 3, inner });
      continue;
    }
    const tilt = s * 0.06;
    // a thin band across the ankle (Mary Jane strap / heel ankle strap), centred on the leg
    const ankleStrap = (y, col, o = {}) => {
      const ax = s < 0 ? -20 : 27;
      const pts = M(ax - 12.5, y - 2).Q(ax, y + 1.5, ax + 12.5, y - 2).L(ax + 12.5, y + 3).Q(ax, y + 6.5, ax - 12.5, y + 3).L(ax - 12.5, y - 2).pts;
      shape(g, pts, col, { band: 1.2, lw: lw * 0.7, ...o });
      return ax;
    };
    if (style === 'flat') {
      const w = 19, h = 21;
      const btn = p.c2 != null ? p.c2 : 0xfff3dc;
      shape(g, shoeBody(cx, s, w, h), c, { band: 4, inner: (h2) => {
        h2.beginFill(darken(c, 0.22)); h2.drawPolygon(rotPts([cx - w + 3, -5, cx + w - 3, -5, cx + w - 2, -1, cx - w + 2, -1], cx, -8, tilt)); h2.endFill();
        // little toe bow
        const by = -h + 8;
        for (const k of [-1, 1]) { h2.beginFill(darken(c, 0.12)); h2.drawPolygon([cx, by, cx + k * 6.5, by - 3.6, cx + k * 6.5, by + 3.6]); h2.endFill(); }
        h2.beginFill(btn); h2.drawCircle(cx, by, 2.2); h2.endFill();
        h2.beginFill(WHITE, 0.75); h2.drawEllipse(cx - 9, -h + 11, 4.5, 2.6); h2.endFill();
      } });
      const ax = ankleStrap(-h - 3, c);
      shape(g, ell(ax + s * 8, -h - 1, 2.8, 2.8, 0, 14), btn, { band: 0.8, lw: lw * 0.55 });
    } else if (style === 'sneaker') {
      const big = 1.12;
      const w = 19 * big, h = 25 * big;
      shape(g, shoeBody(cx, s, w, h), c, { band: 4, inner: (h2) => {
        {
          const sole = lum(c) > 0.9 ? lighten(c2, 0.55) : WHITE;
          h2.beginFill(sole); h2.drawPolygon(rotPts([cx - w, -8, cx + w, -8, cx + w + 1, -1, cx - w - 1, -1], cx, -8, tilt)); h2.endFill();
          stroke(h2, getLW() * 0.45, outlineOf(c), 0.6); polyline(h2, rotPts([cx - w + 1, -8, cx + w - 1, -8], cx, -8, tilt)); h2.lineStyle(0);
          stroke(h2, 2.6, c2);
          h2.moveTo(cx - 6, -21); h2.lineTo(cx + 6, -21); h2.moveTo(cx - 6, -15.5); h2.lineTo(cx + 6, -15.5);
          h2.lineStyle(0);
          h2.beginFill(c2); h2.drawCircle(cx + s * 12, -13, 3.6); h2.endFill();
          h2.beginFill(WHITE, 0.75); h2.drawEllipse(cx - 9, -22, 4.5, 2.6); h2.endFill();
        }
      } });
    } else if (style === 'boot') {
      // leg x at the boot top (tube interpolation) -> shaft centred on the leg
      const lx = s < 0 ? -18.5 : 25.5;
      const cuffC = p.c2 != null ? p.c2 : (lum(c) > 0.8 ? mix(c, 0xffc9e2, 0.55) : lighten(c, 0.38));
      const shaft = M(lx - 13, -60).L(lx + 13, -60).C(lx + 14, -44, cx + 15, -34, cx + 16, -22).L(cx - 16, -22).C(cx - 15, -34, lx - 14, -44, lx - 13, -60).pts;
      shape(g, shaft, c, { band: 4, fx: 0.25, inner: (h2) => {
        h2.beginFill(hiOf(c), 0.5); h2.drawRoundedRect(lx - 8, -52, 4, 22, 2); h2.endFill();
        // two little buttons on the outer side
        h2.beginFill(cuffC); h2.drawCircle(lx + s * 8, -44, 2.4); h2.drawCircle(cx + s * 9, -32, 2.4); h2.endFill();
      } });
      shape(g, shoeBody(cx, s, 20, 26), c, { band: 4, inner: (h2) => {
        h2.beginFill(darken(c, 0.22)); h2.drawPolygon(rotPts([cx - 17, -5, cx + 17, -5, cx + 18, -1, cx - 18, -1], cx, -8, tilt)); h2.endFill();
        h2.beginFill(WHITE, lum(c) < 0.3 ? 0.4 : 0.7); h2.drawEllipse(cx - 7, -14, 5, 3); h2.endFill();
      } });
      // fold-down cuff with a scalloped edge
      const cuff = M(lx - 15, -70).L(lx + 15, -70).Q(lx + 17, -64, lx + 15, -58);
      for (let k = 4; k >= 0; k--) { const x0 = lx - 15 + k * 6, x1 = x0 + 6; cuff.Q((x0 + x1) / 2 + 3, -53, x0, -58, 6); }
      cuff.Q(lx - 17, -64, lx - 15, -70);
      shape(g, cuff.pts, cuffC, { band: 2.5, lw: lw * 0.85, inner: (h2) => { h2.beginFill(WHITE, 0.6); h2.drawEllipse(lx - 7, -66, 4, 1.8); h2.endFill(); } });
    } else if (style === 'heel' || style === 'crystal') {
      const lift = 3;
      // heel peg at the back (outer side)
      const peg = rotPts([cx + s * 9, -6, cx + s * 14, -6, cx + s * 13, 1, cx + s * 10, 1], cx, -8, tilt);
      shape(g, peg, glass ? (style === 'crystal' ? c2 : c) : darken(c, 0.15), { band: 1, lw: lw * 0.7 });
      // ankle strap first (behind the pump's top edge)
      const ax = ankleStrap(-27, c, glass ? { shade: false, alpha: 0.7, ol: outlineOf(darken(c, 0.05)) } : {});
      if (!glass) { g.beginFill(GOLD, 1); g.drawCircle(ax + s * 8, -24.5, 2); g.endFill(); }
      // a low-cut pump with a sweetheart top line: the bare foot (drawn by
      // character.js under it) shows between the vamp and the ankle strap,
      // so it reads as a dainty heel rather than a chunky bootie
      const pump = rotPts(M(cx - 15, -lift).L(cx + 15, -lift).Q(cx + 20, -lift - 1, cx + 18, -lift - 6)
        .C(cx + 17, -lift - 11, cx + 12, -lift - 12.5, cx + 6, -lift - 9).Q(cx, -lift - 5, cx - 6, -lift - 9)
        .C(cx - 12, -lift - 12.5, cx - 17, -lift - 11, cx - 18, -lift - 6).Q(cx - 20, -lift - 1, cx - 15, -lift).pts, cx, -8, tilt);
      const inner = (h2) => {
        if (glass) { stroke(h2, 1.8, WHITE, 0.9); h2.moveTo(cx - 13, -lift - 7.5); h2.quadraticCurveTo(cx - 10, -lift - 10, cx - 6, -lift - 8.5); h2.lineStyle(0); }
        h2.beginFill(WHITE, 0.85); h2.drawEllipse(cx - 7, -lift - 4.5, 4, 2); h2.endFill();
        h2.beginFill(WHITE, 0.8); h2.drawCircle(cx + 10, -lift - 3.5, 1.3); h2.endFill();
        sparkle(h2, cx + 5, -lift - 5, glass ? 4.4 : 3.6);
      };
      if (glass) glassFill(pump, { inner }); else shape(g, pump, c, { band: 3, inner });
      if (style === 'crystal') {
        // crystal shards climbing the ankle
        for (const [dx, dy, hh, w] of [[-3, -20, 14, 4.5], [4, -22, 20, 4], [-10, -19, 10, 3.6]]) {
          const x0 = cx + s * dx;
          shape(g, [x0 - w, dy, x0, dy - hh, x0 + w, dy], c2, { shade: false, alpha: 0.75, lw: lw * 0.55, ol: outlineOf(c2), inner: (h2) => {
            h2.beginFill(WHITE, 0.7); h2.drawPolygon([x0 - w * 0.5, dy - 1, x0, dy - hh + 3, x0 - w * 0.1, dy - 1]); h2.endFill();
          } });
        }
        sparkle(g, cx + s * 9, -38, 4.2);
      }
    }
  }
  return g;
}

/** Bare toes peeking in front of a long hem (no shoes equipped). */
export function drawBareToes(skin) {
  const g = new PIXI.Graphics();
  for (const [cx, s] of [[GEO.feet[0][0], -1], [GEO.feet[1][0], 1]]) {
    const x = cx + (s > 0 ? -3 : 2);
    const pts = M(x - 12, 3).L(x + 12, 3).Q(x + 15, 3, x + 14, -3).C(x + 11, -11, x - 11, -11, x - 14, -3).Q(x - 15, 3, x - 12, 3).pts;
    skinShape(g, pts, skin, { band: 2.5, inner: (h) => { h.beginFill(skinHi(skin), 0.8); h.drawEllipse(x - 4, -5, 4, 2); h.endFill(); } });
  }
  return g;
}
