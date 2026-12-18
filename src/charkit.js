// Character kit: the WEBTOON figure's geometry (anchors every outfit module
// attaches to) plus the legacy "sticker" drawing primitives still used by the
// not-yet-restyled accessories in src/characc.js.
//
// No imports from character.js, so outfit modules can import this file without
// a circular dependency. The webtoon drawing kit itself is src/charink.js.
//
// Units: ROOT units = the character container's own units. Origin (0,0) =
// ground between the feet, y negative is up. The whole figure, hair included,
// fits x -110..110, y -470..0. The body's centre line is x = 0.
// The body modules draw in WORLD units inside a `fig` container:
//   root = (0.93 * x, -4.6 + 0.93 * y)        (toRoot below)
// and the head in HEAD-LOCAL units (face centre = 0,0; about 1 root px):
//   root = (0.995 * hx, -383.85 + 0.995 * hy)  at zero head tilt (headToRoot)

import { mixColor } from './util.js';
import { ARMS } from './charbody.js';

// ------------------------------------------------------------------ frame
export const FIG_SCALE = 0.93, FIG_Y = -4.6;
export const HEAD_PIVOT_W = [0, -350], HEAD_SCALE = 1.07, HEAD_INNER_Y = -54;
export const toRoot = (x, y) => [FIG_SCALE * x, FIG_Y + FIG_SCALE * y];
export const headToRoot = (hx, hy) => toRoot(HEAD_SCALE * hx, HEAD_PIVOT_W[1] + HEAD_SCALE * (hy + HEAD_INNER_Y));
const r1 = (v) => Math.round(v * 10) / 10;
const R = (x, y) => toRoot(x, y).map(r1);
const Hd = (x, y) => headToRoot(x, y).map(r1);

// ------------------------------------------------------------------ geometry (root units)
export const HY = -384;            // face centre (head-local 0,0)
export const NECK_Y = -319;        // neck base (the neck is part of the torso skin)
export const WAIST = -252;         // waist seam = skirt top of every dress
export const HIP = -221;           // widest hip line = body pivot (breathing)
export const EY = -377;            // eye centre line (eyes at x -19.4 / +19.4)

/**
 * Named anchor points (x, y) in ROOT units. Pairs given as [x, y] are the
 * viewer-right side; mirror x for the left unless both are listed.
 */
export const GEO = {
  HY, NECK_Y, WAIST, HIP, EY,
  headTop: -450,                   // top of the hair dome (every style; bun top -467)
  skullTop: Hd(0, -52)[1],         // top of the face shape under the hair (-436)
  hatY: -424,                      // where a hat brim / band crosses the dome (centre)
  hatSide: [46, -418],             // side clips / bows / flowers (mirror x)
  halo: [0, -463],                 // halo centre: keep the ring ry <= 6 (stays above -470)
  hairline: -415,                  // fringe root at the centre
  brows: [19.4, -396],
  eyes: [19.4, -377],
  ear: [44, -379],                 // ears (shown for pony, bun, twin only)
  cheek: [24, -360],               // blush centre (mirror x)
  nose: [1.5, -357],
  mouth: [0.5, -347],
  chin: [0, -331],
  neck: [0, NECK_Y],               // neck base
  neckTop: -341,
  neckHalfW: 7,
  choker: { y: -322, halfW: 9 },   // choker / ribbon band round the neck
  collar: [11, -309],              // where a necklace chain starts (mirror x)
  pendant: [0, -300],              // pendant on the neckline (square / off necklines sit at -291..-294)
  shoulder: [32, -305],            // shoulder joint (outer deltoid edge x 37); left (-31.6, -307)
  chestY: -292,                    // necklines run along y -291..-294
  torsoHalfW: { [-294]: 26.5, [WAIST]: 21.4, [HIP]: 34 },
  waistBand: { y: WAIST, halfW: 23 }, // belt band -257..-248
  skirtTop: WAIST,
  crotch: [2, -190],
  handDown: [45, -196],            // grip point of the relaxed right hand (bag); left grip (-41, -198) = wand
  handDownL: [-41, -198],
  handHip: [37, -239],             // hand on hip (right); left (-34, -242)
  knees: -114,                     // knee line (weight knee (10, -115), free knee (-10, -112))
  ankles: [[-23, -29], [6.5, -22]], // [free (left), weight (right)]
  feet: [[-26, -4], [6.5, -4]],    // shoe centres [left free foot (turned out, heel up), right weight foot]
  wingsAt: [0, -290],              // between the shoulder blades (span within +-110)
  specialsAt: [0, -236],           // aura / orbit / butterflies centre
  bodyPivot: [0, HIP],             // upper body breathes about this
  headPivot: [0, -330],            // head (and back hair) tilt about the chin
};

/**
 * Arm poses in ROOT units: ARM_POSES[name] = { L, R } with sh (shoulder),
 * el (elbow), wr (wrist), hand ('relax'|'grip'|'hip'|'open'|'peace') and up
 * (raised arms are drawn in front of the head and hair). L = viewer-left arm.
 * The hand reaches ~20 units past the wrist.
 */
export const ARM_POSES = {};
for (const [k, v] of Object.entries(ARMS)) {
  ARM_POSES[k] = {};
  for (const side of ['L', 'R']) {
    const a = v[side];
    ARM_POSES[k][side] = { sh: R(...a.sh), el: R(...a.el), wr: R(...a.wr), hand: a.hand, up: !!a.up };
  }
}

/** The OLD sticker-style frame (characc.js accessories are still drawn in it, then re-placed). */
export const LEGACY = {
  HY: -334, NECK_Y: -244, WAIST: -184, HIP: -150, headTop: -442,
  halo: [0, -466], handDown: [52, -156], wingsAt: [0, -215], specialsAt: [0, -230],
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
