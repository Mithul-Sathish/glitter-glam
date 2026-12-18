// WEBTOON outfit: the 7 dress styles with every deco, sleeves, the default
// camisole + shorts, bare-feet skin shapes and the shoes. World units (see the
// frame notes at the top of src/character.js). Ported from the approved
// prototype (scratchpad like/webtoon/proto.js).
//
// MATTE rule: cloth and shoes get one flat shade tone, never a white gloss.
//
// DRESS LAYERS (drawOutfit):
//   L.skirtBack  back pieces behind the legs (highlow back tier, ball
//                petticoat, tutu under-tulle) in a sway box pivoting at their top
//   L.legShade   the skirt's cast shadow on the legs
//   L.dress      bodice (+ tutu leotard) -> skirt sway box (skirt, folds, every
//                print, hem trims) -> details (belts, bows, collars, sashes)
// The two sway boxes shear about the waist (skew.x) so hems swish gently in the
// idle animation: drawOutfit returns out.update(t) and character.js calls it.
// Prints (decos) are flat, matte, placed in the skirt's (t, v) space with
// deterministic jitter; band prints (rainbow, prism, galaxy, dragonscale, ice)
// get a translucent fold shadow laid back over them so the skirt keeps its form.

import {
  clamp, lerp, mix, shadeOf, capSat, lum, clothPal, closed, open, xf, move, ellipsePts, fillP, ink, group, clip, stroke, motif,
} from './charink.js';
import { TORSO, legShape, armShape, spAt, ARM_W } from './charbody.js';

// ------------------------------------------------------------------ outfit
export function skirt(o) {
  // o: top, wt, hipY, wh, hem, ww, lobes, cx, tilt, belly, ht (hip x shift), pointy (tulle points instead of soft lobes)
  const { top, wt, hipY, wh, hem, ww, lobes = 4, cx = 2, tilt = -4, belly = 5 } = o;
  const hy = (x) => { const u = (x - cx) / ww; return hem + belly * (1 - u * u) + tilt * u * 0.5; };
  const pts = [[cx - wt, top, 1], [cx - wh, hipY]];
  if (o.mid) pts.push([cx - o.mid[1], o.mid[0]]);
  pts.push([cx - ww, hy(cx - ww) - 2, 1]);
  const valleys = [], pk = o.pointy ? 1 : 0;
  for (let i = 0; i < lobes; i++) {
    const xa = lerp(cx - ww, cx + ww, i / lobes), xb = lerp(cx - ww, cx + ww, (i + 1) / lobes), xm = (xa + xb) / 2;
    pts.push([xm, hy(xm) + (o.lobeD ?? 3), pk]);
    if (i < lobes - 1) { pts.push([xb, hy(xb) - (o.valD ?? 2.5), 1 - pk]); valleys.push([xb, hy(xb) - (o.valD ?? 2.5)]); }
  }
  pts.push([cx + ww, hy(cx + ww) - 2, 1]);
  if (o.mid) pts.push([cx + o.mid[1] + (o.ht || 0), o.mid[0]]);
  pts.push([cx + wh + (o.ht || 0), hipY - 2], [cx + wt, top - 1, 1]);
  const keys = [[top, wt], [hipY, wh]].concat(o.mid ? [[o.mid[0], o.mid[1]]] : [], [[hem, ww]]);
  // P(t, v): t in [-1, 1] across, v in [0, 1] waist -> hem. Every deco is placed in (t, v) so it follows the flare.
  const hw = (y) => { for (let i = 1; i < keys.length; i++) if (y <= keys[i][0] || i === keys.length - 1) { const a = keys[i - 1], b = keys[i]; return lerp(a[1], b[1], clamp((y - a[0]) / (b[0] - a[0]), 0, 1)); } return ww; };
  const P = (t, v) => { const y0 = lerp(top, hem, v), x = cx + t * hw(y0); return [x, lerp(top, hy(x), v)]; };
  return { pts: closed(pts, 6), valleys, hy, cx, top, ww, hem, P, hw };
}
// scatter a motif over a skirt surface on a staggered (t, v) grid; motifs shrink a little toward the waist
export function decoSurface(g, S, kind, c, c2, o = {}) {
  const rows = o.rows || 5, v0 = o.v0 ?? 0.22, v1 = o.v1 ?? 0.9;
  let k = 0;
  for (let r = 0; r < rows; r++) {
    const v = lerp(v0, v1, r / Math.max(1, rows - 1)), n = (o.cols || 5) + (r % 2), sz = (o.r || 3.4) * lerp(0.75, 1.1, v);
    for (let i = 0; i < n; i++) {
      const t = lerp(-0.86, 0.86, (i + (r % 2 ? 0 : 0.5)) / (n - (r % 2 ? 1 : 0)));
      if (Math.abs(t) > 0.92) continue;
      // deterministic jitter so prints never look like a stamped grid
      const jt = (((k * 53) % 7) - 3) * 0.022, jv = (((k * 29) % 5) - 2) * 0.014;
      const [x, y] = S.P(clamp(t + jt, -0.9, 0.9), v + jv); motif(g, kind, x, y, sz * (1 + (((k * 17) % 3) - 1) * 0.12), c, c2, ((k++ * 37) % 10) * 0.12 - 0.5);
    }
  }
}
export function foldShadows(cl, S, color, a = 1) {
  for (const v of S.valleys) {
    const tx = lerp(S.cx, v[0], 0.3), ty = S.top + 22;
    fillP(cl, closed([[v[0] - 6, v[1] + 4], [lerp(tx, v[0], 0.5) - 2.5, (ty + v[1]) / 2], [tx, ty, 1], [lerp(tx, v[0], 0.5) + 1, (ty + v[1]) / 2], [v[0] + 2, v[1] + 4]], 5), color, a);
  }
  // right side form shadow
  const r = S.ww, x0 = S.cx + r, yb = S.hy(x0);
  fillP(cl, closed([[x0 + 6, yb + 6], [x0 - 9, yb + 6], [S.cx + r * 0.55, S.top + 40], [S.cx + r * 0.35, S.top - 4], [x0 + 10, S.top - 4]], 5), color, a);
}

export function torsoSide(y, side) {
  // approx torso half width at y for bodice building
  const pts = TORSO.filter((p) => Math.sign(p[0]) === side);
  let best = pts[0];
  for (const p of pts) if (Math.abs(p[1] - y) < Math.abs(best[1] - y)) best = p;
  return best[0];
}

export function bodice(kind) {
  // closed key points (world). Sides follow the torso + 1.6
  const R = [[31.6, -303], [28.8, -289], [23.2, -268], [24.5, -258, 1]];
  const L = [[-24.5, -260, 1], [-23.6, -270], [-29.2, -291], [-32, -305]];
  let top;
  if (kind === 'square') top = [[-33, -315], [-17, -318, 1], [-16, -309], [0, -307.5], [15.5, -307], [16, -316, 1], [32, -313]];
  else if (kind === 'collar') top = [[-44, -318], [-34, -332], [-10, -340], [0, -337], [10, -339], [33, -330], [44, -314]];
  else if (kind === 'off') top = [[-33.5, -311], [-18, -313], [0, -311], [18, -310], [33.5, -308]];
  else if (kind === 'sweet') top = [[-29, -305], [-15, -313], [-2, -307, 1], [13, -311], [28, -303]];
  else top = [[-42, -317], [-36, -330], [-12, -340], [0, -340.5], [12, -339], [35, -328.5], [42, -314]];
  return closed(R.concat(L, top), 5);
}

/**
 * Fabric palette for a dress colour. Near-white fabric (ivory, snow, pearl)
 * takes its ink and its shade from the partner colour, so a white gown gets a
 * soft lilac / gold / rose line instead of a neon one and a gentle tinted
 * shadow instead of a deep saturated one.
 */
export function dressPal(c, partner) {
  const p = clothPal(c);
  if (lum(c) > 0.9 && partner != null) {
    const t = clothPal(partner);
    return { ...p, line: capSat(mix(t.line, p.line, 0.35), 0.5), shade: mix(c, shadeOf(partner, 0.92, 0), 0.42), light: mix(c, 0xffffff, 0.5) };
  }
  return p;
}

