// Character ACCESSORIES in the WEBTOON style: shoes, hair decos / hats,
// necklaces, bags, the star wand, wings and the magic specials (aura, star
// ring, butterflies, Cosmic Orbit planet). Used by src/character.js.
//
// Style (see the header of character.js and scratchpad like/STYLE.md):
//   - thin warm ink = a darker tone of each part's own colour (never black),
//     drawn with charink ink() so it scales with getInkLW();
//   - flat colour + ONE cel shade: cel() fills the shape in its shade tone
//     and a copy shrunk toward the light (upper left) in the base tone, so a
//     shade rim stays on the lower/right side;
//   - MATTE: no white gloss streaks on shoes, cloth, bags or metal. Gems get
//     one lighter facet (like the eyes), never a stamped star sparkle.
//
// Frames (each function says which one it draws in):
//   WORLD  = the body modules' units inside `fig` (root = 0.93 x, -4.6 + 0.93 y):
//            shoes (on legData ankles), necklaces, bags, the wand.
//   HEAD   = head-local units (face centre 0,0, ~1 root px): hats. Dome top of
//            the hair at y -66.5 (bob -72.5, curls -72); keep y >= -86 so the
//            figure stays inside root y -470.
//   ROOT   = the character's own units: wings (around GEO.wingsAt), aura,
//            star ring, butterflies and the planet (GEO.specialsAt).
//
// Item looks: every item draws from item.p (style, c1, c2, glass, sparkle,
// gold, phoenix, horn, shape). A few items carry an extra visual variant
// keyed by item id in ART below (e.g. the platform boots, the snowflake
// clips), so the catalog data stays untouched.

import { rand } from './util.js';
import { GEO } from './charkit.js';
import {
  lerp, mix, shadeOf, toHsl, lum, capSat, clothPal, closed, open, xf, mirX, move,
  ellipsePts, fillP, ink, clip, stroke, getInkLW, bbox, motif,
} from './charink.js';
import { legShape, ARMS, armData } from './charbody.js';

const TAU = Math.PI * 2;
const GOLD = 0xf3c04f;
const SILVER = 0xe4e8f2;
const PLUM = 0x5a2d4e;

/** Per-item visual variants (item id -> art key) that the item params cannot express. */
const ART = {
  // shoes
  shoes_boot_star: 'stars', cap_shoes_icyboots: 'fur', pass_shoes_platform: 'platform', shoes_heel_gold: 'metal',
  pass_shoes_velvet: 'strap', shoes_boot_white: 'lace', shoes_sneaker: 'cloud', pass_shoes_surf: 'wave',
  // hats
  cap_hat_crescent: 'moon', cap_hat_frost: 'snow', pass_hat_galatiara: 'star', cap_hat_snowclips: 'snow',
  pass_hat_spotlight: 'spot', cap_hat_sprinkle: 'sprinkles', cap_hat_lemon: 'dots', cap_hat_sunburst: 'sun',
  pass_hat_masquecrown: 'masque', cap_hat_blossom: 'blossom', pass_hat_hibiscus: 'hibiscus', cap_hat_crystal_bunny: 'gem',
  cap_hat_velvet: 'velvet', cap_hat_rosebfly: 'rose',
  // necklaces
  neck_star: 'star', pass_neck_comet: 'comet', cap_neck_icicle: 'icicle', cap_neck_moonstone: 'moon',
  cap_neck_sunstone: 'sun', cap_neck_dewdrop: 'drop', neck_ribbon: 'heart', pass_neck_micdrop: 'mic',
  cap_neck_seapearls: 'shell', neck_diamond: 'cascade',
  // bags
  bag_cloud: 'cloud', bag_picnic: 'basket', pass_bag_straw: 'straw', cap_bag_cocoa: 'knit', cap_bag_plum: 'pocket',
  cap_bag_shell: 'shell', pass_bag_backstage: 'studs', cap_bag_nightsky: 'stars', pass_bag_nightsky: 'stars',
  pass_bag_midrose: 'rose', bag_clutch_gold: 'metal',
  // specials
  pass_sp_moonbeam: 'moon', cap_sp_seasparkle: 'bubbles', cap_sp_gumdrops: 'candy', pass_sp_tropical: 'tropical',
  pass_sp_twilight: 'twilight', cap_sp_wings_emerald: 'leaf', pass_sp_fanhalo: 'fan', cap_sp_spotlight: 'spot',
};
export const artOf = (id) => ART[id] || '';

// ------------------------------------------------------------------ palettes
/** Cloth-like palette; white / near-grey colours get a warm lilac line instead of grey. */
export function pal(c) {
  const P = clothPal(c);
  const [, s, l] = toHsl(c);
  if (s < 0.12 && l > 0.78) { P.shade = mix(c, 0xd8c6dc, 0.6); P.line = 0x9c7894; }
  else if (l > 0.82) { P.shade = shadeOf(c, 0.88, 0.1); P.line = capSat(shadeOf(c, 0.52, 0.1, 14), 0.42); }
  return P;
}
/** Metal (gold / silver / any tint): flat, one shade, a warm line. */
export function metalPal(c) {
  const [h, s] = toHsl(c);
  if (s < 0.15) return { base: c, shade: mix(c, 0xa9a6c6, 0.45), line: 0x7d6f97, light: mix(c, 0xffffff, 0.6) };
  return { base: c, shade: shadeOf(c, 0.8, 0.08), line: shadeOf(c, 0.48, 0.15, 14), light: mix(c, 0xfffbe8, 0.55), h };
}
/** Gem: deeper shade, one lighter facet. */
export function gemPal(c) {
  const L = lum(c);
  return { base: c, shade: shadeOf(c, L > 0.8 ? 0.84 : 0.7, 0.1), line: shadeOf(c, L > 0.8 ? 0.55 : 0.42, 0.2, 14), light: mix(c, 0xffffff, 0.62) };
}
/** Gold for warm colours, silver for cool / pale ones (chains, frames). */
const metalFor = (c) => { const [h, s, l] = toHsl(c); return (s > 0.35 && (h < 62 || h > 330) && l > 0.35) ? GOLD : SILVER; };

// ------------------------------------------------------------------ drawing helpers
/**
 * Ink + one cel shade: the shape in `shade`, then a copy shrunk by f toward an
 * anchor near its upper-left (light side) in `base`.
 */
function cel(g, pts, P, o = {}) {
  if (o.line !== false) ink(g, [pts], o.line != null ? o.line : P.line, o.w != null ? o.w : 1.0, o.u != null ? o.u : 0.55);
  const a = o.a != null ? o.a : 1;
  if (o.flat) { fillP(g, pts, P.base, a); return; }
  fillP(g, pts, P.shade, a);
  const [x0, y0, x1, y1] = bbox(pts), ax = lerp(x0, x1, o.ax != null ? o.ax : 0.3), ay = lerp(y0, y1, o.ay != null ? o.ay : 0.28), f = o.f != null ? o.f : 0.84;
  fillP(g, pts.map((p) => [ax + (p[0] - ax) * f, ay + (p[1] - ay) * f]), P.base, a);
}
/** Inked strap / chain / handle: line-coloured ribbon under a base-coloured one. */
function strap(g, cp, P, w, a = 1, n = 6) {
  stroke(g, cp, P.line, [[0, w + 1.1], [1, w + 1.1]], a, n);
  stroke(g, cp, P.base, [[0, w], [1, w]], a, n);
}
const softLine = (g, cp, c, w = 1, a = 0.8) => stroke(g, cp, c, [[0, w * 0.25], [0.5, w], [1, w * 0.25]], a);
/** Rounded 5-point star (n points) centred at (x, y). */
export function starPts(x, y, R, r = R * 0.5, rot = 0, n = 5, soft = 3) {
  const cp = [];
  for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + rot + (i * Math.PI) / n, rr = i % 2 ? r : R; cp.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr, i % 2 ? 0 : 0]); }
  return closed(cp.map((p) => [p[0], p[1]]), soft);
}
/** Heart, half-width ~s, centred at (x, y). */
export function heartPts(x, y, s, rot = 0, N = 28) {
  const out = [];
  for (let i = 0; i < N; i++) {
    const t = (i / N) * TAU;
    out.push([(16 * Math.pow(Math.sin(t), 3)) / 16 * s, (-(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) + 2) / 16 * s]);
  }
  return xf(out, x, y, rot);
}
/** Teardrop pointing up, height ~2.2 s. */
function dropPts(x, y, s, rot = 0) { return xf(closed([[0, -1.25 * s, 1], [0.62 * s, -0.25 * s], [0.78 * s, 0.4 * s], [0.4 * s, 0.9 * s], [0, 1.0 * s], [-0.4 * s, 0.9 * s], [-0.78 * s, 0.4 * s], [-0.62 * s, -0.25 * s]], 4), x, y, rot); }
/** Faceted gem in one shape + a lighter facet + one tiny dot (no sparkle stamps). */
function gemAt(g, kind, x, y, s, c, rot = 0) {
  const P = gemPal(c);
  let pts;
  if (kind === 'drop') pts = dropPts(x, y, s, rot);
  else if (kind === 'diamond') pts = xf([[0, -s], [0.8 * s, -0.3 * s], [0, 1.15 * s], [-0.8 * s, -0.3 * s]], x, y, rot);
  else if (kind === 'heart') pts = heartPts(x, y, s, rot, 24);
  else if (kind === 'oval') pts = ellipsePts(x, y, s * 0.72, s, 16, rot);
  else pts = ellipsePts(x, y, s, s, 14, rot);
  cel(g, pts, P, { w: 0.8, u: 0.4, f: 0.8 });
  if (s >= 2.2) {
    const fx = kind === 'diamond' ? [[0, -0.8], [-0.55, -0.28], [0, 0.4]] : [[-0.45, -0.5], [-0.1, -0.62], [-0.05, -0.1], [-0.42, 0.05]];
    fillP(g, xf(fx.map((p) => [p[0] * s, p[1] * s]), x, y, rot), P.light, 0.85);
    fillP(g, ellipsePts(x + 0.3 * s, y + 0.38 * s, s * 0.13, s * 0.13, 8), 0xffffff, 0.75);
  }
}
/** Ribbon bow (loops + knot + optional tails), knot at (x, y), size k (1 = ~37 wide). */
function drawBow(g, x, y, k, rot, P, o = {}) {
  const T = (pts) => xf(pts, x, y, rot, k, k);
  const loopR = closed([[1, -1.5], [6, -9], [13.5, -11.5], [18.5, -7], [18, 1.5], [12.5, 5.5], [5, 3.2]], 4);
  const tailR = closed([[1, 2], [5.5, 9.5], [9.5, 16.5, 1], [6.2, 15.2], [3.2, 17.4, 1], [1, 10], [-1.2, 4.5]], 3);
  const PS = { base: P.shade, shade: shadeOf(P.shade, 0.88, 0.05), line: P.line };
  if (o.tails !== false) for (const t of [mirX(tailR), tailR]) cel(g, T(t), PS, { w: 0.9, u: 0.5, f: 0.8 });
  for (const L of [mirX(loopR), loopR]) cel(g, T(L), P, { w: 1.0, u: 0.55, f: 0.82, ax: 0.35, ay: 0.2 });
  for (const s of [-1, 1]) {
    softLine(g, T([[s * 4.5, -1], [s * 9.5, -5], [s * 14.5, -6.5]]), P.shade, 1.6, 0.9);
    softLine(g, T([[s * 5, 1.5], [s * 10, 2.8]]), P.shade, 1.2, 0.8);
  }
  if (o.deco) o.deco(g, T);
  cel(g, T(closed([[-3.4, -4.4], [3.4, -4.4], [4.4, 0], [3.4, 4.6], [-3.4, 4.6], [-4.4, 0]], 3)), P, { w: 0.9, u: 0.5, f: 0.78 });
}

// ====================================================================== SHOES (WORLD units)
// Weight foot (viewer right, legs[side>0]) faces the viewer, flat; free foot
// (viewer left) turned out ~20 deg with the heel lifted. Everything relative
// to each leg's ankle (legData().ankle); the ground is ankle + 24 (weight) /
// + 26..30 (free toe / heel tip). MATTE: one shade, a darker sole, no gloss.

/** Shoes for eq.shoes params `s` into `layer` (character.js L.shoes). */
export function drawShoes(layer, s, legs, sp, id) {
  if (!s) return;
  const art = artOf(id);
  const [R, Lf] = legs[0].side > 0 ? [legs[0], legs[1]] : [legs[1], legs[0]];
  const ctx = { layer, s, art, R, Lf, ra: R.ankle, la: Lf.ankle };
  ctx.at = (a, pts) => pts.map((q) => (q.length > 2 ? [a[0] + q[0], a[1] + q[1], q[2]] : [a[0] + q[0], a[1] + q[1]]));
  if (s.style === 'boot') boots(ctx);
  else if (s.style === 'sneaker') sneakers(ctx);
  else pumps(ctx);
}

