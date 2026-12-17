// Character drawing kit: the shared body geometry and the "sticker" drawing
// primitives used by src/character.js (and by any module that draws outfit
// pieces onto the girl). No imports from character.js, so outfit modules can
// import this file without a circular dependency.
//
// STYLE: flat-cute "sticker" (Toca / Avatar World). Every shape is a filled
// polygon with ONE soft shade crescent (bottom-right; light from the upper
// left) and a thick tinted outline (a darker shade of its own fill, never
// black). See the style guide summary at the top of src/character.js.
//
// Units: the girl's own units. Origin (0,0) = ground between the feet,
// y negative is up. Figure spans x -110..110, y -470..0 (twin tails ±130,
// bun top -480).

import { mixColor } from './util.js';

// ------------------------------------------------------------------ geometry
export const HY = -334;            // head centre
export const HRX = 90, HRY = 82;   // head radii (wide "mochi" head)
export const NECK_Y = -244;        // shoulder line / neckline base
export const WAIST = -184;         // natural waist (skirt top = WAIST + 2)
export const HIP = -150;           // hip line (leg roots)
export const EY = HY + 18;         // eye centre line (eyes at x ±37)

/**
 * Named anchor points (x, y) in figure units. Right-side values; mirror x for
 * the left. These are where outfit pieces should attach.
 */
export const GEO = {
  HY, HRX, HRY, NECK_Y, WAIST, HIP, EY,
  headTop: HY - 108,               // hair crown surface at the centre (-442)
  hatY: HY - 100,                  // where hats/tiaras sit on the hair (-434)
  hatSide: [52, HY - 82],          // side clips / bows / flowers (mirror x)
  halo: [0, HY - 132],             // halo centre (ellipse r 50x12)
  chin: [0, HY + 86],              // bottom of the face (-248)
  ear: [88, HY + 16],              // ear centre (mirror x)
  neck: [0, NECK_Y],               // neck base / centre of the neckline
  neckHalfW: 14,                   // neck half width (mostly hidden by the chin)
  collar: [18, NECK_Y],            // where a necklace chain starts (mirror x)
  pendant: [0, NECK_Y + 18],       // necklace pendant centre (-226)
  shoulder: [35, -222],            // arm root (mirror x)
  torsoHalfW: { [-222]: 36, [WAIST]: 27, [HIP]: 30 },
  waistBand: { y: WAIST, halfW: 31 }, // c2 waist band, 62 wide x 10
  skirtTop: WAIST + 2,             // -182; skirt waist half-width 26
  handDown: [52, -156],            // relaxed hand (mirror x). Bag strap top = right handDown
  handHip: [37, -171],             // hand-on-hip (mirror x)
  knees: -80,                      // knee line
  feet: [[-21, 0], [28, 0]],       // shoe centres [left, right] (weight on the right leg)
  legs: {                          // leg tubes [x, y, r]: hip -> knee -> ankle
    L: [[-16, HIP, 15], [-17, -84, 13], [-20, -18, 11]],
    R: [[16, HIP, 15], [24, -84, 13], [27, -18, 11]],
  },
  wingsAt: [0, -215],              // wings attach point (span stays within ±110)
  specialsAt: [0, -230],           // aura / orbit / butterflies centre
  bodyPivot: [0, HIP],             // upper body breathes/leans about this
  headPivot: [0, NECK_Y + 4],      // head (and back hair) tilt about this
};

/** Per-style skirt frames (STYLE.md §6.2): waist y top, hem y, hem half-width. */
export const SKIRT_FRAME_NEW = {
  mini: { top: -182, bot: -104, hw: 68 },
  aline: { top: -182, bot: -60, hw: 84 },
  tutu: { top: -170, bot: -126, hw: 98 },
  ball: { top: -182, bot: -14, hw: 106 },
  gown: { top: -182, bot: -6, hw: 80 },
  mermaid: { top: -182, bot: 0, hw: 86 },
  highlow: { top: -182, bot: -8, hw: 104, frontBot: -92, frontHw: 70 },
};

/**
 * Arm poses (right side; mirror x for the left). Shoulder is always
 * GEO.shoulder. A hand above y -240 is drawn in the "raised" layer, in front
 * of the head and hair.
 */