/** A container that shears about (px, py) for the skirt swish. */
function swayBox(parent, px, py) {
  const c = new PIXI.Container(); c.pivot.set(px, py); c.position.set(px, py); parent.addChild(c);
  return c;
}

/** Ribbon bow (two loops, two tails, a knot) at (bx, by); k scales it, tails = tail length. */
function bow(g, bx, by, pal, k = 1, tails = 20) {
  const P = (pts) => pts.map((p) => (p.length > 2 ? [bx + p[0] * k, by + p[1] * k, p[2]] : [bx + p[0] * k, by + p[1] * k]));
  const loopL = closed(P([[0, 0], [-12, -9], [-15, -2], [-10, 4]]), 5);
  const loopR = closed(P([[0, 0], [12, -8], [15, 0], [9, 4]]), 5);
  const tl = tails;
  const tailL = closed(P([[-1, 1], [-8, tl], [-3, tl - 2, 1], [1, tl + 2, 1], [2, 2]]), 4);
  const tailR = closed(P([[1, 1], [7, tl - 3], [10, tl - 6, 1], [13, tl - 2, 1], [3, 1]]), 4);
  const knot = closed(P([[-3, -3], [3, -3.5], [3.5, 3], [-3, 3.2]]), 4);
  ink(g, [tailL, tailR, loopL, loopR, knot], pal.line, 1.1, 0.6);
  for (const s of [tailL, tailR, loopL, loopR]) fillP(g, s, pal.base);
  fillP(g, knot, pal.shade);
  stroke(g, P([[-3, -1], [-10, -3]]), pal.shade, [[0, 1.2], [1, 0.2]]);
  stroke(g, P([[3, -1], [10, -2]]), pal.shade, [[0, 1.2], [1, 0.2]]);
}
function belt(g, pal, y0 = -271, y1 = -262, a = 1) {
  const b = closed([[-24.5, y0, 1], [0, y0 + 1], [24.5, y0 + 2, 1], [25.5, y1 + 1, 1], [0, y1], [-25, y1 - 1, 1]], 4);
  ink(g, [b], pal.line, 1.0, 0.5); fillP(g, b, pal.base, a);
  // one soft shade under the far edge so the band reads round
  fillP(g, closed([[12, y1 - 2.4], [25, y1 - 1.6], [25.4, y1 + 0.8, 1], [12, y1 + 0.2, 1]], 3), pal.shade, 0.8);
}
/** scalloped hem lace (trim colour) with eyelets, clipped to the skirt; depth 16 (gown) or deeper. */
export function laceHem(g, S, dp, dp2, depth = 16) {
  // a band of lace in the trim colour: scalloped arches along its top edge, a row of eyelets (the dress colour
  // showing through), tiny lace flowers between them, a picot stitch line; it follows the hem of the skirt
  const lcl = clip(g, [S.pts]);
  const n = Math.max(12, Math.round(S.ww / 4.6)), key = [];
  const X = (i) => lerp(S.cx - S.ww - 2, S.cx + S.ww + 2, i / n);
  for (let i = 0; i <= n; i++) {
    key.push([X(i), S.hy(X(i)) - depth + 1.2, 1]);
    if (i < n) { const xm = (X(i) + X(i + 1)) / 2; key.push([xm, S.hy(xm) - depth - 2.6]); }
  }
  const top = open(key, 4);
  fillP(lcl, top.concat([[S.cx + S.ww + 30, 20], [S.cx - S.ww - 30, 20]]), dp2.base, 0.96);
  const det = new PIXI.Graphics(); g.addChild(det);
  for (let i = 0; i < n; i++) {
    const xm = (X(i) + X(i + 1)) / 2, y = S.hy(xm);
    if (Math.abs(xm - S.cx) > S.ww - 3) continue;
    // eyelet under each arch, a tiny flower between the arches lower down
    det.beginFill(dp.base, 0.9); det.drawEllipse(xm, y - depth + 4.2, 1.5, 1.8); det.endFill();
    if (depth > 12 && i < n - 1 && Math.abs(X(i + 1) - S.cx) < S.ww - 4) motif(det, 'petals', X(i + 1), S.hy(X(i + 1)) - depth * 0.42, 2.6, dp2.shade, dp.base, i * 0.7);
    if (depth > 20) { det.beginFill(dp.base, 0.7); det.drawEllipse(xm, y - depth * 0.18, 1.0, 1.1); det.endFill(); }
  }
  const q = []; for (let i = 0; i <= 16; i++) { const x = lerp(S.cx - S.ww + 2, S.cx + S.ww - 2, i / 16); q.push([x, S.hy(x) - depth + 7.4]); }
  stroke(lcl, q, dp2.shade, [[0, 0.6], [1, 0.6]], 0.8, 2);
}

export const DRESS_STYLES = ['aline', 'mini', 'highlow', 'gown', 'ball', 'mermaid', 'tutu'];
/**
 * The dress into layers { skirtBack, legShade, dress } (world units).
 * eq.dress = item.p ({ style, c1, c2, deco }) or null (default camisole + shorts).
 * Returns { sleeves, update(t) }: drawSleeve() reads sleeves on each arm,
 * update(t) (ms) swishes the skirt.
 */