function pumps({ layer, s, art, ra, la, at }) {
  const heel = s.style === 'heel' || s.style === 'crystal';
  const glass = !!(s.glass || s.style === 'crystal') && art !== 'metal';
  const P = art === 'metal' ? metalPal(s.c1) : pal(s.c1 != null ? s.c1 : 0xf06fa0);
  const base = glass ? mix(s.c1, 0xffffff, 0.42) : P.base, fa = glass ? 0.78 : 1;
  const line = glass ? shadeOf(s.c1, 0.55, 0.2, 12) : P.line;
  const g = new PIXI.Graphics(); layer.addChild(g);
  // weight foot: a pointed pump shows more instep (lower vamp); the flat is a rounder Mary Jane
  const shoeR = heel
    ? closed(at(ra, [[-6, 12], [-3, 13.4], [0, 13.8], [3, 13.4], [6, 12, 1], [7, 15.4], [6.3, 18.8], [3.4, 21.6], [0, 23.2], [-3.4, 21.6], [-6.3, 18.8], [-7, 15.4], [-6, 12, 1]]), 5)
    : closed(at(ra, [[-6.6, 9.4], [-3, 11.2], [0, 11.6], [3, 11.2], [6.6, 9.4, 1], [7.6, 13.4], [7.4, 17.4], [4.6, 20.6], [0, 21.6], [-4.6, 20.6], [-7.4, 17.4], [-7.6, 13.4], [-6.6, 9.4, 1]]), 5);
  // free foot (side view, toe down-left)
  const shoeL = heel
    ? closed(at(la, [[4.8, 8.4], [4.6, 12.6], [2.2, 16.6], [-2.4, 21.4], [-8.2, 25.4], [-12.6, 25.4], [-13.2, 22.2], [-9.8, 16.4], [-6.4, 12, 1], [-2.6, 13.4], [1.4, 12, 1]]), 5)
    : closed(at(la, [[4.6, 8], [4.4, 12.4], [1.8, 17.6], [-2.6, 22.4], [-7.4, 25], [-11.4, 24.6], [-12.4, 21.2], [-9.6, 15], [-6.2, 10.2, 1], [-2.4, 12.6], [1.6, 11.6, 1]]), 5);
  if (heel) {
    // stiletto under the lifted heel of the free foot + the weight foot's heel peeking out at its outer side
    const stL = closed(at(la, [[1.6, 11.6], [5, 12.2], [4.4, 29.6, 1], [3, 29.6, 1]]), 2);
    const stR = closed(at(ra, [[4.4, 13.6], [7.2, 14.2], [7, 24, 1], [5.6, 24, 1]]), 2);
    ink(g, [stL, stR], line, 0.9, 0.4);
    const hc = glass ? mix(base, line, 0.3) : P.shade;
    fillP(g, stL, hc, glass ? 0.92 : 1); fillP(g, stR, hc, glass ? 0.92 : 1);
  }
  ink(g, [shoeR, shoeL], line, 1.2, 0.8);
  fillP(g, shoeR, base, fa); fillP(g, shoeL, base, fa);
  const cl = clip(layer, [shoeR, shoeL]);
  // sole edge (darker) + far-side form shadow
  const sole = glass ? mix(line, base, 0.4) : P.line;
  fillP(cl, shoeR, sole, glass ? 0.55 : 0.9); fillP(cl, move(shoeR, 0, -1.6), base, 1);
  fillP(cl, shoeL, sole, glass ? 0.55 : 0.9); fillP(cl, move(shoeL, 1.0, -1.7), base, 1);
  fillP(cl, move(shoeR, 3.4, 0), P.shade, glass ? 0.45 : 1); fillP(cl, move(shoeR, -0.6, -1.8), base, glass ? 0.45 : 1);
  fillP(cl, move(shoeL, 2.4, 0.4), P.shade, glass ? 0.45 : 1); fillP(cl, move(shoeL, -0.3, -2.0), base, glass ? 0.45 : 1);
  if (s.style === 'crystal' && s.c2 != null) {
    // aurora: a soft c2 band across the toes
    fillP(cl, closed(at(ra, [[-9, 16, 1], [9, 15, 1], [9, 25, 1], [-9, 25, 1]]), 2), s.c2, 0.42);
    fillP(cl, closed(at(la, [[-16, 18, 1], [-4, 18, 1], [-1, 28, 1], [-16, 28, 1]]), 2), s.c2, 0.42);
  }
  // dark sliver inside the vamp opening sells the opening
  stroke(cl, at(ra, heel ? [[-5.6, 12.4], [0, 14.6], [5.6, 12.4]] : [[-6, 10], [0, 12.2], [6, 10]]), line, [[0, 0.4], [0.5, 1.2], [1, 0.4]], 0.75);
  const g3 = new PIXI.Graphics(); layer.addChild(g3);
  if (glass) {
    // one facet line per shoe (shade, never a white streak)
    softLine(g3, at(ra, [[-4.4, 14.6], [-1.6, 19.4]]), line, 1.0, 0.55);
    softLine(g3, at(la, [[-1, 15], [-6.4, 21]]), line, 1.0, 0.55);
    if (s.style === 'crystal') for (const [a, dx, dy] of [[ra, 0, 14.6], [la, -2.6, 14.4]]) gemAt(g3, 'diamond', a[0] + dx, a[1] + dy, 1.9, s.c2 != null ? s.c2 : 0xc39aec);
    return;
  }
  if (heel) {
    if (art === 'strap') {
      // velvet: a thin ankle strap in the shoe colour
      stroke(g3, at(ra, [[-5.6, 0.8], [0, 2.6], [5.6, 0.8]]), P.base, [[0, 1.6], [1, 1.6]]);
      stroke(g3, at(la, [[-5, 1.4], [0, 3], [4.6, 1.2]]), P.base, [[0, 1.6], [1, 1.6]]);
    }
    return;
  }
  // flats: ankle straps (shoe colour, follow the ankle curve) + a tiny 2-loop bow in the line tone (never white)
  stroke(g3, at(ra, [[-6, 0.6], [0, 2.4], [6, 0.6]]), P.base, [[0, 1.9], [1, 1.9]]);
  stroke(g3, at(la, [[-5.2, 1.2], [0, 2.8], [4.8, 1.0]]), P.base, [[0, 1.9], [1, 1.9]]);
  for (const [a, dx, dy, k] of [[ra, 0, 11.2, 1], [la, -1.4, 12.4, 0.8]]) {
    const bx = a[0] + dx, by = a[1] + dy;
    fillP(g3, closed([[bx, by], [bx - 3.2 * k, by - 1.8 * k], [bx - 3.4 * k, by + 1.4 * k]], 3), P.line, 0.9);
    fillP(g3, closed([[bx, by], [bx + 3.2 * k, by - 1.8 * k], [bx + 3.4 * k, by + 1.4 * k]], 3), P.line, 0.9);
  }
}

function sneakers({ layer, s, art, ra, la, at }) {
  const P = pal(s.c1 != null ? s.c1 : 0xffffff);
  const c2 = s.c2 != null ? s.c2 : 0xff8fb8, P2 = pal(c2);
  const soleC = lum(c2) > 0.8 ? mix(c2, 0xffffff, 0.3) : mix(c2, 0xffffff, 0.62), PS = pal(soleC);
  const g = new PIXI.Graphics(); layer.addChild(g);
  // weight foot, front view: padded collar round the ankle, round toe box, chunky sole
  const upR = closed(at(ra, [[-6.4, 1], [6.4, 1], [7.8, 8], [8.8, 14], [8.4, 18.6], [5.4, 21], [0, 21.6], [-5.4, 21], [-8.4, 18.6], [-8.8, 14], [-7.8, 8]]), 5);
  const soleR = closed(at(ra, [[-9.4, 17.4], [-4, 19.6], [0, 20], [4, 19.6], [9.4, 17.4], [9.6, 21.2], [6.4, 23.8], [0, 24.4], [-6.4, 23.8], [-9.6, 21.2]]), 4);
  // free foot, side view (heel lifted, toe down-left)
  const upL = closed(at(la, [[4.8, -0.6], [6, 6], [6.2, 12], [4, 17], [-2, 22.4], [-9, 25.4], [-14, 25.6], [-15.4, 22.4], [-12, 16], [-7.4, 10], [-4.6, 3.6], [-4.4, -0.6]]), 5);
  const soleL = closed(at(la, [[6.8, 10.6], [6.8, 15.8], [4.2, 20.6], [-2.8, 25.6], [-10, 28.8], [-15.4, 28.8], [-17, 25.6], [-14.8, 23.6], [-9.4, 24.4], [-2.6, 21.2], [3.4, 16.2], [5.2, 11]]), 4);
  ink(g, [upR, upL], P.line, 1.15, 0.75);
  fillP(g, upR, P.base); fillP(g, upL, P.base);
  const cl = clip(layer, [upR, upL]);
  fillP(cl, move(upR, 3.6, 0), P.shade); fillP(cl, move(upR, -0.6, -1.4), P.base);
  fillP(cl, move(upL, 2.2, 0.8), P.shade); fillP(cl, move(upL, -0.4, -1.4), P.base);
  // side stripe (c2) on the outer side of each shoe
  fillP(cl, at(ra, [[5.2, 6], [7.4, 6.4], [9.4, 16], [7, 16.8]]), c2);
  fillP(cl, closed(at(la, [[3.6, 5], [5.2, 6.6], [-3.6, 18.6], [-9.6, 21.6], [-8.8, 19.8], [-3.2, 16.2]]), 3), c2);
  if (art === 'wave') fillP(cl, closed(at(la, [[-4, 12], [0, 9], [4, 11], [2, 14]]), 3), mix(c2, 0xffffff, 0.5), 0.9);
  const g2 = new PIXI.Graphics(); layer.addChild(g2);
  ink(g2, [soleR, soleL], PS.line, 1.0, 0.6);
  fillP(g2, soleR, PS.base); fillP(g2, soleL, PS.base);
  softLine(g2, at(ra, [[-8.6, 21.6], [0, 23], [8.6, 21.6]]), PS.shade, 1.4, 0.9);
  softLine(g2, at(la, [[5.2, 15], [-3, 23.8], [-14.4, 27.6]]), PS.shade, 1.4, 0.9);
  // tongue + laces (short ticks across the instep)
  const tongue = closed(at(ra, [[-3.4, -2.2], [3.4, -2.2], [3.8, 6], [-3.8, 6]]), 3);
  cel(g2, tongue, { base: mix(P.base, 0xffffff, 0.2), shade: P.shade, line: P.line }, { w: 0.8, u: 0.4 });
  const laceC = art === 'cloud' ? P2.base : lum(P.base) > 0.75 ? P2.shade : mix(P.base, 0xffffff, 0.75);
  for (const y of [4.6, 7.6, 10.6]) stroke(g2, at(ra, [[-3.6, y], [3.6, y + 0.5]]), laceC, [[0, 1.3], [1, 1.3]], 1);
  for (const [x, y] of [[-4.6, 4], [-6.8, 7.2], [-9, 10.4]]) stroke(g2, at(la, [[x + 1.6, y + 1.6], [x - 1.6, y - 1.0]]), laceC, [[0, 1.2], [1, 1.2]], 1);
  // the collar's inner edge
  softLine(g2, at(ra, [[-5.6, 1.6], [-4, 3], [-3.4, 3.2]]), P.line, 0.9, 0.6);
  softLine(g2, at(ra, [[5.6, 1.6], [4, 3], [3.4, 3.2]]), P.line, 0.9, 0.6);
  if (art === 'cloud') for (const [a, x, y] of [[ra, -5.8, 15.6], [la, -6, 19.4]]) fillP(g2, closed([[a[0] + x - 2.4, a[1] + y + 1], [a[0] + x - 1.6, a[1] + y - 1], [a[0] + x, a[1] + y - 1.8], [a[0] + x + 1.6, a[1] + y - 0.8], [a[0] + x + 2.4, a[1] + y + 1]], 3), P2.base, 0.9);
}

