// WEBTOON character ink kit: math, colour palettes and the drawing primitives
// shared by the character modules (charbody.js, charhair.js, chardress.js).
// Ported from the approved prototype (scratchpad like/webtoon/proto.js); the
// style rules are in the header of src/character.js.
//
// Coordinates here are plain numbers; the modules draw in the figure's
// "world" units (see character.js: root = (0.93 x, -4.6 + 0.93 y)).
//
// Shapes are arrays of [x, y] points (a 3rd truthy element marks a sharp
// corner for closed()/open()). Key primitives:
//   closed(cp, n) / open(cp, n)   Catmull-Rom through key points
//   ribbon(spine, wl, wr)         variable-width band around a dense spine
//   lock(cp, w, o)                tapered hair lock with a sharp tip
//   ink(g, shapes, line, w, under) silhouette line (stroke only, heavier under/right)
//   group(parent, shapes, fill, line, w, under) ink + fill in one new Graphics
//   stroke(g, cp, color, widths, alpha) tapered interior stroke
//   clip(parent, shapes)          a Graphics whose fills are clipped to shapes
//                                 by polygon maths in finalizeClips() (NO masks)
//   blush(parent, ...)            one shared radial texture sprite
//   skinPal / hairPal / clothPal / irisPal  derived tones (never black ink)
// LW (setInkLW) scales every line for the display size.

// ------------------------------------------------------------------ math / colour
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (t) => t * t * (3 - 2 * t);
export const rgb = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
export const hex = (r, g, b) => (clamp(Math.round(r), 0, 255) << 16) | (clamp(Math.round(g), 0, 255) << 8) | clamp(Math.round(b), 0, 255);
export function mix(a, b, t) { const A = rgb(a), B = rgb(b); return hex(lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)); }
export function toHsl(c) {
  const [r, g, b] = rgb(c).map((v) => v / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2;
  if (mx !== mn) {
    const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    if (mx === r) h = (g - b) / d + (g < b ? 6 : 0); else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60;
  }
  return [h, s, l];
}
export function fromHsl(h, s, l) {
  h = ((h % 360) + 360) % 360; s = clamp(s, 0, 1); l = clamp(l, 0, 1);
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; } else if (h < 180) { g = c; b = x; } else if (h < 240) { g = x; b = c; } else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
  return hex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}
// darker tone, hue nudged toward rose/violet (340deg) like a painter's shadow
export function shadeOf(c, lMul, sAdd = 0.05, hueStep = 8) {
  const [h, s, l] = toHsl(c);
  let d = ((340 - h + 540) % 360) - 180; d = clamp(d, -hueStep, hueStep);
  return fromHsl(h + (s < 0.08 ? 0 : d), Math.min(1, s + sAdd), l * lMul);
}
export const lum = (c) => toHsl(c)[2];
export function capSat(c, m) { const [h, s, l] = toHsl(c); return fromHsl(h, Math.min(s, m), l); }

export function skinPal(c) {
  const L = lum(c), dark = L < 0.42;
  return {
    base: c,
    shade: capSat(shadeOf(c, dark ? 0.8 : 0.9, 0.0, 8), dark ? 0.5 : 0.62),
    line: capSat(shadeOf(c, dark ? 0.55 : 0.46, 0.0, 10), dark ? 0.55 : 0.42),
    soft: capSat(shadeOf(c, dark ? 0.72 : 0.72, 0.0, 10), 0.5),
    blush: dark ? mix(c, 0xff7a86, 0.62) : mix(c, 0xff7894, 0.5),
    lip: dark ? mix(c, 0xb03050, 0.45) : mix(c, 0xe0587a, 0.5),
    hi: mix(c, 0xfff6ee, dark ? 0.22 : 0.5),
    dark,
  };
}
export function clothPal(c) {
  const L = lum(c), dark = L < 0.25;
  return {
    base: c,
    shade: dark ? shadeOf(c, 0.62, 0.05) : shadeOf(c, 0.84, 0.06),
    line: dark ? shadeOf(c, 0.45, 0.1) : shadeOf(c, 0.5, 0.15, 12),
    light: dark ? mix(c, 0xb08ab8, 0.28) : mix(c, 0xffffff, 0.35),
    dark,
  };
}
export function hairPal(c1, c2) {
  const L = lum(c1);
  // near-white hair (platinum, frost, lunar silver): HSL saturation of a pastel is ~1, so a plain
  // darker tone came out as a royal-blue / purple felt-tip outline; cap it to a soft slate tone
  const pale = L > 0.8 && (() => { const r = (c1 >> 16) & 255, g = (c1 >> 8) & 255, b = c1 & 255; return (Math.max(r, g, b) - Math.min(r, g, b)) / 255 < 0.22; })();
  return {
    base: c1,
    shade: pale ? capSat(shadeOf(c1, 0.86, 0, 8), 0.5) : shadeOf(c1, L < 0.25 ? 0.7 : 0.82, 0.04, 8),
    line: pale ? capSat(shadeOf(c1, 0.56, 0, 12), 0.34) : shadeOf(c1, 0.5, 0.12, 12),
    shine: L < 0.25 ? mix(c2, 0x8c7fb0, 0.4) : mix(c2, 0xffffff, 0.3),
    c2,
  };
}

