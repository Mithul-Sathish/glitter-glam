// WEBTOON character body: torso + legs + bare feet (one skin silhouette),
// arms with real hands, the head, ears and the whole face system (eyes, lashes,
// brows, nose, mouth, lips, blush, marks, expressions). World units (see the
// frame notes at the top of src/character.js). Ported from the approved
// prototype (scratchpad like/webtoon/proto.js).

import {
  clamp, lerp, mix, shadeOf, capSat, toHsl, fromHsl, closed, open, prof, ribbon, xf, mirX, move, flat,
  ellipsePts, fillP, group, clip, stroke, blush, clipConvex, irisPal, getInkLW,
} from './charink.js';

// ------------------------------------------------------------------ body geometry (world, pre-shift)
export const HEAD_PIVOT = [0, -350];
export const TORSO = [[7, -362], [8, -342], [18, -335], [32, -330], [39.5, -322], [39, -309], [30.5, -300], [27.5, -287], [21, -268], [30, -249], [36.5, -233], [36, -215], [20, -203], [2, -199], [-15, -203], [-31, -211], [-32, -228], [-27.5, -249], [-21.5, -271], [-27.5, -290], [-30.5, -303], [-39.5, -312], [-40, -324], [-32, -333], [-18, -338], [-8, -344], [-7, -362]];
export const LEG_OUT = prof([[0, 18], [0.22, 14.6], [0.44, 10.6], [0.5, 10.1], [0.61, 11.4], [0.74, 10], [0.92, 5.8], [1, 5.4]]);
export const LEG_IN = prof([[0, 13], [0.25, 11.2], [0.45, 8.2], [0.5, 7.8], [0.6, 9.2], [0.76, 7.4], [0.92, 4.6], [1, 4.6]]);
export function legData(side) {
  // side +1 = standing leg (girl's left, viewer right), -1 = relaxed leg
  const cp = side > 0
    ? [[16, -222], [14, -170], [11, -119], [8, -66], [7, -19]]
    : [[-15, -218], [-14, -166], [-11, -116], [-19, -66], [-25, -26]];
  const sp = open(cp, 10);
  // spine runs downward: ribbon "left" normal points to -x
  const wl = side > 0 ? LEG_IN : LEG_OUT, wr = side > 0 ? LEG_OUT : LEG_IN;
  return { sp, wl, wr, ankle: cp[4], knee: cp[2], side };
}
export function legShape(L, t0 = 0, t1 = 1, add = 0) {
  const i0 = Math.round(t0 * (L.sp.length - 1)), i1 = Math.round(t1 * (L.sp.length - 1));
  const sp = L.sp.slice(i0, i1 + 1), n = sp.length - 1;
  const map = (t) => lerp(i0, i1, t) / (L.sp.length - 1);
  return ribbon(sp, (t) => L.wl(map(t)) + add, (t) => L.wr(map(t)) + add);
}