export const ARM_POSES = {
  down: { e: [44, -200], h: [52, -156] },
  hips: { e: [58, -198], h: [37, -171] },  // elbow out and down, mitten on the hip
  wave: { e: [80, -250], h: [112, -310], open: true },
  yay: { e: [76, -258], h: [108, -320], open: true },
  peace: { e: [62, -212], h: [64, -262], v: true },
};

// ------------------------------------------------------------------ colour
export const rgb = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
export const mix = (a, b, t) => mixColor(a, b, t);
export const darken = (c, t) => mixColor(c, 0x000000, t);
export const lighten = (c, t) => mixColor(c, 0xffffff, t);
export const lum = (c) => { const [r, g, b] = rgb(c); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
/** OUTLINE: a darker, slightly berry-tinted shade of the fill. Very dark fills get a lighter plum rim instead. */
export const outlineOf = (c) => (lum(c) < 0.2 ? mix(c, 0x9a6fb8, 0.42)
  : lum(c) < 0.3 ? mix(darken(c, 0.22), 0x8a1f5c, 0.22)
    : mix(darken(c, 0.42), 0x8a1f5c, 0.16));
/** SHADE: one soft shade per shape, pushed a little toward rose so it stays warm. */
export const shadeOf = (c) => mix(darken(c, lum(c) < 0.25 ? 0.18 : 0.1), 0xd0508f, 0.12);
/** HIGHLIGHT: cream on light colours, blue-lilac shine on dark ones. */
export const hiOf = (c) => (lum(c) < 0.3 ? mix(c, 0xb9a8ff, 0.38) : mix(c, 0xfffaf2, 0.5));
/** Skin variants: warm rose-brown line, never ashy on deep tones. */
export const skinOutline = (c) => (lum(c) < 0.3 ? mix(c, 0xb0707f, 0.42) : mix(darken(c, 0.42), 0x8a1f5c, 0.16));
export const skinShade = (c) => (lum(c) < 0.3 ? mix(darken(c, 0.22), 0x6a1838, 0.12) : shadeOf(c));
export const skinHi = (c) => mix(c, 0xfff0e0, lum(c) < 0.3 ? 0.28 : 0.45);
/** Detail lines (strands, folds, creases). */
export const detailOf = (c) => shadeOf(shadeOf(c));

// ------------------------------------------------------------------ paths
/** Polyline builder: M(x,y).L().Q().C().pts -> flat [x0,y0,x1,y1,...]. */
export class Path {
  constructor(x, y) { this.p = [x, y]; this.x = x; this.y = y; }
  L(x, y) { this.p.push(x, y); this.x = x; this.y = y; return this; }
  Q(cx, cy, x, y, n = 10) {
    const x0 = this.x, y0 = this.y;
    for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; this.p.push(u * u * x0 + 2 * u * t * cx + t * t * x, u * u * y0 + 2 * u * t * cy + t * t * y); }
    this.x = x; this.y = y; return this;
  }
  C(ax, ay, bx, by, x, y, n = 14) {
    const x0 = this.x, y0 = this.y;
    for (let i = 1; i <= n; i++) {
      const t = i / n, u = 1 - t;
      this.p.push(u * u * u * x0 + 3 * u * u * t * ax + 3 * u * t * t * bx + t * t * t * x,
        u * u * u * y0 + 3 * u * u * t * ay + 3 * u * t * t * by + t * t * t * y);
    }
    this.x = x; this.y = y; return this;
  }
  get pts() { return this.p; }
}
export const M = (x, y) => new Path(x, y);

/** Ellipse polygon (rotated by rot). */
export function ell(cx, cy, rx, ry, rot = 0, n = 40) {
  const out = []; const cr = Math.cos(rot), sr = Math.sin(rot);
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; const x = Math.cos(a) * rx, y = Math.sin(a) * ry; out.push(cx + x * cr - y * sr, cy + x * sr + y * cr); }
  return out;
}
export function bbox(p) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}
export function scaleAbout(p, ax, ay, kx, ky) { const o = []; for (let i = 0; i < p.length; i += 2) o.push(ax + (p[i] - ax) * kx, ay + (p[i + 1] - ay) * ky); return o; }
export function mirror(p) { const o = []; for (let i = p.length - 2; i >= 0; i -= 2) o.push(-p[i], p[i + 1]); return o; }
export function mirrorX(p) { const o = []; for (let i = 0; i < p.length; i += 2) o.push(-p[i], p[i + 1]); return o; }
export function translate(p, dx, dy) { const o = []; for (let i = 0; i < p.length; i += 2) o.push(p[i] + dx, p[i + 1] + dy); return o; }
export function rotPts(p, cx, cy, a) { const c = Math.cos(a), s = Math.sin(a), o = []; for (let i = 0; i < p.length; i += 2) { const x = p[i] - cx, y = p[i + 1] - cy; o.push(cx + x * c - y * s, cy + x * s + y * c); } return o; }
/** Symmetric shape from its right half (top-centre -> bottom-centre, clockwise). */
export function sym(right) { const l = mirror(right); return right.concat(l.slice(2, l.length - 2)); }