export function drawOutfit(layers, eq, sp, legs) {
  if (!eq.dress) return drawBasics(layers, sp, legs);
  const d0 = eq.dress;
  const d = { ...d0, style: DRESS_STYLES.includes(d0.style) ? d0.style : 'aline', c1: d0.c1 != null ? d0.c1 : 0xff9ec8, c2: d0.c2 != null ? d0.c2 : mix(d0.c1 != null ? d0.c1 : 0xff9ec8, 0xffffff, 0.5) };
  const dp = dressPal(d.c1, d.c2), dp2 = dressPal(d.c2, d.c1);
  const out = { sleeves: null };
  const style = d.style, deco = d.deco || 'none';
  const L = layers;
  let S, kindTop, swing = 3; // swing: hem travel (world units) of the idle swish
  if (style === 'aline' && deco === 'lace') {
    kindTop = 'round'; out.sleeves = { type: 'puff34', pal: dp, cuff: dp2 };
    S = skirt({ top: -266, wt: 23, hipY: -232, wh: 35, hem: -118, ww: 56, lobes: 5, belly: 5 });
  } else if (style === 'aline') {
    kindTop = 'square'; out.sleeves = { type: 'puff', pal: dp, cuff: dp2 };
    S = skirt({ top: -266, wt: 23, hipY: -234, wh: 36, hem: -146, ww: 60, lobes: 4, belly: 6 });
  } else if (style === 'mini') {
    kindTop = 'collar'; out.sleeves = { type: 'short', pal: dp, stripe: d.c2 };
    S = skirt({ top: -266, wt: 23, hipY: -232, wh: 35.5, hem: -170, ww: 45, lobes: 3, belly: 4, lobeD: 1.5, valD: 1.2 });
    swing = 2.6;
  } else if (style === 'highlow') {
    kindTop = 'off'; out.sleeves = { type: 'off', pal: dp, bare: true, ruffle: true };
    S = skirt({ top: -266, wt: 23, hipY: -234, wh: 36, hem: -170, ww: 52, lobes: 4, belly: -26, tilt: -2, lobeD: 2.5 });
  } else if (style === 'gown') {
    kindTop = 'sweet'; out.sleeves = { type: 'strap', pal: dp };
    S = skirt({ top: -266, wt: 23, hipY: -232, wh: 35.5, mid: [-150, 31], ht: 1, hem: -3, ww: 76, lobes: 5, belly: 3, tilt: -3, lobeD: 3, valD: 4 });
    swing = 3.6;
  } else if (style === 'ball') {
    // princess ball gown: off-shoulder bodice, huge bell skirt to the floor, petticoat scallops peeking out
    kindTop = 'off'; out.sleeves = { type: 'off', pal: dp, bare: true };
    S = skirt({ top: -266, wt: 23, hipY: -244, wh: 44, mid: [-200, 72], hem: -9, ww: 92, lobes: 6, belly: 6, tilt: -3, lobeD: 3.5, valD: 3.5 });
    swing = 3.4;
  } else if (style === 'mermaid') {
    // fitted through hips + thighs, narrowest just above the knee, then a fishtail flare with soft godet folds
    kindTop = 'sweet'; out.sleeves = { type: 'strap', pal: dp };
    S = skirt({ top: -266, wt: 23, hipY: -232, wh: 36, mid: [-112, 25], ht: 1, hem: -3, ww: 64, lobes: 7, belly: 2, tilt: -3, lobeD: 3.5, valD: 3.5 });
    swing = 2.4;
  } else {
    // tutu dress: sleeveless round-neck leotard + three layers of puffed tulle that bell OUT from the hip
    // (top c1, middle a paler c1, under c2), each peeking a little below and beside the one in front
    kindTop = 'round'; out.sleeves = null;
    S = skirt({ top: -268, wt: 23, hipY: -257, wh: 44, mid: [-236, 58], hem: -212, ww: 67, lobes: 9, belly: 2, tilt: 0, lobeD: 2.8, valD: 2.4 });
    swing = 1.4;
  }
  // ---------- back pieces (behind the legs), in their own sway box
  let bk = null;
  if (style === 'highlow') {
    const B = skirt({ top: -238, wt: 34, hipY: -200, wh: 42, hem: -24, ww: 70, lobes: 6, belly: 5, tilt: -3, lobeD: 3, valD: 3 });
    bk = swayBox(L.skirtBack, B.cx, B.top);
    // long back tier in c2 with ONE soft shadow tone near the legs (no stripes)
    const lin = mix(dp2.base, dp.base, 0.18);
    group(bk, [B.pts], lin, mix(dp.line, dp2.line, 0.3), 1.4, 1.0);
    const cl = clip(bk, [B.pts]);
    fillP(cl, closed([[-24, -200], [24, -200], [30, -120], [26, -50], [0, -40], [-26, -50], [-28, -120]], 6), shadeOf(lin, 0.9, 0.04), 0.8);
    fillP(cl, closed([[-80, -210], [80, -210], [72, -165], [0, -150], [-72, -165]], 5), shadeOf(lin, 0.86, 0.06));
    for (const t of [-0.5, 0.1, 0.62]) { const a = B.P(t * 0.7, 0.35), b = B.P(t, 0.97); stroke(cl, [a, [lerp(a[0], b[0], 0.5) + 2, lerp(a[1], b[1], 0.5)], b], shadeOf(lin, 0.86, 0.06), [[0, 0.3], [0.6, 3], [1, 1.6]], 0.9); }
  }
  if (style === 'ball') {
    // petticoat in c2: a scalloped ruffle peeking ~6 below the hem
    const B = skirt({ top: -240, wt: 40, hipY: -200, wh: 68, hem: -5, ww: 96, lobes: 12, belly: 6, tilt: -3, lobeD: 2.6, valD: 2.2 });
    bk = swayBox(L.skirtBack, B.cx, B.top);
    group(bk, [B.pts], dp2.base, dp2.line, 1.3, 0.9);
  }
  if (style === 'tutu') {
    // under-layer of tulle in c2: wider, lower, finer points -> the layered "pancake" read
    const B = skirt({ top: -264, wt: 28, hipY: -256, wh: 50, mid: [-232, 66], hem: -201, ww: 77, lobes: 13, belly: 2, tilt: 0, lobeD: 2.4, valD: 2.2 });
    bk = swayBox(L.skirtBack, B.cx, B.top);
    group(bk, [B.pts], dp2.base, mix(dp2.line, dp2.base, 0.25), 1.2, 0.8);
    const cl = clip(bk, [B.pts]);
    fillP(cl, closed([[40, -262], [90, -262], [90, -190], [44, -190]], 2), dp2.shade, 0.7);
  }
  // ---------- skirt cast shadow on legs
  const legShapes = legs.map((l) => legShape(l));
  let castCol = sp.shade;
  if (style === 'tutu') {
    // ballet tights in a soft tint of the trim colour: a short tutu over long bare legs read as
    // unfinished. Own outline + one form shade on the far side of each leg; shoes draw over the feet.
    const tc = mix(d.c2, 0xffffff, lum(d.c2) > 0.8 ? 0.4 : 0.6), tp = clothPal(tc);
    const tshapes = legShapes.concat(footSkins(legs));
    group(L.legShade, tshapes, tp.base, mix(tp.line, sp.line, 0.35), 1.45, 1.1);
    const tcl = clip(L.legShade, tshapes);
    for (const l of legs) {
      const i0 = Math.round(0.18 * (l.sp.length - 1));
      const off = l.side > 0 ? 6 : 4.5;
      stroke(tcl, l.sp.slice(i0).map((q) => [q[0] + off, q[1]]), tp.shade, [[0, 1.5], [0.5, 4], [1, 2.4]], 0.85, 2);
      const k = l.knee; // soft knee crease
      stroke(tcl, [[k[0] - 3, k[1] + 2], [k[0] + 1, k[1] + 4.5], [k[0] + 4, k[1] + 2.5]], tp.shade, [[0, 0.2], [0.5, 1], [1, 0.2]], 0.7);
    }
    castCol = tp.shade;
  }
  const lc = clip(L.legShade, legShapes);
  fillP(lc, move(S.pts, 2, 7), castCol);
  // ---------- bodice (+ tutu leotard: the bodice continues under the tulle with high-cut leg openings)
  const bod = bodice(kindTop);
  const bshapes = [bod];
  if (style === 'tutu') bshapes.unshift(closed([[-28, -262, 1], [28.5, -262, 1], [33, -242], [37, -231, 1], [27, -217], [15, -206.5], [5, -202], [-3, -202], [-13, -206.5], [-24, -217], [-33, -231, 1], [-30, -246]], 5));
  group(L.dress, bshapes, dp.base, dp.line, 1.4, 1.1);
  const bcl = clip(L.dress, bshapes);
  // bodice form shadow on the right + under the bust
  fillP(bcl, closed([[40, -330], [21, -318], [17, -296], [19, -270], [30, -262], [44, -300]], 5), dp.shade);
  fillP(bcl, closed([[-22, -300], [-4, -294], [20, -297], [21, -290], [0, -287], [-22, -293]], 4), dp.shade, 0.6);
  if (style === 'tutu') fillP(bcl, closed([[-40, -236], [40, -236], [40, -196], [-40, -196]], 2), dp.shade, 0.8);
  // ---------- skirt (sways)
  const sk = swayBox(L.dress, S.cx, S.top);
  if (style === 'tutu') {
    // middle tulle layer between the c2 under-layer and the top layer
    const M = skirt({ top: -266, wt: 25, hipY: -257, wh: 47, mid: [-234, 62], hem: -206, ww: 72, lobes: 11, belly: 2, tilt: 0, lobeD: 2.6, valD: 2.3 });
    const mc = mix(d.c1, 0xffffff, 0.38);
    group(sk, [M.pts], mc, mix(dp.line, mc, 0.3), 1.2, 0.8);
    const mcl = clip(sk, [M.pts]);
    fillP(mcl, closed([[38, -262], [90, -262], [90, -190], [42, -190]], 2), shadeOf(mc, 0.86, 0.06), 0.8);
  }
  group(sk, [S.pts], dp.base, style === 'tutu' ? mix(dp.line, dp.base, 0.2) : dp.line, 1.4, 1.1);
  const cl = clip(sk, [S.pts]);
  if (style === 'tutu') {
    // stiff tulle: no hanging folds, just the far-side shade and gathers radiating from the waist
    fillP(cl, closed([[S.cx + 40, S.top - 4], [S.cx + 80, S.top - 4], [S.cx + 80, S.hem + 10], [S.cx + 36, S.hem + 10]], 3), dp.shade);
    // sheer edge: tulle is thinner (lighter) toward the hem
    const he = []; for (let i = 0; i <= 12; i++) he.push(S.P(lerp(-1.1, 1.1, i / 12), 0.8));
    fillP(cl, he.concat([[S.cx + 90, -150], [S.cx - 90, -150]]), dp.light, 0.45);
    for (let i = 0; i < 9; i++) { const t = lerp(-0.85, 0.85, i / 8); stroke(cl, [S.P(t * 0.55, 0.12), S.P(t * 0.85, 0.55), S.P(t, 0.86)], dp.shade, [[0, 0.3], [0.5, 1.5], [1, 0.2]], 0.8); }
  } else foldShadows(cl, S, dp.shade);
  const skd = new PIXI.Graphics(); // skirt details that sway with it
  const det = new PIXI.Graphics(); // bodice details (belts, bows, collars) - drawn last, never sway
  // waist seam
  stroke(det, [[-23.5, -266], [0, -265], [24, -264]], dp.line, [[0, 0.3], [0.5, 1.1], [1, 0.3]], 0.6);
  if (style === 'aline' && deco !== 'lace') {
    belt(det, dp2);
    bow(det, 16, -266, dp2);
    // frill at the square neckline
    stroke(det, [[-16, -308.5], [0, -306.5], [15.5, -306]], dp2.base, [[0, 2.2], [1, 2.2]], 1);
    // hem trim
    const hemPts = []; for (let i = 0; i <= 24; i++) { const x = lerp(S.cx - S.ww + 3, S.cx + S.ww - 3, i / 24); hemPts.push([x, S.hy(x) - 4]); }
    stroke(skd, hemPts, dp2.base, [[0, 1.6], [1, 1.6]], 0.9, 2);
  }
  if (style === 'aline' && deco === 'lace') {
    // lace hem band (trim colour scallops with eyelets)
    const n = 14, band = [];
    for (let i = 0; i <= n; i++) { const x = lerp(S.cx - S.ww + 1, S.cx + S.ww - 1, i / n); band.push([x, S.hy(x) - 9]); }
    const sc = [];
    for (let i = 0; i < n; i++) {
      const xa = lerp(S.cx - S.ww + 1, S.cx + S.ww - 1, i / n), xb = lerp(S.cx - S.ww + 1, S.cx + S.ww - 1, (i + 1) / n), xm = (xa + xb) / 2;
      sc.push([xa, S.hy(xa) + 1.5, 1], [xm, S.hy(xm) + 5.5]);
    }
    sc.push([S.cx + S.ww - 1, S.hy(S.cx + S.ww) + 1.5, 1]);
    const lace = closed(band.map((p, i) => (i === 0 || i === n ? [p[0], p[1], 1] : p)).concat(sc.reverse()), 4);
    ink(skd, [lace], dp2.line, 1.0, 0.6); fillP(skd, lace, dp2.base);
    for (let i = 0; i < n; i++) { const x = lerp(S.cx - S.ww + 4, S.cx + S.ww - 4, (i + 0.5) / n); skd.beginFill(dp2.shade); skd.drawEllipse(x, S.hy(x) - 2, 1.4, 1.6); skd.endFill(); }
    // peter pan collar
    for (const s of [-1, 1]) {
      const col = closed([[s * 1, -338], [s * 12, -336], [s * 20, -330], [s * 18, -322], [s * 8, -320], [s * 1, -328, 1]], 5);
      ink(det, [col], dp2.line, 1.1, 0.6); fillP(det, col, dp2.base);
    }
    // buttons
    for (const y of [-314, -300, -286]) { det.beginFill(dp2.base); det.drawCircle(0.8, y, 1.9); det.endFill(); det.beginFill(dp2.line, 0.6); det.drawCircle(1.3, y + 0.5, 0.7); det.endFill(); }
    // belt in the dress's own deep tone
    fillP(det, closed([[-24.5, -270, 1], [24.5, -268, 1], [25, -262, 1], [-25, -264, 1]], 2), dp.line, 0.9);
  }
  if (style === 'mini') {
    // white collar + zip + two sporty side stripes running from the bodice down the skirt
    for (const s of [-1, 1]) {
      const col = closed([[s * 1, -338], [s * 10, -339], [s * 16, -333], [s * 12, -324, 1], [s * 3, -330]], 5);
      ink(det, [col], mix(dp.line, 0xcfd8e6, 0.5), 1.0, 0.6); fillP(det, col, 0xffffff);
    }
    stroke(det, [[0.5, -331], [1, -300], [1.5, -268]], dp.line, [[0, 1.2], [1, 1.2]], 0.8);
    det.beginFill(0xf2f2f7); det.drawRoundedRect(-1.2, -312, 4.4, 7, 1.6); det.endFill();
    const sideL = [[-31.5, -302], [-28, -284], [-23.8, -267]], sideR = [[31.5, -301], [28, -283], [23.5, -265]];
    const sc = clip(sk, [S.pts]);
    for (const sdp of [sideL, sideR]) {
      const s = Math.sign(sdp[0][0]);
      stroke(det, sdp.map((p) => [p[0] - s * 4.2, p[1]]), 0xffffff, [[0, 2.4], [1, 2.6]], 1, 6);
      stroke(det, sdp.map((p) => [p[0] - s * 8.6, p[1]]), 0xffffff, [[0, 2.0], [1, 2.2]], 1, 6);
      for (const [t, w0, w1] of [[0.83, 2.6, 3.4], [0.64, 2.2, 3.0]]) {
        const q = []; for (let i = 0; i <= 6; i++) q.push(S.P(s * t, (i / 6) * 1.05));
        stroke(sc, q, 0xffffff, [[0, w0], [1, w1]], 1, 2);
      }
    }
    // waistband
    fillP(det, closed([[-24, -270, 1], [24, -268, 1], [24.5, -263, 1], [-24.5, -265, 1]], 2), dp.shade, 0.9);
  }
  if (style === 'highlow') {
    // ruffled bardot flounce over the bust: one soft band with a wavy lower edge and gathers
    const top = [[-34, -317], [-18, -316], [0, -314], [18, -313], [34, -312]];
    const bandPts = [];
    const nb = 9;
    for (let i = 0; i <= nb; i++) { const x = lerp(-34, 34, i / nb); bandPts.push([x, -299 + (i % 2 ? 3 : 0) + Math.abs(x) * 0.05, i % 2 ? 0 : 1]); }
    const band = closed(top.map((p, i) => (i === 0 || i === top.length - 1 ? [p[0], p[1], 1] : p)).concat(bandPts.reverse()), 4);
    ink(det, [band], dp.line, 1.1, 0.8); fillP(det, band, mix(dp.light, dp.base, 0.45));
    const bcl2 = clip(L.dress, [band]);
    for (let i = 1; i < nb; i += 2) { const x = lerp(-34, 34, i / nb); stroke(bcl2, [[x + 0.5, -314], [x + 1.2, -306], [x + 0.6, -296]], dp.base, [[0, 0.3], [0.7, 3.4], [1, 2.2]], 0.85); }
    fillP(bcl2, closed([[14, -322], [40, -322], [40, -290], [18, -290]], 2), dp.base, 0.55);
    // sash
    belt(det, dp2, -271, -262);
  }
  if (style === 'gown') {
    // lace hem + neckline lace edge + sash with a bow and long tails
    laceHem(sk, S, dp, dp2, deco === 'lace' ? 28 : 16);
    stroke(det, [[-29, -304.5], [-15, -312], [-2, -306], [13, -310], [28, -302.5]], dp2.base, [[0, 2.4], [1, 2.4]], 1, 6);
    if (deco === 'lace') for (let i = 0; i < 7; i++) { const x = lerp(-24, 23, i / 6), y = -306 - Math.abs(Math.sin((x + 2) / 16 * Math.PI)) * 4; det.beginFill(dp2.base); det.drawEllipse(x, y + 2.6, 1.6, 1.5); det.endFill(); }
    belt(det, dp2, -272, -262);
    bow(det, -14, -266, dp2, 1, 36);
  }
  if (style === 'mermaid') {
    // flare seam at the knee + godet folds in the fishtail
    const sy = -118, sv = (sy - S.top) / (S.hem - S.top);
    stroke(skd, [S.P(-1, sv), [S.cx, sy + 3], S.P(1, sv)], dp.line, [[0, 0.3], [0.5, 1.0], [1, 0.3]], 0.6);
    for (const t of [-0.55, -0.1, 0.35, 0.75]) { const a = S.P(t * 0.5, 0.62), b = S.P(t, 0.99); fillP(cl, closed([[a[0], a[1], 1], [b[0] - 4, b[1] + 3], [b[0] + 3, b[1] + 3]], 3), dp.shade); }
  }
  if (style === 'tutu') {
    // satin waistband in the trim colour
    fillP(det, closed([[-24, -272, 1], [24, -270, 1], [24.5, -264, 1], [-24.5, -266, 1]], 2), dp2.base);
    stroke(det, [[-24, -265.5], [0, -264.6], [24.5, -263.6]], dp2.line, [[0, 0.4], [0.5, 0.8], [1, 0.4]], 0.6);
  }
  if (style === 'ball') {
    // pick-up swags: 3 soft drapes gathered at the hip line
    for (const t of [-0.55, 0, 0.55]) { const a = S.P(t * 0.6, 0.12), b = S.P(t * 0.9, 0.55); stroke(cl, [a, [lerp(a[0], b[0], 0.5) + 3, lerp(a[1], b[1], 0.5)], b], dp.shade, [[0, 0.4], [0.5, 3.2], [1, 0.3]], 0.9); }
    belt(det, dp2, -272, -263);
    if (deco === 'lace') laceHem(sk, S, dp, dp2, 24);
  }
  // ---------- surface decos (placed in the skirt's (t, v) space, clipped to the skirt)
  drawDeco(sk, S, d, dp, dp2, style, deco);
  sk.addChild(skd);
  L.dress.addChild(det);

  // ---------- idle swish: the skirt shears about the waist, the back tier follows a beat later
  const TAU = Math.PI * 2;
  const k = swing / Math.max(40, S.hem - S.top);
  const kb = bk ? swing * 0.8 / 200 : 0;
  out.update = (t) => {
    const a = Math.sin((t / 2300) * TAU);
    sk.skew.x = a * k;
    if (bk) bk.skew.x = Math.sin(((t - 260) / 2300) * TAU) * kb;
    if (style === 'tutu') sk.scale.x = 1 + Math.sin((t / 1150) * TAU) * 0.007;
  };
  return out;
}