function boots({ layer, s, art, R, Lf, ra, la, at }) {
  const P = pal(s.c1 != null ? s.c1 : 0x7a513a);
  const g = new PIXI.Graphics(); layer.addChild(g);
  const top = art === 'platform' ? 0.62 : 0.6;
  const shaftR = legShape(R, top, 0.97, 1.6), shaftL = legShape(Lf, top, 0.97, 1.6);
  const plat = art === 'platform';
  const footR = closed(at(ra, plat
    ? [[-7, -4], [7, -4], [7.8, 5], [8.8, 10], [9, 14], [6.6, 16.6], [0, 17.4], [-6.6, 16.6], [-9, 14], [-8.8, 10], [-7.8, 5]]
    : [[-7, -4], [7, -4], [7.8, 6], [8.8, 12], [8.8, 18], [6.4, 22.2], [0, 23.4], [-6.4, 22.2], [-8.8, 18], [-8.8, 12], [-7.8, 6]]), 5);
  const footL = closed(at(la, plat
    ? [[-7, -5], [7, -4], [6.6, 6], [4, 12], [-1.4, 16.8], [-8, 19.8], [-13, 19.4], [-14, 16.2], [-11, 9.6], [-8.6, 4]]
    : [[-7, -5], [7, -4], [6.6, 8], [4, 15.4], [-1.4, 21.4], [-8, 25.2], [-13, 25], [-14.2, 21.8], [-11, 15], [-8.6, 6]]), 5);
  // block heel under the lifted free heel; platform: a chunky light sole under both feet
  const soleC = plat ? 0xfbf2f8 : mix(P.base, P.line, lum(P.base) > 0.6 ? 0.42 : 0.55), PS = pal(soleC);
  const heelL = closed(at(la, plat ? [[0.6, 12], [6.6, 12], [6.8, 30, 1], [1.2, 30, 1]] : [[0.4, 16], [5.4, 15], [5.6, 29.6, 1], [1.4, 29.6, 1]]), 2);
  const parts = [heelL];
  if (plat) {
    parts.push(closed(at(ra, [[-9.8, 13.6], [0, 15.6], [9.8, 13.6], [10, 20.6], [7, 24], [0, 24.4], [-7, 24], [-10, 20.6]]), 4));
    parts.push(closed(at(la, [[-15.6, 14.6], [-8, 17.4], [-1.4, 14.4], [2.6, 11.4], [4, 18], [-2, 25], [-10, 28.4], [-16.4, 27.8], [-17.6, 22.6]]), 4));
  }
  ink(g, parts, PS.line, 1.0, 0.6);
  for (const q of parts) fillP(g, q, PS.base);
  if (plat) for (const q of parts.slice(1)) softLine(g, q.slice(Math.floor(q.length * 0.55), Math.floor(q.length * 0.85)), PS.shade, 1.6, 0.9);
  const shapes = [shaftL, footL, shaftR, footR];
  ink(g, shapes, P.line, 1.25, 0.85);
  for (const sh of shapes) fillP(g, sh, P.base);
  const cl = clip(layer, shapes);
  // far-side form shadow along each shaft + the toe's shade side, then a darker sole edge
  for (const [L, a] of [[R, ra], [Lf, la]]) {
    const lsp = L.sp, i0 = Math.round(top * (lsp.length - 1)), i1 = Math.round(0.97 * (lsp.length - 1));
    stroke(cl, lsp.slice(i0, i1 + 1).map((q) => [q[0] + 5.6, q[1]]), P.shade, [[0, 4.2], [1, 4.2]], 1, 2);
  }
  fillP(cl, move(footR, 3.4, 0), P.shade); fillP(cl, move(footR, -0.6, -2), P.base);
  if (!plat) {
    fillP(cl, closed(at(ra, [[-14, 20.4, 1], [-6, 21.6], [0, 22], [6, 21.6], [14, 20.4, 1], [14, 26, 1], [-14, 26, 1]]), 3), soleC);
    fillP(cl, closed(at(la, [[-18, 23.6, 1], [-8, 23.2], [-1, 20], [5, 15, 1], [8, 30, 1], [-18, 30, 1]]), 3), soleC);
  }
  const g2 = new PIXI.Graphics(); layer.addChild(g2);
  // cuff at the top of each shaft
  for (const L of [Lf, R]) {
    const cuff = art === 'fur' ? furCuff(L, top) : legShape(L, top, top + 0.05, 2.6);
    const cc = art === 'fur' ? 0xfdfbff : art === 'stars' || art === 'lace' ? mix(P.base, 0xffffff, 0.5) : lum(P.base) < 0.3 ? mix(P.base, 0xb08ab8, 0.3) : P.shade;
    const PC = art === 'fur' ? pal(cc) : { base: cc, shade: shadeOf(cc, 0.88), line: P.line };
    cel(g2, cuff, PC, { w: 1.0, u: 0.5, f: 0.9 });
    if (art === 'lace') {
      const sp = L.sp, i = Math.round((top + 0.05) * (sp.length - 1)), q = sp[i];
      for (let k = -2; k <= 2; k++) fillP(g2, ellipsePts(q[0] + k * 4, q[1] + 2.6, 1.9, 1.6, 8), cc);
    }
  }
  if (art === 'stars') for (const [L, t] of [[R, 0.78], [Lf, 0.8], [R, 0.9]]) { const q = L.sp[Math.round(t * (L.sp.length - 1))]; motif(g2, 'stars', q[0] - 1, q[1], 2.6, 0xf3c04f, null, 0.2); }
  if (plat) {
    // front lacing on the shafts: short crossed ticks
    // front lacing: criss-cross laces in a pale lace colour between the cuff and the ankle
    const lace = mix(P.base, 0xffffff, 0.72);
    for (const L of [R, Lf]) {
      const at2 = (t) => L.sp[Math.round(t * (L.sp.length - 1))];
      for (let t = top + 0.08; t < 0.9; t += 0.07) {
        const a = at2(t), b = at2(t + 0.07);
        stroke(g2, [[a[0] - 2.6, a[1]], [b[0] + 2.6, b[1]]], lace, [[0, 1.05], [1, 1.05]], 0.95);
        stroke(g2, [[a[0] + 2.6, a[1]], [b[0] - 2.6, b[1]]], lace, [[0, 1.05], [1, 1.05]], 0.95);
      }
    }
  }
}
function furCuff(L, t0) {
  const sp = L.sp, i0 = Math.round((t0 - 0.01) * (sp.length - 1)), i1 = Math.round((t0 + 0.065) * (sp.length - 1));
  const A = sp[i0], B = sp[i1], wA = [L.wl(t0) + 3.2, L.wr(t0) + 3.2], wB = [L.wl(t0 + 0.065) + 3.6, L.wr(t0 + 0.065) + 3.6];
  const pts = [[A[0] - wA[0], A[1]], [A[0] + wA[1], A[1]]];
  const n = 5;
  for (let i = 0; i <= n; i++) { const u = i / n, x = lerp(B[0] + wB[1], B[0] - wB[0], u); pts.push([x, B[1] + (i % 2 ? 2.4 : 0)]); }
  return closed(pts, 3);
}

// ====================================================================== HATS / HAIR DECOS (HEAD units)
// Hair dome per style: half-width rx and height factor v (capShape in charhair.js).
const DOME = { long: [50, 1], bob: [53, 1.09], twin: [50, 1], pony: [50, 1], bun: [50, 1], curls: [53, 1.08], starfall: [51, 1.04] };
const domeY = (st, x) => { const [rx, v] = DOME[st] || DOME.long; return -18 - (66.5 * v - 18) * Math.sqrt(Math.max(0, 1 - (x / rx) * (x / rx))); };
/** Where a single side deco sits for each hair style: [x, y, rot, mirror]. Pony / twin ties are avoided. */
function sideSpot(st, kind) {
  const right = st !== 'pony';
  let x = kind === 'bow' ? 27 : 33;
  if (st === 'twin') x = kind === 'bow' ? 25 : 28;
  if (st === 'bob' || st === 'curls') x += 2;
  const y = domeY(st, x) + (kind === 'bow' ? 2 : 4);
  return [right ? x : -x, y, right ? 0.35 : -0.35, !right];
}

/**
 * Hat / hair deco `p` for hair style `st`. Front parts go into `front` (the
 * head container after the front hair); a few back parts (the halo's far
 * half) go to the bottom of `back` (the back-hair head container).
 */
export function drawHat(front, back, p, st, id) {
  const art = artOf(id);
  const g = new PIXI.Graphics(); front.addChild(g);
  const c1 = p.c1, c2 = p.c2;
  const d0 = domeY(st, 0);
  switch (p.style) {
    case 'tiara': tiara(g, st, p, art); break;
    case 'diadem': diadem(g, st, p); break;
    case 'crown': crown(g, st, p, art); break;
    case 'halo': {
      const P = metalPal(c1), y = -78.5, rx = 31, ry = 5.4;
      const ring = (a0, a1) => { const q = []; for (let i = 0; i <= 20; i++) { const a = lerp(a0, a1, i / 20); q.push([Math.cos(a) * rx, y + Math.sin(a) * ry]); } return q; };
      const bg = new PIXI.Graphics(); back.addChildAt(bg, 0);
      // far half (behind the hair / bun), near half in front
      stroke(bg, ring(Math.PI, TAU), P.line, [[0, 4.4], [1, 4.4]], 1, 2);
      stroke(bg, ring(Math.PI, TAU), P.shade, [[0, 2.8], [1, 2.8]], 1, 2);
      stroke(g, ring(0, Math.PI), P.line, [[0, 4.6], [1, 4.6]], 1, 2);
      stroke(g, ring(0, Math.PI), P.base, [[0, 3.0], [1, 3.0]], 1, 2);
      stroke(g, ring(0.5, 2.6), P.light, [[0, 0.2], [0.5, 1.1], [1, 0.2]], 0.7, 3);
      break;
    }
    case 'beret': {
      // a soft tilted wool disc worn over the crown, its band hugging the head at the hairline
      const P = pal(c1), top = Math.max(d0 - 13, -84);
      const yb = (x) => d0 + 22 + (x / 50) * (x / 50) * 9;
      const body = closed([[-54, yb(-54) + 1], [-55, d0 + 8], [-38, top + 6], [-8, top], [24, top + 1], [50, top + 9], [63, d0 + 14], [58, yb(58) - 1], [36, yb(36) - 1], [12, yb(12) - 1], [-14, yb(-14) - 1], [-36, yb(-36) - 1]], 5);
      cel(g, body, P, { w: 1.15, u: 0.6, f: 0.9, ax: 0.25, ay: 0.1 });
      softLine(g, [[-24, top + 6], [-13, top + 13], [-2, top + 18]], P.shade, 1.8, 0.85);
      softLine(g, [[18, top + 4], [27, top + 11], [31, top + 19]], P.shade, 1.6, 0.8);
      const bt = [], bb = [];
      for (let i = 0; i <= 10; i++) { const x = lerp(-50, 54, i / 10); bt.push([x, yb(x) - 4.2]); bb.push([x, yb(x) + 0.6]); }
      const band = closed(bt.concat(bb.reverse()), 3);
      cel(g, band, { base: P.shade, shade: shadeOf(P.shade, 0.9), line: P.line }, { w: 0.9, u: 0.45, f: 0.92 });
      const stalk = closed([[0, top + 1], [-1.2, top - 3], [0.6, top - 4.6], [2.2, top - 3], [1.8, top + 1]], 3);
      cel(g, stalk, P, { w: 0.8, u: 0.4, flat: true });
      if (art === 'velvet') softLine(g, [[-44, d0 + 10], [-30, top + 10], [-12, top + 5]], P.light, 1.4, 0.35);
      break;
    }
    case 'bunny': {
      const P = pal(c1), PI = pal(c2 != null ? c2 : 0xffb3d3);
      const bandY = (x) => domeY(st, x) + 8;
      const tip = -85.5;
      // ears: right one upright leaning out, left one folding over at the tip
      const earR = closed([[13, bandY(13) + 1], [12, -74], [20, tip + 1], [27, tip], [31, -76], [28, -66], [25, bandY(25) + 1]], 5);
      const innR = closed([[17, bandY(17) - 2], [17, -73], [22, tip + 4.4], [26, -76], [24, -67], [22, bandY(22) - 2]], 5);
      // left ear: same upright ear, its tip bent softly outward + down (a gentle flop, not a hook)
      const earL = closed([[-13, bandY(-13) + 1], [-12.6, -73], [-16.6, -81.4], [-23, tip + 0.6], [-30.4, tip + 1.4], [-35.6, -81.6], [-37, -76.8], [-33.6, -77.6], [-29.4, -77.4], [-26.4, -68], [-25, bandY(-25) + 1]], 5);
      const innL = closed([[-17, bandY(-17) - 2], [-16.8, -72.6], [-20, -79.4], [-25, -81.6], [-30, -80.6], [-27, -76.6], [-23.4, -69], [-22, bandY(-22) - 2]], 5);
      for (const [E, I] of [[earL, innL], [earR, innR]]) {
        cel(g, E, P, { w: 1.1, u: 0.55, f: 0.86 });
        fillP(g, I, PI.base, 0.95);
        softLine(g, I.slice(0, Math.floor(I.length / 2)), PI.shade, 1.2, 0.7);
      }
      softLine(g, [[-27.6, -80.4], [-30.6, -78.6], [-33.6, -77.6]], P.shade, 1.2, 0.9); // the fold crease
      const bpts = []; for (let i = 0; i <= 12; i++) { const x = lerp(-39, 39, i / 12); bpts.push([x, bandY(x)]); }
      strap(g, bpts, P, 3.8, 1, 4);
      if (art === 'gem') gemAt(g, 'heart', 0, bandY(0) + 0.5, 3.4, c2 != null ? c2 : 0xb58fe8);
      else drawBow(g, -21, bandY(-21) + 0.4, 0.36, -0.25, PI, { tails: false });
      break;
    }
    case 'bow': {
      const [x, y, rot, mir] = sideSpot(st, 'bow');
      const P = pal(c1);
      const deco = art === 'sprinkles'
        ? (h, T) => { const cs = [0xffffff, 0xffd35c, 0xff7ab8, 0x8ee6c0, 0xb58fe8]; [[-13, -5, 0.6], [-8, -1, -0.5], [-15, 1, 1.1], [9, -6, -0.4], [14, -1, 0.7], [11, 2.5, -1]].forEach(([u, v, r], i) => stroke(h, T([[u - 1.4 * Math.cos(r), v - 1.4 * Math.sin(r)], [u + 1.4 * Math.cos(r), v + 1.4 * Math.sin(r)]]), cs[i % cs.length], [[0, 1.2], [1, 1.2]], 0.95)); }
        : art === 'dots' ? (h, T) => { for (const [u, v] of [[-13, -5], [-8, 0], [-15, 1.5], [9, -6], [14, -1], [10, 2.5]]) fillP(h, T(ellipsePts(u, v, 1.4, 1.4, 8)), 0xfffbe6, 0.95); } : null;
      drawBow(g, x, y, mir ? -0.72 : 0.72, rot, P, { deco });
      break;
    }
    case 'flower': {
      const [x, y, rot] = sideSpot(st, 'flower');
      flowerClip(g, x, y, rot, p, art);
      break;
    }
    case 'bfly': {
      const [x, y, rot, mir] = sideSpot(st, 'bfly');
      butterfly(g, x, y - 1, mir ? -0.85 : 0.85, rot * 1.2, c1, art === 'rose' ? 0xffe3ee : null);
      break;
    }
    case 'starclips': {
      // two hair clips across the fringe on the side away from ties / the pony
      const sgn = st === 'pony' ? -1 : -1;
      const off = st === 'twin' ? 6 : 0;
      const spots = [[sgn * (31 - off), domeY(st, 31 - off) + 11, -0.55 * sgn * -1], [sgn * (19 - off), domeY(st, 19 - off) + 7, -0.32 * sgn * -1]];
      const P = art === 'snow' ? pal(c1) : pal(c1);
      for (const [cx, cy, r] of spots) {
        const bar = xf(closed([[-7, -1.2, 1], [7, -1.2, 1], [7.6, 0], [7, 1.2, 1], [-7, 1.2, 1], [-7.6, 0]], 2), cx, cy, Math.PI / 2 + r);
        cel(g, bar, metalPal(art === 'snow' ? 0xe4e8f2 : GOLD), { w: 0.7, u: 0.3, flat: true });
      }
      spots.forEach(([cx, cy, r], i) => {
        if (art === 'snow') snowflake(g, cx, cy, i ? 5.6 : 6.6, P, r);
        else {
          cel(g, starPts(cx, cy, i ? 6.4 : 7.6, (i ? 6.4 : 7.6) * 0.5, r * 0.5), P, { w: 1.0, u: 0.5, f: 0.8 });
          if (art === 'spot') fillP(g, starPts(cx, cy, 2.6, 1.3, r * 0.5), mix(c1, 0xffffff, 0.55));
        }
      });
      break;
    }
    default: {
      const [x, y, rot, mir] = sideSpot(st, 'bow');
      drawBow(g, x, y, mir ? -0.6 : 0.6, rot, pal(c1 != null ? c1 : 0xff5f9e));
    }
  }
}

