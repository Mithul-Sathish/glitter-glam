// Dresses, skirt decos and shoes for the sticker-style girl (src/character.js).
//
// Every skirt is a parametric surface P(t, v) (STYLE.md §6.2):
//   t in [0,1] runs left -> right, v in [0,1] runs waist (y -182) -> hem.
// The silhouette is the boundary of P, folds are lines of constant t, and
// every tiled deco is placed at (t, v) grid points mapped through P, so decos
// follow any silhouette and can never float over the legs.
//
// buildDress(p) -> { back, front, skirt, long, sleeves(pose, sides) }
//   back:   Graphics behind the legs (high-low back panel) or null
//   front:  Container for the upper body: skirt (sway container) + bodice + waist band
//   skirt:  the skirt Container (pivot at the waist) for the sway hook
//   long:   true for floor-length skirts (shoes become toe caps in front of the hem)
//   sleeves(pose, sides): Graphics with the sleeves / puffs for the given sides
// drawShoes(p, skin, mode) -> Graphics ('full' shoes, or 'toe' caps for long skirts)

import { starPoints, drawDiamond } from './util.js';
import {
  NECK_Y, WAIST, GEO, ARM_POSES,
  M, ell, sym, rotPts, tube,
  shape, skinShape, stroke, polyline, sparkle, heart,
  outlineOf, shadeOf, hiOf, detailOf, lum, mix, darken, lighten, getLW,
} from './charkit.js';

const TOP = -182; // skirt top (WAIST + 2)
const TAU = Math.PI * 2;
const ease = (v, k) => 1 - Math.pow(1 - v, k);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// mermaid: fitted to the knee, then a fin flare
function mermaidW(v) {
  if (v < 0.176) return 26 + 10 * Math.sin((v / 0.176) * Math.PI / 2);
  if (v < 0.56) return 36 - 1.5 * ((v - 0.176) / 0.384);
  return 34.5 + 51.5 * Math.pow((v - 0.56) / 0.44, 1.55);
}

/** Per-style skirt surfaces. hem = centre hem y, sag = how much higher the side corners sit. */
const SKIRTS = {
  mini: { hem: -104, sag: 5, panels: 10, amp: 2.6, k: 5, w: (v) => 26 + 42 * ease(v, 1.4) },
  aline: { hem: -60, sag: 8, panels: 9, amp: 5.5, k: 6, w: (v) => 26 + 58 * ease(v, 1.7) },
  tutu: { hem: -128, sag: 13, panels: 12, amp: 5, k: 6, w: (v) => 26 + 66 * ease(v, 2.4) },
  ball: { hem: -14, sag: 8, panels: 7, amp: 5, k: 8, w: (v) => 26 + 80 * ease(v, 2.3) },
  gown: { hem: -6, sag: 5, panels: 6, amp: 3, k: 7, w: (v) => 26 + 14 * Math.sin(Math.min(1, v / 0.3) * Math.PI / 2) + 40 * Math.pow(v, 2.2) },
  mermaid: { hem: 0, sag: 4, panels: 5, amp: 7, k: 6, w: mermaidW },
  highlow: { hem: -92, sag: -14, panels: 8, amp: 3, k: 5, w: (v) => 26 + 44 * ease(v, 1.5) },
  highlowBack: { hem: -8, sag: 6, panels: 7, amp: 5, k: 8, w: (v) => 26 + 78 * ease(v, 1.8) },
};
const LONG = { ball: true, gown: true, mermaid: true };

function skirtP(cfg) {
  const { hem, sag, panels, amp, w } = cfg;
  const top = cfg.top != null ? cfg.top : TOP;
  return (t, v) => {
    const s = 2 * t - 1;
    const f = (t * panels) % 1;
    const wave = amp * Math.sin(Math.PI * f) * Math.pow(v, 10);
    return [s * w(v), top + (hem - sag - top) * v + sag * (1 - s * s) * v * v + wave];
  };
}

/** Closed polygon of the (t,v) rectangle [t0,t1] x [v0,v1] mapped through P. */
function region(Pf, t0, t1, v0, v1, m = 14) {
  const pts = [];
  const nt = Math.max(2, Math.ceil((t1 - t0) * 110));
  for (let i = 0; i <= m; i++) pts.push(...Pf(t0, v0 + ((v1 - v0) * i) / m));
  for (let i = 1; i <= nt; i++) pts.push(...Pf(t0 + ((t1 - t0) * i) / nt, v1));
  for (let i = m - 1; i >= 0; i--) pts.push(...Pf(t1, v0 + ((v1 - v0) * i) / m));
  for (let i = nt - 1; i >= 1; i--) pts.push(...Pf(t0 + ((t1 - t0) * i) / nt, v0));
  return pts;
}
/** Region whose t-range varies with v: tf(v) -> [t0, t1]. */
function bandT(Pf, tf, v0, v1, m = 16) {
  const L = [], R = [];
  for (let i = 0; i <= m; i++) {
    const v = v0 + ((v1 - v0) * i) / m; const [a, b] = tf(v);
    L.push(...Pf(clamp(a, 0, 1), v)); R.unshift(...Pf(clamp(b, 0, 1), v));
  }
  const out = L.slice();
  for (let i = 0; i < R.length; i += 2) out.push(R[i], R[i + 1]);
  return out;
}
/** Polygon of an ellipse drawn in (t,v) space (clamped inside the surface). */
function blob(Pf, tc, vc, a, b, n = 30) {
  const o = [];
  for (let i = 0; i < n; i++) {
    const th = (i / n) * TAU;
    o.push(...Pf(clamp(tc + a * Math.cos(th), 0.015, 0.985), clamp(vc + b * Math.sin(th), 0.02, 0.985)));
  }
  return o;
}
function tLine(Pf, t, v0, v1, n = 12) { const o = []; for (let i = 0; i <= n; i++) o.push(...Pf(t, v0 + ((v1 - v0) * i) / n)); return o; }
function vLine(Pf, v, t0, t1, n = 40) { const o = []; for (let i = 0; i <= n; i++) o.push(...Pf(t0 + ((t1 - t0) * i) / n, v)); return o; }

/** Deterministic tile grid in (t, v): [t, v, rnd]. */
function tiles(rows, k, v0 = 0.2, v1 = 0.86, seed = 7) {
  let s = seed; const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const out = [];
  for (let r = 0; r < rows; r++) {
    const v = v0 + ((v1 - v0) * (r + 0.5)) / rows;
    const cols = Math.round(3 + v * k);
    for (let c = 0; c < cols; c++) {
      const t = ((c + (r % 2 ? 0.75 : 0.25)) / cols) * 0.84 + 0.08;
      out.push([t + (rnd() - 0.5) * 0.02, v + (rnd() - 0.5) * 0.035, rnd()]);
    }
  }
  return out;
}

/** Ink colour for "printed" decos: c2 when it reads on c1, else white (or a deeper tint on very pale fabric). */
function inkOf(c1, c2) {
  const L = lum(c1);
  if (Math.abs(lum(c2) - L) >= 0.16) return c2;
  if (L > 0.8) return mix(c2, darken(c1, 0.3), 0.55);
  return 0xffffff;
}
const STAR_GOLD = 0xffe08a;

// ============================================================ skirt construction

/** Shaded skirt body: fill + crescent, fold wedges, satin streak, then inner(h), outline last. */
function skirtBody(g, Pf, col, o = {}) {
  const sil = region(Pf, 0, 1, 0, 1);
  const folds = o.folds || [0.2, 0.42, 0.62, 0.82];
  const sh = shadeOf(col);
  shape(g, sil, col, {
    band: o.band || 10, fx: 0.4, fy: 0.02, ol: o.ol,
    inner: (h) => {
      // soft drape folds: thin tapered wedges that open toward the hem
      const v0 = o.foldV0 != null ? o.foldV0 : 0.3;
      for (const t of folds) {
        h.beginFill(sh, 0.7);
        h.drawPolygon(bandT(Pf, (v) => { const k = (v - v0) / (1 - v0); return [t - 0.004 * k, t + 0.032 * k * k + 0.004]; }, v0, 1, 12));
        h.endFill();
      }
      // satin streak down the left
      if (o.streak !== false) {
        const st = o.streakT || 0.24;
        h.beginFill(hiOf(col), 0.5);
        h.drawPolygon(bandT(Pf, (v) => { const k = Math.sin(Math.PI * (v - 0.1) / 0.78); return [st - 0.024 * k, st + 0.018 * k]; }, 0.1, 0.88, 14));
        h.endFill();
      }
      if (o.inner) o.inner(h);
    },
  });
}

