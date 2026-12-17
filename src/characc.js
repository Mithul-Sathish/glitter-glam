// Character ACCESSORIES in the flat-cute "sticker" style: hair decos / hats,
// necklaces, bags, the star wand, wings and the magic specials (aura, orbit
// stars, butterflies, Cosmic Orbit planet). Used by src/character.js.
//
// Every piece is drawn in the girl's own figure units (origin = ground between
// the feet, y up is negative) on the anchors of charkit.js GEO:
//   hats   -> live in the head container; sit on the hair crown (GEO.hatY -434),
//             side clips at GEO.hatSide (±52, -416), halo at GEO.halo.
//   neck   -> drawn on the bodice inside the upper-body container: chain from
//             GEO.collar (±18, -244) dipping to -234, pendant at GEO.pendant.
//   bag    -> hangs from the right GEO.handDown (52, -156); character.js
//             redraws the mitten over the strap.
//   wand   -> grip at the left GEO.handDown, tilted outward ~0.3 rad; the
//             returned container pivots at the grip (twinkle animation).
//   wings  -> drawn around (0,0) = GEO.wingsAt; character.js positions them.
//   specials (aura / orbit / butterflies / planet) centre on GEO.specialsAt.
//
// Rules (STYLE.md §4): one shade + one highlight per shape, a tinted outline
// (outlineOf, never black), outline width getLW() (small trims LW*0.75).

import { rand, lighten, darken } from './util.js';
import {
  HY, GEO, M, ell, tube, mirror, rotPts, translate,
  shape, stroke, polyline, sparkle,
  outlineOf, shadeOf, hiOf, detailOf, lum, mix, getLW,
} from './charkit.js';

const GOLD = 0xf6c64a;
const SILVER = 0xdfe4ef;
const PLUM = 0x5a2d4e;

// ------------------------------------------------------------------ point helpers

/** Chubby rounded star polygon (n points). */
export function puffyStar(cx, cy, R, r, rot = 0, n = 5, k = 1.5, N = 90) {
  const out = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const f = Math.pow((1 + Math.cos(n * (a - rot + Math.PI / 2))) / 2, k);
    const rr = r + (R - r) * f;
    out.push(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  return out;
}
/** Heart polygon centred at (x, y), half-width ~s. */
export function heartPts(x, y, s, rot = 0, N = 48) {
  const out = [];
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2;
    const hx = 16 * Math.pow(Math.sin(t), 3);
    const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    out.push(x + (hx / 16) * s, y + ((hy + 2) / 16) * s);
  }
  return rot ? rotPts(out, x, y, rot) : out;
}
/** 4-point sparkle polygon (so it can carry an outline). */
function sparkPts(x, y, r, pinch = 0.28, N = 48) {
  const out = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const f = Math.pow(Math.abs(Math.cos(2 * a)), 3);
    const rr = r * (pinch + (1 - pinch) * f);
    out.push(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  return out;
}
/** Feather / leaf polygon from (ax,ay) to (bx,by), max half-width w. round=false -> pointy flame tip. */
function leafPts(ax, ay, bx, by, w, round = true, N = 14) {
  const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d;
  const L = [], R = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const h = round ? w * Math.sqrt(Math.max(0, Math.sin(Math.PI * Math.min(1, t * 0.62 + 0.38 * t * t) ) )) * (t < 1 ? 1 : 0)
      : w * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.75)), 0.9);
    const px = ax + dx * t, py = ay + dy * t;
    L.push(px + nx * h, py + ny * h); R.push(px - nx * h, py - ny * h);
  }
  const out = [...L];
  for (let i = R.length - 2; i >= 0; i -= 2) out.push(R[i], R[i + 1]);
  return out;
}
/** Points of a quadratic curve. */
function qPts(x0, y0, cx, cy, x1, y1, n = 12) { return M(x0, y0).Q(cx, cy, x1, y1, n).pts; }
const lwS = (k = 0.75) => getLW() * k;
/** A sticker "rope": a line with its outline underneath (chains, straps, handles). */
function rope(g, pts, w, col, ol = outlineOf(col)) {
  stroke(g, w + lwS(1.1), ol); polyline(g, pts);
  stroke(g, w, col); polyline(g, pts);
  g.lineStyle(0);
}
/** Round glint dot / dash in white. */
function glint(g, x, y, rx, ry = rx, a = 0.9, rot = 0) { g.beginFill(0xffffff, a); g.drawPolygon(ell(x, y, rx, ry, rot, 20)); g.endFill(); }
/** Small pearl / ball with outline + glint. */
function ball(g, x, y, r, col, o = {}) {
  shape(g, ell(x, y, r, r, 0, 24), col, { band: Math.max(1, r * 0.35), lw: o.lw != null ? o.lw : lwS(0.75), ol: o.ol });
  glint(g, x - r * 0.35, y - r * 0.38, r * 0.32, r * 0.26, 0.95);
}
/** Faceted gem (teardrop or round) with a lit facet and a glint. */
function gem(g, x, y, s, col, kind = 'drop', lw = lwS(0.8)) {
  const pts = kind === 'drop'
    ? M(x, y - s * 1.15).C(x + s * 0.55, y - s * 0.65, x + s, y - s * 0.05, x + s * 0.92, y + s * 0.35)
      .C(x + s * 0.8, y + s * 0.95, x - s * 0.8, y + s * 0.95, x - s * 0.92, y + s * 0.35)
      .C(x - s, y - s * 0.05, x - s * 0.55, y - s * 0.65, x, y - s * 1.15).pts
    : kind === 'round' ? ell(x, y, s, s, 0, 28)
      : [x, y - s, x + s * 0.8, y - s * 0.15, x, y + s, x - s * 0.8, y - s * 0.15];
  shape(g, pts, col, { band: s * 0.32, lw, inner: (h) => {
    h.beginFill(lighten(col, 0.45), 0.85);
    if (kind === 'diamond') h.drawPolygon([x, y - s * 0.85, x + s * 0.35, y - s * 0.18, x - s * 0.35, y - s * 0.18]);
    else h.drawPolygon(ell(x - s * 0.28, y - s * 0.12, s * 0.28, s * 0.46, 0.35, 18));
    h.endFill();
    glint(h, x - s * 0.3, y - s * 0.42, s * 0.18, s * 0.18, 1);
  } });
}
/** Ribbon bow centred on its knot (local), size k. */
function bowShape(g, x, y, c, k = 1, rot = 0, tails = true) {
  const T = (pts) => rotPts(translate(pts.map((v) => v * k), x, y), x, y, rot);
  const ol = outlineOf(c);
  const loopR = M(2, -2).C(10, -20, 34, -26, 37, -10).C(39, 2, 26, 12, 3, 4).Q(1, 1, 2, -2).pts;
  if (tails) {
    const tailR = M(1, 3).C(6, 10, 12, 20, 17, 29).L(11, 27).L(7, 32).C(4, 22, 0, 13, -3, 5).pts;
    shape(g, T(tailR), shadeOf(c), { band: 2, ol });
    shape(g, T(mirror(tailR)), shadeOf(c), { band: 2, ol });
  }
  for (const L of [loopR, mirror(loopR)]) {
    const s = L === loopR ? 1 : -1;
    shape(g, T(L), c, { band: 5 * k, fx: s > 0 ? 0.3 : 0.6, ol, inner: (h) => {
      // inner fold: a shaded pocket by the knot + one crease
      h.beginFill(shadeOf(c), 0.95); h.drawPolygon(T(ell(s * 12, -1, 6, 4.2, s * -0.25, 16))); h.endFill();
      stroke(h, 2.2 * k, detailOf(c), 0.7); polyline(h, T(qPts(s * 6, -6, s * 18, -14, s * 28, -12, 8))); h.lineStyle(0);
      glint(h, ...T([s * 22, -15]), 4.5 * k, 2.4 * k, 0.75, rot + s * -0.4);
    } });
  }
  shape(g, T(ell(0, 0, 7, 8, 0, 24)), c, { band: 2.5 * k, ol, inner: (h) => glint(h, ...T([-2, -3]), 2 * k, 1.5 * k, 0.8) });
}