/** Tiara: a fine metal band on the crown with a peaked front crest and gems. */
function tiara(g, st, p, art) {
  const P = metalPal(p.c1), gc = p.c2 != null ? p.c2 : 0x8ec9f5;
  const b0 = Math.max(domeY(st, 0) + 13, -62), w = 31;
  const base = (x) => b0 + (x / w) * (x / w) * 9;
  const peaks = art === 'star' ? [[0, 21, 7], [-14, 10, 4.5], [14, 10, 4.5], [-25, 5, 3.5], [25, 5, 3.5]] : [[0, 19, 6.5], [-13, 11, 4.5], [13, 11, 4.5], [-24, 6, 3.5], [24, 6, 3.5]];
  const crest = crestPts(-w, w, base, peaks, 3.2);
  cel(g, crest, P, { w: 0.95, u: 0.45, f: 0.9, ay: 0.1 });
  // filigree: one inner scroll line per side
  for (const s of [-1, 1]) softLine(g, [[s * 4, base(4) - 3], [s * 9, base(9) - 7], [s * 13, base(13) - 5], [s * 18, base(18) - 2.6]], P.shade, 1.1, 0.9);
  const cy = base(0) - 12;
  if (art === 'moon') {
    const m = []; for (let i = 0; i <= 10; i++) { const a = lerp(0.3, 1.7, i / 10) * Math.PI; m.push([7.4 * Math.cos(a), 7.4 * Math.sin(a)]); }
    for (let i = 0; i <= 10; i++) { const a = lerp(1.6, 0.4, i / 10) * Math.PI; m.push([3.2 + 5.6 * Math.cos(a), 5.6 * Math.sin(a)]); }
    cel(g, xf(m, 0, cy - 1, -0.35), gemPal(gc), { w: 0.85, u: 0.4, f: 0.86 });
  } else if (art === 'snow') snowflake(g, 0, cy - 1, 7.6, gemPal(gc), 0);
  else if (art === 'star') cel(g, starPts(0, cy - 1.5, 8.4, 4.2, 0), metalPal(gc), { w: 0.9, u: 0.45, f: 0.82 });
  else gemAt(g, 'drop', 0, cy, 4.6, gc);
  for (const s of [-1, 1]) gemAt(g, 'round', s * 13, base(13) - 6.5, 2.2, art === 'star' ? 0xfffaf0 : gc);
  for (const s of [-1, 1]) gemAt(g, 'round', s * 24, base(24) - 3.5, 1.5, 0xfffaf0);
}
function crestPts(x0, x1, base, peaks, th, N = 34) {
  const top = [], bot = [];
  for (let i = 0; i <= N; i++) {
    const x = lerp(x0, x1, i / N);
    let h = 0;
    for (const [px, ph, pw] of peaks) h = Math.max(h, ph * Math.exp(-Math.pow((x - px) / pw, 2)));
    top.push([x, base(x) - h - th * 0.5]); bot.push([x, base(x) + th * 0.5]);
  }
  return top.concat(bot.reverse());
}
/** Empress diadem: a wider jewelled band with swept wings, a heart jewel and a forehead pearl. */
function diadem(g, st, p) {
  const P = metalPal(p.c1), gc = p.c2 != null ? p.c2 : 0xff5f9e;
  const b0 = Math.max(domeY(st, 0) + 15, -60), w = 38;
  const base = (x) => b0 + (x / w) * (x / w) * 13;
  for (const s of [-1, 1]) {
    const wing = closed([[s * 26, base(26) - 1], [s * 34, base(34) - 9], [s * 44, base(44) - 15, 1], [s * 41, base(41) - 5], [s * 38, base(38) + 1]], 4);
    cel(g, wing, P, { w: 0.9, u: 0.45, f: 0.86 });
  }
  const crest = crestPts(-w, w, base, [[0, 22, 7], [-11, 12, 4.5], [11, 12, 4.5], [-21, 8, 4], [21, 8, 4]], 3.6);
  cel(g, crest, P, { w: 0.95, u: 0.45, f: 0.9, ay: 0.1 });
  for (const s of [-1, 1]) softLine(g, [[s * 5, base(5) - 4], [s * 11, base(11) - 8], [s * 16, base(16) - 4], [s * 24, base(24) - 2]], P.shade, 1.1, 0.9);
  gemAt(g, 'heart', 0, base(0) - 13, 5.4, gc);
  for (const s of [-1, 1]) gemAt(g, 'round', s * 11, base(11) - 8, 2.2, gc);
  for (const s of [-1, 1]) gemAt(g, 'round', s * 21, base(21) - 5.4, 1.7, 0xfffaf0);
  // forehead drop on a fine chain over the fringe
  stroke(g, [[0, base(0) + 1.6], [0, base(0) + 7]], P.line, [[0, 0.9], [1, 0.9]], 0.9);
  gemAt(g, 'drop', 0, base(0) + 9.6, 2.4, gc);
}
/** Crown perched on top of the head: band + 5 points (sunburst: 9 rays; masque: a plume). */
function crown(g, st, p, art) {
  const P = metalPal(p.c1), gc = p.c2 != null ? p.c2 : 0xd1274b;
  const b0 = Math.max(domeY(st, 0) + (st === 'bun' ? 11 : 10), -63.5), w = 22;
  const base = (x) => b0 + (x / w) * (x / w) * 3.4;
  if (art === 'masque') {
    // tall plume from the side of the crown
    // a soft curled feather: spine is a quadratic curve, vane widest past the middle
    const q = (t) => { const u = 1 - t; return [u * u * 15 + 2 * u * t * 17 + t * t * 31, u * u * (b0 - 3) + 2 * u * t * -79 + t * t * -86]; };
    const L = [], R = [], N = 12;
    for (let i = 0; i <= N; i++) {
      const t = i / N, [x, y] = q(t), [x2, y2] = q(Math.min(1, t + 0.02)), [x1, y1] = q(Math.max(0, t - 0.02));
      const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
      const wv = 0.8 + 6.2 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.15)), 0.8) * (t < 0.12 ? t / 0.12 : 1);
      L.push([x + nx * wv, y + ny * wv]); R.push([x - nx * wv * 0.8, y - ny * wv * 0.8]);
    }
    cel(g, closed(L.concat(R.reverse()), 3), pal(gc), { w: 0.9, u: 0.4, f: 0.85 });
    const spine = []; for (let i = 0; i <= 8; i++) spine.push(q(i / 8 * 0.92));
    softLine(g, spine, shadeOf(gc, 0.65), 1.0, 0.85);
    for (const t of [0.35, 0.55, 0.75]) { const [x, y] = q(t); softLine(g, [[x, y], [x - 4.5, y + 3.5]], shadeOf(gc, 0.7), 0.7, 0.6); softLine(g, [[x, y], [x + 4, y + 4.5]], shadeOf(gc, 0.7), 0.7, 0.6); }
  }
  const H = Math.min(19, b0 + 85);
  const tips = art === 'sun' ? [-20, -15, -10, -5, 0, 5, 10, 15, 20] : [-20, -10, 0, 10, 20];
  const pts = [];
  const bandTop = (x) => base(x) - 5.4;
  pts.push([-w, base(-w) + 2, 1]);
  tips.forEach((tx, i) => {
    const h = art === 'sun' ? (i % 2 ? H * 0.62 : H * 0.92) - Math.abs(tx) * 0.12 : (i % 2 ? H * 0.72 : H) - Math.abs(tx) * 0.12;
    if (i === 0) pts.push([-w - 1, bandTop(-w)]);
    else { const vx = (tips[i - 1] + tx) / 2; pts.push([vx, bandTop(vx) - (art === 'sun' ? 1 : 2.5), 1]); }
    pts.push([tx, bandTop(tx) - h, 1]);
  });
  pts.push([w + 1, bandTop(w)], [w, base(w) + 2, 1]);
  for (let i = 8; i >= 0; i--) { const x = lerp(-w, w, i / 8); pts.push([x, base(x) + 2]); }
  cel(g, closed(pts, 3), P, { w: 1.0, u: 0.5, f: 0.88, ay: 0.15 });
  // band (shade) with jewels, round finials on the points
  const band = []; for (let i = 0; i <= 10; i++) { const x = lerp(-w + 1, w - 1, i / 10); band.push([x, base(x) - 1.8]); }
  stroke(g, band, P.shade, [[0, 3.4], [1, 3.4]], 0.8, 3);
  gemAt(g, art === 'masque' ? 'heart' : 'oval', 0, base(0) - 2, 2.6, gc);
  for (const s of [-1, 1]) gemAt(g, 'round', s * 11, base(11) - 2, 1.6, art === 'sun' ? 0xff8a3c : mix(gc, 0xffffff, 0.15));
  if (art !== 'sun') tips.forEach((tx, i) => { if (!(i % 2)) { const h = H - Math.abs(tx) * 0.12; gemAt(g, 'round', tx, bandTop(tx) - h - 0.6, i === 2 ? 2 : 1.6, i === 2 ? gc : 0xfffaf0); } });
}
/** A 6-arm snowflake of tapered strokes (pal P) with a small hex centre.
 *  lite: fewer strokes (3 diameters + one V per arm) for the falling aura flakes. */