/** c2 band along the hem (follows the scallops). */
function hemTrim(h, Pf, c2, v0 = 0.9, dots = false) {
  h.beginFill(c2); h.drawPolygon(region(Pf, 0, 1, v0, 1)); h.endFill();
  stroke(h, Math.max(2, getLW() * 0.55), outlineOf(c2), 0.75); polyline(h, vLine(Pf, v0, 0.004, 0.996)); h.lineStyle(0);
  if (dots) {
    h.beginFill(0xffffff, 0.9);
    for (let i = 0; i < 14; i++) { const [x, y] = Pf((i + 0.5) / 14, (v0 + 1) / 2 - 0.005); h.drawCircle(x, y, 1.8); }
    h.endFill();
  }
}

// ============================================================ decos

function rose(g, x, y, r, col) {
  shape(g, ell(x, y, r, r * 0.95), col, { band: 2, lw: getLW() * 0.75, inner: (h) => {
    stroke(h, 1.8, darken(col, 0.28), 0.9); h.arc(x + 0.5, y + 0.5, r * 0.45, -0.4, Math.PI * 1.4); h.lineStyle(0);
    h.beginFill(0xffffff, 0.6); h.drawEllipse(x - r * 0.4, y - r * 0.4, r * 0.28, r * 0.18); h.endFill();
  } });
}
function leaf(g, x, y, s, a) {
  shape(g, ell(x, y, 6 * s, 3.2 * s, a), 0x7fd39a, { band: 1.2, lw: getLW() * 0.6 });
}
function flower(g, x, y, r, col, mid = 0xffd35c, a = 0.95) {
  g.beginFill(col, a);
  for (let k = 0; k < 5; k++) { const b = (k / 5) * TAU - Math.PI / 2; g.drawEllipse(x + Math.cos(b) * r * 0.62, y + Math.sin(b) * r * 0.62, r * 0.48, r * 0.48); }
  g.endFill();
  g.beginFill(mid, 1); g.drawCircle(x, y, r * 0.32); g.endFill();
}
function moon(g, x, y, r, col, a = 0.95) {
  g.beginFill(col, a); g.drawCircle(x, y, r);
  g.beginHole(); g.drawCircle(x + r * 0.45, y - r * 0.32, r * 0.8); g.endHole(); g.endFill();
}
function snowflake(g, x, y, r, col = 0xffffff, a = 0.95) {
  stroke(g, Math.max(1.4, r * 0.22), col, a);
  for (let k = 0; k < 3; k++) {
    const b = (k / 3) * Math.PI + Math.PI / 2;
    const dx = Math.cos(b) * r, dy = Math.sin(b) * r;
    g.moveTo(x - dx, y - dy); g.lineTo(x + dx, y + dy);
    for (const sg of [-1, 1]) {
      const mx = x + sg * dx * 0.6, my = y + sg * dy * 0.6;
      for (const q of [-0.7, 0.7]) { g.moveTo(mx, my); g.lineTo(mx + sg * r * 0.32 * Math.cos(b + q), my + sg * r * 0.32 * Math.sin(b + q)); }
    }
  }
  g.lineStyle(0);
  g.beginFill(col, a); g.drawCircle(x, y, r * 0.2); g.endFill();
}
function lolly(g, x, y, r, col) {
  g.beginFill(col, 0.95); g.drawCircle(x, y, r); g.endFill();
  stroke(g, Math.max(1.6, r * 0.22), 0xffffff, 0.95);
  for (let i = 0; i <= 22; i++) { const t = i / 22, a = t * 2.1 * TAU, rr = t * r * 0.84; const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr; if (i) g.lineTo(px, py); else g.moveTo(px, py); }
  g.lineStyle(0);
}
function bubble(g, x, y, r) {
  g.beginFill(0xffffff, 0.2); g.drawCircle(x, y, r); g.endFill();
  stroke(g, Math.max(1.4, r * 0.18), 0xffffff, 0.9); g.drawCircle(x, y, r); g.lineStyle(0);
  g.beginFill(0xffffff, 0.95); g.drawEllipse(x - r * 0.38, y - r * 0.4, Math.max(1.3, r * 0.24), Math.max(1, r * 0.17)); g.endFill();
}
function star5(g, x, y, r, col, a = 1) {
  g.beginFill(col, a); g.drawPolygon(starPoints(x, y, 5, r, r * 0.48)); g.endFill();
  g.beginFill(0xffffff, 0.75 * a); g.drawCircle(x - r * 0.2, y - r * 0.18, Math.max(0.9, r * 0.18)); g.endFill();
}

/** Tiled, printed decos on a skirt surface. */
function tiledDeco(h, Pf, cfg, p, opt = {}) {
  const deco = p.deco;
  const c1 = p.c1, c2 = p.c2 != null ? p.c2 : lighten(c1, 0.5);
  const ink = inkOf(c1, c2);
  const v1 = opt.v1 || 0.86, v0 = opt.v0 || 0.2;
  const rows = opt.rows || (cfg.k >= 8 ? 6 : cfg.k >= 6 ? 5 : 4);
  const size = (v, base) => Math.min(base * (0.65 + 0.55 * v), cfg.w(v) * 0.15) * (opt.scale || 1);
  const pts = tiles(rows, cfg.k, v0, v1, opt.seed || 7);
  const at = (t, v) => Pf(t, v);
  switch (deco) {
    case 'dots':
      h.beginFill(ink, 0.92);
      for (const [t, v] of pts) { const [x, y] = at(t, v); h.drawCircle(x, y, size(v, 4.4)); }
      h.endFill();
      break;
    case 'hearts':
      for (const [t, v, r] of pts) { const [x, y] = at(t, v); heart(h, x, y, size(v, 6.2), r < 0.3 ? 0xffffff : ink, 0.94); }
      break;
    case 'stars': {
      const gold = lum(c1) > 0.72 ? 0xf5b42e : STAR_GOLD;
      for (const [t, v, r] of pts) { const [x, y] = at(t, v); if (r < 0.75) star5(h, x, y, size(v, 7.4), gold); else sparkle(h, x, y, size(v, 5), 0xffffff, 0.95); }
      break;
    }
    case 'sparkle': {
      const light = lum(c1) > 0.8;
      const a = light ? mix(c2, darken(c1, 0.25), 0.4) : 0xffffff;
      const b = light ? 0xffffff : mix(c2, 0xffffff, 0.45);
      for (const [t, v, r] of pts) {
        const [x, y] = at(t, v);
        sparkle(h, x, y, size(v, r < 0.5 ? 7.5 : 5.2), r < 0.62 ? a : b, 0.95);
      }
      h.beginFill(a, 0.7);
      for (const [t, v] of tiles(rows, cfg.k, v0, v1, 31)) { const [x, y] = at(t, v); h.drawCircle(x, y, 1.6); }
      h.endFill();
      break;
    }
    case 'galaxy': {
      const neb = mix(c2, 0xffffff, 0.2);
      for (const [tc, vc, a, b, col, al] of [[0.28, 0.45, 0.16, 0.14, neb, 0.38], [0.7, 0.66, 0.18, 0.15, neb, 0.34], [0.5, 0.9, 0.3, 0.07, 0xff8fc7, 0.3], [0.3, 0.5, 0.08, 0.07, 0xff8fc7, 0.3], [0.72, 0.62, 0.08, 0.07, 0x9fdcff, 0.3]]) {
        h.beginFill(col, al); h.drawPolygon(blob(Pf, tc, vc, a, b)); h.endFill();
      }
      h.beginFill(0xffffff, 0.92);
      for (const [t, v, r] of tiles(rows + 2, cfg.k + 4, 0.14, 0.95, 13)) { const [x, y] = at(t, v); h.drawCircle(x, y, 1.1 + r * 1.6); }
      h.endFill();
      for (const [t, v, r] of tiles(3, cfg.k - 2, 0.3, 0.85, 5)) { const [x, y] = at(t, v); sparkle(h, x, y, size(v, 7), r < 0.5 ? 0xffd1ec : 0xffffff, 0.95); }
      break;
    }
    case 'stripes': {
      const n = opt.stripes || (cfg.k >= 7 ? 9 : 7);
      const col = Math.abs(lum(c2) - lum(c1)) >= 0.12 ? c2 : 0xffffff;
      h.beginFill(col, 0.92);
      for (let i = 0; i < n; i++) { const tc = (i + 0.5) / n; h.drawPolygon(region(Pf, tc - 0.22 / n, tc + 0.22 / n, 0, 1, 10)); }
      h.endFill();
      break;
    }
    case 'rainbow': {
      const bands = [0xff8fae, 0xffb878, 0xffe27a, 0x8fe0b0, 0x8fc4f5, 0xc0a0f0];
      const b0 = 0.42, bw = (0.9 - b0) / bands.length;
      bands.forEach((col, i) => { h.beginFill(col, 0.92); h.drawPolygon(region(Pf, 0, 1, b0 + i * bw, b0 + (i + 1) * bw + 0.004, 4)); h.endFill(); });
      h.beginFill(0xffffff, 0.95);
      for (const [t, v] of tiles(2, cfg.k - 3, 0.16, 0.36, 3)) { const [x, y] = at(t, v); sparkle(h, x, y, size(v, 6)); }
      h.endFill();
      break;
    }
    case 'lace': {
      // lace band near the hem: c2 band with a scalloped top edge and eyelets
      const lc = Math.abs(lum(c2) - lum(c1)) >= 0.1 ? c2 : 0xffffff;
      const lv = opt.laceV || 0.76;
      h.beginFill(lc, 0.95); h.drawPolygon(region(Pf, 0, 1, lv + 0.04, 1)); h.endFill();
      const n = Math.round(cfg.w(lv) / 7);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n; const [x, y] = at(t, lv + 0.045); const r = cfg.w(lv) / n * 1.05;
        h.beginFill(lc, 0.95); h.drawCircle(x, y, r); h.endFill();
        h.beginFill(c1, 0.75); h.drawCircle(x, y - r * 0.1, r * 0.34); h.endFill();
        const [dx, dy] = at(t, lv - 0.03); h.beginFill(lc, 0.9); h.drawCircle(dx, dy, 1.7); h.endFill();
      }
      h.beginFill(mix(lc, c1, 0.35), 0.8);
      const m = Math.round(cfg.w(0.95) / 5);
      for (let i = 0; i < m; i++) { const [x, y] = at((i + 0.5) / m, 0.92); h.drawCircle(x, y, 2.2); }
      h.endFill();
      // a few small lace flowers above
      for (const [t, v] of tiles(2, cfg.k - 3, 0.3, 0.6, 9)) { const [x, y] = at(t, v); flower(h, x, y, size(v, 6), lc, mix(lc, c1, 0.5), 0.9); }
      break;
    }
    case 'petals': {
      const col = inkOf(c1, c2);
      for (const [t, v, r] of pts) {
        const [x, y] = at(t, v);
        if (r < 0.7) flower(h, x, y, size(v, 8.5), r < 0.35 ? 0xffffff : col, 0xffd35c);
        else { h.beginFill(col, 0.9); h.drawEllipse(x, y, size(v, 3.6), size(v, 2.3)); h.endFill(); }
      }
      break;
    }
    case 'ice':
      for (const [t, v, r] of pts) { const [x, y] = at(t, v); if (r < 0.7) snowflake(h, x, y, size(v, 8)); else sparkle(h, x, y, size(v, 4.5)); }
      break;
    case 'moons':
      for (const [t, v, r] of pts) { const [x, y] = at(t, v); if (r < 0.55) moon(h, x, y, size(v, 8.5), 0xfff3c0); else sparkle(h, x, y, size(v, 5), 0xffffff); }
      break;
    case 'bubbles':
      for (const [t, v, r] of pts) { const [x, y] = at(t, v); bubble(h, x, y, size(v, 4 + r * 5.5)); }
      break;
    case 'swirls': {
      const cols = [0xff5f9e, 0x5fc8f5, 0xa66ae0, 0x46c791, 0xffb347];
      pts.forEach(([t, v, r], i) => { const [x, y] = at(t, v); if (r < 0.72) lolly(h, x, y, size(v, 8), cols[i % cols.length]); else sparkle(h, x, y, size(v, 4.5)); });
      break;
    }
    default: break;
  }
}