/** Bardot band round the upper arm: both edges bow toward the hand (a band wrapped on a cylinder), soft gathers. */
function offBand(g, A, p, ruffle) {
  const N = A.sp.length - 1;
  const frame = (t) => {
    const i = clamp(Math.round(t * N), 1, N - 1), a = A.sp[i - 1], b = A.sp[i + 1], c = A.sp[i];
    let tx = b[0] - a[0], ty = b[1] - a[1]; const dd = Math.hypot(tx, ty) || 1; tx /= dd; ty /= dd;
    return { c, tx, ty, w: ARM_W(t) + 2.4 };
  };
  const at = (F, u, along) => [F.c[0] - F.ty * F.w * u + F.tx * along, F.c[1] + F.tx * F.w * u + F.ty * along];
  const T = frame(0.11), B = frame(0.27);
  const pts = [];
  for (let k = 0; k <= 4; k++) { const u = lerp(-1, 1, k / 4); pts.push([...at(T, u, 2.2 * (1 - u * u) - 1), k === 0 || k === 4 ? 1 : 0]); }
  const nb = ruffle ? 6 : 4;
  for (let k = 0; k <= nb; k++) {
    const u = lerp(1, -1, k / nb), bump = ruffle && k % 2 ? 1.8 : 0;
    pts.push([...at(B, u * (1 + (ruffle ? 0.08 : 0)), 3.2 * (1 - u * u) + bump), k === 0 || k === nb ? 1 : (ruffle && k % 2 === 0 ? 1 : 0)]);
  }
  const band = closed(pts, 4);
  ink(g, [band], p.line, 1.2, 0.8); fillP(g, band, ruffle ? mix(p.light, p.base, 0.45) : p.base);
  // under-side shade + 2 gathers from the top edge
  const lo = []; for (let k = 0; k <= 4; k++) { const u = lerp(-0.9, 0.9, k / 4); lo.push(at(B, u, 3.2 * (1 - u * u) - 1.8)); }
  stroke(g, lo, p.shade, [[0, 0.4], [0.5, 2.4], [1, 0.4]], 0.85);
  for (const u of [-0.35, 0.4]) stroke(g, [at(T, u, 2.2 * (1 - u * u)), at(frame(0.19), u * 1.05, 2.4 * (1 - u * u))], ruffle ? p.base : p.shade, [[0, 1.2], [1, 0.2]], 0.8);
}