function snowflake(g, x, y, r, P, rot = 0, lite = false) {
  if (lite) {
    for (const [col, w] of [[P.line, 2.3], [P.base, 1.2]]) {
      for (let i = 0; i < 3; i++) {
        const a = rot + (i / 6) * TAU, cx = Math.cos(a) * r, cy = Math.sin(a) * r;
        stroke(g, [[x - cx, y - cy], [x + cx, y + cy]], col, [[0, w * 0.6], [0.5, w], [1, w * 0.6]], 1, 2);
      }
    }
    for (let i = 0; i < 6; i++) {
      const a = rot + (i / 6) * TAU, bx = x + Math.cos(a) * r * 0.6, by = y + Math.sin(a) * r * 0.6;
      const p1 = [bx + Math.cos(a + 0.8) * r * 0.3, by + Math.sin(a + 0.8) * r * 0.3], p2 = [bx + Math.cos(a - 0.8) * r * 0.3, by + Math.sin(a - 0.8) * r * 0.3];
      stroke(g, [p1, [bx, by], p2], P.base, [[0, 0.6], [0.5, 1.1], [1, 0.6]], 1, 3);
    }
    return;
  }
  for (let i = 0; i < 6; i++) {
    const a = rot + (i / 6) * TAU, cx = Math.cos(a), cy = Math.sin(a);
    stroke(g, [[x, y], [x + cx * r, y + cy * r]], P.line, [[0, 2.6], [1, 1.4]], 1, 2);
  }
  for (let i = 0; i < 6; i++) {
    const a = rot + (i / 6) * TAU, cx = Math.cos(a), cy = Math.sin(a);
    stroke(g, [[x, y], [x + cx * r * 0.95, y + cy * r * 0.95]], P.base, [[0, 1.5], [1, 0.6]], 1, 2);
    const bx = x + cx * r * 0.58, by = y + cy * r * 0.58;
    for (const t of [-1, 1]) { const b = a + t * 0.8; stroke(g, [[bx, by], [bx + Math.cos(b) * r * 0.3, by + Math.sin(b) * r * 0.3]], P.base, [[0, 1.1], [1, 0.5]], 1, 2); }
  }
  fillP(g, ellipsePts(x, y, r * 0.24, r * 0.24, 6, rot), P.shade);
}
/** Flower hair clip: daisy (default), blossom (5 notched petals) or hibiscus. */
function flowerClip(g, x, y, rot, p, art) {
  const pc = p.c1 != null ? p.c1 : 0xffffff, cc = p.c2 != null ? p.c2 : 0xffd35c;
  const P = pal(pc), PC = pal(cc), PL = pal(0x7fcf8a);
  // two leaves tucked behind
  for (const s of [-1, 1]) {
    const lf = xf(closed([[0, 0, 1], [5, -3], [11, -2], [15, 1, 1], [10, 3.6], [4, 3]], 4), x, y, rot + (s > 0 ? 2.5 : 3.5));
    cel(g, lf, PL, { w: 0.8, u: 0.4, f: 0.82 });
  }
  if (art === 'hibiscus') {
    for (let i = 0; i < 5; i++) {
      const a = rot + (i / 5) * TAU - Math.PI / 2;
      const pet = xf(closed([[0, 0], [3.6, -3.8], [8, -8.8], [11.6, -7.2], [12.8, -2], [12, 3.2], [8.4, 6.4], [3.6, 3.6]], 4), x, y, a);
      cel(g, pet, P, { w: 0.95, u: 0.5, f: 0.84, ax: 0.2, ay: 0.4 });
    }
    fillP(g, ellipsePts(x, y, 4, 4, 10), shadeOf(pc, 0.7), 0.9);
    stroke(g, [[x, y], [x + 5, y - 7], [x + 9, y - 11]], shadeOf(pc, 0.6), [[0, 1.4], [1, 1]], 1);
    for (const [u, v] of [[9, -11], [10.6, -9.4], [7.6, -12.4]]) fillP(g, ellipsePts(x + u, y + v, 1.2, 1.2, 6), cc);
    return;
  }
  if (art === 'blossom') {
    for (let i = 0; i < 5; i++) {
      const a = rot + (i / 5) * TAU - Math.PI / 2;
      const pet = xf(closed([[0, 0], [-3.6, -3.4], [-4.6, -7.6], [-2, -9.6], [0, -8.2, 1], [2, -9.6], [4.6, -7.6], [3.6, -3.4]], 4), x, y, a);
      cel(g, pet, P, { w: 0.9, u: 0.45, f: 0.85 });
    }
    fillP(g, ellipsePts(x, y, 3.2, 3.2, 10), PC.base);
    for (let i = 0; i < 5; i++) { const a = rot + (i / 5 + 0.1) * TAU; fillP(g, ellipsePts(x + Math.cos(a) * 4.2, y + Math.sin(a) * 4.2, 0.8, 0.8, 6), PC.shade); }
    return;
  }
  // daisy: 10 slim petals round a domed centre
  for (let i = 0; i < 10; i++) {
    const a = rot + (i / 10) * TAU;
    const pet = xf(closed([[2.4, 0], [6, -1.9], [10.6, -1.6], [11.6, 0], [10.6, 1.6], [6, 1.9]], 3), x, y, a);
    cel(g, pet, P, { w: 0.75, u: 0.35, f: 0.86 });
  }
  cel(g, ellipsePts(x, y, 4.4, 4.2, 14), PC, { w: 0.85, u: 0.4, f: 0.78 });
}
/** Butterfly (two-tone wings, plum body, antennae) at (x, y); k scales, negative k mirrors. */
function butterfly(g, x, y, k, rot, c, accent) {
  const T = (pts) => xf(pts, x, y, rot, k, Math.abs(k));
  const P = pal(c), PA = pal(accent != null ? accent : mix(c, 0xffffff, 0.55));
  const up = closed([[0.8, -1], [3, -9], [9, -14], [15, -13], [16.4, -7], [12.6, -1.6], [6, 1.6]], 5);
  const lo = closed([[0.8, 1], [6, 2.4], [11, 6], [10.4, 11.6], [5.6, 12.6], [2, 8]], 5);
  for (const W of [mirX(lo), lo, mirX(up), up]) cel(g, T(W), P, { w: 0.9, u: 0.45, f: 0.84 });
  for (const s of [-1, 1]) {
    fillP(g, T(closed([[s * 5, -4], [s * 9, -10], [s * 13, -9.4], [s * 12, -4.6]], 4)), PA.base, 0.95);
    fillP(g, T(ellipsePts(s * 6.4, 7.4, 2, 2.4, 10)), PA.base, 0.95);
  }
  const body = T(closed([[0, -7], [1.3, -3], [1.2, 6], [0, 9.6], [-1.2, 6], [-1.3, -3]], 3));
  ink(g, [body], 0x3a1a33, 0.7, 0.3); fillP(g, body, PLUM);
  for (const s of [-1, 1]) stroke(g, T([[0, -6.6], [s * 2, -11], [s * 4.6, -13]]), PLUM, [[0, 0.9], [1, 0.6]], 1);
}

// ====================================================================== NECKLACES (WORLD units, upper container)
// Neck x +-7.5 between y -362 (jaw) and -338 (base); the chain leaves the neck
// at (+-9.5, -339) and drapes to the pendant at (0, -317) (GEO.pendant).
// Necklines of every dress run lower (world -307..-311), so everything sits on skin.
const NECK = { y0: -339.5, hw: 9.8, pend: -318 };
function chainCP(hw = NECK.hw, y0 = NECK.y0, dip = NECK.pend - NECK.y0) {
  return [[-hw, y0], [-hw * 0.86, y0 + dip * 0.5], [-hw * 0.48, y0 + dip * 0.9], [0, y0 + dip], [hw * 0.48, y0 + dip * 0.9], [hw * 0.86, y0 + dip * 0.5], [hw, y0]];
}
/** Necklace p into a new Graphics (world units). */
export function drawNecklace(p, id) {
  const art = artOf(id);
  const g = new PIXI.Graphics();
  const c1 = p.c1;
  switch (p.style) {
    case 'ribbon': {
      // velvet choker round the neck + a little bow (silk) or a charm
      const P = pal(c1);
      const band = closed([[-8.6, -345.2], [-4, -344.2], [0, -343.8], [4, -344.2], [8.6, -345.2], [8.8, -341.4], [4, -340.2], [0, -339.8], [-4, -340.2], [-8.8, -341.4]], 3);
      cel(g, band, P, { w: 0.85, u: 0.45, f: 0.9 });
      if (art === 'drop') {
        stroke(g, [[0, -340.4], [0, -336]], metalPal(SILVER).line, [[0, 0.7], [1, 0.7]], 0.9);
        gemAt(g, 'drop', 0, -333.4, 2.4, mix(c1, 0xffffff, 0.35));
      } else {
        drawBow(g, 0, -342, 0.3, 0, P, { tails: true });
        if (art === 'heart') { stroke(g, [[0, -340], [0, -335.6]], P.line, [[0, 0.6], [1, 0.6]], 0.9); gemAt(g, 'heart', 0, -333, 2.2, GOLD); }
      }
      break;
    }
    case 'heart': {
      // locket on a fine chain
      const M = metalPal(c1 != null ? metalFor(c1) === GOLD ? c1 : c1 : GOLD), hc = p.c2 != null ? p.c2 : 0xf76d8e;
      strap(g, chainCP(), M, 0.55, 1, 4);
      cel(g, ellipsePts(0, NECK.pend + 0.4, 1.3, 1.3, 8), M, { w: 0.6, u: 0.3, flat: true });
      const HP = pal(hc);
      if (art === 'mic') {
        // Mic Drop: a tiny pop-star microphone - silver mesh ball on a candy handle with a gold collar
        const y0 = NECK.pend, MS = metalPal(SILVER);
        cel(g, closed([[-1.9, y0 + 6], [1.9, y0 + 6], [1.15, y0 + 13.2], [0, y0 + 14], [-1.15, y0 + 13.2]], 3), HP, { w: 0.85, u: 0.4, f: 0.8 });
        cel(g, closed([[-2.3, y0 + 5.4, 1], [2.3, y0 + 5.4, 1], [2.1, y0 + 7.4, 1], [-2.1, y0 + 7.4, 1]], 2), M, { w: 0.6, u: 0.3, flat: true });
        cel(g, ellipsePts(0, y0 + 3.2, 3.3, 3.1, 16), MS, { w: 0.8, u: 0.4, f: 0.78 });
        for (const k of [-1, 1]) softLine(g, [[-2.4, y0 + 3.2 + k * 1.3], [0, y0 + 3.6 + k * 1.3], [2.4, y0 + 3.2 + k * 1.3]], MS.shade, 0.7, 0.9);
        softLine(g, [[0, y0 + 0.4], [0.4, y0 + 3.4], [0, y0 + 6]], MS.shade, 0.7, 0.9);
        gemAt(g, 'heart', 0, y0 + 10, 1.5, mix(hc, 0xffffff, 0.55));
        break;
      }
      const h = heartPts(0, NECK.pend + 5.8, 5);
      cel(g, h, { ...HP, line: M.line }, { w: 0.9, u: 0.45, f: 0.8 });
      // locket rim + hinge seam
      softLine(g, heartPts(0, NECK.pend + 5.8, 3.6).slice(15, 27), HP.shade, 0.9, 0.9);

      break;
    }
    case 'pearls': {
      const P = pal(c1);
      const cp = open(chainCP(10.4, -340, 22.5), 6);
      const n = 11;
      const L = [0]; for (let i = 1; i < cp.length; i++) L.push(L[i - 1] + Math.hypot(cp[i][0] - cp[i - 1][0], cp[i][1] - cp[i - 1][1]));
      const tot = L[L.length - 1];
      let j = 0;
      for (let k = 0; k < n; k++) {
        const d = ((k + 0.5) / n) * tot; while (j < L.length - 2 && L[j + 1] < d) j++;
        const u = (d - L[j]) / (L[j + 1] - L[j] || 1), x = lerp(cp[j][0], cp[j + 1][0], u), y = lerp(cp[j][1], cp[j + 1][1], u);
        const r = 1.55 + 0.35 * Math.sin((k / (n - 1)) * Math.PI);
        cel(g, ellipsePts(x, y, r, r, 10), P, { w: 0.6, u: 0.3, f: 0.74 });
        fillP(g, ellipsePts(x - r * 0.3, y - r * 0.35, r * 0.3, r * 0.3, 6), P.light, 0.6);
      }
      if (art === 'shell') shellPts(g, 0, NECK.pend + 6.4, 3.6, pal(mix(c1, 0xffc9d9, 0.5)));
      break;
    }
    case 'gem': {
      const M = metalPal(metalFor(c1));
      strap(g, chainCP(), M, 0.55, 1, 4);
      const y = NECK.pend + 1.6;
      if (art === 'cascade' || (p.sparkle && art === '')) for (const s of [-1, 1]) { gemAt(g, 'round', s * 4.9, NECK.pend - 1.6, 1.25, c1); gemAt(g, 'round', s * 8.3, NECK.pend - 8, 1.05, c1); }
      cel(g, ellipsePts(0, NECK.pend, 1.2, 1.2, 8), M, { w: 0.6, u: 0.3, flat: true });
      if (art === 'star') cel(g, starPts(0, y + 4.4, 5.4, 2.7, 0), gemPal(c1), { w: 0.85, u: 0.45, f: 0.8 });
      else if (art === 'comet') {
        for (let i = 0; i < 3; i++) stroke(g, [[1 + i * 1.4, y + 4.4 - i * 1.6], [8 + i * 2.2, y - 2.4 - i * 2.6]], i === 1 ? 0xff9ad5 : 0x8fb8ff, [[0, 1.9 - i * 0.3], [1, 0.2]], 0.85);
        cel(g, starPts(0, y + 4.4, 5, 2.5, -0.2), gemPal(c1), { w: 0.85, u: 0.45, f: 0.8 });
      } else if (art === 'icicle') {
        const ic = closed([[-2, y], [2, y], [1.2, y + 7], [0, y + 12, 1], [-1.2, y + 7]], 3);
        cel(g, ic, gemPal(c1), { w: 0.8, u: 0.4, f: 0.8 });
        fillP(g, [[-1, y + 1], [0, y + 1], [0, y + 8], [-0.6, y + 6.4]], 0xffffff, 0.55);
      } else if (art === 'moon') {
        gemAt(g, 'oval', 0, y + 4.6, 4, c1);
        const m = []; for (let i = 0; i <= 8; i++) { const a = lerp(0.35, 1.65, i / 8) * Math.PI; m.push([2.2 * Math.cos(a), 2.2 * Math.sin(a)]); } for (let i = 0; i <= 8; i++) { const a = lerp(1.55, 0.45, i / 8) * Math.PI; m.push([0.9 + 1.7 * Math.cos(a), 1.7 * Math.sin(a)]); }
        fillP(g, xf(m, 0.4, y + 4.4, -0.3), 0xffffff, 0.7);
      } else if (art === 'sun') {
        for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; stroke(g, [[Math.cos(a) * 4.4, y + 4.4 + Math.sin(a) * 4.4], [Math.cos(a) * 6.4, y + 4.4 + Math.sin(a) * 6.4]], M.base, [[0, 1.5], [1, 0.3]], 1, 2); }
        gemAt(g, 'round', 0, y + 4.4, 3.8, c1);
      } else gemAt(g, p.sparkle ? 'diamond' : 'drop', 0, y + 4.8, p.sparkle ? 4.6 : 3.9, c1);
      break;
    }
    case 'royalgem': {
      // Heart of the Kingdom: a gold collar set with small stones, a framed heart and a tiny crown
      const gold = p.c2 != null ? p.c2 : 0xffd35c, M = metalPal(gold);
      strap(g, chainCP(10.2, -340, 20), M, 1.1, 1, 4);
      const cp = chainCP(10.2, -340, 20);
      for (const i of [1, 2, 4, 5]) gemAt(g, 'round', cp[i][0], cp[i][1] + 0.4, 1.3, p.c1);
      cel(g, heartPts(0, NECK.pend + 5.6, 7), M, { w: 0.9, u: 0.45, f: 0.86 });
      gemAt(g, 'heart', 0, NECK.pend + 5.6, 5, p.c1);
      const cr = closed([[-3, NECK.pend - 1, 1], [-3.6, NECK.pend - 5, 1], [-1.4, NECK.pend - 3, 1], [0, NECK.pend - 6, 1], [1.4, NECK.pend - 3, 1], [3.6, NECK.pend - 5, 1], [3, NECK.pend - 1, 1]], 2);
      cel(g, cr, M, { w: 0.7, u: 0.35, flat: true });
      break;
    }
    default: {
      const M = metalPal(GOLD);
      strap(g, chainCP(), M, 0.55, 1, 4);
      gemAt(g, 'round', 0, NECK.pend + 3, 2.6, c1 != null ? c1 : 0xff8fc7);
    }
  }
  return g;
}
function shellPts(g, x, y, r, P) {
  const pts = [[x, y + r * 0.9]];
  for (let i = 0; i <= 8; i++) { const a = Math.PI * (1.08 + (i / 8) * 0.84); pts.push([x + Math.cos(a) * r * 1.2, y + 0.2 * r + Math.sin(a) * r * 1.05 - (i % 2 ? 0 : r * 0.12)]); }
  const sh = closed(pts, 3);
  cel(g, sh, P, { w: 0.8, u: 0.4, f: 0.84 });
  for (let i = 1; i < 5; i++) { const a = Math.PI * (1.08 + (i / 5) * 0.84); softLine(g, [[x, y + r * 0.7], [x + Math.cos(a) * r * 0.95, y + 0.2 * r + Math.sin(a) * r * 0.85]], P.shade, 0.8, 0.9); }
}