// ------------------------------------------------------------------ HATS / HAIR DECOS

/**
 * Rough top surface of the bangs cap at x (figure units), so headbands, tiaras
 * and crowns sit ON the hair. Crown -442 at x 0, ~-342 at x ±97.
 */
function hairTop(x, lift = 0) {
  const u = Math.min(1, Math.abs(x) / 102);
  return HY - 8 - lift - 100 * Math.pow(1 - Math.pow(u, 2.2), 1 / 2.2);
}
/** Front band of a tiara / crown: upper edge = base(x) - sum of peaks; lower edge = base(x) + th. */
function crestPts(x0, x1, base, peaks, th, N = 80) {
  const top = [], bot = [];
  for (let i = 0; i <= N; i++) {
    const x = x0 + ((x1 - x0) * i) / N;
    let h = 0;
    for (const [px, ph, pw] of peaks) h = Math.max(h, ph * Math.exp(-Math.pow((x - px) / pw, 2)));
    top.push(x, base(x) - h);
    bot.push(x, base(x) + th);
  }
  const out = [...top];
  for (let i = bot.length - 2; i >= 0; i -= 2) out.push(bot[i], bot[i + 1]);
  return out;
}

/** Hair decos / hats. hairStyle tunes the fit (bun / pony crowns). Returns a Container. */
export function drawHat(p, hairStyle = '') {
  const c = new PIXI.Container();
  const g = new PIXI.Graphics();
  c.addChild(g);
  const c1 = p.c1, c2 = p.c2;
  const LW = getLW();
  // the bun sits on the crown: crowns / tiaras move forward (lower) in front of it
  const bunDy = hairStyle === 'bun' ? 10 : 0;
  switch (p.style) {
    case 'bow': {
      bowShape(g, 48, -436, c1, 1.3, 0.32);
      break;
    }
    case 'flower': {
      const fx = 56, fy = -424;
      const leaf = leafPts(fx - 4, fy + 6, fx - 30, fy + 18, 7);
      shape(g, leaf, 0x7fd08a, { band: 2, inner: (h) => { stroke(h, 1.8, detailOf(0x7fd08a), 0.8); polyline(h, qPts(fx - 8, fy + 8, fx - 18, fy + 12, fx - 26, fy + 16, 6)); h.lineStyle(0); } });
      const pc = c2 != null ? c2 : 0xffd35c;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 - 0.3;
        const px = fx + Math.cos(a) * 14.5, py = fy + Math.sin(a) * 14.5;
        shape(g, ell(px, py, 11.8, 8.6, a, 26), c1, { band: 2.2, ol: outlineOf(c1), inner: (h) => {
          stroke(h, 1.6, shadeOf(c1), 0.9); polyline(h, [fx + Math.cos(a) * 8, fy + Math.sin(a) * 8, fx + Math.cos(a) * 18, fy + Math.sin(a) * 18]); h.lineStyle(0);
        } });
      }
      shape(g, ell(fx, fy, 9.8, 9.8, 0, 28), pc, { band: 2.5, inner: (h) => {
        h.beginFill(darken(pc, 0.18), 0.8);
        for (const [dx, dy] of [[3, 2], [-1, 4], [4, -2], [0, 0.5]]) h.drawCircle(fx + dx, fy + dy, 1.1);
        h.endFill();
        glint(h, fx - 3, fy - 3.4, 2.6, 2, 0.95);
      } });
      break;
    }
    case 'beret': {
      const ol = outlineOf(c1);
      const body = M(-80, -414).C(-92, -452, -40, -482, 8, -481).C(54, -480, 84, -462, 78, -444)
        .C(74, -432, 40, -430, 0, -428).C(-34, -426, -64, -418, -80, -414).pts;
      shape(g, body, c1, { band: 8, fx: 0.3, fy: 0.1, ol, inner: (h) => {
        // soft pleat + a satin shine on the upper left
        stroke(h, 2.6, detailOf(c1), 0.55); polyline(h, qPts(-30, -470, -10, -452, 8, -440, 8)); h.lineStyle(0);
        stroke(h, 6, hiOf(c1), 0.6); polyline(h, qPts(-66, -446, -52, -470, -20, -475, 10)); h.lineStyle(0);
        glint(h, -6, -474, 3, 2, 0.6);
      } });
      // band hugging the head
      const bandPts = M(-80, -414).C(-60, -420, -30, -428, 0, -429).C(30, -430, 58, -432, 76, -441)
        .L(73, -432).C(56, -423, 30, -421, 0, -420).C(-30, -419, -58, -412, -78, -405).pts;
      shape(g, bandPts, shadeOf(c1), { band: 2, ol, lw: LW * 0.8 });
      // stalk
      shape(g, tube([[4, -480, 4.5], [7, -489, 3.6]], 6), c1, { band: 1.5, ol, lw: LW * 0.8 });
      break;
    }
    case 'bunny': {
      const ic = c2 != null ? c2 : 0xffb3d3;
      const ol = outlineOf(c1);
      // left ear flops over, right ear stands up
      // the pony's swept-back cap sits a little lower than the other styles
      const pd = hairStyle === 'pony' ? 15 : 0;
      const earL = [[-34, -428, 12], [-42, -458, 14], [-56, -478, 12.5], [-76, -474, 9]];
      const inL = [[-36, -440, 5], [-43, -460, 7], [-56, -474, 6], [-70, -471, 3.5]];
      const earR = [[32, -428, 12], [38, -456, 14.5], [44, -478, 11]];
      const inR = [[34, -440, 5], [39, -458, 7.5], [43, -474, 5]];
      for (const [E0, I0] of [[earL, inL], [earR, inR]]) {
        const E = E0.map(([x, y, r]) => [x, y + pd, r]), I = I0.map(([x, y, r]) => [x, y + pd, r]);
        shape(g, tube(E, 8), c1, { band: 5, fx: 0.3, ol, inner: (h) => {
          h.beginFill(ic, 0.95); h.drawPolygon(tube(I, 8)); h.endFill();
          h.beginFill(lighten(ic, 0.35), 0.7); h.drawPolygon(tube(I.map(([x, y, r]) => [x - 1.5, y - 1, r * 0.45]), 8)); h.endFill();
        } });
      }
      // headband following the hair
      const nodes = [];
      for (let i = 0; i <= 12; i++) { const x = -78 + (156 * i) / 12; nodes.push([x, hairTop(x, 2) + pd, 5.2]); }
      shape(g, tube(nodes, 4), c1, { band: 2.5, ol, inner: (h) => { stroke(h, 2.6, 0xffffff, 0.55); polyline(h, nodes.slice(2, 6).flatMap(([x, y]) => [x, y - 1.6])); h.lineStyle(0); } });
      // a tiny bow where the floppy ear meets the band
      bowShape(g, -30, hairTop(-30, 2) + 1 + pd, ic, 0.38, -0.2, false);
      break;
    }
    case 'tiara': {
      const gc = c2 != null ? c2 : 0x8ec9f5;
      const base = (x) => hairTop(x, 0) + 10 + bunDy;
      const pts = crestPts(-48, 48, base, [[0, 30, 7.5], [-25, 18, 6.5], [25, 18, 6.5], [-42, 8, 5], [42, 8, 5]], 7);
      shape(g, pts, c1, { band: 3, fy: 0.2, inner: (h) => {
        stroke(h, 2, lighten(c1, 0.55), 0.85); polyline(h, qPts(-40, base(-40) + 2, 0, base(0) - 2, 40, base(40) + 2, 12)); h.lineStyle(0);
      } });
      for (const [x, h] of [[-25, 18], [25, 18], [-42, 8], [42, 8]]) ball(g, x, base(x) - h - 2, 3.4, 0xfffaf2);
      gem(g, 0, base(0) - 14, 7.5, gc, 'drop');
      gem(g, -25, base(-25) - 6, 3.8, gc, 'round');
      gem(g, 25, base(25) - 6, 3.8, gc, 'round');
      sparkle(g, 0, base(0) - 38, 6.5);
      sparkle(g, 16, base(0) - 24, 3.2, 0xffffff, 0.9);
      break;
    }
    case 'crown': {
      const gc = c2 != null ? c2 : 0xd1274b;
      const base = (x) => -428 + bunDy + (hairStyle === 'pony' ? 9 : 0) + Math.pow(x / 44, 2) * 6;
      const pts = crestPts(-42, 42, base, [[-38, 30, 5.5], [-19, 21, 5.5], [0, 38, 6.5], [19, 21, 5.5], [38, 30, 5.5]], 12);
      shape(g, pts, c1, { band: 4, fy: 0.25, inner: (h) => {
        // jewelled band across the bottom
        h.beginFill(shadeOf(c1), 0.9); h.drawPolygon(crestPts(-42, 42, (x) => base(x) + 3, [], 9)); h.endFill();
        stroke(h, 2.2, lighten(c1, 0.55), 0.9); polyline(h, qPts(-38, base(-38) - 1, 0, base(0) - 2, 38, base(38) - 1, 10)); h.lineStyle(0);
        stroke(h, 3, hiOf(c1), 0.7); polyline(h, [-36, base(-36) - 6, -37, base(-37) - 22]); h.lineStyle(0);
      } });
      for (const [x, hh] of [[-38, 30], [0, 38], [38, 30]]) ball(g, x, base(x) - hh - 1, 5, gc);
      for (const x of [-19, 19]) ball(g, x, base(x) - 22, 3.4, 0xfffaf2);
      gem(g, 0, base(0) + 7, 5.5, gc, 'round');
      for (const x of [-22, 22]) gem(g, x, base(x) + 7, 3.2, lighten(gc, 0.2), 'round', lwS(0.6));
      sparkle(g, 24, base(0) - 40, 5);
      break;
    }
    case 'halo': {
      const [hx, hy] = GEO.halo;
      const ol = outlineOf(c1);
      g.beginFill(lighten(c1, 0.5), 0.22); g.drawPolygon(ell(hx, hy, 64, 22, 0, 48)); g.endFill();
      const ring = ell(hx, hy - 4, 50, 12, 0, 64); ring.push(ring[0], ring[1]);
      stroke(g, 9 + LW * 2, ol); polyline(g, ring);
      stroke(g, 9, c1); polyline(g, ring);
      stroke(g, 3, shadeOf(c1), 0.9); polyline(g, ell(hx, hy - 1.5, 50, 12, 0, 64).slice(4, 60));
      stroke(g, 3, 0xffffff, 0.85); polyline(g, ell(hx, hy - 6, 49, 11.5, 0, 64).slice(76, 112));
      g.lineStyle(0);
      sparkle(g, hx + 46, hy - 16, 6.5);
      sparkle(g, hx - 52, hy + 6, 4, 0xffffff, 0.9);
      break;
    }
    case 'starclips': {
      for (const s of [-1, 1]) {
        const x = s * 55, y = -414;
        shape(g, puffyStar(x, y, 16, 8.5, s * 0.22), c1, { band: 3.5, fx: 0.32, inner: (h) => {
          glint(h, x - 5, y - 6, 3.2, 2.2, 0.9, -0.5);
          h.beginFill(0xffffff, 0.8); h.drawCircle(x + 3, y + 3, 1.3); h.endFill();
        } });
      }
      sparkle(g, 74, -432, 4.5);
      sparkle(g, -36, -428, 3, 0xffffff, 0.9);
      break;
    }
    case 'bfly': {
      const bx = 54, by = -426, rot = 0.38;
      const T = (pts) => rotPts(translate(pts.map((v) => v * 1.25), bx, by), bx, by, rot);
      const ol = outlineOf(c1);
      const up = M(1, -1).C(4, -22, 27, -28, 26, -10).C(25, 2, 12, 6, 1, 3).pts;
      const lo = M(1, 3).C(15, 4, 22, 18, 12, 22).C(5, 23, 1, 14, 1, 3).pts;
      for (const W of [lo, mirror(lo), up, mirror(up)]) {
        shape(g, T(W), c1, { band: 3, ol, inner: (h) => {
          const b = W.reduce((a, v, i) => { if (i % 2) a.y += v; else a.x += v; return a; }, { x: 0, y: 0 });
          const cx = b.x / (W.length / 2), cy = b.y / (W.length / 2);
          h.beginFill(lighten(c1, 0.5), 0.9); h.drawPolygon(T(ell(cx, cy, 5, 4, 0, 18))); h.endFill();
        } });
      }
      for (const s of [-1, 1]) glint(g, ...T([s * 12, -14]), 2.6, 1.8, 0.8);
      shape(g, T(tube([[0, -9, 3.6], [0, 0, 3.4], [0, 11, 2.4]], 6)), PLUM, { band: 1.2, lw: LW * 0.6 });
      stroke(g, 1.8, PLUM); for (const s of [-1, 1]) polyline(g, T(qPts(0, -10, s * 2, -18, s * 7, -20, 6))); g.lineStyle(0);
      for (const s of [-1, 1]) { g.beginFill(PLUM); g.drawPolygon(T(ell(s * 7.5, -20.5, 2, 2, 0, 12))); g.endFill(); }
      break;
    }
    case 'diadem': {
      const c2d = c2 != null ? c2 : 0xff5f9e;
      const base = (x) => hairTop(x, 0) + 12 + bunDy;
      // winged sweeps
      for (const s of [-1, 1]) {
        const wpts = M(s * 40, base(40) + 2).C(s * 58, base(58) - 10, s * 72, base(72) - 30, s * 90, base(90) - 34)
          .C(s * 84, base(84) - 16, s * 70, base(70) + 2, s * 52, base(52) + 8).pts;
        shape(g, wpts, c1, { band: 3, inner: (h) => {
          stroke(h, 2, lighten(c1, 0.5), 0.9); polyline(h, qPts(s * 48, base(48) - 1, s * 66, base(66) - 12, s * 82, base(82) - 26, 8)); h.lineStyle(0);
        } });
      }
      const pts = crestPts(-56, 56, base, [[0, 54, 7], [-14, 28, 6], [14, 28, 6], [-30, 16, 5.5], [30, 16, 5.5], [-46, 20, 5], [46, 20, 5]], 8);
      shape(g, pts, c1, { band: 3, fy: 0.2, inner: (h) => {
        stroke(h, 2.2, lighten(c1, 0.55), 0.9); polyline(h, qPts(-50, base(-50) + 3, 0, base(0) - 3, 50, base(50) + 3, 14)); h.lineStyle(0);
      } });
      // drop pearl under the band
      shape(g, tube([[0, base(0) + 6, 2], [0, base(0) + 12, 2]], 4), c1, { band: 1, lw: LW * 0.6 });
      ball(g, 0, base(0) + 18, 5.5, 0xfdf6ee);
      for (const x of [-30, 30]) ball(g, x, base(x) - 18, 3, 0xfdf6ee);
      for (const x of [-46, 46]) gem(g, x, base(x) - 12, 3.6, c2d, 'round', lwS(0.6));
      g.beginFill(c2d, 0.28); g.drawPolygon(ell(0, base(0) - 20, 19, 19, 0, 32)); g.endFill();
      shape(g, heartPts(0, base(0) - 20, 12.5), c2d, { band: 3, lw: LW * 0.8, inner: (h) => {
        h.beginFill(lighten(c2d, 0.4), 0.8); h.drawPolygon(ell(-4, base(0) - 24, 3.6, 5, 0.5, 16)); h.endFill();
        glint(h, -5, base(0) - 26, 2.4, 2, 1);
      } });
      for (const [x, y, r] of [[0, base(0) - 60, 7], [-46, base(-46) - 26, 4], [46, base(46) - 26, 4]]) sparkle(g, x, y, r);
      break;
    }
    default: {
      // unknown style: a simple bow so nothing ever renders empty
      bowShape(g, 46, -436, c1 != null ? c1 : 0xff5f9e, 1, 0.3);
    }
  }
  // the pony's tie + scrunchie sits on the right of the crown: move side clips to the left
  if (hairStyle === 'pony' && ['bow', 'flower', 'bfly'].includes(p.style)) g.scale.x = -1;
  return c;
}