// ------------------------------------------------------------------ hands (local: wrist at 0,0, fingers toward +y)
export const HAND_RELAX = [[-4.2, -1], [-5.2, 5], [-5.4, 11], [-4.4, 16.5], [-2.4, 20.6], [0.4, 21.4], [2.8, 19.6], [3.8, 15], [4.2, 11.5], [6.6, 9], [7, 5.6], [5.4, 2.6], [4.3, -1]];
export function finger(bx, by, tx, ty, w) {
  const dx = tx - bx, dy = ty - by, d = Math.hypot(dx, dy), nx = -dy / d, ny = dx / d, ux = dx / d, uy = dy / d;
  const wt = w * 0.72; // tapered toward the tip
  return closed([[bx + nx * w, by + ny * w], [lerp(bx, tx, 0.55) + nx * lerp(w, wt, 0.55), lerp(by, ty, 0.55) + ny * lerp(w, wt, 0.55)], [tx + nx * wt * 0.85 - ux * wt * 0.5, ty + ny * wt * 0.85 - uy * wt * 0.5], [tx + ux * wt * 0.45, ty + uy * wt * 0.45], [tx - nx * wt * 0.85 - ux * wt * 0.5, ty - ny * wt * 0.85 - uy * wt * 0.5], [lerp(bx, tx, 0.55) - nx * lerp(w, wt, 0.55), lerp(by, ty, 0.55) - ny * lerp(w, wt, 0.55)], [bx - nx * w, by - ny * w]], 5);
}
export function handShapes(type, wx, wy, ang, flip) {
  // returns {shapes, lines:[cp...]} in world coords
  const k = type === 'peace' ? 1.18 : type === 'hip' ? 1.02 : 1.05;
  const T = (pts) => xf((flip ? pts.map((p) => [-p[0], p[1]]) : pts).map((p) => [p[0] * k, p[1] * k]), wx, wy, ang);
  const Tc = (cp) => T(cp);
  if (type === 'peace') {
    const palm = closed([[-5, -1], [-5.9, 5], [-5.6, 10.5], [-3.4, 13], [2.6, 13.2], [5.6, 11], [6.2, 5], [5, -1]], 5);
    // index a little longer than middle, both tapered, leaning apart
    const f1 = finger(-2.5, 10, -6.4, 25.5, 2.2), f2 = finger(1.5, 11, 3.6, 23.2, 2.0);
    // ring + pinky curled into ONE soft knuckle bump
    const curl = closed([[2.6, 10], [3.4, 14.6], [5.6, 16], [7.6, 14], [7.4, 9.5]], 5);
    return {
      shapes: [T(palm), T(curl), T(f1), T(f2)],
      lines: [Tc([[-5.2, 5.5], [-2.5, 8.4], [1.5, 9.2]])],
    };
  }
  if (type === 'hip') {
    // back of the hand resting ON the hip: fingers together, angled down + forward along the hip curve,
    // the thumb tip peeks out behind on the outer side (local +x)
    // foreshortened (fingers curl round the hip toward the belly) -> short + wide at the knuckles
    const hand = closed([[-4.6, -1], [-6, 3.8], [-6.4, 8.4], [-5.4, 12.4], [-3, 15.2], [0.2, 16], [3, 14.8], [4.8, 11.6], [5.8, 7.4], [5.6, 3], [4.4, -1]], 5);
    // thumb wraps BEHIND the waist: only its tip peeks out at the outer edge, pointing back/up toward the elbow
    const thumb = finger(3.2, 4.6, 6.6, -0.6, 1.75);
    return { shapes: [T(thumb), T(hand)], lines: [Tc([[-1.6, 10.6], [-1.4, 14.6]]), Tc([[1.4, 10.4], [1.6, 14.2]])] };
  }
  if (type === 'grip') {
    // closed hand round a handle (bag strap / wand): short rounded fist, thumb wrapped over the front
    // seen from the thumb side: curled fingers make a squarish knuckle block, the thumb lies across
    // the front toward the fingertips (no toe-like splits at the bottom, which read as a paw)
    const fist = closed([[-4.6, -1], [-5.8, 5], [-6.2, 10.4], [-5.6, 14.6], [-3, 16.8], [1.4, 17], [4.6, 15.4], [6, 11], [5.6, 4.4], [4.2, -1]], 5);
    const thumb = finger(4.6, 3.4, 0.6, 11.4, 2.25);
    return { shapes: [T(fist), T(thumb)], lines: [Tc([[-5.4, 9.4], [-3.4, 11.2], [-0.6, 11.8]]), Tc([[-4.4, 13.6], [-2.6, 15], [0.4, 15.4]])] };
  }
  if (type === 'open') {
    // open palm toward the viewer (wave / yay): four fanned tapered fingers + a thumb out to the side (local -x)
    const palm = closed([[-5, -1], [-6, 5], [-5.8, 10.5], [-3.6, 13], [3, 13.2], [5.8, 10.6], [6.4, 5], [5, -1]], 5);
    const fs = [finger(-3.6, 10.5, -6.6, 21.5, 1.85), finger(-0.9, 11.5, -1.3, 24, 1.95), finger(2, 11.5, 3.6, 22.6, 1.85), finger(4.6, 10, 7.6, 18.6, 1.55)];
    const thumb = finger(-4.4, 3.6, -10.8, 10.4, 2.15);
    return { shapes: [T(palm), T(thumb), ...fs.map(T)], lines: [Tc([[-4.4, 6], [-1.6, 8.8], [2, 9.4]])] };
  }
  // relaxed hanging hand seen from the side: palm + merged fingers slightly curled, thumb along the front (local +x)
  const palm = closed([[-4.4, -1], [-5.4, 5], [-5.6, 11], [-4.8, 16.4], [-2.8, 20.4], [0, 21.4], [2.6, 19.8], [3.8, 15.6], [4.4, 9], [4.6, 3], [4.2, -1]], 5);
  const thumb = finger(3.2, 3, 6.0, 13.6, 2.25);
  return { shapes: [T(palm), T(thumb)], lines: [Tc([[3.0, 6.5], [3.4, 11.5]]), Tc([[-1.4, 14.5], [-1.2, 19.6]]), Tc([[1.3, 14], [1.5, 18.4]])] };
}