// ====================================================================== BAGS + WAND (WORLD units)
/** Centre of the closed 'grip' fist of the L or R arm (world units), as character.js draws it. */
export function gripPoint(side, key = 'grip') {
  const a = (ARMS[key] || ARMS.grip)[side], s = side === 'L' ? -1 : 1, A = armData(a);
  const w = A.sp[A.sp.length - 1], w0 = A.sp[A.sp.length - 3];
  const ang = Math.atan2(w[1] - w0[1], w[0] - w0[0]) - Math.PI / 2 + s * -0.1;
  const d = 8.4; // fist centre along the hand (1.05 x 8)
  return [w[0] - Math.sin(ang) * d, w[1] + Math.cos(ang) * d];
}

/** Bag p hanging from the right grip fist (drawn BEHIND the arm, so the fist closes over the handle). */
export function drawBag(p, id) {
  const art = artOf(id);
  const g = new PIXI.Graphics();
  const [gx, gy] = gripPoint('R');
  const T = (pts) => move(pts, gx, gy);
  const BK = 1.35; // larger than life (chibi prop scale) so the bag still reads on 90-110 px battle figures (scaled about the grip)
  const c1 = p.c1, c2 = p.c2;
  const P = art === 'metal' ? metalPal(c1) : pal(c1);
  switch (p.style) {
    case 'tote': {
      if (art === 'cloud') {
        // cloud pouch: puffy scalloped body on a short loop
        strap(g, T([[-6, 12], [-4, 4], [0, 0.5], [4, 4], [6, 12]]), P, 1.5, 1, 4);
        const body = T(closed([[-11, 15], [-7, 11.2], [-2, 12], [2, 9.4], [7.6, 11.2], [11, 14.8], [13.2, 19.6], [12.4, 25.6], [8, 29.6], [0, 30.6], [-8, 29.6], [-12.6, 25.6], [-13.6, 19.6]], 4));
        cel(g, body, P, { w: 1.05, u: 0.6, f: 0.86 });
        for (const s of [-1, 1]) softLine(g, T([[s * 4, 19.4], [s * 2.4, 20.6], [s * 1, 19.4]]), P.line, 0.9, 0.8);
        fillP(g, T(ellipsePts(-6.6, 23, 2, 1.2, 8)), 0xff9ec0, 0.55); fillP(g, T(ellipsePts(6.6, 23, 2, 1.2, 8)), 0xff9ec0, 0.55);
        softLine(g, T([[-1.4, 22.8], [0, 23.8], [1.4, 22.8]]), P.line, 0.8, 0.8);
        break;
      }
      const basket = art === 'basket' || art === 'straw';
      const body = T(closed(basket
        ? [[-11.6, 11, 1], [11.6, 11, 1], [12.6, 26], [11, 31.4], [6, 33], [-6, 33], [-11, 31.4], [-12.6, 26]]
        : [[-10.4, 10, 1], [10.4, 10, 1], [12.4, 29.6], [11.4, 33.4], [8, 34.4], [-8, 34.4], [-11.4, 33.4], [-12.4, 29.6]], 4));
      // handles: a back one (shade) and a front one, meeting in the fist
      strap(g, T([[-5.4, 11], [-5.2, 4], [-2, 0.4], [1, 0]]), { base: P.shade, line: P.line }, 1.5, 1, 4);
      cel(g, body, P, { w: 1.05, u: 0.6, f: 0.88 });
      strap(g, T([[5.6, 11], [5.4, 4], [2, 0.4], [-1, 0]]), P, 1.6, 1, 4);
      if (basket) {
        const W = art === 'straw' ? pal(0xe8c88a) : P;
        for (let y = 15; y < 32; y += 3.4) softLine(g, T([[-11.4, y], [0, y + 0.6], [11.4, y]]), W.shade, 1.1, 0.9);
        for (let x = -8; x <= 8; x += 4) softLine(g, T([[x, 12], [x * 1.05, 31.6]]), W.shade, 0.8, 0.55);
        if (art === 'basket') {
          // red gingham napkin peeking out
          const nap = T(closed([[-9, 11.6], [-6, 6.4], [-2, 9.6], [3, 6], [7.4, 9.4], [9, 11.6]], 3));
          ink(g, [nap], 0x9a2a3e, 0.8, 0.4); fillP(g, nap, 0xf2f0f0);
          for (const x of [-6, -2, 2.4, 6]) stroke(g, T([[x, 7.6], [x, 11.4]]), 0xe0485e, [[0, 1.2], [1, 1.2]], 0.8);
        } else {
          const rb = T([[-12, 15.6], [0, 16.4], [12, 15.6]]);
          stroke(g, rb, 0xff7aa8, [[0, 2.8], [1, 2.8]], 1);
          drawBow(g, gx - 6, gy + 15.6, 0.22, -0.1, pal(0xff7aa8), { tails: true });
        }
      } else {
        fillP(g, T([[-10.4, 10], [10.4, 10], [10.7, 13], [-10.7, 13]]), P.shade, 0.9);
        if (art === 'pocket') {
          const pk = T(closed([[-6.4, 20, 1], [6.4, 20, 1], [6.2, 28.6], [0, 29.6], [-6.2, 28.6]], 3));
          cel(g, pk, { base: P.shade, shade: shadeOf(P.shade, 0.9), line: P.line }, { w: 0.7, u: 0.3, flat: true });
          gemAt(g, 'heart', gx, gy + 18.4, 2, 0xffd35c);
        } else if (art === 'knit') {
          for (let x = -8; x <= 8; x += 3.2) softLine(g, T([[x, 14.4], [x * 1.08, 32.6]]), P.shade, 1.2, 0.85);
          gemAt(g, 'heart', gx + 0.4, gy + 23, 3.6, 0xff7a9c);
        } else gemAt(g, 'heart', gx + 0.4, gy + 22, 4, lum(c1) > 0.75 ? 0xff8fb8 : 0xfff6fa);
      }
      break;
    }
    case 'purse': {
      const cc = c2 != null ? c2 : 0xffd35c, M = metalPal(cc);
      if (art === 'shell') {
        strap(g, T([[-7, 12], [-5, 4], [0, 0.4], [5, 4], [7, 12]]), metalPal(0xfdf6ee), 1.0, 1, 4);
        shellPts(g, gx, gy + 21, 11, P);
        for (const x of [-5, 0, 5]) cel(g, T(ellipsePts(x, 29.6 - Math.abs(x) * 0.2, 1.6, 1.6, 8)), pal(0xfdf6ee), { w: 0.5, u: 0.25, f: 0.75 });
        break;
      }
      // the unicorn hangs lower on a longer frame strap so the fist never hides her horn (else she reads as a cat)
      const oy = p.horn ? 8 : 0, Tb = (pts) => move(pts, gx, gy + oy);
      strap(g, T([[-8, 10.6 + oy], [-7, 3.6 + oy * 0.7], [-2, 0.3], [2, 0.3], [7, 3.6 + oy * 0.7], [8, 10.6 + oy]]), M, 0.9, 1, 4);
      if (p.horn) for (const s of [-1, 1]) cel(g, Tb(closed([[s * 6, 10.8], [s * 10.4, 4.6, 1], [s * 11.6, 11.4]], 3)), P, { w: 0.85, u: 0.4, flat: true });
      const body = Tb(closed([[-11, 10.6], [0, 9.2], [11, 10.6], [13.2, 18], [12.4, 25.4], [7.4, 29.6], [0, 30.4], [-7.4, 29.6], [-12.4, 25.4], [-13.2, 18]], 4));
      cel(g, body, P, { w: 1.05, u: 0.6, f: 0.86 });
      // kiss-lock frame + clasp
      strap(g, Tb([[-11.4, 11], [-6, 9.8], [0, 9.4], [6, 9.8], [11.4, 11]]), M, 1.3, 1, 4);
      if (!p.horn) for (const s of [-1, 1]) cel(g, Tb(ellipsePts(s * 1.5, 7.4, 1.5, 1.6, 8)), M, { w: 0.6, u: 0.3, flat: true });
      if (p.horn) {
        // sleepy unicorn face, a candy mane tuft and a gold horn
        for (const s of [-1, 1]) softLine(g, Tb([[s * 5.6 - 2.4, 18.4], [s * 5.6, 20], [s * 5.6 + 2.4, 18.4]]), PLUM, 1.0, 0.95);
        for (const s of [-1, 1]) fillP(g, Tb(ellipsePts(s * 8, 22.2, 2.1, 1.3, 8)), 0xff8fae, 0.55);
        softLine(g, Tb([[-1.2, 23.6], [0, 24.4], [1.2, 23.6]]), PLUM, 0.8, 0.8);
        for (const [u, v, r] of [[-9, 12.6, 0.4], [-5, 11.4, 0.1]]) cel(g, Tb(xf(closed([[0, 0], [3, -1.6], [4.6, 1.4], [2.4, 4.4], [-0.4, 3.2]], 3), u, v, r)), pal(cc), { w: 0.7, u: 0.35, f: 0.8 });
        const horn = Tb(closed([[-2.2, 9.6], [2.2, 9.6], [0.4, 0.8, 1], [-0.4, 0.8, 1]], 2));
        cel(g, horn, metalPal(GOLD), { w: 0.75, u: 0.35, flat: true });
        softLine(g, Tb([[-1.4, 7], [1.2, 6]]), metalPal(GOLD).shade, 0.8, 1); softLine(g, Tb([[-0.9, 4.4], [0.8, 3.6]]), metalPal(GOLD).shade, 0.7, 1);
      } else if (art === 'studs') {
        for (const [u, v] of [[-6, 17], [6, 17], [0, 23], [-6.6, 24.6], [6.6, 24.6]]) cel(g, Tb(starPts(u, v, 2, 1, 0)), pal(cc), { w: 0.5, u: 0.25, flat: true });
      } else gemAt(g, 'heart', gx, gy + oy + 19.6, 3.2, cc);
      break;
    }
    case 'heartbag': {
      const hy = 22;
      strap(g, T([[-6.4, 13.6], [-5.4, 5], [0, 0.4], [5.4, 5], [6.4, 13.6]]), { base: P.shade, line: P.line }, 1.4, 1, 4);
      const h = T(heartPts(0, hy, 12.6, -0.04, 32));
      cel(g, h, P, { w: 1.05, u: 0.6, f: 0.86 });
      softLine(g, T(heartPts(0, hy + 0.6, 9.6, -0.04, 32)).slice(17, 30), P.shade, 1.1, 0.9);
      if (art === 'rose') {
        const RP = pal(0xff6f91);
        cel(g, T(ellipsePts(5, 25.6, 3.6, 3.2, 12)), RP, { w: 0.7, u: 0.35, f: 0.82 });
        softLine(g, T([[3.4, 25.2], [5, 24.2], [6.4, 25.4], [5, 26.8], [4, 25.8]]), RP.line, 0.8, 0.9);
        cel(g, T(xf(closed([[0, 0, 1], [3, -1.6], [5.6, 0, 1], [3, 1.4]], 3), 7.6, 28.6, 0.5)), pal(0x6fbf7a), { w: 0.5, u: 0.25, flat: true });
      } else {
        const clasp = T(closed([[-2.4, 12.4, 1], [2.4, 12.4, 1], [2.4, 15.6, 1], [-2.4, 15.6, 1]], 2));
        cel(g, clasp, metalPal(GOLD), { w: 0.7, u: 0.35, flat: true });
      }
      break;
    }
    case 'clutch': {
      // envelope clutch on a short wrist strap
      const rot = -0.06;
      strap(g, T([[-1, 0], [3.4, 4], [5.6, 9.2]]), { base: P.shade, line: P.line }, 1.1, 1, 4);
      const body = T(xf(closed([[-13.2, 8.6, 1], [13.2, 8.6, 1], [13.2, 22.6, 1], [-13.2, 22.6, 1]], 2), 0, 0, rot));
      cel(g, body, P, { w: 1.0, u: 0.6, f: 0.9 });
      const flap = T(xf(closed([[-13.2, 8.6, 1], [13.2, 8.6, 1], [12.4, 10.6], [1.2, 18.2], [-1.2, 18.2], [-12.4, 10.6]], 3), 0, 0, rot));
      cel(g, flap, { base: mix(P.base, 0xffffff, art === 'metal' ? 0.12 : 0.08), shade: P.shade, line: P.line }, { w: 0.9, u: 0.5, f: 0.9, ay: 0.1 });
      if (art === 'stars') for (const [u, v, r] of [[-8, 16, 1.6], [8.6, 19.6, 1.3], [-4, 20.4, 1], [9.6, 13, 1], [-10, 11.4, 0.9]]) motif(g, 'stars', gx + u, gy + v, r, 0xffe08a, null, 0.2);
      gemAt(g, 'diamond', gx + 0.6, gy + 17.6, 2.3, lum(c1) < 0.35 ? 0xffe08a : art === 'metal' ? 0xfff6e0 : mix(c1, 0xffffff, 0.55));
      break;
    }
    case 'comet': {
      const tail = c2 != null ? c2 : 0xffe08a;
      for (let i = 0; i < 3; i++) stroke(g, T([[3 + i * 2, 18 - i * 3], [12 + i * 5, 9 - i * 5], [22 + i * 7, 3 - i * 7]]), i ? mix(tail, 0xffffff, 0.35) : tail, [[0, 4.6 - i * 1.2], [1, 0.2]], 0.8 - i * 0.18);
      strap(g, T([[0, 9.4], [0, 4], [0, 0]]), pal(mix(c1, 0xffffff, 0.45)), 1.0, 1, 3);
      const st = T(starPts(0, 22.4, 13.6, 7.2, 0.1));
      cel(g, st, P, { w: 1.05, u: 0.6, f: 0.86 });
      cel(g, T(starPts(0, 22.8, 6.2, 3.3, 0.1)), pal(tail), { w: 0.7, u: 0.35, f: 0.84 });
      break;
    }
    default: {
      strap(g, T([[-6, 12], [0, 0], [6, 12]]), P, 1.4, 1, 4);
      cel(g, T(ellipsePts(0, 22, 12, 11, 20)), P, { w: 1.0, u: 0.6 });
    }
  }
  g.pivot.set(gx, gy); g.position.set(gx, gy); g.scale.set(BK);
  return g;
}