// ------------------------------------------------------------------ NECKLACES

/** Chain from the collar (±hw, y0) dipping to y0 + dip; sits on the bodice just under the chin. */
function chainPts(hw = 25, dip = 14, y0 = -245) { return qPts(-hw, y0, 0, y0 + dip * 2, hw, y0, 16); }
function metalOf(c) { const r = (c >> 16) & 255, b = c & 255, gg = (c >> 8) & 255; return r > b + 40 && gg > 120 ? GOLD : SILVER; }

/**
 * Necklaces, drawn on the bodice (inside the upper-body container). The neck
 * is almost hidden by the chin in this style, so chains hang from the collar
 * (±25, -245) and dip onto the chest; pendants sit around -216.
 */
export function drawNecklace(p) {
  const g = new PIXI.Graphics();
  const c1 = p.c1;
  const LW = getLW();
  switch (p.style) {
    case 'ribbon': {
      // silk ribbon collar: a velvet band peeking under the chin, a big bow and a dangling heart
      const ol = outlineOf(c1);
      // (the neck patch of the head container covers y > ~-236, so the knot sits just below it)
      shape(g, tube([[-27, -248, 3.8], [-14, -238, 4], [0, -233, 4], [14, -238, 4], [27, -248, 3.8]], 6), c1, { band: 1.5, ol, lw: LW * 0.8,
        inner: (h) => { stroke(h, 1.6, 0xffffff, 0.55); polyline(h, [-22, -244.5, -11, -237]); h.lineStyle(0); } });
      shape(g, tube([[0, -226, 1.5], [0, -214, 1.5]], 3), lighten(c1, 0.25), { band: 0.5, ol, lw: LW * 0.55 });
      shape(g, heartPts(0, -207, 8), lighten(c1, 0.2), { band: 2, ol, lw: LW * 0.75, inner: (h) => glint(h, -3, -210, 2, 1.5, 0.9) });
      bowShape(g, 0, -230, c1, 0.5, 0, true);
      break;
    }
    case 'heart': {
      const ch = c1 != null ? c1 : GOLD;
      const hc = p.c2 != null ? p.c2 : 0xf76d8e;
      rope(g, chainPts(25, 13), 2.6, ch);
      ball(g, 0, -229, 3, ch, { lw: LW * 0.55 });
      shape(g, heartPts(0, -216, 13), hc, { band: 3, lw: LW * 0.85, inner: (h) => {
        h.beginFill(lighten(hc, 0.4), 0.8); h.drawPolygon(ell(-5, -221, 3.6, 5, 0.6, 14)); h.endFill();
        glint(h, -5.5, -222, 2.4, 1.9, 1);
        h.beginFill(0xffffff, 0.8); h.drawCircle(5, -210, 1.3); h.endFill();
      } });
      sparkle(g, 15, -226, 4.2);
      break;
    }
    case 'pearls': {
      const ol = mix(outlineOf(c1), 0x9a6fb8, 0.2);
      rope(g, chainPts(27, 11, -246), 1.2, outlineOf(c1));
      for (let i = -5; i <= 5; i++) {
        const t = i / 5;
        ball(g, t * 27, -246 + (1 - t * t) * 19, 5 - Math.abs(t) * 0.8, c1, { ol, lw: LW * 0.55 });
      }
      break;
    }
    case 'gem': {
      const metal = metalOf(c1) === GOLD && lum(c1) > 0.6 ? GOLD : SILVER;
      rope(g, chainPts(25, 12), 2.4, metal);
      if (p.sparkle) for (const s of [-1, 1]) gem(g, s * 14, -236, 3.4, c1, 'round', LW * 0.55);
      ball(g, 0, -230, 2.8, metal, { lw: LW * 0.55 });
      gem(g, 0, -214, 12.5, c1, p.sparkle ? 'diamond' : 'drop');
      if (p.sparkle) { sparkle(g, 15, -226, 5.5); sparkle(g, -15, -206, 4.4); }
      else sparkle(g, 13, -224, 4, 0xffffff, 0.95);
      break;
    }
    case 'royalgem': {
      const gold = p.c2 != null ? p.c2 : 0xffd35c;
      rope(g, chainPts(27, 11, -247), 3.2, gold);
      for (let i = -3; i <= 3; i++) {
        const t = i / 3, x = t * 25, y = -247 + (1 - t * t) * 20;
        ball(g, x, y, 4.6, gold, { lw: LW * 0.6 });
        g.beginFill(c1, 0.95); g.drawCircle(x, y + 0.5, 2); g.endFill();
      }
      shape(g, [-8, -226, 8, -226, 11, -218, -11, -218], gold, { band: 1.5, lw: LW * 0.7 });
      g.beginFill(c1, 0.25); g.drawPolygon(ell(0, -203, 22, 22, 0, 36)); g.endFill();
      gem(g, 0, -204, 14, c1, 'drop', LW * 0.85);
      sparkle(g, 15, -218, 5.5);
      sparkle(g, -15, -196, 4.2);
      break;
    }
    default:
      rope(g, chainPts(25, 12), 2.4, GOLD);
      ball(g, 0, -218, 6, c1 != null ? c1 : 0xff8fc7);
  }
  return g;
}