// ------------------------------------------------------------------ geometry
export function cr(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}
// smooth closed curve through key points; a point with a 3rd element (truthy) is a sharp corner
export function closed(cp, n = 6) {
  const out = [], N = cp.length;
  for (let i = 0; i < N; i++) {
    const p1 = cp[i], p2 = cp[(i + 1) % N];
    const p0 = p1[2] ? p1 : cp[(i - 1 + N) % N];
    const p3 = p2[2] ? p2 : cp[(i + 2) % N];
    for (let k = 0; k < n; k++) out.push(cr(p0, p1, p2, p3, k / n));
  }
  return out;
}
export function open(cp, n = 6) {
  const out = [], N = cp.length;
  for (let i = 0; i < N - 1; i++) {
    const p1 = cp[i], p2 = cp[i + 1];
    const p0 = i === 0 || p1[2] ? p1 : cp[i - 1];
    const p3 = i + 2 >= N || p2[2] ? p2 : cp[i + 2];
    for (let k = 0; k < n; k++) out.push(cr(p0, p1, p2, p3, k / n));
  }
  out.push([cp[N - 1][0], cp[N - 1][1]]);
  return out;
}
// piecewise smooth profile through [t, v] keys
export function prof(keys) {
  return (t) => {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      if (t <= keys[i][0]) { const a = keys[i - 1], b = keys[i]; return lerp(a[1], b[1], sstep((t - a[0]) / (b[0] - a[0]))); }
    }
    return keys[keys.length - 1][1];
  };
}
// variable-width ribbon around a dense spine
export function ribbon(sp, wl, wr) {
  const n = sp.length, L = [], R = [];
  for (let i = 0; i < n; i++) {
    const a = sp[Math.max(0, i - 1)], b = sp[Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1]; const d = Math.hypot(tx, ty) || 1; tx /= d; ty /= d;
    const nx = -ty, ny = tx, t = i / (n - 1), l = wl(t), r = wr(t);
    L.push([sp[i][0] + nx * l, sp[i][1] + ny * l]);
    R.push([sp[i][0] - nx * r, sp[i][1] - ny * r]);
  }
  return L.concat(R.reverse());
}
// a hair lock: tapered ribbon with a pointed tip. bias>0 curls the tip toward the "left" side
export function lock(cp, w, o = {}) {
  const sp = open(cp, o.n || 8);
  const pl = o.pl ?? 0.75, pr = o.pr ?? 0.75, belly = o.belly ?? 0.3, root = o.root ?? 0.45;
  const f = (p) => (t) => w * Math.pow(1 - t, p) * (1 + belly * Math.sin(Math.PI * Math.min(1, t * 1.3))) * lerp(root, 1, Math.min(1, t * 4));
  // q-profile: full body, then a clean taper to a SHARP point (q = how late the taper starts)
  const g = (q) => (t) => w * (1 - Math.pow(t, q)) * (1 + belly * Math.sin(Math.PI * t)) * lerp(root, 1, sstep(Math.min(1, t * 3)));
  if (o.ql) return ribbon(sp, g(o.ql), g(o.qr ?? o.ql));
  return ribbon(sp, f(pl), f(pr));
}
export function xf(pts, x = 0, y = 0, rot = 0, sx = 1, sy = 1) {
  const c = Math.cos(rot), s = Math.sin(rot);
  return pts.map(([px, py]) => { px *= sx; py *= sy; return [x + px * c - py * s, y + px * s + py * c]; });
}
export const mirX = (cp) => cp.map((p) => (p.length > 2 ? [-p[0], p[1], p[2]] : [-p[0], p[1]]));
export const move = (pts, dx, dy) => pts.map((p) => [p[0] + dx, p[1] + dy]);
export function flat(pts) { const a = new Array(pts.length * 2); for (let i = 0; i < pts.length; i++) { a[2 * i] = pts[i][0]; a[2 * i + 1] = pts[i][1]; } return a; }
// Offset the flat coordinates directly. The second outline pass used to create
// (then immediately discard) a separate two-element array for every point.
function offsetPolygon(pts, dx, dy) {
  const a = new Array(pts.length * 2);
  for (let i = 0; i < pts.length; i++) {
    a[i * 2] = pts[i][0] + dx;
    a[i * 2 + 1] = pts[i][1] + dy;
  }
  return a;
}
export function ellipsePts(cx, cy, rx, ry, n = 28, rot = 0) {
  const out = []; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; out.push([rx * Math.cos(a), ry * Math.sin(a)]); }
  return xf(out, cx, cy, rot);
}