/** Star wand in the left grip fist (raised layer, drawn before the arm so the fist closes over it). Container pivots at the grip. */
export function drawWand(p, key = 'grip') {
  const c = new PIXI.Container();
  const g = new PIXI.Graphics(); c.addChild(g);
  const [gx, gy] = gripPoint('L', key);
  // held low: tilted out at ~47 deg; held up beside her head: nearly upright, star above her shoulder
  const a = key === 'gripUp' ? 0.4 : 0.82, ux = -Math.sin(a), uy = -Math.cos(a);
  const at = (d, n = 0) => [gx + ux * d - uy * n, gy + uy * d + ux * n];
  const SP = pal(0xfff0f7), sc = 0xff8fc7;
  strap(g, [at(-15), at(60)], { base: SP.base, line: pal(sc).line }, 2.1, 1, 2);
  stroke(g, [at(-15), at(-11)], pal(sc).base, [[0, 2], [1, 2]], 1, 2);
  // a little ribbon tied under the star
  drawBow(g, ...at(57), 0.3, -a, pal(sc), { tails: true });
  const [sx, sy] = at(72);
  const P = pal(p.c1 != null ? p.c1 : 0xffd35c);
  cel(g, starPts(sx, sy, 14.2, 7.4, -a * 0.6), P, { w: 1.05, u: 0.6, f: 0.84 });
  // two small flat twinkles (c1, no white)
  for (const [dx, dy, r] of [[14, -12, 3.4], [-13, -14, 2.4]]) { const q = r * 0.24; fillP(g, [[sx + dx, sy + dy - r], [sx + dx + q, sy + dy - q], [sx + dx + r * 0.8, sy + dy], [sx + dx + q, sy + dy + q], [sx + dx, sy + dy + r], [sx + dx - q, sy + dy + q], [sx + dx - r * 0.8, sy + dy], [sx + dx - q, sy + dy - q]], mix(P.base, 0xffffff, 0.25), 0.95); }
  c.pivot.set(gx, gy); c.position.set(gx, gy);
  return c;
}

// ====================================================================== WINGS (ROOT units around GEO.wingsAt)
/** Wings around (0,0) = the point between the shoulder blades; span within x +-104, y -168..+70. */
export function drawWings(p, id) {
  const art = artOf(id);
  const c = new PIXI.Container();
  const g = new PIXI.Graphics(); c.addChild(g);
  if (p.phoenix || p.gold) {
    const fire = !!p.phoenix;
    const c1 = p.c1;
    const back = fire ? 0xd8361e : mix(c1, 0xf3c04f, 0.42), mid = fire ? c1 : mix(c1, 0xf3c04f, 0.12), front = fire ? (p.c2 != null ? p.c2 : 0xffe08a) : mix(c1, 0xffffff, 0.55);
    const lineC = fire ? 0xa8281a : mix(shadeOf(c1, 0.5, 0.2, 14), 0xb07a2a, 0.5);
    for (const s of [-1, 1]) {
      const S = (pts) => pts.map((q) => [q[0] * s, q[1]]);
      // three feather rows, each ONE shape with a scalloped / flame-tipped lower edge
      const row = (tips, topArc, k) => {
        const pts = topArc.slice();
        tips.forEach(([x, y], i) => {
          if (i) { const [px, py] = tips[i - 1]; pts.push([(px + x) / 2 + (fire ? 4 : 2), (py + y) / 2 - (fire ? 10 : 7) * k]); }
          pts.push([x, y, fire ? 1 : 0]);
        });
        pts.push([8, 6]);
        return closed(S(pts), 4);
      };
      // phoenix: tall flame wings; angel: a rounder arch that spreads out sideways
      const r1 = fire
        ? row([[104, -120], [104, -86], [100, -50], [90, -14], [74, 20], [54, 48], [32, 62], [14, 40]], [[6, -6], [20, -54], [52, -112], [86, -148], [102, -150], [104, -134]], 1)
        : row([[106, -98], [104, -68], [98, -38], [88, -8], [72, 20], [52, 44], [30, 56], [14, 36]], [[6, -6], [22, -50], [48, -98], [74, -126], [96, -132], [107, -116]], 1);
      const r2 = fire
        ? row([[92, -110], [88, -78], [80, -46], [66, -14], [48, 14], [28, 30], [12, 18]], [[6, -6], [24, -60], [56, -112], [88, -136], [96, -126]], 0.85)
        : row([[94, -92], [90, -64], [80, -36], [66, -10], [48, 14], [28, 28], [12, 16]], [[6, -6], [24, -56], [52, -100], [80, -120], [94, -110]], 0.85);
      const r3 = fire
        ? row([[80, -116], [70, -92], [56, -70], [40, -48], [22, -28], [10, -10]], [[6, -10], [30, -70], [60, -114], [86, -132], [88, -124]], 0.7)
        : row([[80, -98], [68, -80], [54, -62], [38, -44], [22, -26], [10, -10]], [[6, -10], [28, -64], [56, -102], [80, -116], [86, -108]], 0.7);
      cel(g, r1, { base: back, shade: shadeOf(back, 0.88), line: lineC }, { w: 1.1, u: 0.6, f: 0.95 });
      cel(g, r2, { base: mid, shade: shadeOf(mid, 0.9), line: lineC }, { w: 1.0, u: 0.5, f: 0.95 });
      cel(g, r3, { base: front, shade: shadeOf(front, 0.92), line: lineC }, { w: 0.95, u: 0.45, f: 0.95 });
      // a few feather quills (row 1 / 2)
      for (const [x, y, x2, y2] of [[60, -60, 96, -88], [56, -36, 92, -46], [50, -14, 82, -8], [40, 8, 64, 26]]) softLine(g, S([[x, y], [x2, y2]]), shadeOf(back, 0.75), 1.2, 0.7);
    }
  } else {
    // fairy wings: two translucent panes per side, a light inner pane and veins
    const c1 = p.c1, P = pal(c1);
    const lineC = art === 'twilight' ? shadeOf(c1, 0.5, 0.2, 14) : mix(P.line, 0x8a5fc0, 0.25);
    const accent = art === 'leaf' ? 0xfff3b0 : art === 'twilight' ? 0x3a2f6e : 0xffffff;
    for (const s of [-1, 1]) {
      const S = (pts) => pts.map((q) => [q[0] * s, q[1]]);
      const up = closed(S([[4, -4], [16, -46], [46, -102], [80, -132], [100, -126], [104, -96], [90, -56], [56, -22]]), 5);
      const lo = closed(S([[4, 2], [36, 8], [70, 26], [84, 56], [70, 74], [42, 64], [18, 34]]), 5);
      for (const [W, k] of [[up, 0], [lo, 1]]) {
        ink(g, [W], lineC, 1.0, 0.5);
        fillP(g, W, k ? mix(c1, 0xffffff, 0.2) : c1, 0.62);
        const [x0, y0, x1, y1] = bbox(W), ax = s > 0 ? x0 : x1, ay = k ? y0 : y1;
        fillP(g, W.map((q) => [ax + (q[0] - ax) * 0.7 + s * 8, ay + (q[1] - ay) * 0.7 + (k ? 6 : -10)]), mix(c1, accent, 0.45), 0.4);
      }
      for (const v of [[[6, -6], [40, -50], [84, -110]], [[8, -6], [52, -40], [96, -84]], [[8, 2], [44, 18], [72, 52]]]) softLine(g, S(v), lineC, 1.2, 0.45);
      if (art === 'twilight') for (const [x, y] of [[72, -100], [86, -84], [56, 40]]) motif(g, 'stars', s * x, y, 3, 0xfff3c0, null, 0.2);
      else for (const [x, y, r] of [[86, -112, 3.4], [96, -100, 2.2], [64, 52, 2.6]]) fillP(g, ellipsePts(s * x, y, r, r, 10), mix(c1, accent, 0.6), 0.75);
    }
  }
  return c;
}