export function drawSleeve(g, A, sl, side) {
  if (!sl) return;
  const p = sl.pal;
  if (sl.type === 'puff' || sl.type === 'puff34') {
    const sh = A.a.sh, e = spAt(A, 0.28);
    const dx = e[0] - sh[0], dy = e[1] - sh[1], d = Math.hypot(dx, dy), ux = dx / d, uy = dy / d, nx = -uy, ny = ux;
    const P = (u, v) => [sh[0] + ux * u + nx * v, sh[1] + uy * u + ny * v];
    // puff: ~1.6x the arm width (smaller when the arm is raised so it never reads as a water-wing)
    const k = A.a.up ? 0.78 : 0.9;
    const puff = closed([P(-7, -7 * k), P(2, -14 * k), P(d * 0.6, -15 * k), P(d + 1, -11.5 * k), P(d + 2.5, 0, 0), P(d + 1, 11.5 * k), P(d * 0.6, 14 * k), P(2, 13 * k), P(-6, 8 * k)], 5);
    const shapes = [puff];
    let long = null;
    if (sl.type === 'puff34') long = armShape(A, 0.2, 0.8, 1.6);
    if (long) shapes.unshift(long);
    ink(g, shapes, p.line, 1.3, 0.9);
    for (const s of shapes) fillP(g, s, p.base);
    stroke(g, [P(d * 0.3, -9), P(d * 0.62, -10.5)], p.shade, [[0, 0.3], [0.5, 1.6], [1, 0.3]], 0.9);
    stroke(g, [P(d * 0.25, 6), P(d * 0.8, 8)], p.shade, [[0, 0.3], [0.5, 2.6], [1, 0.3]], 0.9);
    // gathered cuff band
    const c1 = P(d + 1, -12 * k), c2 = P(d + 1, 12 * k);
    stroke(g, [c1, P(d + 2.6, 0), c2], sl.cuff ? sl.cuff.base : p.shade, [[0, 2.4], [1, 2.4]], 1, 4);
    if (long && !A.a.back) {
      const w = spAt(A, 0.8), w0 = spAt(A, 0.74);
      const ang = Math.atan2(w[1] - w0[1], w[0] - w0[0]);
      const cw = ARM_W(0.8) + 2.4; const cuff = xf(closed([[-2.5, -cw], [3.2, -cw - 0.3], [3.8, 0], [3.2, cw + 0.3], [-2.5, cw]], 4), w[0], w[1], ang);
      ink(g, [cuff], sl.cuff.line, 1.0, 0.6); fillP(g, cuff, sl.cuff.base);
    }
  } else if (sl.type === 'short') {
    // set-in short sleeve: one smooth shape from the shoulder seam to the hem (no ball cap)
    const sh0 = A.a.sh, e1 = spAt(A, 0.36);
    const dx = e1[0] - sh0[0], dy = e1[1] - sh0[1], d = Math.hypot(dx, dy), ux = dx / d, uy = dy / d, nx = -uy, ny = ux;
    const P = (u, v) => [sh0[0] + ux * u + nx * v, sh0[1] + uy * u + ny * v];
    const s = closed([P(-9, -6), P(0, -11.5), P(d * 0.5, -11.5), [P(d + 1, -10)[0], P(d + 1, -10)[1], 1], [P(d + 1, 10)[0], P(d + 1, 10)[1], 1], P(d * 0.5, 10.5), P(2, 9.5), P(-5, 4)], 5);
    ink(g, [s], p.line, 1.3, 0.9); fillP(g, s, p.base);
    stroke(g, [P(d * 0.25, 5.5), P(d * 0.8, 7)], p.shade, [[0, 0.3], [0.5, 2.4], [1, 0.3]], 0.9);
    const e = spAt(A, 0.36), e0 = spAt(A, 0.3), ang = Math.atan2(e[1] - e0[1], e[0] - e0[0]);
    const cuff = xf(closed([[-3, -8.8], [1.6, -9], [1.8, 9], [-3, 8.8]], 2), e[0], e[1], ang);
    fillP(g, cuff, p.shade);
    if (sl.stripe != null) {
      const s1 = spAt(A, 0.02), s2 = spAt(A, 0.34);
      stroke(g, [[s1[0] + side * 3, s1[1] + 1], [s2[0] + side * 3, s2[1] - 2]], sl.stripe, [[0, 2.2], [1, 2.6]]);
    }
  } else if (sl.type === 'off') {
    offBand(g, A, p, !!sl.ruffle);
  } else if (sl.type === 'strap') {
    // nothing on the arm (thin straps are drawn with the bodice)
  }
}