/** Little matching motifs on the bodice so the dress reads as one fabric. */
function bodiceDeco(h, p, spots) {
  const c1 = p.c1, c2 = p.c2 != null ? p.c2 : lighten(c1, 0.5);
  const ink = inkOf(c1, c2);
  for (const [x, y, s] of spots) {
    switch (p.deco) {
      case 'dots': h.beginFill(ink, 0.92); h.drawCircle(x, y, 3.4 * s); h.endFill(); break;
      case 'hearts': heart(h, x, y, 5 * s, ink, 0.94); break;
      case 'stars': star5(h, x, y, 5.6 * s, lum(c1) > 0.72 ? 0xf5b42e : STAR_GOLD); break;
      case 'sparkle': sparkle(h, x, y, 5 * s, lum(c1) > 0.8 ? mix(c2, darken(c1, 0.25), 0.4) : 0xffffff, 0.95); break;
      case 'galaxy': h.beginFill(0xffffff, 0.9); h.drawCircle(x, y, 1.6 * s); h.endFill(); sparkle(h, x + 6, y - 5, 3.5 * s, 0xffd1ec); break;
      case 'petals': flower(h, x, y, 6.5 * s, ink); break;
      case 'ice': snowflake(h, x, y, 6 * s); break;
      case 'moons': moon(h, x, y, 6 * s, 0xfff3c0); break;
      case 'bubbles': bubble(h, x, y, 4 * s); break;
      case 'swirls': lolly(h, x, y, 5.5 * s, 0xff5f9e); break;
      default: break;
    }
  }
}

// ============================================================ absolute (mythic) decos

function zodiacDeco(h, Pf) {
  const vc = 0.5;
  const ring = (a, b, col, w, al) => {
    const o = []; for (let i = 0; i <= 64; i++) { const th = (i / 64) * TAU; o.push(...Pf(clamp(0.5 + a * Math.cos(th), 0.02, 0.98), clamp(vc + b * Math.sin(th), 0.03, 0.97))); }
    stroke(h, w, col, al); polyline(h, o); h.lineStyle(0);
  };
  ring(0.4, 0.2, 0x9bd7f5, 2.6, 0.6);
  ring(0.22, 0.4, 0x9bd7f5, 2.2, 0.5);
  ring(0.15, 0.13, STAR_GOLD, 2, 0.45);
  // constellation lines + stars
  for (let i = 0; i < 12; i++) {
    const th = (i / 12) * TAU;
    const [x, y] = Pf(0.5 + 0.4 * Math.cos(th), vc + 0.2 * Math.sin(th));
    const big = i % 3 === 0;
    h.beginFill(big ? STAR_GOLD : 0xffffff, 0.96);
    h.drawPolygon(starPoints(x, y, big ? 5 : 4, big ? 6.5 : 4.2, big ? 2.8 : 1.6));
    h.endFill();
  }
  h.beginFill(0xffffff, 0.85);
  for (const [t, v, r] of tiles(6, 10, 0.12, 0.96, 21)) { const [x, y] = Pf(t, v); h.drawCircle(x, y, 0.9 + r * 1.3); }
  h.endFill();
  const [cx, cy] = Pf(0.5, vc);
  h.beginFill(STAR_GOLD, 0.25); h.drawCircle(cx, cy, 24); h.endFill();
  h.beginFill(0xfff3b0, 0.97); h.drawPolygon(starPoints(cx, cy, 12, 15, 11)); h.endFill();
  h.beginFill(0xffffff, 0.9); h.drawCircle(cx - 4, cy - 4, 3.6); h.endFill();
  const [mx, my] = Pf(0.5 + 0.22 * Math.cos(-0.9), vc + 0.4 * Math.sin(-0.9));
  moon(h, mx, my, 8, 0xdff3fb);
}

function dragonDeco(h, Pf, cfg) {
  let row = 0;
  for (let v = 0.06; v <= 0.99; v += 0.062, row++) {
    const w = cfg.w(v);
    const r = 5.5 + 5.5 * v;
    const n = Math.max(2, Math.round((w * 2) / (r * 1.6)));
    const t2 = Math.min(1, v * 1.1);
    for (let i = 0; i <= n; i++) {
      const t = (i + (row % 2 ? 0.5 : 0)) / n;
      if (t < 0.03 || t > 0.97) continue;
      const [x, y] = Pf(t, v);
      h.lineStyle({ width: 1.3, color: 0x40060f, alpha: 0.5 });
      h.beginFill(mix(0x6a0f22, 0xff8c2a, t2), 0.97);
      h.moveTo(x, y - r);
      h.bezierCurveTo(x + r * 0.98, y - r * 0.45, x + r * 0.82, y + r * 0.8, x, y + r * 0.9);
      h.bezierCurveTo(x - r * 0.82, y + r * 0.8, x - r * 0.98, y - r * 0.45, x, y - r);
      h.closePath(); h.endFill(); h.lineStyle(0);
      h.beginFill(mix(0xc42a1e, 0xffd35c, t2), 0.85); h.drawEllipse(x, y - r * 0.1, r * 0.48, r * 0.42); h.endFill();
      h.beginFill(0xfff3b0, 0.3 + 0.4 * t2); h.drawEllipse(x - r * 0.18, y - r * 0.36, r * 0.22, r * 0.16); h.endFill();
    }
  }
  // molten seam down the front
  const seam = []; for (let i = 0; i <= 14; i++) { const v = i / 14; seam.push(...Pf(0.5 + Math.sin(v * 9) * 0.035, v * 0.97)); }
  stroke(h, 6, 0xff5a1a, 0.5); polyline(h, seam);
  stroke(h, 2.4, 0xfff3b0, 0.95); polyline(h, seam); h.lineStyle(0);
  for (const [t, v, s] of [[0.22, 0.9, 5], [0.8, 0.86, 4.5], [0.12, 0.98, 4], [0.9, 0.97, 3.5]]) { const [x, y] = Pf(t, v); sparkle(h, x, y, s, 0xffd35c); }
}