// ------------------------------------------------------------------ BAGS

/** Bags hang from the right hand (52, -156). character.js redraws the mitten over the strap. */
export function drawBag(p) {
  const g = new PIXI.Graphics();
  const c1 = p.c1, c2 = p.c2;
  const ol = outlineOf(c1);
  const LW = getLW();
  const [hx, hy] = GEO.handDown;
  switch (p.style) {
    case 'tote': {
      const x = 62, y0 = -138, y1 = -100;
      rope(g, M(x - 11, y0 + 2).C(x - 13, y0 - 22, hx - 6, hy - 14, hx + 1, hy - 8).pts, 4, darken(c1, 0.12), ol);
      rope(g, M(x + 11, y0 + 2).C(x + 13, y0 - 22, hx + 8, hy - 14, hx + 1, hy - 8).pts, 4, darken(c1, 0.12), ol);
      const body = M(x - 20, y0).L(x + 20, y0).C(x + 22, y0 + 12, x + 24, y1 - 10, x + 23, y1 - 4)
        .Q(x + 23, y1, x + 18, y1).L(x - 18, y1).Q(x - 23, y1, x - 23, y1 - 4).C(x - 24, y1 - 10, x - 22, y0 + 12, x - 20, y0).pts;
      shape(g, body, c1, { band: 5, ol, inner: (h) => {
        h.beginFill(shadeOf(c1), 0.9); h.drawPolygon([x - 20, y0, x + 20, y0, x + 20.6, y0 + 7, x - 20.6, y0 + 7]); h.endFill();
        stroke(h, 1.8, detailOf(c1), 0.6);
        for (let i = 0; i < 7; i++) polyline(h, [x - 17 + i * 5.6, y0 + 10, x - 15 + i * 5.6, y0 + 10]);
        h.lineStyle(0);
        stroke(h, 4, hiOf(c1), 0.6); polyline(h, [x - 17, y0 + 13, x - 18, y1 - 10]); h.lineStyle(0);
      } });
      shape(g, heartPts(x + 1, y0 + 22, 8), lum(c1) > 0.75 ? 0xff8fb8 : 0xffffff, { band: 2, lw: LW * 0.6, inner: (h) => glint(h, x - 2, y0 + 19, 1.6, 1.3, 0.9) });
      break;
    }
    case 'purse': {
      const cc = c2 != null ? c2 : 0xffd35c;
      const x = 60, y0 = -134;
      rope(g, M(x - 14, y0 + 1).Q(x - 14, hy - 4, hx - 2, hy - 6).pts, 2.6, cc);
      rope(g, M(x + 14, y0 + 1).Q(x + 14, hy - 4, hx + 4, hy - 6).pts, 2.6, cc);
      if (p.horn) {
        // unicorn purse: little ears behind the body
        for (const s of [-1, 1]) shape(g, rotPts(ell(x + s * 15, y0 - 2, 5, 7.5, 0, 20), x + s * 15, y0 - 2, s * 0.5), c1, { band: 1.5, ol, lw: LW * 0.7, inner: (h) => { h.beginFill(lighten(cc, 0.3)); h.drawPolygon(rotPts(ell(x + s * 15, y0 - 1, 2.4, 4, 0, 14), x + s * 15, y0 - 1, s * 0.5)); h.endFill(); } });
      }
      const body = M(x - 22, y0 + 4).Q(x, y0 - 6, x + 22, y0 + 4).C(x + 26, y0 + 22, x + 18, y0 + 34, x, y0 + 35)
        .C(x - 18, y0 + 34, x - 26, y0 + 22, x - 22, y0 + 4).pts;
      shape(g, body, c1, { band: 5, ol, inner: (h) => {
        stroke(h, 4, hiOf(c1), 0.65); polyline(h, qPts(x - 18, y0 + 10, x - 20, y0 + 20, x - 13, y0 + 28, 8)); h.lineStyle(0);
        if (p.horn) {
          // sleepy unicorn face
          stroke(h, 2, PLUM); for (const s of [-1, 1]) polyline(h, qPts(x + s * 9 - 4, y0 + 17, x + s * 9, y0 + 21, x + s * 9 + 4, y0 + 17, 6)); h.lineStyle(0);
          h.beginFill(0xff8fae, 0.55); for (const s of [-1, 1]) h.drawPolygon(ell(x + s * 13, y0 + 24, 4, 2.6, 0, 14)); h.endFill();
        }
      } });
      // kiss-lock frame
      rope(g, qPts(x - 20, y0 + 4, x, y0 - 5, x + 20, y0 + 4, 10), 3, cc);
      for (const s of [-1, 1]) ball(g, x + s * 3.2, y0 - 2.5, 3, cc, { lw: LW * 0.55 });
      if (p.horn) {
        const horn = [x - 4.5, y0 - 2, x + 4.5, y0 - 2, x + 1, y0 - 22, x - 0.6, y0 - 22];
        shape(g, horn, 0xffd35c, { band: 1.5, lw: LW * 0.7, inner: (h) => {
          stroke(h, 1.4, darken(0xffd35c, 0.25), 0.8); for (let i = 1; i <= 3; i++) polyline(h, [x - 4 + i * 0.9, y0 - 2 - i * 5, x + 3.6 - i * 0.9, y0 - 5 - i * 5]); h.lineStyle(0);
        } });
        sparkle(g, x + 18, y0 - 12, 4.5);
      }
      break;
    }
    case 'heartbag': {
      const x = 62, y = -118;
      rope(g, M(x - 8, y - 12).Q(x - 12, hy - 2, hx - 1, hy - 6).pts, 3, darken(c1, 0.15), ol);
      rope(g, M(x + 8, y - 12).Q(x + 10, hy - 2, hx + 4, hy - 6).pts, 3, darken(c1, 0.15), ol);
      shape(g, heartPts(x, y, 21), c1, { band: 6, ol, inner: (h) => {
        stroke(h, 1.7, lum(c1) < 0.35 ? lighten(c1, 0.35) : 0xffffff, 0.7);
        const inner = heartPts(x, y + 0.5, 15.5, 0, 40);
        for (let i = 0; i < inner.length - 2; i += 4) { h.moveTo(inner[i], inner[i + 1]); h.lineTo(inner[i + 2], inner[i + 3]); }
        h.lineStyle(0);
        glint(h, x - 10, y - 9, 4.6, 3, 0.75, -0.6);
        glint(h, x - 3.5, y - 12, 1.5, 1.5, 0.8);
      } });
      break;
    }
    case 'clutch': {
      const x = 62, y = -146; // tucked up so the mitten (redrawn on top) grips its top edge
      const body = M(x - 24, y - 10).L(x + 24, y - 10).Q(x + 28, y - 10, x + 28, y - 5).L(x + 28, y + 11).Q(x + 28, y + 16, x + 23, y + 16)
        .L(x - 23, y + 16).Q(x - 28, y + 16, x - 28, y + 11).L(x - 28, y - 5).Q(x - 28, y - 10, x - 24, y - 10).pts;
      shape(g, body, c1, { band: 4, ol });
      const flap = M(x - 27, y - 8).Q(x - 27, y - 10, x - 23, y - 10).L(x + 23, y - 10).Q(x + 27, y - 10, x + 27, y - 8).L(x + 3, y + 6).Q(x, y + 8, x - 3, y + 6).L(x - 27, y - 8).pts;
      shape(g, flap, lighten(c1, 0.18), { band: 2.5, ol, lw: LW * 0.8, inner: (h) => { stroke(h, 3, hiOf(c1), 0.7); polyline(h, [x - 20, y - 6, x - 6, y + 1]); h.lineStyle(0); } });
      gem(g, x, y + 5, 4.6, lum(c1) < 0.35 ? 0xffe08a : 0xffffff, 'diamond', LW * 0.6);
      sparkle(g, x + 20, y - 15, 5);
      break;
    }
    case 'comet': {
      const tail = c2 != null ? c2 : 0xffe08a;
      const x = 66, y = -138;
      for (let i = 2; i >= 0; i--) {
        g.beginFill(i ? lighten(tail, 0.3) : tail, 0.28 + (2 - i) * 0.17);
        g.drawPolygon(M(x + 6, y - 6).Q(x + 36 + i * 10, y - 22 - i * 6, x + 58 + i * 12, y - 52 - i * 10)
          .Q(x + 40 + i * 6, y - 10 - i * 3, x + 10, y + 8).pts);
        g.endFill();
      }
      rope(g, M(x - 8, y - 14).Q(x - 6, hy - 6, hx + 2, hy - 6).pts, 2.6, mix(c1, 0xffffff, 0.4));
      shape(g, puffyStar(x, y, 26, 13.5, 0.15), c1, { band: 5, inner: (h) => {
        h.beginFill(tail, 0.95); h.drawPolygon(puffyStar(x, y + 1, 13, 7, 0.15)); h.endFill();
        glint(h, x - 4, y - 3, 3.4, 2.6, 1, -0.5);
      } });
      sparkle(g, x + 24, y - 30, 5.5);
      sparkle(g, x - 18, y + 18, 4);
      sparkle(g, x + 44, y - 50, 3.5, 0xffffff, 0.9);
      break;
    }
    default: {
      const x = 62, y = -120;
      rope(g, M(x - 8, y - 14).Q(x - 8, hy - 4, hx, hy - 6).pts, 3, darken(c1 || 0xff8fc7, 0.15));
      shape(g, ell(x, y, 18, 15, 0, 32), c1 || 0xff8fc7, { band: 4 });
    }
  }
  return g;
}