// ------------------------------------------------------------------ drawing
let LW = 1; // global line scale (set per girl, see setInkLW)
export function setInkLW(v) { LW = v; }
export function getInkLW() { return LW; }
export function fillP(g, pts, c, a = 1) { g.beginFill(c, a); g.drawPolygon(flat(pts)); g.endFill(); }
// silhouette line behind a group: thin toward the light, heavier on the under/right side
export function ink(g, shapes, color, w = 1.5, under = 1.1) {
  w *= LW; under *= LW;
  g.lineStyle({ width: w * 2, color, alpha: 1, join: 'miter', miterLimit: 2, cap: 'butt' });
  // strokes only (no filled silhouettes = no overdraw): the group's fills, drawn after, hide the inner half
  for (const s of shapes) g.drawPolygon(flat(s));
  if (under > 0) for (const s of shapes) g.drawPolygon(offsetPolygon(s, under * 0.45, under));
  g.lineStyle(0);
}
export function group(parent, shapes, fill, line, w, under) {
  const g = new PIXI.Graphics();
  if (line != null) ink(g, shapes, line, w, under);
  for (const s of shapes) fillP(g, s, fill);
  parent.addChild(g);
  return g;
}
// container clipped to the given shapes (for cel shading)
// NO MASKS: clip() returns a plain Graphics; everything drawn into it is clipped by POLYGON MATHS at the end
// of drawGirl (finalizeClips): receivers are triangulated (earcut) and each fill is Sutherland-Hodgman-clipped
// against the triangles. Same look as a stencil mask, but zero per-frame cost.
let PENDING = [];
/** Start a character build: forget clip receivers left over from an aborted build. */
export function beginClips() { PENDING = []; }
export function clip(parent, shapes) {
  const c = new PIXI.Graphics(); c._recv = shapes; parent.addChild(c); PENDING.push(c);
  return c;
}
export function shapePts(sh) {
  if (sh instanceof PIXI.Polygon) { const a = sh.points, o = []; for (let i = 0; i < a.length; i += 2) o.push([a[i], a[i + 1]]); return o; }
  if (sh instanceof PIXI.Ellipse) return ellipsePts(sh.x, sh.y, sh.width, sh.height, 24);
  if (sh instanceof PIXI.Circle) return ellipsePts(sh.x, sh.y, sh.radius, sh.radius, 24);
  if (sh instanceof PIXI.Rectangle || sh instanceof PIXI.RoundedRectangle) return [[sh.x, sh.y], [sh.x + sh.width, sh.y], [sh.x + sh.width, sh.y + sh.height], [sh.x, sh.y + sh.height]];
  return [];
}
export const bbox = (p) => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const q of p) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; } return [x0, y0, x1, y1]; };
export function hull(pts) {
  const P = pts.map((q) => [q[0], q[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of P) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = P.length - 1; i >= 0; i--) { const q = P[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
// receiver -> convex pieces {t, b (bbox), s (orientation)}. Nearly convex receivers clip as their hull in
// ONE piece; others are earcut and the triangles merged back into convex pieces (Hertel-Mehlhorn), so an
// item crosses ~5-15 pieces instead of ~130 triangles. Cached by the receiver's points (poses/dresses repeat).
const PIECES = new Map();
function convexPolyIdx(r, P) {
  // "convex enough": clipping by this piece's edge half-planes may shave at most ~0.35px anywhere (hidden
  // under the ink line). Exact test: no vertex lies more than that outside any edge line. Lets smooth,
  // slightly wavy ribbons (legs, skirts) merge into a few pieces instead of dozens of slivers.
  let sg = 0; for (let k = 0; k < P.length; k++) { const q = r[P[k]], w = r[P[(k + 1) % P.length]]; sg += q[0] * w[1] - w[0] * q[1]; }
  sg = sg > 0 ? 1 : -1;
  for (let k = 0; k < P.length; k++) {
    const A = r[P[k]], B = r[P[(k + 1) % P.length]], ex = B[0] - A[0], ey = B[1] - A[1], L = Math.hypot(ex, ey);
    if (L < 1e-9) continue;
    const lim = -0.35 * L;
    for (let j = 0; j < P.length; j++) { const Q = r[P[j]]; if (sg * (ex * (Q[1] - A[1]) - ey * (Q[0] - A[0])) < lim) return false; }
  }
  return true;
}
export function receiverPieces(r) {
  let h = 2166136261;
  for (const q of r) { h = Math.imul(h ^ ((q[0] * 32) | 0), 16777619); h = Math.imul(h ^ ((q[1] * 32) | 0), 16777619); }
  const key = r.length + ':' + (h >>> 0);
  const hit = PIECES.get(key); if (hit) return hit;
  const out = [], piece = (t) => out.push({ t, b: bbox(t), s: polyArea(t) > 0 ? 1 : -1 });
  const hl = hull(r), ar = Math.abs(polyArea(r));
  if (Math.abs(polyArea(hl)) - ar < 0.015 * ar) piece(hl);
  else {
    const idx = PIXI.utils.earcut(flat(r)), polys = [], edge = new Map();
    for (let i = 0; i < idx.length; i += 3) polys.push([idx[i], idx[i + 1], idx[i + 2]]);
    const mapEdges = (pi) => { const P = polys[pi]; for (let k = 0; k < P.length; k++) edge.set(P[k] * 65536 + P[(k + 1) % P.length], pi); };
    for (let pi = 0; pi < polys.length; pi++) mapEdges(pi);
    for (let pi = 0; pi < polys.length; pi++) {
      for (let k = 0; polys[pi] && k < polys[pi].length; k++) {
        const P = polys[pi], n = P.length, a = P[k], b = P[(k + 1) % n], qi = edge.get(b * 65536 + a);
        if (qi === undefined || qi === pi || !polys[qi]) continue;
        const Q = polys[qi], j = Q.indexOf(b); if (j < 0 || Q[(j + 1) % Q.length] !== a) continue;
        const m = []; for (let t = 0; t < n; t++) m.push(P[(k + 1 + t) % n]);   // b ... a
        for (let t = 2; t < Q.length; t++) m.push(Q[(j + t) % Q.length]);     // a -> ... -> before b
        if (!convexPolyIdx(r, m)) continue;
        polys[pi] = m; polys[qi] = null; mapEdges(pi); k = -1;                  // rescan the grown piece
      }
    }
    for (const P of polys) if (P) piece(P.map((i) => r[i]));
  }
  if (PIECES.size > 600) PIECES.clear();
  PIECES.set(key, out);
  return out;
}
export function finalizeClips() {
  for (const c of PENDING) {
    const items = c.geometry.graphicsData.filter((d) => d.fillStyle && d.fillStyle.visible).map((d) => ({ pts: shapePts(d.shape), color: d.fillStyle.color, alpha: d.fillStyle.alpha }));
    c.clear();
    const tris = [];
    for (const r of c._recv) for (const T of receiverPieces(r)) tris.push(T);
    c._recv = null; // the model only needs the clipped geometry from here on
    for (const it of items) {
      if (it.pts.length < 3) continue;
      const b = bbox(it.pts);
      c.beginFill(it.color, it.alpha);
      for (const T of tris) {
        if (T.b[0] > b[2] || T.b[2] < b[0] || T.b[1] > b[3] || T.b[3] < b[1]) continue;
        const q = clipConvex(it.pts, T.t, T.s, b);
        if (q.length >= 3) c.drawPolygon(flat(q));
      }
      c.endFill();
    }
  }
  PENDING = [];
}
// tapered stroke through key points; widths = profile keys of FULL width
export function stroke(g, cp, color, widths, alpha = 1, n = 6) {
  const w = prof(widths), sp = Array.isArray(cp[0]) && cp.dense ? cp : open(cp, n);
  fillP(g, ribbon(sp, (t) => (w(t) * LW) / 2, (t) => (w(t) * LW) / 2), color, alpha);
}
// smooth radial-gradient blush (one tiny canvas texture, tinted per skin)
let BLUSH_TEX = null;
export function blushTex() {
  if (BLUSH_TEX) return BLUSH_TEX;
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const x = cv.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  BLUSH_TEX = PIXI.Texture.from(cv);
  return BLUSH_TEX;
}
export function blush(parent, cx, cy, rx, ry, c, a) {
  const s = new PIXI.Sprite(blushTex()); s.anchor.set(0.5); s.position.set(cx, cy);
  s.width = rx * 2.4; s.height = ry * 2.4; s.tint = c; s.alpha = a; parent.addChild(s); return s;
}
export function softBlob(g, cx, cy, rx, ry, c, a, steps = 5) {
  for (let i = 0; i < steps; i++) { const k = 1 - i / steps; g.beginFill(c, a / steps * 1.6); g.drawEllipse(cx, cy, rx * k, ry * k); g.endFill(); }
}

// Sutherland-Hodgman: clip polygon `subject` by CONVEX polygon `clipP` (no masks needed)
export function polyArea(p) { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[i], r = p[(i + 1) % p.length]; a += q[0] * r[1] - r[0] * q[1]; } return a / 2; }
export function clipConvex(subject, clipP, sg = polyArea(clipP) > 0 ? 1 : -1, bounds = null) {
  // allocation-light: signed distance per vertex, intersection by parameter (hot path of finalizeClips)
  let out = subject; const n = clipP.length;
  for (let i = 0; i < n && out.length; i++) {
    const A = clipP[i], B = clipP[i + 1 < n ? i + 1 : 0], ax = A[0], ay = A[1], ex = (B[0] - ax) * sg, ey = (B[1] - ay) * sg;
    if (bounds) {
      // The signed distance is linear. If the closest corner of the
      // original polygon's box is inside, all remaining points are inside.
      const x = bounds[ey > 0 ? 2 : 0], y = bounds[ex > 0 ? 1 : 3];
      if (ex * (y - ay) - ey * (x - ax) > 1e-6) continue;
    }
    // Most edges don't cut the subject at all. Keep the original array until
    // the first outside vertex, then copy only the accepted prefix once.
    const inp = out, m = inp.length;
    let P = inp[m - 1], dP = ex * (P[1] - ay) - ey * (P[0] - ax);
    if (dP < 0) out = []; // the closing edge can enter at the first vertex
    for (let j = 0; j < m; j++) {
      const Q = inp[j], dQ = ex * (Q[1] - ay) - ey * (Q[0] - ax);
      if ((dP < 0) !== (dQ < 0)) {
        if (out === inp) out = inp.slice(0, j);
        const t = dP / (dP - dQ);
        out.push([P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t]);
      }
      if (out !== inp && dQ >= 0) out.push(Q);
      P = Q; dP = dQ;
    }
  }
  return out;
}
export function irisPal(ir) {
  const [h, s, l] = toHsl(ir);
  return {
    base: ir,
    dark: shadeOf(ir, 0.45, 0.1),                                  // top of the iris under the lid
    light: mix(fromHsl(h, s < 0.2 && l < 0.3 ? s + 0.12 : Math.max(0.45, Math.min(0.85, s + 0.1)), clamp(l * 1.55 + 0.12, 0.5, 0.8)), 0xfff4d8, 0.18), // glow at the bottom (near-black Onyx keeps a soft grey glow)
    pupil: shadeOf(ir, 0.26, 0.1),
    rim: shadeOf(ir, 0.38, 0.1),
  };
}

// ---- deco motifs (flat, matte, one colour + optional centre; NO white gloss). (x, y) centre, r size
export function motif(g, kind, x, y, r, c, c2, rot = 0) {
  if (kind === 'moons') {
    // crescent: outer arc round the left, inner arc back (offset circle)
    const q = []; for (let i = 0; i <= 10; i++) { const a = lerp(0.25, 1.75, i / 10) * Math.PI; q.push([r * Math.cos(a), r * Math.sin(a)]); }
    for (let i = 0; i <= 10; i++) { const a = lerp(1.61, 0.39, i / 10) * Math.PI; q.push([0.4 * r + 0.75 * r * Math.cos(a), 0.75 * r * Math.sin(a)]); }
    fillP(g, xf(q, x, y, rot - 0.5), c); return;
  }
  if (kind === 'bubbles') {
    // a soft tinted disc + a crescent rim (reads as a bubble without any white gloss)
    fillP(g, ellipsePts(x, y, r, r, 16), c, 0.35);
    motif(g, 'moons', x, y, r, c, c2, 2.4); return;
  }
  if (kind === 'sakura') {
    for (let i = 0; i < 5; i++) {
      const a = rot + (i / 5) * Math.PI * 2;
      const p = [[0, 0], [-0.36 * r, -0.5 * r], [-0.24 * r, -0.98 * r], [0, -0.82 * r, 1], [0.24 * r, -0.98 * r], [0.36 * r, -0.5 * r]];
      fillP(g, xf(closed(p, 3), x, y, a), c);
    }
    fillP(g, ellipsePts(x, y, r * 0.2, r * 0.2, 8), c2); return;
  }
  if (kind === 'swirls') {
    const q = []; for (let i = 0; i <= 14; i++) { const a = rot + i * 0.55, rr = r * (0.15 + i / 16); q.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]); }
    stroke(g, q, c, [[0, 0.3], [0.6, 1.6], [1, 0.5]], 0.9, 2); return;
  }
  if (kind === 'bow') {
    const L = closed([[0, 0], [-r * 1.1, -r * 0.7], [-r * 1.25, r * 0.45]], 3), R = closed([[0, 0], [r * 1.1, -r * 0.7], [r * 1.25, r * 0.45]], 3);
    const tl = [[-0.2 * r, 0.2 * r], [-0.6 * r, r * 1.1], [-0.2 * r, r * 0.9]], tr = [[0.2 * r, 0.2 * r], [0.6 * r, r * 1.1], [0.2 * r, r * 0.9]];
    for (const s of [L, R, tl, tr]) fillP(g, move(s, x, y), c);
    if (c2) fillP(g, ellipsePts(x, y, r * 0.3, r * 0.3, 8), c2, 0.8);
    return;
  }
  if (kind === 'dots') { fillP(g, ellipsePts(x, y, r * 0.55, r * 0.55, 14), c); return; }
  if (kind === 'hearts') {
    const hp = []; for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; hp.push([16 * Math.pow(Math.sin(a), 3), -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))]); }
    fillP(g, xf(hp, x, y, rot, r / 26, r / 26), c); return;
  }
  if (kind === 'stars') { const q = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + rot + (i / 10) * Math.PI * 2, rr = i % 2 ? r * 0.42 : r; q.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]); } fillP(g, q, c); return; }
  if (kind === 'sparkle') { const q = r * 0.22; fillP(g, [[x, y - r], [x + q, y - q], [x + r * 0.8, y], [x + q, y + q], [x, y + r], [x - q, y + q], [x - r * 0.8, y], [x - q, y - q]], c, 0.95); return; }
  if (kind === 'petals') {
    for (let i = 0; i < 5; i++) { const a = rot + (i / 5) * Math.PI * 2; fillP(g, ellipsePts(x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, r * 0.42, r * 0.3, 12, a), c); }
    fillP(g, ellipsePts(x, y, r * 0.24, r * 0.24, 10), c2); return;
  }
}