function prismDeco(h, Pf) {
  const bands = [0xff5f9e, 0xf5a91a, 0xffd35c, 0x46c791, 0x5ba8ec, 0x8a5fc0];
  const t0 = 0.1, t1 = 0.9, bw = (t1 - t0) / bands.length;
  bands.forEach((col, i) => { h.beginFill(col, 0.5); h.drawPolygon(region(Pf, t0 + i * bw, t0 + (i + 1) * bw, 0.1, 0.97, 16)); h.endFill(); });
  h.beginFill(0xffffff, 0.9);
  for (const [t, v] of [[0.2, 0.6], [0.78, 0.5], [0.45, 0.84], [0.6, 0.3], [0.32, 0.35]]) { const [x, y] = Pf(t, v); sparkle(h, x, y, 6); }
  h.endFill();
}

function sakuraBranch(h, Pf) {
  const br = []; for (let i = 0; i <= 20; i++) { const t = 0.06 + 0.72 * (i / 20); br.push(...Pf(t, 0.78 - 0.32 * (i / 20) + Math.sin(i * 0.7) * 0.03)); }
  stroke(h, 4, 0x7a5040, 0.9); polyline(h, br);
  const twig = (t, v, dt, dv) => { const [a, b] = Pf(t, v), [c, d] = Pf(t + dt, v + dv); h.moveTo(a, b); h.lineTo(c, d); };
  stroke(h, 3, 0x7a5040, 0.9); twig(0.3, 0.68, 0.04, -0.2); twig(0.52, 0.6, 0.06, 0.16); h.lineStyle(0);
  const blossom = (x, y, s) => {
    for (let k = 0; k < 5; k++) {
      const b = (k / 5) * TAU - 0.4;
      h.beginFill(k % 2 ? 0xffffff : 0xffc9e2, 0.97); h.drawEllipse(x + Math.cos(b) * s * 0.75, y + Math.sin(b) * s * 0.75, s * 0.6, s * 0.5); h.endFill();
    }
    h.beginFill(0xff5f9e); h.drawCircle(x, y, s * 0.3); h.endFill();
  };
  for (const [t, v, s] of [[0.1, 0.76, 8], [0.24, 0.7, 10], [0.34, 0.48, 8], [0.46, 0.6, 9], [0.6, 0.76, 8], [0.7, 0.5, 10], [0.8, 0.44, 7]]) { const [x, y] = Pf(t, v); blossom(x, y, s); }
}

function bodiceVStripes(h, pts, xs, w, col, a) {
  for (const x of xs) {
    let poly = clipX(pts, x - w / 2, x + w / 2);
    if (poly.length >= 6) { h.beginFill(col, a); h.drawPolygon(poly); h.endFill(); }
  }
}
/** Keep the part of a closed polygon between x0 and x1. */
function clipX(p, x0, x1) {
  const clip = (pp, inside, cut) => {
    const out = []; const n = pp.length / 2;
    for (let i = 0; i < n; i++) {
      const ax = pp[i * 2], ay = pp[i * 2 + 1], j = (i + 1) % n, bx = pp[j * 2], by = pp[j * 2 + 1];
      const ai = inside(ax), bi = inside(bx);
      if (ai) out.push(ax, ay);
      if (ai !== bi) { const t = (cut - ax) / (bx - ax); out.push(cut, ay + (by - ay) * t); }
    }
    return out;
  };
  return clip(clip(p, (x) => x >= x0, x0), (x) => x <= x1, x1);
}

// ============================================================ bodice

/** Bodice outline. neck: 'scoop' | 'straight' | 'sweet' | 'square'. */
function bodicePts(neck) {
  const y0 = neck === 'scoop' ? NECK_Y + 12 : neck === 'straight' ? NECK_Y + 16 : neck === 'square' ? NECK_Y + 10 : NECK_Y + 21;
  const right = M(0, y0);
  if (neck === 'scoop') right.Q(12, NECK_Y + 12, 16, NECK_Y - 1).L(26, NECK_Y - 1).C(36, NECK_Y + 1, 39, NECK_Y + 10, 37, NECK_Y + 24);
  else if (neck === 'straight') right.L(30, NECK_Y + 15).Q(37, NECK_Y + 17, 36, NECK_Y + 26);
  else if (neck === 'square') right.L(17, NECK_Y + 10).L(18, NECK_Y - 1).L(27, NECK_Y - 1).C(36, NECK_Y + 1, 39, NECK_Y + 10, 37, NECK_Y + 24);
  else right.Q(5, NECK_Y + 8, 17, NECK_Y + 9).Q(31, NECK_Y + 11, 35, NECK_Y + 22);
  right.C(33, WAIST + 30, 28, WAIST + 12, 30, WAIST + 2).Q(0, WAIST + 7, 0, WAIST + 7);
  return sym(right.pts);
}

const NECKS = { aline: 'scoop', mini: 'straight', tutu: 'straight', ball: 'sweet', gown: 'sweet', mermaid: 'sweet', highlow: 'sweet' };

function drawStraps(g, c1, xTop = 21, xBot = 25, yBot = NECK_Y + 18, w = 5) {
  for (const s of [-1, 1]) {
    stroke(g, w + getLW() * 1.3, outlineOf(c1)); g.moveTo(s * xBot, yBot); g.quadraticCurveTo(s * (xTop + 1), NECK_Y + 4, s * xTop, NECK_Y - 2);
    stroke(g, w, c1); g.moveTo(s * xBot, yBot); g.quadraticCurveTo(s * (xTop + 1), NECK_Y + 4, s * xTop, NECK_Y - 2);
    g.lineStyle(0);
  }
}

function bowShape(g, bx, by, col, k = 1, tails = false) {
  const lw = getLW() * 0.8;
  if (tails) for (const s of [-1, 1]) shape(g, M(bx + s * 2, by + 4).Q(bx + s * 10 * k, by + 14 * k, bx + s * 13 * k, by + 30 * k).L(bx + s * 7 * k, by + 26 * k).L(bx + s * 2 * k, by + 31 * k).Q(bx + s * 3 * k, by + 16 * k, bx - s * 2, by + 6).pts, col, { band: 2, lw });
  for (const s of [-1, 1]) {
    shape(g, M(bx, by).C(bx + s * 19 * k, by - 16 * k, bx + s * 22 * k, by + 12 * k, bx, by + 2).pts, col, { band: 3, lw, inner: (h) => {
      stroke(h, 1.8, detailOf(col), 0.7); h.moveTo(bx + s * 4 * k, by); h.quadraticCurveTo(bx + s * 11 * k, by - 3 * k, bx + s * 14 * k, by - 6 * k); h.lineStyle(0);
    } });
  }
  shape(g, ell(bx, by + 1, 4.8 * k, 5 * k), darken(col, 0.06), { band: 1.5, lw });
  g.beginFill(0xffffff, 0.7); g.drawEllipse(bx - 9 * k, by - 4 * k, 3 * k, 1.8 * k); g.endFill();
}

function waistBand(g, c2, style) {
  shape(g, M(-31, WAIST - 4).Q(0, WAIST, 31, WAIST - 4).L(31, WAIST + 6).Q(0, WAIST + 10, -31, WAIST + 6).pts, c2, { band: 2.5, lw: getLW() * 0.78, inner: (h) => {
    h.beginFill(hiOf(c2), 0.6); h.drawRoundedRect(-24, WAIST - 1.5, 14, 2.6, 1.3); h.endFill();
  } });
}

// ============================================================ dress