/** Keep the part of a closed polygon below the line y = y0 (Sutherland-Hodgman). */
export function clipBelow(p, y0) {
  const out = []; const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const ax = p[i * 2], ay = p[i * 2 + 1], j = (i + 1) % n, bx = p[j * 2], by = p[j * 2 + 1];
    const ain = ay >= y0, bin = by >= y0;
    if (ain) out.push(ax, ay);
    if (ain !== bin) { const t = (y0 - ay) / (by - ay); out.push(ax + (bx - ax) * t, y0); }
  }
  return out;
}

/** Keep the part of a closed polygon below the curve y = f(x) (wavy dye lines, hems). */
export function clipBelowFn(p, f) {
  const out = []; const n = p.length / 2;
  const inside = (x, y) => y >= f(x);
  for (let i = 0; i < n; i++) {
    const ax = p[i * 2], ay = p[i * 2 + 1], j = (i + 1) % n, bx = p[j * 2], by = p[j * 2 + 1];
    const ain = inside(ax, ay), bin = inside(bx, by);
    if (ain) out.push(ax, ay);
    if (ain !== bin) {
      let lo = 0, hi = 1;
      for (let k = 0; k < 10; k++) { const m = (lo + hi) / 2; const mx = ax + (bx - ax) * m, my = ay + (by - ay) * m; if (inside(mx, my) === ain) lo = m; else hi = m; }
      const t = (lo + hi) / 2; out.push(ax + (bx - ax) * t, ay + (by - ay) * t);
    }
  }
  return out;
}

/** Catmull-Rom through [x,y,r] nodes -> tube polygon with round caps (limbs, locks, tails). */
export function tube(nodes, steps = 8, capStart = true, capEnd = true) {
  const P = [];
  const get = (i) => nodes[Math.max(0, Math.min(nodes.length - 1, i))];
  for (let i = 0; i < nodes.length - 1; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      const f = (k) => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3);
      P.push([f(0), f(1), p1[2] + (p2[2] - p1[2]) * t]);
    }
  }
  P.push(nodes[nodes.length - 1].slice());
  const L = [], R = [];
  for (let i = 0; i < P.length; i++) {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1]; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    L.push([P[i][0] - dy * P[i][2], P[i][1] + dx * P[i][2]]);
    R.push([P[i][0] + dy * P[i][2], P[i][1] - dx * P[i][2]]);
  }
  const out = [];
  const cap = (c, r, from, n = 8) => { for (let k = 1; k < n; k++) { const a = from - (k / n) * Math.PI; out.push(c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r); } };
  L.forEach((q) => out.push(q[0], q[1]));
  const e = P[P.length - 1], e2 = P[P.length - 2];
  if (capEnd) cap(e, e[2], Math.atan2(e[1] - e2[1], e[0] - e2[0]) + Math.PI / 2);
  for (let i = R.length - 1; i >= 0; i--) out.push(R[i][0], R[i][1]);
  const s0 = P[0], s1 = P[1];
  if (capStart) cap(s0, s0[2], Math.atan2(s0[1] - s1[1], s0[0] - s1[0]) + Math.PI / 2);
  return out;
}

/** Smooth centre-line samples of tube nodes (for strand lines down a lock). */
export function spinePts(nodes, steps = 6) {
  const out = [];
  const get = (i) => nodes[Math.max(0, Math.min(nodes.length - 1, i))];
  for (let i = 0; i < nodes.length - 1; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      const f = (k) => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3);
      out.push([f(0), f(1), p1[2] + (p2[2] - p1[2]) * t]);
    }
  }
  out.push(nodes[nodes.length - 1].slice());
  return out;
}