// ------------------------------------------------------------------ WAND

/** Star wand held in the left hand; container pivots at the grip. */
export function drawWand(p) {
  const c = new PIXI.Container();
  const g = new PIXI.Graphics();
  const [gx0, gy0] = GEO.handDown; const gx = -gx0, gy = gy0;
  const a = -Math.PI / 2 - 0.4;   // up and outward (left), star clear of the face
  const along = (d) => [gx + Math.cos(a) * d, gy + Math.sin(a) * d];
  const c1 = p.c1;
  const stick = 0xfff3fa;
  const [sx0, sy0] = along(-14), [sx1, sy1] = along(88);
  shape(g, tube([[sx0, sy0, 3.4], [sx1, sy1, 3.4]], 4), stick, { band: 1.2, ol: outlineOf(0xffb3d3), lw: getLW() * 0.8, inner: (h) => {
    // candy stripes
    stroke(h, 2.2, 0xff8fc7, 0.9);
    for (let d = 2; d < 84; d += 11) { const [x0, y0] = along(d); const [x1, y1] = along(d + 5); polyline(h, [x0 - 3, y0 + 1.5, x1 + 3, y1 - 1.5]); }
    h.lineStyle(0);
  } });
  const [bx, by] = along(76);
  bowShape(g, bx, by, 0xff8fc7, 0.42, a + Math.PI / 2, true);
  const [cx, cy] = along(106);
  const k = 1.2; // star scale
  g.beginFill(lighten(c1, 0.5), 0.3); g.drawPolygon(ell(cx, cy, 34, 34, 0, 36)); g.endFill();
  shape(g, puffyStar(cx, cy, 22 * k, 11.5 * k, -0.2), c1, { band: 5, inner: (h) => {
    // a tiny happy face on the star
    stroke(h, 2.2, PLUM);
    for (const s of [-1, 1]) polyline(h, qPts(cx + s * 6 - 2.8, cy + 1, cx + s * 6, cy - 2.4, cx + s * 6 + 2.8, cy + 1, 5));
    polyline(h, qPts(cx - 3, cy + 5.4, cx, cy + 8.4, cx + 3, cy + 5.4, 5));
    h.lineStyle(0);
    h.beginFill(0xff8fae, 0.6); for (const s of [-1, 1]) h.drawPolygon(ell(cx + s * 10.5, cy + 5.4, 3.2, 2.1, 0, 12)); h.endFill();
    glint(h, cx - 8.5, cy - 11, 3.6, 2.4, 0.95, -0.6);
  } });
  sparkle(g, cx + 30, cy - 16, 6.5);
  sparkle(g, cx - 28, cy - 24, 4.5);
  sparkle(g, cx + 8, cy + 34, 3.6, 0xffffff, 0.9);
  c.addChild(g);
  c.pivot.set(gx, gy);
  c.position.set(gx, gy);
  return c;
}