export function buildDress(p) {
  const style = SKIRTS[p.style] ? p.style : 'aline';
  const c1 = p.c1, c2 = p.c2 != null ? p.c2 : lighten(c1, 0.45);
  const deco = p.deco || 'none';
  const cfg = SKIRTS[style];
  const Pf = skirtP(cfg);
  const front = new PIXI.Container();
  const skirt = new PIXI.Container();
  skirt.pivot.set(0, TOP); skirt.position.set(0, TOP);
  const sg = new PIXI.Graphics();
  skirt.addChild(sg);
  front.addChild(skirt);
  let back = null;
  const tiled = !['none', 'zodiac', 'dragonscale', 'sakura', 'prism', 'bowline'].includes(deco);
  const decoOn = (h, P, c, o) => { if (tiled) tiledDeco(h, P, c, p, o); };

  // ---------------- skirt ----------------
  if (style === 'mini') {
    skirtBody(sg, Pf, c1, { band: 7, folds: [], streakT: 0.2, inner: (h) => {
      // knife pleats: a shaded half per panel + crease lines
      for (let i = 0; i < cfg.panels; i++) {
        const t0 = i / cfg.panels, t1 = (i + 1) / cfg.panels;
        h.beginFill(shadeOf(c1), 0.45); h.drawPolygon(region(Pf, t0 + (t1 - t0) * 0.62, t1, 0.12, 1, 8)); h.endFill();
      }
      stroke(h, 2.4, detailOf(c1), 0.6);
      for (let i = 1; i < cfg.panels; i++) polyline(h, tLine(Pf, i / cfg.panels, 0.12, 0.99, 6));
      h.lineStyle(0);
      decoOn(h, Pf, cfg, { v1: 0.84 });
      hemTrim(h, Pf, c2, 0.9);
    } });
  } else if (style === 'aline') {
    skirtBody(sg, Pf, c1, { band: 9, folds: [0.22, 0.5, 0.78], inner: (h) => {
      if (deco === 'bowline') {
        // sailor: two white stripes above the hem
        for (const v of [0.8, 0.86]) { stroke(h, 3.4, c2, 0.95); polyline(h, vLine(Pf, v, 0.01, 0.99)); }
        h.lineStyle(0);
      } else decoOn(h, Pf, cfg, { v1: deco === 'lace' ? 0.7 : 0.84 });
      if (deco !== 'lace') hemTrim(h, Pf, deco === 'bowline' ? c1 : c2, 0.91, deco !== 'bowline');
    } });
  } else if (style === 'tutu') {
    // three tulle layers: c2 (biggest, behind), lighten(c1), then c1 on top
    const layers = [
      [{ ...cfg, hem: cfg.hem + 8, w: (v) => cfg.w(v) + 8 * v, panels: 13, amp: 6 }, c2],
      [{ ...cfg, hem: cfg.hem + 4, w: (v) => cfg.w(v) + 4 * v, panels: 11, amp: 6 }, lighten(c1, 0.22)],
    ];
    for (const [lc, col] of layers) {
      const Pl = skirtP(lc);
      shape(sg, region(Pl, 0, 1, 0, 1), col, { band: 4, fy: 0.02, inner: (h) => {
        stroke(h, 1.6, shadeOf(col), 0.8);
        for (let i = 1; i < 14; i++) polyline(h, tLine(Pl, i / 14, 0.45, 0.98, 5));
        h.lineStyle(0);
      } });
    }
    skirtBody(sg, Pf, c1, { band: 6, folds: [], streakT: 0.22, inner: (h) => {
      stroke(h, 1.8, shadeOf(c1), 0.9);
      for (let i = 1; i < 16; i++) polyline(h, tLine(Pf, i / 16, 0.3, 0.97, 6));
      h.lineStyle(0);
      decoOn(h, Pf, cfg, { rows: 2, v0: 0.4, v1: 0.85, scale: 0.85 });
      h.beginFill(0xffffff, 0.8);
      for (const [t, v] of tiles(2, 8, 0.25, 0.9, 17)) { const [x, y] = Pf(t, v); h.drawCircle(x, y, 1.3); }
      h.endFill();
    } });
  } else if (style === 'ball') {
    // petticoat peeking under the hem
    const pet = { ...cfg, hem: -4, sag: 7, w: (v) => cfg.w(v) + 3 * v, panels: 15, amp: 4.5 };
    const Pp = skirtP(pet);
    shape(sg, region(Pp, 0, 1, 0.5, 1), c2, { band: 3, fy: 0.3, inner: (h) => {
      stroke(h, 1.8, detailOf(c2), 0.6);
      for (let i = 1; i < 15; i++) polyline(h, tLine(Pp, i / 15, 0.9, 0.985, 3));
      h.lineStyle(0);
    } });
    skirtBody(sg, Pf, c1, { band: 11, folds: [0.14, 0.3, 0.46, 0.6, 0.74, 0.88], foldV0: 0.35, streakT: 0.22, inner: (h) => {
      if (deco === 'zodiac') zodiacDeco(h, Pf);
      else if (deco === 'prism') prismDeco(h, Pf);
      else decoOn(h, Pf, cfg, { v1: 0.9, v0: 0.32 });
    } });
    // swag garland across the hips with roses where the swags meet
    if (deco !== 'prism' && deco !== 'zodiac') {
      const n = 4, vs = 0.2;
      for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 1) / n;
        const sw = bandT(Pf, (v) => { const k = (v - vs) / 0.12; const half = (t1 - t0) / 2 * Math.sqrt(Math.max(0, 1 - k * k)); return [(t0 + t1) / 2 - half, (t0 + t1) / 2 + half]; }, vs, vs + 0.12, 10);
        shape(sg, sw, c2, { band: 2.5, lw: getLW() * 0.75, inner: (h) => {
          stroke(h, 1.6, detailOf(c2), 0.7); polyline(h, vLine(Pf, vs + 0.06, t0 + 0.06, t1 - 0.06, 10)); h.lineStyle(0);
        } });
      }
      const rc = mix(c2, 0xff6fa8, 0.5);
      for (let i = 0; i <= n; i++) {
        const [x, y] = Pf(clamp(i / n, 0.025, 0.975), vs + 0.01);
        leaf(sg, x + (i < n / 2 ? 7 : -7), y + 5, 1, i < n / 2 ? -0.5 : 0.5);
        rose(sg, x, y, 7, rc);
      }
    }
  } else if (style === 'gown') {
    skirtBody(sg, Pf, c1, { band: 10, folds: [0.18, 0.36, 0.62, 0.84], foldV0: 0.22, streakT: 0.28, inner: (h) => {
      decoOn(h, Pf, cfg, { v1: 0.9, v0: 0.22 });
      // side drape: a long satin panel falling from the bow
      h.beginFill(mix(c1, c2, 0.45), 0.85);
      h.drawPolygon(bandT(Pf, (v) => [0.7 + 0.02 * v, 0.76 + 0.17 * v], 0.02, 1, 16));
      h.endFill();
      stroke(h, 2, detailOf(c1), 0.6); polyline(h, tLine(Pf, 0.7, 0.02, 1, 12)); h.lineStyle(0);
    } });
  } else if (style === 'mermaid') {
    skirtBody(sg, Pf, c1, { band: 9, folds: [0.3, 0.5, 0.7], foldV0: 0.62, streakT: 0.3, inner: (h) => {
      if (deco === 'dragonscale') dragonDeco(h, Pf, cfg);
      else {
        // pearl / scale shimmer on the fitted part
        h.beginFill(c2, 0.5);
        for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) { const [x, y] = Pf((i + (r % 2 ? 0.5 : 0.25)) / 4 * 0.84 + 0.08, 0.1 + r * 0.1); h.drawEllipse(x, y, 5.5, 4); }
        h.endFill();
        decoOn(h, Pf, cfg, { v1: 0.92, v0: 0.5, rows: 3 });
      }
      // fin: c2 tulle at the flare
      h.beginFill(mix(c1, c2, 0.5), 0.55); h.drawPolygon(region(Pf, 0, 1, 0.86, 1)); h.endFill();
      stroke(h, 2.2, detailOf(c1), 0.75);
      for (let i = 1; i < cfg.panels; i++) polyline(h, tLine(Pf, i / cfg.panels, 0.6, 1, 8));
      polyline(h, vLine(Pf, 0.58, 0.02, 0.98, 20));
      h.lineStyle(0);
    } });
  } else if (style === 'highlow') {
    // long back panel behind the legs
    const bcfg = SKIRTS.highlowBack, Pb = skirtP(bcfg);
    back = new PIXI.Graphics();
    const bc = shadeOf(c1);
    shape(back, region(Pb, 0, 1, 0, 1), bc, { band: 8, fy: 0.02, shadeCol: shadeOf(bc), ol: outlineOf(c1), inner: (h) => {
      h.beginFill(shadeOf(bc), 0.6);
      for (const t of [0.2, 0.4, 0.6, 0.8]) h.drawPolygon(bandT(Pb, (v) => [t - 0.004, t + 0.03 * v * v + 0.004], 0.3, 1, 10));
      h.endFill();
      hemTrim(h, Pb, c2, 0.94);
      if (deco === 'sakura') {
        h.beginFill(0xffd1dc, 0.95);
        for (const [t, v, r] of [[0.08, 0.86, 5], [0.2, 0.92, 4.5], [0.86, 0.88, 5], [0.95, 0.8, 4], [0.12, 0.7, 4.5], [0.9, 0.66, 4.5]]) { const [x, y] = Pb(t, v); h.drawEllipse(x, y, r, r * 0.6); }
        h.endFill();
      } else if (tiled) tiledDeco(h, Pb, bcfg, p, { v0: 0.62, v1: 0.88, rows: 2, seed: 3 });
    } });
    skirtBody(sg, Pf, c1, { band: 8, folds: [0.25, 0.5, 0.75], streakT: 0.22, inner: (h) => {
      if (deco === 'sakura') sakuraBranch(h, Pf);
      else decoOn(h, Pf, cfg, { v1: 0.82 });
      // ruffle trim
      hemTrim(h, Pf, c2, 0.9);
    } });
  }

  // ---------------- bodice ----------------
  const bg = new PIXI.Graphics();
  front.addChild(bg);
  const neck = deco === 'bowline' ? 'scoop' : NECKS[style];
  if (style === 'mini' || style === 'tutu' || style === 'gown') drawStraps(bg, c1, style === 'gown' ? 20 : 21, style === 'gown' ? 24 : 25, NECK_Y + 18, style === 'gown' ? 3.4 : 5.5);
  const bp = bodicePts(neck);
  shape(bg, bp, c1, { band: 5, inner: (h) => {
    // under-bust seam + princess seams
    stroke(h, 2.2, detailOf(c1), 0.55);
    h.moveTo(-14, NECK_Y + 30); h.quadraticCurveTo(-12, WAIST - 12, -11, WAIST + 2);
    h.moveTo(14, NECK_Y + 30); h.quadraticCurveTo(12, WAIST - 12, 11, WAIST + 2);
    h.lineStyle(0);
    h.beginFill(hiOf(c1), 0.5); h.drawEllipse(-18, NECK_Y + 28, 4, 7); h.endFill();
    if (deco === 'stripes') bodiceVStripes(h, bp, [-24, -8, 8, 24], 6, Math.abs(lum(c2) - lum(c1)) >= 0.12 ? c2 : 0xffffff, 0.92);
    else if (deco === 'rainbow') {
      const bands = [0xff8fae, 0xffb878, 0xffe27a, 0x8fe0b0, 0x8fc4f5, 0xc0a0f0];
      bands.forEach((col, i) => { h.beginFill(col, 0.9); h.drawCircle(-27 + i * 10.8, NECK_Y + 34, 2.6); h.endFill(); });
    } else if (deco === 'dragonscale') {
      for (const [x, y] of [[-12, -206], [12, -206], [0, -194], [-22, -194], [22, -194]]) {
        h.beginFill(0x8a1428, 0.9); h.drawEllipse(x, y, 6, 5.2); h.endFill();
        h.beginFill(0xff8c2a, 0.5); h.drawEllipse(x, y - 1, 3, 2.4); h.endFill();
      }
    } else if (deco === 'zodiac') {
      h.beginFill(0xffffff, 0.9); for (const [x, y] of [[-16, -210], [10, -200], [20, -214], [-4, -196]]) h.drawCircle(x, y, 1.5); h.endFill();
      h.beginFill(STAR_GOLD); h.drawPolygon(starPoints(0, NECK_Y + 36, 5, 6, 2.6)); h.endFill();
    } else if (style !== 'mini' && style !== 'mermaid') bodiceDeco(h, p, [[-15, -204, 1], [14, -212, 0.9], [2, -195, 0.8]]);
    else if (style === 'mermaid') bodiceDeco(h, p, [[-14, -202, 0.9], [15, -198, 0.8]]);
    if (style === 'tutu') { stroke(h, 1.6, detailOf(c1), 0.6); for (const x of [-20, -10, 0, 10, 20]) { h.moveTo(x, NECK_Y + 22); h.lineTo(x * 0.85, WAIST + 2); } h.lineStyle(0); }
  } });

  // ---------------- neckline trims / collars ----------------
  if (deco === 'bowline') {
    // sailor collar + red neck bow
    for (const s of [-1, 1]) {
      shape(bg, M(0, NECK_Y + 24).L(s * 16, NECK_Y - 1).Q(s * 30, NECK_Y - 3, s * 34, NECK_Y + 6).Q(s * 26, NECK_Y + 18, 0, NECK_Y + 24).pts, 0xffffff, { band: 2.5, lw: getLW() * 0.8, ol: outlineOf(c1), inner: (h) => {
        stroke(h, 2.6, c1, 0.95); h.moveTo(s * 5, NECK_Y + 16); h.lineTo(s * 16, NECK_Y + 4); h.quadraticCurveTo(s * 25, NECK_Y + 2, s * 28, NECK_Y + 7); h.lineStyle(0);
      } });
    }
    bowShape(bg, 0, NECK_Y + 25, 0xe8395e, 0.62, true);
  } else if (style === 'aline') {
    const collar = lum(c1) > 0.85 ? c2 : 0xffffff;
    for (const s of [-1, 1]) shape(bg, M(0, NECK_Y + 12).Q(s * 8, NECK_Y + 2, s * 16, NECK_Y - 1).Q(s * 25, NECK_Y + 3, s * 23, NECK_Y + 12).Q(s * 17, NECK_Y + 22, 0, NECK_Y + 14).pts, collar, { band: 2.5, lw: getLW() * 0.78, ol: outlineOf(lum(collar) > 0.9 ? c1 : collar) });
    shape(bg, ell(0, NECK_Y + 17, 3.2, 3.2), c2, { band: 1, lw: getLW() * 0.6 });
  } else if (style === 'mini') {
    heart(bg, 0, NECK_Y + 34, 6.5, lum(c1) > 0.85 ? c2 : 0xffffff, 0.95);
  } else if (style === 'ball') {
    // scallop lace along the sweetheart neckline
    for (let i = 0; i < 9; i++) {
      const x = -32 + i * 8;
      const ax = Math.abs(x);
      const y = ax < 17 ? NECK_Y + 21 - (ax / 17) * 12 : NECK_Y + 9 + ((ax - 17) / 18) * 12;
      shape(bg, ell(x, y + 1.5, 4.6, 3.6), c2, { band: 1, lw: getLW() * 0.55 });
    }
  } else if (style === 'highlow') {
    // ruffle along the off-shoulder neckline
    const pts = [];
    for (let i = 0; i <= 12; i++) { const x = -36 + i * 6; const ax = Math.abs(x); pts.push([x, ax < 17 ? NECK_Y + 21 - (ax / 17) * 12 : NECK_Y + 9 + ((ax - 17) / 18) * 13]); }
    for (const [x, y] of pts) shape(bg, ell(x, y + 1, 4.2, 4), c2, { band: 1.2, lw: getLW() * 0.55 });
  } else if (style === 'mermaid') {
    if (deco === 'dragonscale') {
      shape(bg, M(0, NECK_Y + 14).L(7, NECK_Y + 24).L(0, NECK_Y + 36).L(-7, NECK_Y + 24).pts, 0xff7a2a, { band: 2, lw: getLW() * 0.7, inner: (h) => { h.beginFill(0xfff3b0, 0.8); h.drawEllipse(-2, NECK_Y + 21, 2, 3); h.endFill(); } });
    } else {
      // scallop shell
      const sx = 0, sy = NECK_Y + 25;
      shape(bg, M(sx, sy + 8).L(sx - 9, sy - 2).Q(sx - 9, sy - 10, sx, sy - 10).Q(sx + 9, sy - 10, sx + 9, sy - 2).L(sx, sy + 8).pts, mix(c2, 0xffffff, 0.35), { band: 2, lw: getLW() * 0.7, inner: (h) => {
        stroke(h, 1.4, detailOf(c2), 0.8); for (const k of [-6, -2.5, 2.5, 6]) { h.moveTo(sx, sy + 6); h.lineTo(sx + k, sy - 8); } h.lineStyle(0);
      } });
      shape(bg, ell(-15, NECK_Y + 21, 3, 3), 0xfffaf2, { band: 1, lw: getLW() * 0.55 });
      shape(bg, ell(15, NECK_Y + 21, 3, 3), 0xfffaf2, { band: 1, lw: getLW() * 0.55 });
    }
  } else if (style === 'gown') {
    shape(bg, ell(0, NECK_Y + 26, 3.4, 3.4), lum(c1) > 0.8 ? c2 : 0xffffff, { band: 1, lw: getLW() * 0.6 });
  }

  // ---------------- waist band + bow ----------------
  const wg = new PIXI.Graphics();
  front.addChild(wg);
  if (deco === 'bowline') {
    waistBand(wg, 0xffffff);
  } else if (deco === 'prism') {
    waistBand(wg, c2);
    // the diamond catching the light at the waist
    const cx = 0, cy = WAIST + 4;
    wg.beginFill(0xffffff, 0.85);
    for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 + (i - 3) * 0.32; wg.drawPolygon([cx + Math.cos(a) * 30, cy + Math.sin(a) * 30, cx + Math.cos(a + 0.06) * 8, cy + Math.sin(a + 0.06) * 8, cx + Math.cos(a - 0.06) * 8, cy + Math.sin(a - 0.06) * 8]); }
    wg.endFill();
    const dp = []; { const r = 14; dp.push(cx, cy - r, cx + r * 0.8, cy, cx, cy + r, cx - r * 0.8, cy); }
    shape(wg, dp, 0xffffff, { band: 2, ol: 0x8a5fc0, lw: getLW() * 0.8, inner: (h) => {
      h.beginFill(0xc0a8ff, 0.55); h.drawPolygon([cx, cy - 14, cx + 11.2, cy, cx, cy + 14]); h.endFill();
      stroke(h, 1.4, 0xc0a8ff, 0.9); h.moveTo(cx - 11, cy); h.lineTo(cx + 11, cy); h.lineStyle(0);
    } });
    sparkle(wg, cx + 13, cy - 12, 5);
  } else {
    waistBand(wg, c2, style);
    if (style === 'ball') bowShape(wg, 0, WAIST + 2, c2, 1, true);
    else if (style === 'gown') bowShape(wg, 20, WAIST + 2, c2, 0.85, true);
    else if (style === 'mini') { shape(wg, ell(0, WAIST + 1, 5, 4.4), lum(c1) > 0.85 ? c1 : 0xffffff, { band: 1, lw: getLW() * 0.6 }); }
    else if (style === 'tutu') bowShape(wg, 0, WAIST + 1, c2, 0.62);
    else if (style === 'mermaid') { /* sleek: no bow */ }
    else bowShape(wg, 18, WAIST + 2, c2, 0.82);
  }

  const sleeveKind = deco === 'bowline' ? 'puff' : style === 'aline' ? 'puff' : style === 'ball' ? 'offpuff' : style === 'highlow' ? 'ruffle' : null;
  return {
    back, front, skirt, long: !!LONG[style],
    /** Sleeves for the given sides (pose = { [-1]: name, [1]: name }). Null when the style has none. */
    sleeves(pose, sides) {
      if (!sleeveKind) return null;
      const g = new PIXI.Graphics();
      for (const s of sides) drawSleeve(g, sleeveKind, s, ARM_POSES[pose[s]] || ARM_POSES.down, c1, c2, deco);
      return g;
    },
  };
}