// bare feet: part of the ONE skin silhouette with the legs (no seam at the ankle); shoes draw over them
export function footSkins(legs) {
  const [R, Lf] = legs[0].side > 0 ? [legs[0], legs[1]] : [legs[1], legs[0]];
  const at = (a, pts) => pts.map((q) => [a[0] + q[0], a[1] + q[1]]);
  return [closed(at(R.ankle, [[-5.2, -6], [5.2, -6], [6.4, 8], [5.6, 14], [-5.6, 14], [-6.4, 8]]), 3),
    closed(at(Lf.ankle, [[-4.8, -6], [4.8, -6], [4.8, 7], [1, 13.5], [-5, 13], [-5.8, 4]]), 3)];
}
export function drawShoes(layer, eq, legs, sp) {
  const s = eq.shoes; if (!s) return; const p = clothPal(s.c1 != null ? s.c1 : 0xf06fa0);
  const g = new PIXI.Graphics(); layer.addChild(g);
  const [R, Lf] = legs[0].side > 0 ? [legs[0], legs[1]] : [legs[1], legs[0]];
  const ra = R.ankle, la = Lf.ankle;
  const at = (a, pts) => pts.map((q) => (q.length > 2 ? [a[0] + q[0], a[1] + q[1], q[2]] : [a[0] + q[0], a[1] + q[1]]));
  // weight foot: faces the viewer (toe toward us, flat on the ground)
  // free foot: turned out ~20 deg, heel lifted, only the toe touches the ground
  if (s.style === 'boot') {
    const shaftR = legShape(R, 0.6, 0.97, 1.8), shaftL = legShape(Lf, 0.6, 0.97, 1.8);
    const footR = closed(at(ra, [[-8.5, -4], [8.5, -4], [9.4, 7], [9, 13.5], [6.4, 18.6], [0, 20], [-6.4, 18.6], [-9, 13.5], [-9.4, 7]]), 5);
    const footL = closed(at(la, [[-7.5, -5], [7.5, -4], [7, 8], [4, 16], [-1, 22, 1], [-10, 26, 1], [-14, 23], [-12, 15], [-9, 6]]), 5);
    const shapes = [shaftL, footL, shaftR, footR];
    ink(g, shapes, mix(p.line, 0x000000, 0.2), 1.5, 1.2);
    for (const sh of shapes) fillP(g, sh, p.base);
    const cl = clip(layer, shapes);
    // soles + a little block heel showing under the weight foot
    fillP(cl, closed(at(ra, [[-14, 18, 1], [14, 18, 1], [14, 24, 1], [-14, 24, 1]]), 2), mix(p.base, 0x000000, 0.45));
    fillP(cl, closed(at(la, [[-18, 21, 1], [6, 14, 1], [8, 30, 1], [-18, 30, 1]]), 2), mix(p.base, 0x000000, 0.45));
    // form shadow on the far side of each boot + toe-cap gloss
    for (const [L, a] of [[R, ra], [Lf, la]]) {
      const lsp = L.sp, i0 = Math.round(0.6 * (lsp.length - 1)), i1 = Math.round(0.97 * (lsp.length - 1));
      const ln = lsp.slice(i0, i1 + 1).map((q) => [q[0] + 5.5, q[1]]);
      stroke(cl, ln, p.shade, [[0, 4], [1, 4]], 0.9, 2);
      const top = legShape(L, 0.6, 0.64, 2.8);
      fillP(g, top, p.light, 1);
      const ln2 = lsp.slice(Math.round(0.67 * (lsp.length - 1)), Math.round(0.9 * (lsp.length - 1)) + 1).map((q) => [q[0] - 3.2, q[1]]);
      stroke(cl, ln2, p.light, [[0, 0.3], [0.4, 1.8], [1, 0.3]], 0.5, 2);
    }
    return;
  }
  if (s.style === 'sneaker') {
    // rounder toe, c1 body, c2 sole band + side stripe, laces as short line ticks (first pass)
    const c2 = s.c2 != null ? s.c2 : 0xffffff, p2 = clothPal(c2);
    const footR = closed(at(ra, [[-7.4, -2], [7.4, -2], [9.2, 8], [9, 14], [6.4, 19.4], [0, 20.6], [-6.4, 19.4], [-9, 14], [-9.2, 8]]), 5);
    const footL = closed(at(la, [[-6.6, -3], [6.6, -2], [6.4, 9], [3, 17], [-2, 23, 1], [-11, 26.6, 1], [-14.6, 23.4], [-12, 15], [-8.4, 6]]), 5);
    ink(g, [footR, footL], p.line, 1.3, 0.9); fillP(g, footR, p.base); fillP(g, footL, p.base);
    const cl = clip(layer, [footR, footL]);
    fillP(cl, move(footR, 3.2, 0), p.shade); fillP(cl, move(footR, -0.6, -1.0), p.base);
    fillP(cl, closed(at(ra, [[-14, 16, 1], [14, 16, 1], [14, 24, 1], [-14, 24, 1]]), 2), p2.base);
    fillP(cl, closed(at(la, [[-18, 21.5, 1], [-2, 19.4, 1], [6, 16, 1], [8, 30, 1], [-18, 30, 1]]), 2), p2.base);
    const g3 = new PIXI.Graphics(); layer.addChild(g3);
    for (const y of [3.5, 7, 10.5]) stroke(g3, at(ra, [[-3, y], [3, y + 0.4]]), p.line, [[0, 0.9], [1, 0.9]], 0.8);
    stroke(g3, at(la, [[-6, 12], [-1, 9]]), c2, [[0, 1.6], [1, 1.2]], 0.9);
    return;
  }
  const heel = s.style === 'heel' || s.style === 'crystal', glass = !!(s.glass || s.style === 'crystal');
  // flats (Mary Jane ballet pump): skin instep shows above a low vamp, thin strap, tiny bow, thin sole. MATTE: one shade, no gloss.

  // heel: a pointed pump on the same vamp; crystal / glass: the same in a pale tint over the skin (one facet line, no streak)
  const toeR = heel ? [[4.2, 19.6], [0, 21.4], [-4.2, 19.6]] : [[4.2, 19.2], [0, 19.8], [-4.2, 19.2]];
  const toeL = heel ? [[-2.6, 22.6], [-8, 25.6], [-12.6, 25.2]] : [[-2.6, 22.2], [-7.4, 24.8], [-11.2, 24.4]];
  const shoeR = closed(at(ra, [[-6.6, 9.4], [-3, 11.2], [0, 11.6], [3, 11.2], [6.6, 9.4, 1], [7.6, 13.4], [7, 17], ...toeR, [-7, 17], [-7.6, 13.4], [-6.6, 9.4, 1]]), 5);
  // free foot: turned out ~20 deg, heel lifted, only the toe touches the ground (toe at ankle + (-10, 24))
  const shoeL = closed(at(la, [[4.6, 8], [4.2, 12.4], [1.6, 17.6], ...toeL, [-12.2, 21], [-9.6, 15], [-6.2, 10.2, 1], [-2.4, 12.6], [1.6, 11.6, 1]]), 5);
  const base = glass ? mix(s.c1, 0xffffff, 0.45) : p.base, fa = glass ? 0.74 : 1;
  const g2 = new PIXI.Graphics(); layer.addChild(g2);
  if (heel) {
    // stiletto under the lifted heel of the free foot (the weight foot hides its heel)
    const st = closed(at(la, [[2.4, 11], [5, 11.5], [4.4, 29.5, 1], [3.2, 29.5, 1]]), 2);
    ink(g2, [st], p.line, 1.0, 0.5); fillP(g2, st, glass ? mix(base, p.line, 0.25) : p.shade, glass ? 0.9 : 1);
  }
  ink(g2, [shoeR, shoeL], glass ? mix(p.line, 0xffffff, 0.2) : p.line, 1.3, 0.9);
  fillP(g2, shoeR, base, fa); fillP(g2, shoeL, base, fa);
  const cl = clip(layer, [shoeR, shoeL]);
  // far-side form shadow + thin darker sole edge
  fillP(cl, move(shoeR, 3.2, 0), p.shade, glass ? 0.45 : 1); fillP(cl, move(shoeR, -0.6, -1.0), base, glass ? 0.5 : 1);
  fillP(cl, move(shoeL, 2.4, 0.6), p.shade, glass ? 0.45 : 1); fillP(cl, move(shoeL, -0.4, -1.2), base, glass ? 0.5 : 1);
  fillP(cl, closed(at(ra, [[-12, 18.4, 1], [12, 18.4, 1], [12, 23, 1], [-12, 23, 1]]), 2), p.shade, glass ? 0.6 : 1);
  fillP(cl, closed(at(la, [[-16, 23.2, 1], [-4, 21.4, 1], [-4, 28, 1], [-16, 28, 1]]), 2), p.shade, glass ? 0.6 : 1);
  // inner shoe edge (dark sliver inside the vamp opening) sells the opening
  stroke(cl, at(ra, [[-6, 10], [0, 12.2], [6, 10]]), p.line, [[0, 0.4], [0.5, 1.2], [1, 0.4]], 0.7);
  const g3 = new PIXI.Graphics(); layer.addChild(g3);
  if (glass) {
    // one facet line per shoe (shade, never a white streak)
    stroke(g3, at(ra, [[-4.6, 13], [-1, 17.4]]), p.shade, [[0, 0.3], [0.5, 1.1], [1, 0.3]], 0.8);
    stroke(g3, at(la, [[-0.6, 14], [-6, 20.4]]), p.shade, [[0, 0.3], [0.5, 1.1], [1, 0.3]], 0.8);
    return;
  }
  if (heel) return;
  // ankle straps (shoe colour, follow the ankle curve)
  stroke(g3, at(ra, [[-6, 0.6], [0, 2.4], [6, 0.6]]), p.base, [[0, 1.9], [1, 1.9]]);
  stroke(g3, at(la, [[-5.2, 1.2], [0, 2.8], [4.8, 1.0]]), p.base, [[0, 1.9], [1, 1.9]]);
  // tiny bow at the vamp centre: two little loops in the SHADE colour (never white)
  for (const [a, dx, dy, k] of [[ra, 0, 11.2, 1], [la, -1.4, 12.4, 0.8]]) {
    const bx = a[0] + dx, by = a[1] + dy;
    fillP(g3, closed([[bx, by], [bx - 3.2 * k, by - 1.8 * k], [bx - 3.4 * k, by + 1.4 * k]], 3), p.line, 0.9);
    fillP(g3, closed([[bx, by], [bx + 3.2 * k, by - 1.8 * k], [bx + 3.4 * k, by + 1.4 * k]], 3), p.line, 0.9);
  }
}