// ------------------------------------------------------------------ POSES (world, pre-shift)
// sh = shoulder, el = elbow, wr = wrist (world, pre-shift). L = viewer-left arm (girl's right), R = viewer-right.
// Upper arm ~52, forearm ~50 (1:1); a hanging wrist sits at y -216 so the fingertips land on the upper thigh.
// up: true -> the arm is drawn IN FRONT of the head/hair (raised hands).
export const RELAX_L = { sh: [-34, -325], el: [-43, -272], wr: [-44, -220], hand: 'relax' };
export const RELAX_R = { sh: [34, -321], el: [44, -270], wr: [47, -218], hand: 'relax' };
export const HIP_R = { sh: [34, -321], el: [64, -283], wr: [40, -252], hand: 'hip' };
export const HIP_L = { sh: [-34, -325], el: [-64, -287], wr: [-37, -255], hand: 'hip' };
export const POSES = {
  idle: { L: RELAX_L, R: RELAX_R },
  hip: { R: HIP_R, L: RELAX_L },
  hips: { R: HIP_R, L: HIP_L },
  peace: { R: HIP_R, L: { sh: [-34, -325], el: [-63, -289], wr: [-67, -337], hand: 'peace', up: true } },
  wave: { R: RELAX_R, L: { sh: [-34, -325], el: [-70, -302], wr: [-74, -352], hand: 'open', up: true } },
  yay: { L: { sh: [-34, -327], el: [-62, -365], wr: [-70, -412], hand: 'open', up: true }, R: { sh: [34, -323], el: [62, -361], wr: [70, -408], hand: 'open', up: true } },
  behind: { R: { sh: [32, -320], el: [40, -276], wr: [14, -246], hand: 'none', back: true }, L: { sh: [-32, -324], el: [-40, -277], wr: [-14, -247], hand: 'none', back: true } },
};
// Per-arm pose library for the game poses (world units). L = viewer-left arm,
// R = viewer-right arm; R variants of the one-armed poses mirror L (the
// right shoulder sits 4 units lower: the figure leans a touch to her right).
const mirArm = (a, dy = 4) => ({ ...a, sh: [-a.sh[0], a.sh[1] + dy], el: [-a.el[0], a.el[1] + dy], wr: [-a.wr[0], a.wr[1] + dy] });
export const ARMS = {
  relax: { L: RELAX_L, R: RELAX_R },
  grip: { L: { ...RELAX_L, el: [-42, -273], wr: [-43, -222], hand: 'grip' }, R: { ...RELAX_R, el: [44, -271], wr: [46, -220], hand: 'grip' } },
  // wand held up beside her head (wave / yay with the star wand): fist at shoulder height, forearm upright
  gripUp: { L: { sh: [-34, -325], el: [-64, -291], wr: [-63, -334], hand: 'grip', up: true }, R: { sh: [34, -321], el: [64, -287], wr: [63, -330], hand: 'grip', up: true } },
  hip: { L: HIP_L, R: HIP_R },
  wave: { L: POSES.wave.L, R: mirArm(POSES.wave.L) },
  peace: { L: POSES.peace.L, R: mirArm(POSES.peace.L) },
  yay: { L: POSES.yay.L, R: POSES.yay.R },
};
export const ARM_W = prof([[0, 8.3], [0.2, 7.5], [0.46, 5.7], [0.56, 6.0], [0.7, 5.6], [1, 4.2]]);

export function armData(a) {
  const r = 15, sp = [];
  const d1 = Math.hypot(a.el[0] - a.sh[0], a.el[1] - a.sh[1]), d2 = Math.hypot(a.wr[0] - a.el[0], a.wr[1] - a.el[1]);
  const A0 = [lerp(a.el[0], a.sh[0], r / d1), lerp(a.el[1], a.sh[1], r / d1)], B0 = [lerp(a.el[0], a.wr[0], r / d2), lerp(a.el[1], a.wr[1], r / d2)];
  const n1 = 10, nb = 8, n2 = 10;
  for (let i = 0; i < n1; i++) sp.push([lerp(a.sh[0], A0[0], i / n1), lerp(a.sh[1], A0[1], i / n1)]);
  for (let i = 0; i < nb; i++) { const t = i / nb, u = 1 - t; sp.push([u * u * A0[0] + 2 * u * t * a.el[0] + t * t * B0[0], u * u * A0[1] + 2 * u * t * a.el[1] + t * t * B0[1]]); }
  for (let i = 0; i <= n2; i++) sp.push([lerp(B0[0], a.wr[0], i / n2), lerp(B0[1], a.wr[1], i / n2)]);
  return { sp, a };
}
export function armShape(A, t0 = 0, t1 = 1, add = 0) {
  const N = A.sp.length - 1, i0 = Math.round(t0 * N), i1 = Math.round(t1 * N);
  const sp = A.sp.slice(i0, i1 + 1);
  const map = (t) => lerp(i0, i1, t) / N;
  return ribbon(sp, (t) => ARM_W(map(t)) + add, (t) => ARM_W(map(t)) + add);
}
export function spAt(A, t) { const N = A.sp.length - 1, i = clamp(Math.round(t * N), 0, N); return A.sp[i]; }