// ====================================================================== COSMIC ORBIT (ROOT units)
/**
 * Cosmic Orbit: a ringed planet floating beside her head with three small
 * moons on tilted orbits. Returns { c, moons } (c already placed in root units).
 */
export function drawOrbit(p) {
  const c = new PIXI.Container();
  c.position.set(-74, -404);
  const behind = new PIXI.Container(), front = new PIXI.Container();
  const planet = new PIXI.Graphics();
  const ca = p.c1 != null ? p.c1 : 0x9bd7f5, cb = p.c2 != null ? p.c2 : 0xff8fc7;
  const PP = pal(ca), RG = metalPal(0xffd35c);
  const R = 15;
  const ring = (a0, a1) => { const q = []; for (let i = 0; i <= 18; i++) { const a = lerp(a0, a1, i / 18); q.push(xf([[Math.cos(a) * R * 1.75, Math.sin(a) * R * 0.5]], 0, 1, -0.22)[0]); } return q; };
  stroke(planet, ring(Math.PI, TAU), RG.line, [[0, 4.6], [1, 4.6]], 1, 2);
  stroke(planet, ring(Math.PI, TAU), RG.shade, [[0, 3], [1, 3]], 1, 2);
  cel(planet, ellipsePts(0, 0, R, R, 28), PP, { w: 1.0, u: 0.6, f: 0.82 });
  fillP(planet, closed([[-12.6, -3], [0, -5.4], [12.8, -6.6], [14, -2.4], [0, -0.6], [-13.8, 1.4]], 3), cb, 0.8);
  fillP(planet, closed([[-11, 6.6], [0, 5], [11.6, 3.6], [10, 7.8], [0, 9.4], [-8.6, 10.4]], 3), mix(cb, ca, 0.5), 0.7);
  stroke(planet, ring(0, Math.PI), RG.line, [[0, 4.8], [1, 4.8]], 1, 2);
  stroke(planet, ring(0, Math.PI), RG.base, [[0, 3.2], [1, 3.2]], 1, 2);
  const paths = [{ rx: 34, ry: 10, rot: -0.3 }, { rx: 26, ry: 15, rot: 0.6 }, { rx: 30, ry: 8, rot: 0.15 }];
  const moons = paths.map((o, i) => {
    const m = new PIXI.Graphics();
    const col = [ca, cb, 0xfff3b0][i % 3];
    if (i === 1) cel(m, ellipsePts(0, 0, 3.6, 3.6, 12), pal(col), { w: 0.7, u: 0.35, f: 0.8 });
    else cel(m, starPts(0, 0, 5, 2.6, 0), pal(col), { w: 0.75, u: 0.35, f: 0.82 });
    m.meta = o;
    front.addChild(m);
    return m;
  });
  c.addChild(behind, planet, front);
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
    m.scale.set(0.8 + ((Math.sin(a) + 1) / 2) * 0.3);
    const L = m.parent && m.parent.parent && m.parent.parent.moonLayers;
    if (L) { const want = Math.sin(a) < 0 ? L.behind : L.front; if (m.parent !== want) want.addChild(m); }
  });
}

// ====================================================================== BUTTERFLIES / STAR RING (ROOT units)
export function drawButterfly(color, accent) {
  const g = new PIXI.Graphics();
  butterfly(g, 0, 0, 0.78, 0, color, accent);
  return g;
}
export function drawOrbitStar(col) {
  const g = new PIXI.Graphics();
  const R = rand(8.5, 11);
  cel(g, starPts(0, 0, R, R * 0.52, rand(-0.3, 0.3)), pal(col), { w: 0.9, u: 0.5, f: 0.82 });
  return g;
}
/**
 * Butterfly Swarm / Ring of Stars. Butterflies flutter in figure-8 loops at
 * her sides (never across the face); the star ring circles her at chest
 * height, passing BEHIND her on the far half. Returns state for updateFlyers().
 */
export function buildFlyers(front, back, p, kind, id) {
  const art = artOf(id);
  const list = [];
  const [cx, cy] = GEO.specialsAt;
  if (kind === 'orbit') {
    const RX = 96, RY = 18, TILT = 11;
    // a faint continuous track: far half behind her, near half in front
    for (const [lay, a0] of [[back, Math.PI], [front, 0]]) {
      if (!lay) continue;
      const tr = new PIXI.Graphics();
      const q = []; for (let i = 0; i <= 24; i++) { const u = a0 + (i / 24) * Math.PI; q.push([cx + Math.cos(u) * RX, cy + Math.sin(u) * RY - Math.cos(u) * TILT]); }
      stroke(tr, q, mix(p.c1, 0xffffff, 0.3), [[0, 0.2], [0.15, 1.3], [0.85, 1.3], [1, 0.2]], a0 ? 0.35 : 0.5, 2);
      lay.addChild(tr);
    }
    const cols = art === 'candy' ? [p.c1, 0x8ee6c0, 0xffe08a, 0xb58fe8, 0x7fd3ff] : [p.c1];
    for (let i = 0; i < 7; i++) {
      const g = drawOrbitStar(cols[i % cols.length]);
      g.meta = { ph: (i / 7) * TAU, spin: rand(0.6, 1.2) * (i % 2 ? 1 : -1), RX, RY, TILT };
      front.addChild(g); list.push(g);
    }
  } else {
    const H = [-400, -306, -214, -150, -352];
    const tropical = art === 'tropical';
    for (let i = 0; i < 5; i++) {
      const col = tropical ? [p.c1, 0x3cc8b4, 0xffd35c, p.c1, 0x7fd3ff][i] : i === 4 ? mix(p.c1, 0xffffff, 0.35) : p.c1;
      const g = drawButterfly(col, tropical ? 0xfff3c0 : null);
      const h = H[i];
      g.meta = { side: i % 2 ? 1 : -1, ph: rand(0, TAU), speed: rand(0.55, 0.8), h, base: h < -280 ? 82 : 76, rx: rand(10, 16), ry: rand(10, 16), k: rand(0.9, 1.15) };
      front.addChild(g); list.push(g);
    }
  }
  return { list, front, back, kind };
}
export function updateFlyers(st, t) {
  const [cx, cy] = GEO.specialsAt;
  for (const g of st.list) {
    const m = g.meta;
    if (st.kind === 'orbit') {
      const a = (t / 1000) * 0.6 + m.ph;
      g.x = cx + Math.cos(a) * m.RX;
      g.y = cy + Math.sin(a) * m.RY - Math.cos(a) * m.TILT;
      const k = (Math.sin(a) + 1) / 2;
      g.scale.set(0.75 + 0.35 * k);
      g.alpha = 0.8 + 0.2 * k;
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

// ====================================================================== AURAS (ROOT units)
const sparkPts = (r) => { const q = r * 0.2; return [[0, -r], [q, -q], [r * 0.78, 0], [q, q], [0, r], [-q, q], [-r * 0.78, 0], [-q, -q]]; };
/** Glitter / sea / spotlight / moonbeam auras (twinkles), Heart Halo (hearts), Snow Shimmer (flakes). */
export function buildAura(root, p, id) {
  const art = artOf(id);
  const layer = new PIXI.Container();
  root.addChild(layer);
  const parts = [];
  const kind = p.shape || 'sparkle';
  const P = pal(p.c1);
  const add = (g, meta) => { g.meta = meta; layer.addChild(g); parts.push(g); };
  if (kind === 'heart') {
    const n = art === 'fan' ? 7 : 8;
    for (let i = 0; i < n; i++) {
      const g = new PIXI.Graphics();
      cel(g, heartPts(0, 0, art === 'fan' && i % 2 ? 5.4 : 7), i % 3 === 2 ? pal(mix(p.c1, 0xffffff, 0.4)) : P, { w: 0.95, u: 0.5, f: 0.8 });
      add(g, { kind: 'ring', ph: (i / n) * TAU });
    }
    for (let i = 0; i < 6; i++) {
      const g = new PIXI.Graphics();
      const r = rand(4.6, 7);
      cel(g, heartPts(0, 0, r), i % 2 ? pal(mix(p.c1, 0xffffff, 0.35)) : P, { w: 0.85, u: 0.45, f: 0.8 });
      add(g, { kind: 'rise', x: (i % 2 ? 1 : -1) * rand(70, 100), ph: i / 6, speed: rand(0.8, 1.2), sway: rand(0, 6) });
    }
  } else if (kind === 'flake') {
    const FP = { base: mix(p.c1, 0xffffff, 0.35), shade: p.c1, line: shadeOf(p.c1, 0.6, 0.2, 12) };
    for (let i = 0; i < 10; i++) {
      const g = new PIXI.Graphics();
      snowflake(g, 0, 0, rand(5.5, 8), FP, rand(0, 1), true);
      add(g, { kind: 'fall', x: (i % 2 ? 1 : -1) * rand(i % 3 ? 66 : 56, 104), ph: i / 10 + rand(0, 0.04), speed: rand(0.8, 1.25), sway: rand(0, 6), spin: rand(-1, 1) });
    }
  } else {
    const core = mix(p.c1, 0xffffff, 0.6);
    const n = art === 'bubbles' ? 10 : 12;
    for (let i = 0; i < n; i++) {
      const g = new PIXI.Graphics();
      const side = i % 2 ? 1 : -1;
      if (art === 'bubbles' && i % 2) {
        const r = rand(4, 7);
        stroke(g, open(ellipsePts(0, 0, r, r, 16).concat([ellipsePts(0, 0, r, r, 16)[0]]), 1), P.line, [[0, 0.8], [1, 0.8]], 0.7, 1);
        fillP(g, ellipsePts(0, 0, r, r, 16), mix(p.c1, 0xffffff, 0.4), 0.3);
        fillP(g, ellipsePts(-r * 0.38, -r * 0.38, r * 0.22, r * 0.16, 8, -0.7), 0xffffff, 0.85);
        add(g, { kind: 'rise', x: side * rand(64, 100), ph: i / n, speed: rand(0.7, 1.1), sway: rand(0, 6) });
        continue;
      }
      if (art === 'moon' && i % 4 === 1) {
        const m = []; for (let k = 0; k <= 10; k++) { const a = lerp(0.3, 1.7, k / 10) * Math.PI; m.push([7 * Math.cos(a), 7 * Math.sin(a)]); }
        for (let k = 0; k <= 10; k++) { const a = lerp(1.6, 0.4, k / 10) * Math.PI; m.push([3 + 5.4 * Math.cos(a), 5.4 * Math.sin(a)]); }
        cel(g, xf(m, 0, 0, -0.4), P, { w: 0.85, u: 0.45, f: 0.82 });
      } else {
        const r = rand(8, 13);
        ink(g, [sparkPts(r)], P.line, 0.8, 0.35);
        fillP(g, sparkPts(r), p.c1);
        fillP(g, sparkPts(r * 0.45), core);
      }
      const ty = rand(-450, -40);
      add(g, { kind: 'twinkle', x: side * rand(ty < -300 ? 62 : 54, 102), y: ty, ph: rand(0, TAU), speed: rand(0.7, 1.4) });
    }
  }
  return parts;
}
export function updateAura(parts, t) {
  const ringY = GEO.headTop - 6;
  for (const g of parts) {
    const m = g.meta;
    if (m.kind === 'ring') {
      const a = t / 1300 + m.ph;
      g.x = Math.cos(a) * 62;
      g.y = ringY + Math.sin(a) * 9;
      const front = (Math.sin(a) + 1) / 2;
      g.scale.set(0.75 + front * 0.35);
      g.alpha = 0.65 + front * 0.35;
    } else if (m.kind === 'rise') {
      const u = (t / 3600 * m.speed + m.ph) % 1;
      g.x = m.x + Math.sin(u * 7 + m.sway) * 8;
      g.y = -40 - u * 400;
      g.alpha = Math.sin(u * Math.PI);
      g.scale.set(0.7 + u * 0.5);
    } else if (m.kind === 'fall') {
      const u = (t / 4200 * m.speed + m.ph) % 1;
      g.x = m.x + Math.sin(u * 8 + m.sway) * 10;
      g.y = -460 + u * 450;
      g.alpha = Math.min(1, Math.sin(u * Math.PI) * 1.6);
      g.rotation = t / 900 * m.spin;
    } else {
      const k = Math.abs(Math.sin(t / 520 * m.speed + m.ph));
      g.x = m.x; g.y = m.y;
      g.scale.set(0.3 + k * 0.85);
      g.alpha = 0.4 + k * 0.6;
      g.rotation = t / 1500;
    }
  }
}