// ------------------------------------------------------------------ decos
// Every print is flat and matte (trim colour c2 + an optional centre, one
// shade, never a white gloss), placed in the skirt's (t, v) space with
// deterministic jitter, so it follows the flare and never looks stamped.
//   surface motifs: dots hearts stars sparkle petals moons bubbles sakura swirls
//   bands / panels: galaxy (night-sky ombre), rainbow (pastel ruffle tiers),
//                   prism (iridescent pastel gores), dragonscale (scales over a
//                   flame ombre), ice (frost scallops + glints)
//   other: stripes (follow the flare; the mini has its own), zodiac
//          (constellations), bowline (row of bows above the hem), lace (hem lace)
const SURFACE = { dots: 1, hearts: 1, stars: 1, sparkle: 1, petals: 1, moons: 1, bubbles: 1, sakura: 1, swirls: 1 };
const BANDS = { galaxy: 1, stripes: 1, ice: 1, rainbow: 1, dragonscale: 1, zodiac: 1, prism: 1 };
// a band from v (edge following the skirt) down past the hem; wave > 0 cuts the top edge into soft scallops / flames
function band(dg, S, v, col, wave = 0, n = 14, flame = false) {
  // ruffle: soft scallops with sharp valleys; flame: soft tongues rising to sharp tips
  const keys = [];
  for (let i = 0; i <= n * 2; i++) {
    const t = lerp(-1.15, 1.15, i / (n * 2)), up = i % 2 === 1;
    const dv = !wave ? 0 : flame ? (up ? -wave * (1 + ((i * 7) % 3) * 0.3) : wave * 0.3) : (up ? wave : 0);
    const p = S.P(t, v + dv);
    keys.push([p[0], p[1], flame ? (up ? 1 : 0) : (up ? 0 : 1)]);
  }
  const q = wave ? open(keys, 4) : keys.map((k) => [k[0], k[1]]);
  fillP(dg, q.concat([[S.cx + 140, 20], [S.cx - 140, 20]]), col);
  return q;
}
// translucent fold shadow laid back over band prints so the skirt keeps its folds and its round form
function reshade(dg, S, dp) { foldShadows(dg, S, mix(dp.line, 0x3a1850, 0.3), 0.2); }