// ------------------------------------------------------------------ face
// ---------------------------------------------------------------- eyes (soft-anime construction)
// eye-local coords: u = outward (toward the outer corner), v = down. Eye ~24 wide x 24 tall.
// lid = upper lid key points inner corner -> outer corner; low = lower lid outer -> inner.
export const EYE_SHAPES = {
  // each shape differs in SILHOUETTE (height, tilt, lid) so the choice still reads at 70-90 px
  // round: tall doe eye, outer corner level/soft, big iris
  round: { lid: [[-10.8, 1.6], [-8.6, -9.4], [-1.8, -14.6], [6, -14.2], [11.6, -9], [12.6, -1.2]], low: [[12, 5.2], [7.4, 12.6], [0.2, 14.4], [-6.6, 12.4], [-10.2, 6.6]], ir: [10.2, 13.2], iy: 0.6 },
  almond: { lid: [[-10.6, 1.2], [-7.4, -7.0], [-1.2, -11.2], [5.8, -11], [10.8, -7.8], [13.4, -4.0]], low: [[12.6, 2.4], [7.6, 9.8], [0.4, 11.8], [-6, 10], [-9.8, 5.4]], ir: [9.0, 11.3], iy: 1.2 },
  // cat: narrower, strongly lifted outer corner + long winged liner
  cat: { lid: [[-10.2, 3.6], [-7.4, -4.2], [-1.4, -8.6], [5.6, -10.4], [11.6, -10.6], [15.6, -10.4]], low: [[14.2, -4.2], [8.6, 5.6], [0.8, 9.2], [-6, 8.8], [-9.4, 7]], ir: [8.6, 10.2], iy: 1.0, wing: 2.2 },
  // sleepy: half-lidded (low flat lid with a heavy shadow), outer corner drooping
  sleepy: { lid: [[-10.6, 2.6], [-7.6, -2.4], [-1.2, -4.8], [5.8, -4.6], [10.8, -2.2], [13, 2.4]], low: [[12, 5.6], [7.4, 10.8], [0.4, 12.2], [-6.2, 10.4], [-9.8, 6.4]], ir: [9.2, 11.6], iy: 3.0, heavyLid: true },
  // sparkle: biggest + roundest, twinkle catchlights
  sparkle: { lid: [[-11.2, 1.4], [-8.8, -9.6], [-1.6, -15], [6.6, -14.6], [12, -9.4], [13.6, -2.4]], low: [[13, 4.6], [8, 12.8], [0.4, 15], [-6.8, 12.8], [-10.6, 6.6]], ir: [10.8, 13.8], iy: 0.6, sparkle: true },
};
export const EYE_KEYS = ['round', 'almond', 'cat', 'sleepy', 'sparkle'];
export function drawEye(c, pal, o) {
  // o: cx, cy, side (-1 viewer-left / +1 viewer-right), sx (narrowing), iris, state ('open'|'wink'|'happy'|'blink'),
  //    gaze, open, shape (EYE_SHAPES key), lashes (0 classic, 1 long, 2 bare), lift, es
  const { cx, cy, side } = o; const sx = o.sx || 1, op = o.open ?? 1;
  const lift = o.lift || 0, es = o.es || 1, SH = EYE_SHAPES[o.shape] || EYE_SHAPES.almond, lashK = o.lashes || 0;
  const W = (pts) => pts.map((p) => [cx + side * p[0] * sx * es, cy + (p[1] * (p[1] < 0 ? op : 1) - lift * (p[0] + 2) / 12) * es]);
  const g = new PIXI.Graphics(); c.addChild(g);
  const lashC = pal.lash, lw = lashK === 2 ? 0.75 : 1;
  if (o.state === 'wink' || o.state === 'happy' || o.state === 'blink') {
    // closed eyes: happy = upward arch (^), wink = smiling arch + one flick, blink = soft lid curve + lashes
    const cp = o.state === 'blink'
      ? [[-10.4, 1.6], [-4, 4.6], [4, 4.8], [10.6, 2.2], [13.4, -1.2]]
      : o.state === 'wink'
        ? [[-10, 3.4], [-4, -2.6], [3, -4.2], [9.6, -1.6], [13, 2.2]]
        : [[-10, 3.2], [-4, -3.4], [3, -5.4], [9.5, -2.2], [12.5, 2.2]];
    if (pal.lidLight != null) stroke(g, W(cp.map((p) => [p[0], p[1] + 1.9])), pal.lidLight, [[0, 0.3], [0.4, 1.6], [0.8, 1.6], [1, 0.3]], 0.7);
    stroke(g, W(cp), lashC, [[0, 0.8], [0.35, 2.3 * lw], [0.8, 2.4 * lw], [1, 0.4]]);
    if (o.state === 'wink') stroke(g, W([[12.6, 1.2], [15.8, -1.6]]), lashC, [[0, 1.3], [1, 0.2]]);
    if (o.state === 'blink') { stroke(g, W([[12.8, -0.6], [16, -2.8]]), lashC, [[0, 1.3], [1, 0.2]]); stroke(g, W([[8.6, 3.4], [10.4, 6.6]]), lashC, [[0, 1.0], [1, 0.2]]); }
    return;
  }
  const lidK = [[SH.lid[0][0], SH.lid[0][1], 1], ...SH.lid.slice(1, -1), [SH.lid[SH.lid.length - 1][0], SH.lid[SH.lid.length - 1][1], 1]];
  const white = W(closed(lidK.concat(SH.low), 6));
  const upper = W(open(SH.lid, 6));
  fillP(g, white, pal.white);
  // iris: tall oval clipped by the eye shape (lid cuts the top)
  const ip = irisPal(o.iris);
  const ix = cx + (o.gaze || 0) + side * 1.6 * sx * es, iy = cy + SH.iy * es;
  const rx = SH.ir[0] * sx * es, ry = SH.ir[1] * es;
  const iris = clipConvex(ellipsePts(ix, iy, rx, ry, 36), white);
  fillP(g, iris, ip.base);
  fillP(g, clipConvex(ellipsePts(ix, iy + ry * 0.56, rx * 0.78, ry * 0.42, 28), iris), ip.light, 0.85);  // glow at the bottom
  fillP(g, clipConvex(ellipsePts(ix, iy - 0.4, rx * 0.46, ry * 0.52, 24), iris), ip.pupil);              // pupil
  fillP(g, clipConvex(ellipsePts(ix, iy - ry * 1.28, rx * 1.65, ry * 1.08, 30), iris), ip.dark, 0.62);    // dark top under the lid
  g.lineStyle({ width: 0.7 * getInkLW(), color: ip.rim, alpha: 0.85, join: 'round' }); g.drawPolygon(flat(iris)); g.lineStyle(0);
  // lid shadow on the white + iris (soft band hugging the upper lid)
  stroke(g, upper, pal.lidShade, [[0, 0.4], [0.3, SH.heavyLid ? 3.8 : 2.8], [0.8, SH.heavyLid ? 3.6 : 2.6], [1, 0.4]], 0.3, 1);
  // highlights: ONE big soft oval (upper-left in world space) + ONE tiny dot (lower-right)
  fillP(g, ellipsePts(ix - 3.3 * es, iy - 4.6 * es, 2.9 * es, 3.9 * es, 20, -0.35), 0xffffff, 0.96);
  if (SH.sparkle) {
    // opt-in "Sparkle" eyes: a small 4-point twinkle instead of the dot + a soft second catchlight
    const tx = ix + 3.6 * es, ty = iy + 4.8 * es, r = 2.6 * es, q = 0.55 * es;
    fillP(g, [[tx, ty - r], [tx + q, ty - q], [tx + r, ty], [tx + q, ty + q], [tx, ty + r], [tx - q, ty + q], [tx - r, ty], [tx - q, ty - q]], 0xffffff, 0.95);
    fillP(g, ellipsePts(ix + 3.4 * es, iy - 5.4 * es, 1.1 * es, 1.4 * es, 12), 0xffffff, 0.55);
  } else fillP(g, ellipsePts(ix + 3.6 * es, iy + 4.8 * es, 1.35 * es, 1.35 * es, 12), 0xffffff, 0.88);
  // lash line: thin at the inner corner, heaviest at the outer third, ends in a little wing
  const L0 = SH.lid[SH.lid.length - 1];
  const wk = SH.wing || 1;
  const wing = lashK === 2 ? [[L0[0] + 1.6 * wk, L0[1] - 1.4 * wk]] : [[L0[0] + 2.4 * wk, L0[1] - 1.6 * wk], [L0[0] + 3.8 * wk, L0[1] - 3.2 * wk]];
  stroke(g, W(SH.lid.concat(wing)), lashC, [[0, 0.55 * lw], [0.25, 1.4 * lw], [0.62, 2.6 * lw], [0.84, 2.4 * lw], [1, 0.12]], 1, 6);
  if (lashK !== 2) {
    // one little lash near the end (long lashes: two more, and lower lashes)
    const a = SH.lid[SH.lid.length - 2];
    stroke(g, W([[a[0] + 0.4, a[1] - 0.6], [a[0] + 2.6, a[1] - 3.2]]), lashC, [[0, 1.2], [1, 0.1]]);
    if (lashK === 1) {
      const b = SH.lid[SH.lid.length - 3];
      stroke(g, W([[b[0], b[1] - 0.6], [b[0] + 1.8, b[1] - 3.6], [b[0] + 2.2, b[1] - 5.2]]), lashC, [[0, 1.2], [1, 0.1]]);
      // one short lower lash just inside the outer corner
      const lw0 = SH.low[0], lw1 = SH.low[1];
      const lx = lerp(lw0[0], lw1[0], 0.35), ly = lerp(lw0[1], lw1[1], 0.35);
      stroke(g, W([[lx, ly + 0.4], [lx + 1.6, ly + 2.4]]), lashC, [[0, 0.9], [1, 0.1]], 0.75);
    }
  }
  // soft lower lash at the outer corner only + thin crease above
  const Lw = SH.low;
  stroke(g, W([[Lw[0][0] + 0.6, Lw[0][1] - 1.6], [lerp(Lw[0][0], Lw[1][0], 0.3), lerp(Lw[0][1], Lw[1][1], 0.3) + 0.2], [lerp(Lw[0][0], Lw[1][0], 0.55), lerp(Lw[0][1], Lw[1][1], 0.55) + 0.4]]), lashC, [[0, 1.1 * lw], [1, 0.1]], 0.6);
  stroke(g, W(SH.lid.slice(1, 5).map((p) => [p[0] + 0.6, p[1] - 3.4 - (SH.heavyLid ? 0.6 : 0)])), pal.crease, [[0, 0.1], [0.5, SH.heavyLid ? 1.1 : 0.8], [1, 0.1]], 0.55);
}
// brows: 0 soft, 1 arched, 2 straight, 3 bold. (x,y) = brow centre, side = -1 viewer-left / +1 viewer-right
export const BROWS = [
  { k: [[-8.5, 0.6], [-1, -2.6], [7, -2.4], [12, 0.4]], w: [[0, 1.1], [0.3, 1.5], [0.7, 1.05], [1, 0.25]] },
  { k: [[-8.5, 1.2], [-1.5, -2.2], [5.5, -4.2], [12, 0.8]], w: [[0, 1.1], [0.35, 1.6], [0.7, 1.1], [1, 0.2]] },
  { k: [[-8.5, -0.4], [-1, -1.4], [7, -1.6], [12, -0.6]], w: [[0, 1.5], [0.4, 1.7], [0.8, 1.3], [1, 0.4]] },
  { k: [[-8.5, 0.4], [-1, -2.8], [7, -2.6], [12, 0.2]], w: [[0, 2.2], [0.3, 2.6], [0.7, 1.9], [1, 0.5]] },
];
export function drawBrow(g, x, y, side, lift, tilt, color, kind = 0, alpha = 0.9) {
  const B = BROWS[kind] || BROWS[0];
  const cp = B.k.map(([u, v], i) => [x + side * u, y + v - (i === 0 ? tilt + lift * 0.6 : i === 3 ? lift * 0.5 : lift * (i === 1 ? 1 : 0.9))]);
  stroke(g, cp, color, B.w, alpha);
}