// ------------------------------------------------------------------ sticker primitive
let LW = 4.2; // outline width in figure units; set per character from its display height
export const getLW = () => LW;
export function setLW(v) { LW = v; }
/** Outline width to use for a character drawn heightPx tall (characterAtHeight). */
export function lwForHeight(heightPx) { return heightPx >= 400 ? 3.6 : heightPx >= 220 ? 4.2 : heightPx >= 150 ? 5.0 : 5.8; }

const RJ = () => ({ join: PIXI.LINE_JOIN.ROUND, cap: PIXI.LINE_CAP.ROUND });

function crescentScale(pts, o) {
  const bb = bbox(pts);
  const ax = o.ax != null ? o.ax : bb.x0 + bb.w * (o.fx != null ? o.fx : 0.38);
  const ay = o.ay != null ? o.ay : bb.y0 + bb.h * (o.fy != null ? o.fy : 0.18);
  const band = o.band != null ? o.band : 6;
  const bx = o.bandX != null ? o.bandX : band, by = o.bandY != null ? o.bandY : band;
  const kx = Math.max(0.5, 1 - bx / Math.max(1, bb.x1 - ax)), ky = Math.max(0.5, 1 - by / Math.max(1, bb.y1 - ay));
  return { ax, ay, kx, ky };
}

/** Fill + shade crescent only (no outline). Returns the crescent transform so overlays can reuse it. */
export function shadedFill(g, pts, col, o = {}) {
  const k = crescentScale(pts, o);
  g.beginFill(o.shadeCol != null ? o.shadeCol : shadeOf(col)); g.drawPolygon(pts); g.endFill();
  g.beginFill(col); g.drawPolygon(scaleAbout(pts, k.ax, k.ay, k.kx, k.ky)); g.endFill();
  return k;
}

/**
 * THE sticker shape. Fills pts with col, a soft shade crescent on the bottom
 * right, runs o.inner(g, k) for details, then draws the outline last.
 * o: { band, fx, fy, ax, ay, shade:false, shadeCol, alpha, inner, lw, ol }
 */
export function shape(g, pts, col, o = {}) {
  let k = null;
  if (o.shade !== false) k = shadedFill(g, pts, col, o);
  else { g.beginFill(col, o.alpha != null ? o.alpha : 1); g.drawPolygon(pts); g.endFill(); }
  if (o.inner) o.inner(g, k);
  const lw = o.lw != null ? o.lw : LW;
  if (lw > 0) { g.lineStyle({ width: lw, color: o.ol != null ? o.ol : outlineOf(col), ...RJ() }); g.drawPolygon(pts); g.lineStyle(0); }
}
/** A skin-coloured sticker shape (warm outline + skin shade). */
export function skinShape(g, pts, skin, o = {}) {
  shape(g, pts, skin, { ol: skinOutline(skin), shadeCol: skinShade(skin), ...o });
}
/** Set a round-capped line style. Remember g.lineStyle(0) afterwards. */
export function stroke(g, w, col, alpha = 1) { g.lineStyle({ width: w, color: col, alpha, ...RJ() }); }
/** Draw an open polyline of flat points with the current line style. */
export function polyline(g, p) { g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); }
/** 4-point curved sparkle. */
export function sparkle(g, x, y, r, col = 0xffffff, a = 1) {
  g.beginFill(col, a);
  g.moveTo(x, y - r); g.quadraticCurveTo(x, y, x + r, y); g.quadraticCurveTo(x, y, x, y + r);
  g.quadraticCurveTo(x, y, x - r, y); g.quadraticCurveTo(x, y, x, y - r); g.closePath(); g.endFill();
}
/** Chubby heart centred at (x, y), half-width ~s. */
export function heart(g, x, y, s, col, a = 1) {
  g.beginFill(col, a);
  g.moveTo(x, y + s * 0.9);
  g.bezierCurveTo(x - s * 1.3, y, x - s * 0.9, y - s * 1.1, x, y - s * 0.45);
  g.bezierCurveTo(x + s * 0.9, y - s * 1.1, x + s * 1.3, y, x, y + s * 0.9);
  g.endFill();
}
/** Small deterministic hash (per-character variety). */
export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