export function drawDeco(layer, S, d, dp, dp2, style, deco) {
  const long = S.hem - S.top > 150, wide = S.ww > 70;
  const grid = { cols: wide ? 6 : 4, rows: long ? 6 : 4 };
  if (deco === 'lace') { if (style === 'mini' || style === 'tutu' || style === 'highlow' || style === 'mermaid') laceHem(layer, S, dp, dp2, style === 'mermaid' ? 22 : 14); return; }
  if (deco === 'bowline') {
    // a row of small bows just above the hem (trim colour, a dot of the dress line for the knot)
    const g = new PIXI.Graphics(); layer.addChild(g);
    const n = wide ? 7 : 5;
    for (let i = 0; i < n; i++) { const [x, y] = S.P(lerp(-0.8, 0.8, i / (n - 1)), 0.84); motif(g, 'bow', x, y, 4.2, d.c2, dp2.line); }
    return;
  }
  if (!SURFACE[deco] && !BANDS[deco]) return;
  const dg = clip(layer, [S.pts]);
  if (deco === 'galaxy') {
    // night-sky ombre toward the hem (3 flat bands, no airbrush) + tiny star glints
    // soft cloud-bank edges (big shallow scallops, a different count per band) so the ombre never reads as ruled stripes
    band(dg, S, 0.42, mix(d.c1, 0x1a1040, 0.22), 0.045, 3); band(dg, S, 0.62, mix(d.c1, 0x1a1040, 0.46), 0.05, 4); band(dg, S, 0.8, mix(d.c1, 0x1a1040, 0.7), 0.045, 5);
    reshade(dg, S, dp);
    decoSurface(dg, S, 'sparkle', mix(d.c2, 0xffffff, 0.55), 0, { rows: 4, cols: 4, r: 2.6, v0: 0.4 });
  } else if (deco === 'rainbow') {
    // pastel rainbow ruffle tiers: each tier's top edge is a soft scalloped ruffle with a fine stitch line
    const hues = [0xffa3c4, 0xffc49a, 0xffeb9a, 0xb5ecc6, 0xa6d8ff, 0xcdb5ff];
    const v0 = 0.36, dv = (1.0 - v0) / hues.length;
    const edges = hues.map((h, i) => band(dg, S, v0 + i * dv, mix(h, d.c1, 0.18), 0.014, 12));
    reshade(dg, S, dp);
    edges.forEach((q, i) => stroke(dg, q, mix(hues[i], dp.line, 0.5), [[0, 0.8], [1, 0.8]], 0.7, 2));
  } else if (deco === 'stripes') {
    if (style === 'mini') return; // the mini has its own sporty side stripes
    for (const t of [-0.66, -0.22, 0.22, 0.66]) { const q = []; for (let i = 0; i <= 8; i++) q.push(S.P(t, i / 8)); stroke(dg, q, d.c2, [[0, 2.2], [1, 4.4]], 1, 2); }
    reshade(dg, S, dp);
  } else if (deco === 'ice') {
    // frost: a pale band with icicle points rising from the hem + a few crystal glints
    const n = Math.round(S.ww / 5), q = [];
    for (let i = 0; i <= n; i++) { const t = lerp(-1.1, 1.1, i / n); q.push(S.P(t, (i % 2 ? 0.86 : 0.93) - ((i * 5) % 3) * 0.015)); }
    fillP(dg, q.concat([[S.cx + 140, 20], [S.cx - 140, 20]]), mix(d.c2, 0xffffff, 0.35), 0.95);
    reshade(dg, S, dp);
    decoSurface(dg, S, 'sparkle', mix(d.c2, 0xffffff, 0.5), 0, { ...grid, r: 3.2, v1: 0.72 });
  } else if (deco === 'prism') {
    // iridescent gores: the skirt is cut in panels, each a different pastel tint of the fabric, seams follow the flare
    const tints = [d.c2, 0xffc6e6, 0xbff0dc, 0xbfe0ff, 0xfff0bc, 0xe0c8ff];
    const n = wide ? 10 : 7;
    for (let i = 0; i < n; i++) {
      const ta = lerp(-1.12, 1.12, i / n), tb = lerp(-1.12, 1.12, (i + 1) / n), q = [];
      for (let k = 0; k <= 6; k++) q.push(S.P(ta, lerp(0.02, 1.08, k / 6)));
      for (let k = 6; k >= 0; k--) q.push(S.P(tb, lerp(0.02, 1.08, k / 6)));
      fillP(dg, q, mix(tints[(i * 5) % tints.length], d.c1, 0.42));
    }
    reshade(dg, S, dp);
    for (let i = 1; i < n; i++) { const t = lerp(-1.12, 1.12, i / n), q = []; for (let k = 0; k <= 6; k++) q.push(S.P(t, lerp(0.04, 1, k / 6))); stroke(dg, q, dp.line, [[0, 0.2], [0.4, 0.7], [1, 0.7]], 0.35, 2); }
    decoSurface(dg, S, 'sparkle', mix(d.c2, 0xffffff, 0.3), 0, { rows: 4, cols: 4, r: 2.6, v0: 0.3 });
  } else if (deco === 'dragonscale') {
    // fire ombre licking up from the hem (flame-edged bands), then overlapping scales in rows over the skirt
    band(dg, S, 0.52, mix(d.c1, d.c2, 0.22), 0.06, 6, true);
    band(dg, S, 0.7, mix(d.c1, d.c2, 0.45), 0.05, 7, true);
    band(dg, S, 0.86, mix(d.c1, d.c2, 0.7), 0.04, 8, true);
    reshade(dg, S, dp);
    const sg = new PIXI.Graphics(); layer.addChild(sg);
    const rows = 9;
    for (let r = 0; r < rows; r++) {
      const v = lerp(0.08, 0.56, r / (rows - 1)), n = 7 + (r % 2), w = 1 / n;
      for (let i = 0; i < n; i++) {
        const t = lerp(-1, 1, (i + (r % 2 ? 0 : 0.5)) / n);
        if (Math.abs(t) + w > 1.02) continue;
        const dv = 0.03;
        const q = [S.P(t - w, v), S.P(t - w * 0.72, v + dv * 0.8), S.P(t, v + dv), S.P(t + w * 0.72, v + dv * 0.8), S.P(t + w, v)];
        stroke(sg, q, mix(dp.line, d.c2, 0.35), [[0, 0.2], [0.5, 1.2], [1, 0.2]], 0.75, 3);
      }
    }
  } else if (deco === 'zodiac') {
    // tiny constellations: dots joined by fine lines + a few glints
    const groups = [[-0.6, 0.3], [0.35, 0.38], [-0.2, 0.62], [0.62, 0.7], [-0.68, 0.84], [0.1, 0.9]];
    const col = mix(d.c2, 0xffffff, 0.35);
    groups.forEach(([t, v], k) => {
      const pts = [0, 1, 2, 3].map((j) => S.P(t + Math.cos(k * 1.7 + j * 1.9) * 0.12, v + Math.sin(k * 2.3 + j * 1.3) * 0.06));
      stroke(dg, pts, col, [[0, 0.6], [1, 0.6]], 0.55, 2);
      for (const p of pts) fillP(dg, ellipsePts(p[0], p[1], 1.4, 1.4, 8), col);
    });
    decoSurface(dg, S, 'sparkle', col, 0, { rows: 3, cols: 3, r: 2.4 });
  } else if (deco === 'swirls') {
    // candy swirls: big soft spirals in the trim colour, each sitting on a faint shade spiral so pale-on-pale still reads
    const g = new PIXI.Graphics(); layer.addChild(g);
    let k = 0;
    const rows = long ? 5 : 3;
    for (let r = 0; r < rows; r++) {
      const v = lerp(0.24, 0.9, r / Math.max(1, rows - 1)), n = (wide ? 4 : 3) + (r % 2);
      for (let i = 0; i < n; i++) {
        const t = lerp(-0.8, 0.8, (i + (r % 2 ? 0 : 0.5)) / (n - (r % 2 ? 1 : 0))) + (((k * 53) % 7) - 3) * 0.02;
        const [x, y] = S.P(clamp(t, -0.85, 0.85), v), rr = 6.2 * lerp(0.8, 1.1, v), rot = k * 1.3;
        const sp = []; for (let j = 0; j <= 18; j++) { const a = rot + j * 0.62, ra = rr * (0.12 + j / 18); sp.push([x + Math.cos(a) * ra, y + Math.sin(a) * ra]); }
        stroke(g, sp.map((p) => [p[0] + 0.5, p[1] + 0.7]), dp.shade, [[0, 0.4], [0.6, 2.2], [1, 1.2]], 0.7, 2);
        stroke(g, sp, d.c2, [[0, 0.4], [0.6, 2.2], [1, 1.2]], 1, 2);
        k++;
      }
    }
  } else {
    const c = deco === 'sparkle' ? mix(d.c2, 0xffffff, 0.45) : deco === 'bubbles' ? mix(d.c2, 0xffffff, 0.2) : d.c2;
    const r = deco === 'sparkle' ? 3 : deco === 'petals' || deco === 'sakura' ? 4.2 : deco === 'bubbles' ? 3.6 : 3.4;
    decoSurface(dg, S, deco, c, deco === 'petals' || deco === 'sakura' ? 0xffd35c : dp.line, { r, ...grid });
  }
}


// default look when no dress is equipped: a plain camisole + shorts (the base for necklace thumbnails)
function drawBasics(L, sp, legs) {
  const top = clothPal(0xfff3f8), sh = clothPal(0xff9ec8);
  const shorts = closed([[-24.5, -268, 1], [24.5, -267, 1], [32, -240], [36.5, -214], [37, -201, 1], [19, -196, 1], [10, -205], [2, -209, 1], [-6, -205], [-14, -196, 1], [-33, -200, 1], [-33.5, -215], [-31, -240]], 5);
  const legShapes = legs.map((l) => legShape(l));
  const lc = clip(L.legShade, legShapes);
  fillP(lc, move(shorts, 1.5, 5), sp.shade);
  group(L.dress, [shorts], sh.base, sh.line, 1.4, 1.1);
  const cs = clip(L.dress, [shorts]);
  fillP(cs, closed([[40, -270], [22, -262], [25, -215], [40, -196]], 4), sh.shade);
  const cam = closed([[31.6, -303], [28.8, -289], [23.2, -268], [25, -258, 1], [-25, -260, 1], [-23.6, -270], [-29.2, -291], [-32, -305], [-24, -309], [-12, -303], [0, -301], [12, -302], [24, -307]], 5);
  group(L.dress, [cam], top.base, mix(top.line, 0xd28aa8, 0.5), 1.3, 1.0);
  const cc = clip(L.dress, [cam]);
  fillP(cc, closed([[40, -330], [21, -318], [17, -296], [19, -270], [30, -262], [44, -300]], 5), mix(top.shade, 0xf2c6dc, 0.5));
  const det = new PIXI.Graphics(); L.dress.addChild(det);
  motif(det, 'hearts', 0, -284, 6, 0xff8fbe);
  stroke(det, [[3, -264], [3.5, -230]], sh.line, [[0, 0.3], [0.5, 1.0], [1, 0.3]], 0.6);
  return { sleeves: { type: 'strap', pal: top } };
}