// ------------------------------------------------------------------ WINGS

/**
 * Wings drawn around (0,0) = the attach point between the shoulder blades
 * (GEO.wingsAt). Span ~±150 so they peek out beside long hair.
 * p.phoenix -> fire feathers, p.gold -> feathered angel wings, else fairy wings.
 */
export function drawWings(p) {
  const c = new PIXI.Container();
  const g = new PIXI.Graphics();
  const LW = getLW();
  if (p.phoenix || p.gold) {
    const fire = !!p.phoenix;
    const c1 = p.c1;
    const rows = fire
      ? [[0xc42a1e, 1, false], [0xff7a1a, 0.8, false], [p.c2 != null ? p.c2 : 0xffe08a, 0.58, false]]
      : [[shadeOf(c1), 1, true], [c1, 0.8, true]];
    const ol = fire ? 0x9a2414 : mix(outlineOf(c1), 0xd89a2a, 0.55);
    for (const s of [-1, 1]) {
      // feathers fan out from the wing's "arm" (root -> wrist at the top)
      const tips = [[150, -108], [160, -70], [156, -32], [142, 4], [118, 32], [88, 50]];
      rows.forEach(([col, k, round], ri) => {
        tips.forEach(([tx, ty], i) => {
          const ax = 18 + i * 12, ay = -48 + i * 8;
          const ex = ax + (tx - ax) * k, ey = ay + (ty - ay) * k;
          shape(g, leafPts(s * ax, ay, s * ex, ey, (fire ? 12 : 14) - i * 0.6 - ri, round), col, {
            band: 3, fx: s > 0 ? 0.3 : 0.7, ol, lw: LW * (ri ? 0.8 : 1),
            inner: ri === 0 && !fire ? (h) => { stroke(h, 1.6, detailOf(c1), 0.55); polyline(h, [s * (ax + (ex - ax) * 0.35), ay + (ey - ay) * 0.35, s * (ax + (ex - ax) * 0.85), ay + (ey - ay) * 0.85]); h.lineStyle(0); } : null,
          });
        });
      });
      // the arm of the wing (coverts) with a scalloped lower edge
      const armCol = fire ? 0xff7a1a : c1;
      const arm = M(s * 6, -8).C(s * 30, -60, s * 90, -100, s * 146, -112).C(s * 152, -110, s * 152, -100, s * 144, -94)
        .Q(s * 130, -78, s * 118, -80).Q(s * 108, -64, s * 94, -68).Q(s * 82, -50, s * 68, -54).Q(s * 56, -36, s * 42, -40)
        .Q(s * 30, -22, s * 20, -24).Q(s * 10, -10, s * 6, -8).pts;
      shape(g, arm, armCol, { band: 5, fx: s > 0 ? 0.3 : 0.7, ol, inner: (h) => {
        stroke(h, 4, fire ? 0xffd35c : 0xffffff, fire ? 0.9 : 0.75); polyline(h, qPts(s * 30, -52, s * 80, -94, s * 136, -106, 10)); h.lineStyle(0);
      } });
      if (fire) {
        g.beginFill(0xffd35c, 0.9);
        for (const [ex, ey, r] of [[168, -118, 4.5], [176, -60, 3.5], [150, 22, 3], [124, 60, 3.5]]) g.drawCircle(s * ex, ey, r);
        g.endFill();
      }
    }
    if (fire) { for (const [x, y, r] of [[-150, -132, 7], [152, -124, 6], [-120, 44, 5], [126, 40, 5]]) sparkle(g, x, y, r, 0xfff3b0); }
    else { for (const [x, y, r] of [[-142, -126, 6], [150, -118, 5], [-100, 52, 4]]) sparkle(g, x, y, r); }
  } else {
    // fairy wings: two rounded panes per side, translucent-bright with veins and dots
    const c1 = p.c1;
    const ol = mix(outlineOf(c1), 0x8a5fc0, 0.25);
    const panes = (s) => [
      { pts: M(s * 4, -6).C(s * 24, -70, s * 92, -128, s * 132, -120).C(s * 160, -114, s * 156, -64, s * 128, -40).C(s * 96, -12, s * 42, -4, s * 4, -6).pts, col: c1 },
      { pts: M(s * 4, 0).C(s * 48, 2, s * 108, 20, s * 112, 56).C(s * 114, 88, s * 82, 98, s * 60, 82).C(s * 36, 64, s * 14, 30, s * 4, 0).pts, col: lighten(c1, 0.15) },
    ];
    for (const s of [-1, 1]) {
      for (const [pi, P] of panes(s).entries()) {
        shape(g, P.pts, P.col, { band: 9, fx: s > 0 ? 0.25 : 0.75, fy: 0.2, ol, inner: (h) => {
          // pale inner window + veins
          const inner = P.pts.map((v, i) => (i % 2 ? (v - (pi ? 30 : -60)) * 0.62 + (pi ? 30 : -60) : (v - s * (pi ? 50 : 70)) * 0.62 + s * (pi ? 50 : 70)));
          h.beginFill(0xffffff, 0.38); h.drawPolygon(inner); h.endFill();
          stroke(h, 2, ol, 0.45);
          if (!pi) { polyline(h, qPts(s * 10, -10, s * 60, -60, s * 126, -104, 10)); polyline(h, qPts(s * 12, -8, s * 70, -36, s * 134, -62, 10)); }
          else { polyline(h, qPts(s * 10, 4, s * 60, 20, s * 98, 66, 10)); }
          h.lineStyle(0);
          h.beginFill(0xffffff, 0.85);
          if (!pi) { h.drawCircle(s * 118, -100, 5); h.drawCircle(s * 134, -84, 3); h.drawCircle(s * 104, -90, 2.4); }
          else { h.drawCircle(s * 92, 70, 4); h.drawCircle(s * 102, 56, 2.5); }
          h.endFill();
        } });
      }
    }
    for (const [x, y, r] of [[-150, -122, 6], [148, -110, 5], [-112, 76, 4], [118, 70, 4.5]]) sparkle(g, x, y, r);
  }
  c.addChild(g);
  return c;
}