function drawSleeve(g, kind, s, P, c1, c2, deco) {
  const [sx, sy] = GEO.shoulder;
  let ux = s * P.e[0] - s * sx, uy = P.e[1] - sy; const d = Math.hypot(ux, uy) || 1; ux /= d; uy /= d;
  const rot = Math.atan2(uy, ux) - Math.PI / 2;
  if (kind === 'puff') {
    const cx = s * (sx + 2) + ux * 3, cy = sy - 8 + uy * 3;
    shape(g, ell(cx, cy, 17, 14, rot), c1, { band: 4, inner: (h) => {
      stroke(h, 2.2, detailOf(c1), 0.6);
      for (const k of [-6, 5]) { const ox = Math.cos(rot) * k, oy = Math.sin(rot) * k; h.moveTo(cx + ox - ux * 10, cy + oy - uy * 10); h.quadraticCurveTo(cx + ox * 1.25, cy + oy * 1.25, cx + ox + ux * 9, cy + oy + uy * 9); }
      h.lineStyle(0);
      h.beginFill(0xffffff, 0.6); h.drawEllipse(cx - 6, cy - 6, 5, 3); h.endFill();
    } });
    const kx = cx + ux * 12.5, ky = cy + uy * 12.5;
    shape(g, ell(kx, ky, 13.5, 4.5, rot), deco === 'bowline' ? 0xffffff : c2, { band: 1.5, lw: getLW() * 0.72, ol: deco === 'bowline' ? outlineOf(c1) : undefined });
  } else if (kind === 'offpuff') {
    const cx = s * (sx + 6) + ux * 2, cy = sy + 1 + uy * 2;
    shape(g, ell(cx, cy, 16, 12.5, rot), c1, { band: 4, inner: (h) => {
      stroke(h, 2, detailOf(c1), 0.6);
      h.moveTo(cx - Math.cos(rot) * 5 - ux * 9, cy - Math.sin(rot) * 5 - uy * 9); h.quadraticCurveTo(cx, cy, cx - Math.cos(rot) * 5 + ux * 9, cy - Math.sin(rot) * 5 + uy * 9);
      h.lineStyle(0);
      h.beginFill(0xffffff, 0.55); h.drawEllipse(cx - 5, cy - 5, 5, 2.6); h.endFill();
    } });
    shape(g, ell(cx + ux * 11, cy + uy * 11, 13, 3.6, rot), c2, { band: 1, lw: getLW() * 0.6 });
  } else if (kind === 'ruffle') {
    // two soft ruffle tiers around the upper arm
    const cx = s * (sx + 5) + ux * 2, cy = sy + 2 + uy * 2;
    shape(g, ell(cx + ux * 3, cy + uy * 3, 16, 10, rot), c2, { band: 2, lw: getLW() * 0.7 });
    shape(g, ell(cx, cy, 14.5, 10, rot), c1, { band: 3, inner: (h) => {
      h.beginFill(0xffffff, 0.5); h.drawEllipse(cx - 4, cy - 4, 4.5, 2.4); h.endFill();
    } });
  }
}