// mouths: smile (Sweet), laugh (Big grin), smirk, pout, cat, open, o. mx,my = mouth centre
export function drawMouth(g, kind, mx, my, pal) {
  const line = pal.mouthLine, inC = pal.mouthIn, tongue = pal.tongue;
  if (kind === 'smile') {
    stroke(g, [[mx - 7.2, my - 1.4], [mx - 3.2, my + 1.6], [mx + 1.6, my + 2.0], [mx + 5.6, my + 0.2], [mx + 8, my - 2.6]], line, [[0, 0.5], [0.3, 1.4], [0.7, 1.4], [1, 0.4]]);
    stroke(g, [[mx - 2.2, my + 5.0], [mx + 0.4, my + 5.8], [mx + 2.8, my + 5.0]], pal.lip, [[0, 0.3], [0.5, 1.6], [1, 0.3]], pal.lipA);
    return;
  }
  if (kind === 'smirk') {
    // closed, one-sided: flat on the left, the right corner lifts into the cheek + tiny dimple tick
    stroke(g, [[mx - 6.4, my + 0.6], [mx - 1.6, my + 1.6], [mx + 3.4, my + 1.0], [mx + 7.2, my - 2.4]], line, [[0, 0.4], [0.3, 1.3], [0.8, 1.4], [1, 0.4]]);
    stroke(g, [[mx + 8.4, my - 4.2], [mx + 9.2, my - 1.6]], line, [[0, 0.2], [1, 0.9]], 0.6);
    stroke(g, [[mx - 1.6, my + 5.0], [mx + 0.8, my + 5.6], [mx + 3, my + 4.8]], pal.lip, [[0, 0.3], [0.5, 1.4], [1, 0.3]], pal.lipA);
    return;
  }
  if (kind === 'pout') {
    // small pushed-out lips: a short rounded upper line + a soft lower-lip pad in the lip colour
    const lipPad = closed([[mx - 4.6, my + 1.2], [mx, my + 0.6], [mx + 4.8, my + 1.2], [mx + 3.2, my + 4.6], [mx, my + 5.6], [mx - 3.2, my + 4.6]], 5);
    fillP(g, lipPad, pal.lip, 0.75);
    stroke(g, [[mx - 4.6, my + 0.8], [mx - 1.8, my - 0.6], [mx + 0.2, my + 0.4], [mx + 2.2, my - 0.6], [mx + 4.8, my + 0.8]], line, [[0, 0.4], [0.5, 1.3], [1, 0.4]]);
    stroke(g, [[mx - 1.4, my + 3.2], [mx + 1.2, my + 3.0]], 0xffffff, [[0, 0.2], [0.5, 0.9], [1, 0.2]], 0.5);
    return;
  }
  if (kind === 'cat') {
    // ":3" -- a soft w with the corners curling up
    stroke(g, [[mx - 7.4, my - 2.2], [mx - 5.4, my + 1.4], [mx - 2.6, my + 2.2], [mx + 0.2, my - 0.2]], line, [[0, 0.4], [0.5, 1.4], [1, 0.8]]);
    stroke(g, [[mx + 0.2, my - 0.2], [mx + 3, my + 2.2], [mx + 5.8, my + 1.4], [mx + 7.8, my - 2.2]], line, [[0, 0.8], [0.5, 1.4], [1, 0.4]]);
    return;
  }
  if (kind === 'o') {
    g.beginFill(inC); g.drawEllipse(mx + 0.5, my + 2, 3.2, 3.9); g.endFill();
    stroke(g, ellipsePts(mx + 0.5, my + 2, 3.2, 3.9, 18).concat([[mx + 3.7, my + 2]]), line, [[0, 1], [1, 1]], 1, 2);
    return;
  }
  // open shapes: 'laugh' (big grin), 'open', 'smirkOpen'
  const big = kind === 'laugh', wink = kind === 'smirkOpen';
  const w = big ? 9.4 : 7.6, d = big ? 10.5 : 7.6, lift = wink ? 2.2 : 0.6;
  const top = [[mx - w, my - 1.2], [mx - w * 0.3, my + 0.6], [mx + w * 0.35, my + 0.4], [mx + w, my - 1.2 - lift]];
  const bot = [[mx + w, my - 1.2 - lift], [mx + w * 0.55, my + d * 0.62], [mx + 0.5, my + d], [mx - w * 0.6, my + d * 0.62]];
  const shape = closed([[top[0][0], top[0][1], 1], top[1], top[2], [top[3][0], top[3][1], 1], bot[1], bot[2], bot[3]], 6);
  fillP(g, shape, inC);
  fillP(g, clipConvex(ellipsePts(mx + 1.5, my + d + 1.5, w * 0.65, d * 0.52, 20), shape), tongue);
  const teeth = open(top, 5).concat(move(open(top, 5), 0, big ? 2.6 : 2.0).reverse());
  fillP(g, clipConvex(teeth, shape), 0xffffff, 0.95);
  stroke(g, top, line, [[0, 0.6], [0.2, 1.4], [0.8, 1.4], [1, 0.5]]);
  stroke(g, [top[3], bot[1], bot[2], bot[3], top[0]], line, [[0, 0.4], [0.5, 1.0], [1, 0.4]], 0.75);
}
export const MOUTH_KEYS = ['smile', 'laugh', 'smirk', 'pout', 'cat'];
export const LIPS = [0xc2447c, 0xe26a8d, 0xf0785a, 0xd1274b, 0x8a3a6e, 0xb9776a];