// ------------------------------------------------------------------ COSMIC ORBIT (planet)

/**
 * Cosmic Orbit: a chubby ringed planet floating beside her head with three star
 * moons on small tilted orbits. Returns { c, moons }; character.js positions c
 * and updateOrbit() moves the moons.
 */
export function drawOrbit(p) {
  const c = new PIXI.Container();
  const back = new PIXI.Graphics();
  const behind = new PIXI.Container();
  const front = new PIXI.Container();
  const LW = getLW();
  const ca = p.c1 != null ? p.c1 : 0x9bd7f5, cb = p.c2 != null ? p.c2 : 0xff8fc7;
  const paths = [
    { rx: 56, ry: 17, rot: -0.3 },
    { rx: 44, ry: 26, rot: 0.6 },
    { rx: 64, ry: 13, rot: 0.12 },
  ];
  paths.forEach((o, i) => {
    const pts = rotPts(ell(0, 0, o.rx, o.ry, 0, 64), 0, 0, o.rot);
    pts.push(pts[0], pts[1]);
    stroke(back, 2.2, i % 2 ? cb : ca, 0.55);
    for (let k = 0; k < pts.length - 2; k += 4) { back.moveTo(pts[k], pts[k + 1]); back.lineTo(pts[k + 2], pts[k + 3]); }
    back.lineStyle(0);
  });
  const planet = new PIXI.Graphics();
  const pc = 0x9a6fe0, ring = 0xffd35c;
  const R = 21;
  const ringPts = () => ell(0, 2, R * 1.75, R * 0.52, -0.2, 64);
  const rp = ringPts();
  const rb = rp.slice(64, 128); // far half (upper)
  stroke(planet, 6 + LW * 1.4, outlineOf(ring)); polyline(planet, rb);
  stroke(planet, 6, ring); polyline(planet, rb); planet.lineStyle(0);
  planet.beginFill(lighten(pc, 0.45), 0.3); planet.drawPolygon(ell(0, 0, R + 10, R + 10, 0, 40)); planet.endFill();
  shape(planet, ell(0, 0, R, R, 0, 44), pc, { band: 6, lw: LW * 0.85, inner: (h) => {
    h.beginFill(lighten(pc, 0.28), 0.9); h.drawPolygon(ell(-2, -8, R * 0.8, 3.8, -0.2, 22)); h.endFill();
    h.beginFill(cb, 0.6); h.drawPolygon(ell(3, 8, R * 0.72, 3, -0.2, 22)); h.endFill();
    h.beginFill(darken(pc, 0.12), 0.5); h.drawPolygon(ell(8, -1, 3.2, 2.4, 0, 14)); h.endFill();
    glint(h, -9, -10, 4, 2.6, 0.95, -0.6);
    h.beginFill(0xffffff, 0.9); h.drawCircle(-13, -3, 1.4); h.endFill();
  } });
  const rf = rp.slice(0, 66); // near half (lower)
  stroke(planet, 6 + LW * 1.4, outlineOf(ring)); polyline(planet, rf);
  stroke(planet, 6, ring); polyline(planet, rf);
  stroke(planet, 1.8, 0xffffff, 0.85); polyline(planet, ringPts().slice(8, 36).map((v, i) => (i % 2 ? v + 1 : v)));
  planet.lineStyle(0);
  sparkle(planet, R + 12, -R - 6, 5.5);
  sparkle(planet, -R - 10, R + 2, 3.6, 0xffffff, 0.9);
  const moons = paths.map((o, i) => {
    const m = new PIXI.Graphics();
    const col = [ca, cb, 0xfff3b0][i % 3];
    m.beginFill(col, 0.3); m.drawCircle(0, 0, 12); m.endFill();
    shape(m, puffyStar(0, 0, 9.5, 5, 0), col, { band: 2, lw: LW * 0.6, inner: (h) => glint(h, -2.4, -2.6, 2, 1.5, 0.95) });
    m.meta = o;
    front.addChild(m);
    return m;
  });
  c.addChild(back, behind, planet, front);
  c.moonLayers = { behind, front };
  return { c, moons };
}

/** Moves the Cosmic Orbit moons (behind the planet on the far half of each orbit). */
export function updateOrbit(moons, t) {
  moons.forEach((m, i) => {
    const o = m.meta;
    const a = (t / 1000) * (0.9 + i * 0.25) + i * 2.1;
    const lx = Math.cos(a) * o.rx, ly = Math.sin(a) * o.ry;
    m.x = lx * Math.cos(o.rot) - ly * Math.sin(o.rot);
    m.y = lx * Math.sin(o.rot) + ly * Math.cos(o.rot);
    m.rotation = a * 0.5;
    const k = (Math.sin(a) + 1) / 2;
    m.scale.set(0.8 + k * 0.3);
    const L = m.parent && m.parent.parent && m.parent.parent.moonLayers;
    if (L) { const want = Math.sin(a) < 0 ? L.behind : L.front; if (m.parent !== want) want.addChild(m); }
  });
}

// ------------------------------------------------------------------ BUTTERFLIES / ORBIT STARS

/** A small fluttering butterfly (Butterfly Swarm). */
export function drawButterfly(color) {
  const g = new PIXI.Graphics();
  const ol = outlineOf(color), lw = getLW() * 0.55;
  const up = M(0, -1).C(2, -14, 16, -16, 15, -5).C(14, 1, 7, 3, 0, 1).pts;
  const lo = M(0, 1).C(9, 2, 13, 11, 7, 13).C(3, 14, 0, 8, 0, 1).pts;
  for (const W of [lo, mirror(lo), up, mirror(up)]) shape(g, W, color, { band: 2, ol, lw });
  g.beginFill(lighten(color, 0.55), 0.95);
  for (const s of [-1, 1]) { g.drawPolygon(ell(s * 8, -7, 3, 2.6, 0, 14)); g.drawPolygon(ell(s * 5, 7, 2, 2, 0, 12)); }
  g.endFill();
  shape(g, tube([[0, -7, 2.2], [0, 8, 1.6]], 4), PLUM, { band: 0.8, lw: lw * 0.8 });
  stroke(g, 1.2, PLUM); for (const s of [-1, 1]) polyline(g, qPts(0, -8, s * 1.5, -13, s * 4.5, -14, 5)); g.lineStyle(0);
  return g;
}

/** One star of the Ring of Stars special. */
export function drawOrbitStar(col) {
  const g = new PIXI.Graphics();
  const R = rand(11, 15);
  g.beginFill(lighten(col, 0.5), 0.25); g.drawCircle(0, 0, R * 1.35); g.endFill();
  shape(g, puffyStar(0, 0, R, R * 0.52, rand(-0.3, 0.3)), col, { band: 2.2, lw: getLW() * 0.6, inner: (h) => glint(h, -R * 0.25, -R * 0.3, R * 0.22, R * 0.16, 0.95, -0.5) });
  return g;
}

/**
 * Butterfly Swarm / Ring of Stars. Butterflies flutter in figure-8 loops at
 * her sides (never across the face); the ring of stars circles her at chest
 * height, passing BEHIND her on the far half (back layer) and in front on the
 * near half. Returns a state object for updateFlyers().
 */