// ============================================================ shoes

function footPts(cx, s, lift = 0) {
  return rotPts(M(cx - 15, -1 - lift).L(cx + 15, -1 - lift).Q(cx + 19, -2 - lift, cx + 17, -9 - lift)
    .C(cx + 14, -19 - lift, cx - 14, -19 - lift, cx - 17, -9 - lift).Q(cx - 19, -2 - lift, cx - 15, -1 - lift).pts, cx, -8, s * 0.06);
}
/** Leg centre x at height y (from GEO.legs, knee -> ankle). */
function legX(s, y) {
  const L = s < 0 ? GEO.legs.L : GEO.legs.R;
  const [, k, a] = L; const t = (y - k[1]) / (a[1] - k[1]);
  return k[0] + (a[0] - k[0]) * t;
}

/**
 * Shoes. mode 'full' draws both shoes at GEO.feet; mode 'toe' draws only the
 * toe caps that peek out in front of a floor-length hem.
 */
export function drawShoes(p, skin = 0xf7cdae, mode = 'full') {
  const g = new PIXI.Graphics();
  const c = p.c1;
  const c2 = p.c2 != null ? p.c2 : null;
  const style = p.style;
  const glass = !!p.glass || style === 'crystal';
  const lw = getLW();
  const glint = (h, x, y, rx = 5, ry = 3) => { h.beginFill(0xffffff, 0.8); h.drawEllipse(x, y, rx, ry); h.endFill(); };
  const glassOpts = (inner) => ({ shade: false, alpha: 0.58, ol: mix(outlineOf(c), 0xffffff, 0.15), inner: (h) => {
    // white rim just inside the outline + glints
    inner && inner(h);
  } });
  for (const [cx, s] of [[GEO.feet[0][0], -1], [GEO.feet[1][0], 1]]) {
    const tilt = s * 0.06;
    if (mode === 'toe') {
      const x = cx + (s > 0 ? -3 : 2);
      const cap = M(x - 13, 3).L(x + 13, 3).Q(x + 17, 3, x + 15, -4).C(x + 12, -13, x - 12, -13, x - 15, -4).Q(x - 17, 3, x - 13, 3).pts;
      const inner = (h) => {
        if (style === 'sneaker') { h.beginFill(c === 0xffffff ? (c2 || 0x8ec9f5) : 0xffffff); h.drawRoundedRect(x - 14, -2, 28, 5, 2.5); h.endFill(); }
        if (style === 'boot' || style === 'flat') { h.beginFill(darken(c, 0.25)); h.drawRoundedRect(x - 14, -1, 28, 4, 2); h.endFill(); }
        glint(h, x - 5, -6, 4.5, 2.4);
        if (glass || style === 'heel') sparkle(h, x + 6, -4, 4);
      };
      if (glass) {
        shape(g, cap, c, { ...glassOpts(inner), inner: (h) => { stroke(h, 1.6, 0xffffff, 0.9); h.moveTo(x - 11, -6); h.quadraticCurveTo(x, -12, x + 11, -6); h.lineStyle(0); inner(h); } });
      } else shape(g, cap, c, { band: 3, inner });
      continue;
    }
    switch (style) {
      case 'sneaker': {
        const big = 1.12, w = 19 * big, hgt = 25 * big;
        const pts = rotPts(M(cx - w + 3, 0).L(cx + w - 3, 0).Q(cx + w + 2, 0, cx + w, -9)
          .C(cx + w - 1, -hgt + 4, cx + 8, -hgt, cx, -hgt).C(cx - 8, -hgt, cx - w + 1, -hgt + 4, cx - w, -9).Q(cx - w - 2, 0, cx - w + 3, 0).pts, cx, -8, tilt);
        const sole = lum(c) > 0.9 ? (c2 || 0x8ec9f5) : 0xffffff;
        const acc = c2 || 0xff8fc7;
        shape(g, pts, c, { band: 4, inner: (h) => {
          // toe cap panel
          h.beginFill(lum(c) > 0.9 ? mix(acc, 0xffffff, 0.6) : hiOf(c), 0.7); h.drawEllipse(cx - s * 1, -9, 12, 6); h.endFill();
          shape(h, rotPts([cx - w + 0.5, -9, cx + w - 0.5, -9, cx + w - 1, -2, cx + w - 4, 0, cx - w + 4, 0, cx - w + 1, -2], cx, -8, tilt), sole, { band: 1.5, lw: lw * 0.6 });
          stroke(h, 1.4, detailOf(sole), 0.8); h.moveTo(cx - w + 4, -4.5); h.lineTo(cx + w - 4, -4.5); h.lineStyle(0);
          stroke(h, 2.6, 0xffffff, 0.95); for (const y of [-21, -17]) { h.moveTo(cx - 6, y); h.lineTo(cx + 6, y + 0.5); } h.lineStyle(0);
          stroke(h, 1.4, detailOf(c), 0.7); for (const y of [-21, -17]) { h.moveTo(cx - 6, y + 1.6); h.lineTo(cx + 6, y + 2.1); } h.lineStyle(0);
          h.beginFill(acc); h.drawCircle(cx + s * 12, -15, 4); h.endFill();
          h.beginFill(0xffffff, 0.8); h.drawCircle(cx + s * 12 - 1.2, -16.2, 1.3); h.endFill();
          glint(h, cx - 8, -hgt + 9);
        } });
        break;
      }
      case 'boot': {
        const cuff = c2 != null ? c2 : lum(c) > 0.85 ? 0xffd1e6 : lum(c) < 0.25 ? 0x8a6fb8 : lighten(c, 0.35);
        const topY = -66;
        const shaft = tube([[legX(s, topY + 4), topY + 4, 14], [legX(s, -24), -24, 13.5]], 6);
        shape(g, shaft, c, { band: 4, fx: s < 0 ? 0.3 : 0.2 });
        const foot = rotPts(M(cx - 18, 0).L(cx + 18, 0).Q(cx + 22, -1, cx + 20, -9).C(cx + 18, -22, cx + 6, -24, cx, -24)
          .C(cx - 6, -24, cx - 18, -22, cx - 20, -9).Q(cx - 22, -1, cx - 18, 0).pts, cx, -8, tilt);
        shape(g, foot, c, { band: 4, inner: (h) => {
          h.beginFill(darken(c, 0.28)); h.drawRoundedRect(cx - 18, -5, 36, 5, 2.5); h.endFill();
          glint(h, cx - 7, -15);
        } });
        // laces up the front of the shaft
        stroke(g, 2, lum(c) < 0.3 ? 0xd8c8f0 : detailOf(c), 0.85);
        for (let y = -54; y <= -30; y += 8) { const lx = legX(s, y); g.moveTo(lx - 5, y); g.lineTo(lx + 5, y + 3); g.moveTo(lx + 5, y); g.lineTo(lx - 5, y + 3); }
        g.lineStyle(0);
        // folded cuff
        const tx = legX(s, topY);
        shape(g, M(tx - 16, topY - 4).Q(tx, topY - 8, tx + 16, topY - 4).L(tx + 16, topY + 7).Q(tx, topY + 11, tx - 16, topY + 7).pts, cuff, { band: 2, lw: lw * 0.85, inner: (h) => {
          h.beginFill(0xffffff, 0.5); h.drawEllipse(tx - 7, topY - 1, 4, 1.8); h.endFill();
        } });
        if (lum(c) > 0.85 || lum(c) < 0.25) sparkle(g, tx + s * 8, topY + 22, 5, lum(c) > 0.85 ? 0xffc94a : 0xffe08a);
        break;
      }
      case 'flat': {
        // Mary Jane: low-cut, the instep shows, strap + button
        skinShape(g, footPts(cx, s), skin, { band: 3 });
        const acc = c2 != null ? c2 : lighten(c, 0.5);
        const pts = rotPts(M(cx - 16, 0).L(cx + 16, 0).Q(cx + 21, -1, cx + 19, -8).Q(cx + 17, -15, cx + 9, -14)
          .Q(cx, -10, cx - 9, -14).Q(cx - 17, -15, cx - 19, -8).Q(cx - 21, -1, cx - 16, 0).pts, cx, -8, tilt);
        shape(g, pts, c, { band: 3, inner: (h) => {
          h.beginFill(darken(c, 0.25)); h.drawRoundedRect(cx - 16, -4, 32, 4, 2); h.endFill();
          glint(h, cx - 9, -9, 4, 2.4);
        } });
        stroke(g, 5 + lw * 1.2, outlineOf(c)); g.moveTo(cx - 12, -14); g.quadraticCurveTo(cx, -21, cx + 12, -14);
        stroke(g, 5, c); g.moveTo(cx - 12, -14); g.quadraticCurveTo(cx, -21, cx + 12, -14); g.lineStyle(0);
        shape(g, ell(cx + s * 10, -16, 3.6, 3.6), acc, { band: 1, lw: lw * 0.6 });
        // tiny bow on the toe
        g.beginFill(acc); g.drawEllipse(cx - 3.5, -9, 3.4, 2.4); g.drawEllipse(cx + 3.5, -9, 3.4, 2.4); g.endFill();
        g.beginFill(darken(acc, 0.15)); g.drawCircle(cx, -9, 1.8); g.endFill();
        break;
      }
      case 'heel':
      case 'crystal':
      default: {
        const lift = 3;
        // heel peg behind the shoe
        shape(g, [cx + s * 8, -10, cx + s * 14, -10, cx + s * 13, 0, cx + s * 9, 0], style === 'crystal' ? (c2 || 0xc39aec) : darken(c, 0.2), { band: 1, lw: lw * 0.7, ...(glass ? { shade: false, alpha: 0.85 } : {}) });
        skinShape(g, footPts(cx, s, lift), skin, { band: 3 });
        const pts = rotPts(M(cx - 15, -lift).L(cx + 15, -lift).Q(cx + 20, -1 - lift, cx + 18, -9 - lift).Q(cx + 15, -17 - lift, cx + 8, -15 - lift)
          .Q(cx, -9 - lift, cx - 8, -15 - lift).Q(cx - 15, -17 - lift, cx - 18, -9 - lift).Q(cx - 20, -1 - lift, cx - 15, -lift).pts, cx, -8, tilt);
        const detail = (h) => {
          glint(h, cx - 8, -9 - lift, 4.2, 2.4);
          if (glass) { sparkle(h, cx + 7, -7 - lift, 5); sparkle(h, cx - 12, -4 - lift, 2.6); }
          else { h.beginFill(lighten(c, 0.5)); h.drawPolygon([cx, -13 - lift, cx + 3, -10 - lift, cx, -7 - lift, cx - 3, -10 - lift]); h.endFill(); }
        };
        if (glass) {
          shape(g, pts, c, { shade: false, alpha: 0.6, ol: mix(outlineOf(c), 0xffffff, 0.1), inner: (h) => {
            stroke(h, 1.8, 0xffffff, 0.95); h.moveTo(cx - 15, -9 - lift); h.quadraticCurveTo(cx - 12, -15 - lift, cx - 7, -14 - lift); h.lineStyle(0);
            detail(h);
          } });
        } else shape(g, pts, c, { band: 3, inner: detail });
        // ankle strap
        stroke(g, 3.6 + lw * 1.1, glass ? mix(outlineOf(c), 0xffffff, 0.1) : outlineOf(c)); g.moveTo(cx - 10, -22); g.quadraticCurveTo(cx, -18, cx + 10, -22);
        stroke(g, 3.6, glass ? lighten(c, 0.3) : c); g.moveTo(cx - 10, -22); g.quadraticCurveTo(cx, -18, cx + 10, -22); g.lineStyle(0);
        if (style === 'crystal') {
          const cc = c2 || 0xc39aec;
          for (const [dx, dy, hh, ww] of [[9, -20, 14, 4], [14, -16, 18, 3.6], [4, -22, 10, 3.4]]) {
            const bx = cx + s * dx;
            shape(g, [bx - ww, dy, bx, dy - hh, bx + ww, dy], cc, { shade: false, alpha: 0.8, lw: lw * 0.55, ol: mix(outlineOf(cc), 0xffffff, 0.1) });
          }
          sparkle(g, cx + s * 16, -40, 4.5);
        }
      }
    }
  }
  return g;
}