// expression = eyes + default mouth + brow lift [lift, tilt] + lid opening
export const EXPR = {
  smile: { eyes: ['open', 'open'], mouth: 'smile', brow: [1.2, 0.4], open: 0.96 },
  open: { eyes: ['open', 'open'], mouth: 'open', brow: [2.0, 0.2], open: 1 },
  laugh: { eyes: ['open', 'open'], mouth: 'laugh', brow: [2.6, 1.0], open: 0.92 },
  happy: { eyes: ['happy', 'happy'], mouth: 'laugh', brow: [2.4, 0.8], open: 1 },
  wink: { eyes: ['open', 'wink'], mouth: 'smirkOpen', brow: [1.6, 0.4], open: 1 },
  surprise: { eyes: ['open', 'open'], mouth: 'o', brow: [4.5, -1.2], open: 1.06 },
  blink: { eyes: ['blink', 'blink'], mouth: 'smile', brow: [1.2, 0.4], open: 1 },
};

// blush colours per FEATURES option (0 pink, 1 peach, 2 rosy, 3 none): [light skin, deep skin]
export const BLUSH = [[0xff7f9c, 0xff8c96], [0xff9a7e, 0xff8f7a], [0xf2577a, 0xff7080]]; // deep-skin peach leans coral (pure peach screened to a tan smudge)
export function drawHead(root, sp, o, hairFront, hairBackShapes) {
  // root: head container (coords centred on the head); sp = skin palette
  const t = o.turn || 0, fx = t * 5;
  const half = [[0, -52], [24, -50], [39.5, -36], [43.5, -14], [43, 5], [40, 19], [33, 33], [22.5, 44.5], [10, 51.5], [0, 53.5]];
  const full = half.concat(mirX(half.slice(1, -1)).reverse());
  const face = closed(full.map(([x, y]) => {
    let X = x > 0 ? x * (1 - 0.1 * t) : x * (1 + 0.05 * t);
    if (y > 0) X *= lerp(1, o.jaw || 1, Math.min(1, y / 30)); // per-girl jaw: <1 slimmer, >1 rounder
    X += t * 6 * Math.max(0, (y - 6) / 48);
    return [X, y];
  }), 5);
  const showEars = o.ears;
  const earR = closed([[38, -3], [44.5, -6.5], [48.5, 0], [47, 11], [40, 16.5]], 5);
  const ears = showEars ? [earR, xf(earR, 0, 0, 0, -1, 1)].map((e, i) => (i === 0 ? move(e, -t * 3, 0) : move(e, -t * 1.5, 0))) : [];
  group(root, ears.concat([face]), sp.base, sp.line, 1.25, 0.55);
  const sh = clip(root, [face]);
  // hair cast shadow on the forehead
  if (hairFront) { sh.beginFill(sp.shade, sp.dark ? 0.6 : 0.8); for (const s of hairFront) sh.drawPolygon(flat(move(s, 1.2, 2.8))); sh.endFill(); }
  if (showEars) {
    const g = new PIXI.Graphics(); root.addChild(g);
    for (const s of [1, -1]) stroke(g, [[s * 41.5, 2], [s * 45, 1], [s * 45.2, 8], [s * 42, 11]], sp.soft, [[0, 0.3], [0.5, 1.1], [1, 0.3]], 0.8);
  }
  const ex = EXPR[o.expr] || EXPR.smile;
  // blush: one soft radial sprite per cheek, rose-coral on every skin (screen-lightened on deep skin)
  const bk = o.blush ?? 0, by = 24;
  if (bk !== 3) {
    const bc = BLUSH[bk % 3][sp.dark ? 1 : 0];
    for (const [x, k] of [[-24 + fx * 0.8, 1], [24 + fx * 1.2, 1 - 0.1 * t]]) {
      const s = blush(root, x, by, 11.5 * k, 6.2, bc, sp.dark ? 0.42 : 0.5);
      if (sp.dark) { s.blendMode = PIXI.BLEND_MODES.SCREEN; const s2 = blush(root, x, by, 9 * k, 5, bc, 0.3); s2.blendMode = PIXI.BLEND_MODES.NORMAL; }
    }
  }
  // deep skin: a soft warm cheekbone glow on the light side (keeps the face luminous, never grey)
  if (sp.dark) { blush(root, -27 + fx * 0.8, 15, 9, 4.5, sp.hi, 0.35); blush(root, 2 + fx, -26, 12, 6, sp.hi, 0.18); }
  // eyes
  // deep skin: closed-eye lines get a warm lid-light under them (dark lash on the deepest tones vanished
  // during blinks / happy eyes, leaving an eyeless face)
  const pal = { lash: o.lash, white: sp.dark ? 0xfff6f0 : 0xfffbf8, lidShade: sp.dark ? sp.line : mix(sp.line, 0xb08aa8, 0.25), crease: sp.line, lidLight: sp.dark ? mix(sp.base, 0xffd9c4, 0.42) : null };
  const ey = 7, exs = 19.5;
  const eyes = new PIXI.Container(); root.addChild(eyes);
  const shape = typeof o.eyeShape === 'number' ? EYE_KEYS[o.eyeShape % 5] : (o.eyeShape || 'almond');
  const state = (i) => (o.blink ? 'blink' : ex.eyes[i]);
  const E = { lift: o.eyeLift, es: o.eyeSize, iris: o.eye, gaze: o.gaze || 0, open: ex.open, shape, lashes: o.lashes || 0 };
  const both = (c, st) => {
    drawEye(c, pal, { ...E, cx: -exs + fx - t * 1.2, cy: ey, side: -1, sx: 1 + 0.03 * t, state: st(0) });
    drawEye(c, pal, { ...E, cx: exs + fx - t * 1.5, cy: ey, side: 1, sx: 1 - 0.1 * t, state: st(1) });
  };
  both(eyes, state);
  // the blink frame is built once and toggled by visibility (never redrawn); none when the eyes are already closed
  let eyesClosed = null;
  if (!o.blink && ex.eyes.some((e) => e === 'open')) {
    eyesClosed = new PIXI.Container(); root.addChild(eyesClosed); eyesClosed.visible = false;
    both(eyesClosed, (i) => (ex.eyes[i] === 'open' ? 'blink' : ex.eyes[i]));
  }
  // nose: a tiny tick on the shadow side (+ a tiny light dot on light skin)
  const fn = new PIXI.Graphics(); root.addChild(fn);
  stroke(fn, [[2.2 + fx * 1.3, 24.5], [3.6 + fx * 1.3, 28.2], [1.4 + fx * 1.3, 29.6]], sp.soft, [[0, 0.2], [0.5, 1.2], [1, 0.3]], 0.85);
  // nose-tip light: white on light skin, a warm skin highlight on deep skin
  fn.beginFill(sp.dark ? sp.hi : 0xffffff, sp.dark ? 0.8 : 0.5); fn.drawEllipse(-0.6 + fx * 1.3, 26.5, 1.1, 1.3); fn.endFill();
  // marks: 0 none, 1 freckles, 2 beauty mark, 3 dimples, 4 heart, 5 star
  const mk = o.marks || 0;
  if (mk === 1) {
    const fc = sp.dark ? mix(sp.base, 0x1a0a04, 0.35) : mix(sp.base, sp.line, 0.45);
    for (const s of [-1, 1]) for (const [u, v, r] of [[10, 24.5, 0.85], [14.5, 23, 0.8], [18.5, 25.5, 0.9], [13, 27.5, 0.7], [22.5, 23.5, 0.7]]) { fn.beginFill(fc, 0.8); fn.drawCircle(s * u + fx, v, r); fn.endFill(); }
  } else if (mk === 2) { fn.beginFill(sp.dark ? 0x1a0a06 : mix(sp.line, 0x2a1410, 0.4)); fn.drawCircle(15 + fx * 1.4, 41, 1.15); fn.endFill(); }
  else if (mk === 4) {
    const hx = -27.5 + fx, hy = 27.5, hp = []; /* on the cheekbone, clear of the lower lid (at y 19 it sat on the eye) */ for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; hp.push([hx + 16 * Math.pow(Math.sin(a), 3) * 0.17, hy - (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) * 0.17]); }
    fillP(fn, hp, 0xff5c8f, 0.95);
  } else if (mk === 5) {
    const sx0 = -27.5 + fx, sy0 = 27, pts = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i / 10) * Math.PI * 2, r = i % 2 ? 1.5 : 3.6; pts.push([sx0 + Math.cos(a) * r, sy0 + Math.sin(a) * r]); }
    fillP(fn, closed(pts.map((p, i) => (i % 2 ? p : [p[0], p[1], 1])), 2), 0xffc94a, 1);
  }
  // mouth (look.mouth overrides the expression's mouth unless the expression opens it)
  const lipC = o.lip ?? LIPS[1];
  const mp = {
    // deep skin: mouth line = deep berry (reads on brown), lips get a clearly visible tint
    mouthLine: sp.dark ? mix(lipC, 0x2a0812, toHsl(sp.base)[2] < 0.26 ? 0.32 : 0.6) : mix(capSat(shadeOf(sp.base, 0.5, 0.05, 12), 0.6), lipC, 0.35),
    mouthIn: sp.dark ? 0x4a0e1e : 0x9a2e48, tongue: sp.dark ? 0xe0667e : 0xf27f95, lip: sp.dark ? mix(lipC, sp.base, 0.25) : lipC, lipA: sp.dark ? 0.85 : 0.45,
  };
  const mg = new PIXI.Graphics(); root.addChild(mg);
  const mouth = o.mouth != null && ['smile', 'open'].includes(ex.mouth) ? (typeof o.mouth === 'number' ? MOUTH_KEYS[o.mouth % 5] : o.mouth) : ex.mouth;
  drawMouth(mg, mouth, fx * 1.4 + 0.5, 37, mp);
  if (mk === 3) for (const s of [-1, 1]) stroke(mg, [[fx * 1.4 + 0.5 + s * 11, 36.5], [fx * 1.4 + 0.5 + s * 12, 39]], sp.soft, [[0, 0.3], [1, 1.0]], 0.75);
  return { ex, fx, ey, exs, t, eyesOpen: eyes, eyesClosed };
}