export function buildFlyers(front, back, p, kind) {
  const list = [];
  if (kind === 'orbit') {
    // faint dashed track: far half in the back layer, near half in front
    const [cx, cy] = GEO.specialsAt;
    for (const [lay, a0] of [[back, Math.PI], [front, 0]]) {
      if (!lay) continue;
      const tr = new PIXI.Graphics();
      stroke(tr, 2.4, lighten(p.c1, 0.35), a0 ? 0.45 : 0.6);
      for (let k = 0; k < 18; k++) {
        const u0 = a0 + (k / 18) * Math.PI, u1 = u0 + (0.55 / 18) * Math.PI;
        const P = (u) => [cx + Math.cos(u) * 122, cy + Math.sin(u) * 24 - Math.cos(u) * 14];
        polyline(tr, [...P(u0), ...P((u0 + u1) / 2), ...P(u1)]);
      }
      tr.lineStyle(0);
      lay.addChild(tr);
    }
    for (let i = 0; i < 7; i++) {
      const g = drawOrbitStar(p.c1);
      g.meta = { ph: (i / 7) * Math.PI * 2, spin: rand(0.6, 1.2) * (i % 2 ? 1 : -1) };
      front.addChild(g); list.push(g);
    }
  } else {
    const H = [-392, -300, -214, -150, -345];
    for (let i = 0; i < 5; i++) {
      const g = drawButterfly(i === 4 ? lighten(p.c1, 0.35) : p.c1);
      const h = H[i];
      g.meta = { side: i % 2 ? 1 : -1, ph: rand(0, Math.PI * 2), speed: rand(0.55, 0.8), h,
        base: h < -280 ? 124 : 96, rx: rand(18, 26), ry: rand(14, 22), k: rand(1.25, 1.55) };
      front.addChild(g); list.push(g);
    }
  }
  return { list, front, back, kind };
}

export function updateFlyers(st, t) {
  for (const g of st.list) {
    const m = g.meta;
    if (st.kind === 'orbit') {
      const a = (t / 1000) * 0.6 + m.ph;
      const [cx, cy] = GEO.specialsAt;
      g.x = cx + Math.cos(a) * 122;
      g.y = cy + Math.sin(a) * 24 - Math.cos(a) * 14;
      const k = (Math.sin(a) + 1) / 2;
      g.scale.set(0.72 + 0.4 * k);
      g.alpha = 0.75 + 0.25 * k;
      g.rotation = (t / 1400) * m.spin;
      const want = Math.sin(a) > 0 || !st.back ? st.front : st.back;
      if (g.parent !== want) want.addChild(g);
    } else {
      const a = (t / 1000) * m.speed * 1.6 + m.ph;
      g.x = m.side * (m.base + Math.cos(a) * m.rx);
      g.y = m.h + Math.sin(2 * a) * m.ry;
      const flap = 0.35 + 0.65 * Math.abs(Math.sin(t / 95 + m.ph));
      g.scale.set(flap * m.k, m.k);
      g.rotation = Math.cos(2 * a) * 0.22 * m.side;
    }
  }
}

// ------------------------------------------------------------------ AURAS

function flakeG(g, r, col, w) {
  stroke(g, w, col);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI + Math.PI / 6;
    const cx = Math.cos(a) * r, cy = Math.sin(a) * r;
    g.moveTo(cx, cy); g.lineTo(-cx, -cy);
    for (const s of [-1, 1]) {
      const bx = cx * s * 0.62, by = cy * s * 0.62;
      for (const t of [0.5, -0.5]) {
        const b = a + t * 1.1 + (s < 0 ? Math.PI : 0);
        g.moveTo(bx, by); g.lineTo(bx + Math.cos(b) * r * 0.32, by + Math.sin(b) * r * 0.32);
      }
    }
  }
  g.lineStyle(0);
}

/** Glitter Aura (sparkles), Heart Halo (hearts) and Snow Shimmer (flakes); drawn in front. */
export function buildAura(root, p) {
  const layer = new PIXI.Container();
  root.addChild(layer);
  const parts = [];
  const kind = p.shape || 'sparkle';
  const lw = getLW() * 0.6;
  const add = (g, meta) => { g.meta = meta; layer.addChild(g); parts.push(g); };
  if (kind === 'heart') {
    const ol = outlineOf(p.c1);
    for (let i = 0; i < 9; i++) {
      const g = new PIXI.Graphics();
      shape(g, heartPts(0, 0, 12.5), 0xffffff, { shade: false, ol, lw });
      shape(g, heartPts(0, 0.4, 9.4), p.c1, { band: 2.2, lw: 0, inner: (h) => glint(h, -3.4, -3.2, 2.2, 1.6, 0.85, -0.5) });
      add(g, { kind: 'ring', ph: (i / 9) * Math.PI * 2 });
    }
    for (let i = 0; i < 8; i++) {
      const g = new PIXI.Graphics();
      const r = rand(7, 12), col = i % 2 ? lighten(p.c1, 0.35) : p.c1;
      shape(g, heartPts(0, 0, r + 2.4), 0xffffff, { shade: false, ol, lw, alpha: 0.95 });
      shape(g, heartPts(0, 0.3, r), col, { band: 1.6, lw: 0 });
      add(g, { kind: 'rise', x: (i % 2 ? 1 : -1) * rand(104, 142), ph: i / 8, speed: rand(0.8, 1.2), sway: rand(0, 6) });
    }
  } else if (kind === 'flake') {
    for (let i = 0; i < 18; i++) {
      const g = new PIXI.Graphics();
      const r = rand(7, 13);
      flakeG(g, r + 1, 0x6fb4e6, Math.max(3, r * 0.32) + 2);
      flakeG(g, r, 0xffffff, Math.max(2, r * 0.26));
      g.beginFill(p.c1); g.drawCircle(0, 0, r * 0.3); g.endFill();
      add(g, { kind: 'fall', x: (i % 2 ? 1 : -1) * rand(i % 3 ? 100 : 90, 152), ph: i / 18 + rand(0, 0.04), speed: rand(0.8, 1.25), sway: rand(0, 6), spin: rand(-1, 1) });
    }
  } else {
    const ol = outlineOf(p.c1);
    for (let i = 0; i < 16; i++) {
      const g = new PIXI.Graphics();
      const r = rand(8, 15);
      shape(g, sparkPts(0, 0, r), p.c1, { band: 1.5, ol, lw });
      g.beginFill(0xffffff, 0.95); g.drawPolygon(sparkPts(0, 0, r * 0.48)); g.endFill();
      const side = i % 2 ? 1 : -1;
      const ty = rand(-490, -30);
      add(g, { kind: 'twinkle', x: side * rand(ty < -240 ? 104 : 70, 148), y: ty, ph: rand(0, Math.PI * 2), speed: rand(0.7, 1.4) });
    }
  }
  return parts;
}

export function updateAura(parts, t) {
  const ringY = GEO.headTop - 26;
  for (const g of parts) {
    const m = g.meta;
    if (m.kind === 'ring') {
      const a = t / 1300 + m.ph;
      g.x = Math.cos(a) * 80;
      g.y = ringY + Math.sin(a) * 17;
      const front = (Math.sin(a) + 1) / 2;
      g.scale.set(0.72 + front * 0.4);
      g.alpha = 0.6 + front * 0.4;
    } else if (m.kind === 'rise') {
      const u = (t / 3600 * m.speed + m.ph) % 1;
      g.x = m.x + Math.sin(u * 7 + m.sway) * 12;
      g.y = -40 - u * 400;
      g.alpha = Math.sin(u * Math.PI);
      g.scale.set(0.7 + u * 0.5);
    } else if (m.kind === 'fall') {
      const u = (t / 4200 * m.speed + m.ph) % 1;
      g.x = m.x + Math.sin(u * 8 + m.sway) * 16;
      g.y = -530 + u * 540;
      g.alpha = Math.min(1, Math.sin(u * Math.PI) * 1.6);
      g.rotation = t / 900 * m.spin;
    } else {
      const k = Math.abs(Math.sin(t / 520 * m.speed + m.ph));
      g.x = m.x; g.y = m.y;
      g.scale.set(0.25 + k * 0.95);
      g.alpha = 0.35 + k * 0.65;
      g.rotation = t / 1500;
    }
  }
}
