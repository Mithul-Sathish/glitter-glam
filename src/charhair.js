// WEBTOON hair: all 7 styles (long bob twin pony bun curls starfall) as a back
// part (behind the body, sharing the head transform) and a front part (cap +
// designed fringe + face-framing locks, drawn after the face). Head-local
// units (face centre = 0,0, about 1 root px each). Ported from the approved
// prototype (scratchpad like/webtoon/proto.js).
//
// Item params: p.style, p.c1 (base), p.c2 (feeds the shine), p.tips (dip-dye
// colour for long / starfall / twin tails / pony tail). Ties (scrunchies, bun
// band) use opts.tie.

import { lerp, mix, clothPal, closed, lock, mirX, move, fillP, ink, clip, stroke, motif, toHsl, fromHsl, hairPal } from './charink.js';

// ------------------------------------------------------------------ hair
// crown cap: smooth dome with a small dip at the parting (px)
// ONE smooth dome (no bumps, no parting dip); hl = hairline height at the centre (higher = more forehead)
export function capShape(px = 0, v = 1, hl = -31) {
  const k = (hl + 31) / 2;
  return closed([[-45, 4], [-49 * v, -20], [-44 * v, -45], [-26, -61 * v], [px * 0.3, -66.5 * v], [26, -61 * v], [44 * v, -45], [49 * v, -20], [45, 4], [38, -14 + k * 0.3], [20, -28 + k], [0, hl], [-20, -28 + k], [-38, -14 + k * 0.3]], 5);
}
// mirror a lock definition (spine + swap the taper sides so the silhouette mirrors too)
export function lockM(dir, cp, w, o = {}) {
  if (dir > 0) return lock(cp, w, o);
  return lock(mirX(cp), w, { ...o, pl: o.pr ?? 0.75, pr: o.pl ?? 0.75, ql: o.qr ?? o.ql, qr: o.ql });
}
// side-swept fringe: part at x = -14*dir, hair sweeps toward +dir.
// Few wide locks, alternating long/short, all leaning one way, sharp tips.
// A fringe is ONE designed shape: a hidden top under the crown + a drawn lower edge with a
// few sharp, leaning tips and soft rounded notches. Lock separation = a few parting strokes.
export function fringeShape(bottom, dir = 1) {
  const top = [[45, -22], [43, -44], [28, -59], [8, -65], [-12, -65], [-30, -59], [-43, -44], [-45, -22]];
  const pts = bottom.concat(top);
  return closed(dir < 0 ? mirX(pts) : pts, 5);
}
// lower edge from a list of notches and tips: each lock is a convex leaf (bulging edges),
// sharp tip, sharp little notch where two locks meet. bulge < 0 = concave edge.
export function leafEdge(notches, tips, bulge = 0.14, bin = null) {
  const out = [];
  for (let i = 0; i < tips.length; i++) {
    const A = notches[i], B = notches[i + 1], T = tips[i];
    const c = [(A[0] + B[0] + T[0]) / 3, (A[1] + B[1] + T[1]) / 3];
    const side = (P, Q, k) => {
      const m = [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2], L = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
      let nx = -(Q[1] - P[1]) / L, ny = (Q[0] - P[0]) / L;
      if (nx * (m[0] - c[0]) + ny * (m[1] - c[1]) < 0) { nx = -nx; ny = -ny; }
      return [m[0] + nx * L * k, m[1] + ny * L * k];
    };
    const kb = Array.isArray(bin) ? bin[i] : bulge;
    out.push([A[0], A[1], 1], side(A, T, kb[0] ?? kb), [T[0], T[1], 1], side(T, B, kb[1] ?? kb));
  }
  const E = notches[notches.length - 1]; out.push([E[0], E[1], 1]);
  return out;
}
export function sweepFringe(H, dir, k = 1) {
  // part on the -dir side, hair sweeps toward +dir. 4 locks: medium, short, LONG, medium
  const d = (y) => y + (k - 1) * 40;
  const notches = [[-45, -26], [-27, d(-31)], [-7, d(-32)], [19, d(-27)], [45, -14]];
  const tips = [[-39, d(-5)], [-12, d(-19)], [21, d(-12)], [41, d(-2)]];
  H.front.push(fringeShape(leafEdge(notches, tips, 0.13), dir));
  const M = (cp) => (dir < 0 ? mirX(cp) : cp);
  H.parts.push(M([[-15, -58], [-22, -46], [-26, d(-36)]]), M([[-12, -58], [-8, -46], [-6, d(-37)]]), M([[-6, -60], [10, -46], [18, d(-32)]]));
  H.castLocks = [H.front[H.front.length - 1]];
}
// curtain bangs: centre part, two wings swooping out to the cheekbones
export function curtainFringe(H) {
  // inner wing tips sit above the brows, so no brow is cut into a stub at the hair edge
  const notches = [[-46, -22], [-31, -21], [0, -38], [31, -21], [46, -22]];
  const tips = [[-40, 2], [-22, -15], [22, -15], [40, 2]];
  const edge = leafEdge(notches, tips, 0.12, [[0.12, 0.1], [0.08, -0.12], [-0.12, 0.08], [0.1, 0.12]]);
  H.front.push(fringeShape(edge, 1));
  for (const s of [-1, 1]) H.parts.push((s > 0 ? (c) => c : mirX)([[-3, -60], [-14, -48], [-24, -32]]));
  H.castLocks = [H.front[H.front.length - 1]];
}
// airy fringe: five soft leaning locks of alternating length
// wispy centre part: locks fall OUTWARD from a small forehead V, alternating long/short
export function airyFringe(H, dir) {
  const notches = [[-45, -22], [-29, -27], [-13, -31], [1, -41], [14, -31], [30, -26], [45, -20]];
  const tips = [[-41, -4], [-25, -13], [-11, -9], [9, -11], [25, -14], [41, -5]];
  H.front.push(fringeShape(leafEdge(notches, tips, 0.12), dir));
  H.parts.push([[0, -60], [-6, -50], [-13, -38]], [[2, -60], [8, -50], [14, -38]], [[-10, -58], [-22, -44], [-28, -33]], [[12, -58], [24, -44], [30, -33]]);
  H.castLocks = [H.front[H.front.length - 1]];
}
// bob: blunt, gently curved fringe at brow height with two small notches (no long tips)
export function bluntFringe(H, dir) {
  const hem = [[-46, -20, 1], [-38, -12], [-24, -10], [-14, -10.5, 1], [-11, -16, 1], [-8, -9.5, 1], [5, -8.6], [16, -9.6, 1], [19, -14.6, 1], [21.6, -9.2, 1], [33, -9.8], [42, -13], [46.5, -20, 1]];
  H.front.push(fringeShape(hem, dir));
  const M = (cp) => (dir < 0 ? mirX(cp) : cp);
  H.parts.push(M([[-8, -60], [-10, -36], [-11, -18]]), M([[12, -58], [17, -36], [19, -17]]), M([[-28, -54], [-32, -34], [-34, -18]]));
  H.castLocks = [H.front[H.front.length - 1]];
}

export function hairStyle(style) {
  // all in head coords; returns {back, front, strands, parts, shine, shineBack, ties}
  const H = { back: [], front: [], strands: [], parts: [], shine: [], shineBack: [], ties: [], castLocks: [], tails: [], tipsFrom: null };
  if (style === 'long') {
    // smooth dome, soft S-waves to the waist
    H.back.push(closed([[-44, -42], [-53, -8], [-57, 28], [-53, 62], [-59, 98], [-55, 128], [-40, 146], [-18, 140], [0, 148], [20, 140], [40, 146], [56, 128], [60, 98], [54, 62], [58, 28], [54, -8], [44, -42], [20, -60], [0, -63], [-20, -60]], 6));
    [[-44, -1], [-22, 1], [2, -1], [24, 1], [44, 1]].forEach(([x, d], i) => H.back.push(lock([[x, 112], [x + d * 6, 140], [x - d * 3, 162], [x + d * 8, 180 + (i % 2 ? -8 : 0)]], 14, { pl: 1.0, pr: 1.2, root: 1 })));
    H.front.push(capShape(14));
    sweepFringe(H, -1);
    // face-framing S-wave over the shoulder + a shorter one behind the far cheek
    H.front.push(lock([[-38, -34], [-47, -2], [-44, 34], [-52, 68], [-45, 102], [-54, 134]], 11.5, { pl: 1.0, pr: 1.0, belly: 0.22, root: 0.8 }));
    H.front.push(lock([[40, -34], [48, -4], [46, 24], [52, 50], [46, 72]], 8.5, { pl: 1.1, pr: 0.9, root: 0.8 }));
    H.strands.push([[-46, 14], [-46, 40], [-51, 64]], [[-28, 118], [-24, 150]], [[22, 118], [26, 150]]);
    // Wide, feathered planes follow the curves of the crown and the cheek locks.
    // Keep their widths in head units so bold outline modes don't spread onto the face.
    H.lights = [
      [[[10, -61], [-10, -53], [-26, -40], [-39, -15]], 8],
      [[[12, -53], [2, -38], [-4, -26], [-16, -16]], 4.5],
      [[[21, -57], [32, -45], [39, -29], [41, -14]], 6],
      [[[-39, -31], [-47, -9], [-47, 11], [-45, 34], [-51, 64]], 5],
      [[[44, -23], [48, -6], [46, 21], [51, 46]], 3.5],
      [[[-47, 44], [-52, 66], [-46, 95]], 2.5],
    ];
    H.strands.push([[-41, -15], [-42, 1], [-40, 24]], [[44, -8], [43, 20], [49, 44]]);
    H.tipsFrom = 100;
    H.shine.push({ cp: [[-3, -57], [-12, -52], [-21, -45], [-30, -33]], w: 3.4 },
      { cp: [[-15, -53], [-20, -50], [-24, -46]], w: 1.8 }, { cp: [[24, -57], [32, -49], [38, -38]], w: 2.6 }, { cp: [[-46, 6], [-45.5, 24]], w: 2.2 });
  } else if (style === 'bob') {
    // rounded bob: full at the cheeks, ends curl IN under the jaw
    H.back.push(closed([[-46, -44], [-55, -16], [-57, 16], [-52, 40], [-40, 50], [-20, 48], [0, 50], [20, 48], [40, 50], [52, 40], [57, 16], [55, -16], [46, -44], [0, -63]], 6));
    H.front.push(capShape(-14, 1.09));
    bluntFringe(H, 1);
    // side sheets fall from high on the crown along the dome (one smooth bell silhouette, no
    // helmet step at the temples) and curl in under the jaw; the cel rim reads as the lock edge
    H.front.push(lock([[-20, -52], [-40, -39], [-51, -16], [-54, 12], [-49, 36], [-38, 49], [-27, 48]], 10.5, { pl: 0.9, pr: 1.3, root: 0.75, belly: 0.2, n: 8 }));
    H.front.push(lock([[20, -52], [40, -39], [51, -16], [54, 12], [49, 36], [38, 49], [27, 48]], 10.5, { pl: 1.3, pr: 0.9, root: 0.75, belly: 0.2, n: 8 }));
    H.strands.push([[-48, -4], [-49, 20], [-45, 38]], [[48, -4], [49, 20], [45, 38]]);
    H.shine.push({ cp: [[-34, -44], [-22, -55], [-6, -61]], w: 3.8 }, { cp: [[30, -50], [38, -42], [43, -32]], w: 2.4 }, { cp: [[-50, 2], [-50, 18]], w: 2.2 });
  } else if (style === 'twin') {
    H.back.push(closed([[-44, -40], [-50, -6], [-46, 26], [0, 30], [46, 26], [50, -6], [44, -40], [0, -64]], 6));
    for (const sg of [-1, 1]) {
      const M = (cp) => cp.map((p) => [p[0] * sg, p[1], p[2]]);
      // each tail is its own swaying piece, pivoting at its tie
      H.tails.push({
        shapes: [closed(M([[44, -36], [63, -42], [79, -26], [85, 6], [80, 42], [87, 80], [83, 114], [89, 150, 1], [72, 128], [63, 94], [55, 56], [54, 20], [50, -4], [44, -18]]), 6)],
        pivot: [47 * sg, -30], strands: [M([[67, -8], [69, 26], [71, 62], [77, 102]])],
        shine: sg > 0 ? [{ cp: M([[64, -30], [73, -12], [75, 10]]), w: 3 }] : [{ cp: M([[70, 40], [73, 62]]), w: 2.4 }],
        tipsFrom: 92,
      });
      H.ties.push({ x: 47 * sg, y: -30, r: 9 });
    }
    H.front.push(capShape(0, 1, -36));
    airyFringe(H, 1);
    H.front.push(lock([[-39, -36], [-46, -12], [-46, 14], [-40, 38]], 7.5, { pl: 1.0, pr: 1.2 }));
    H.front.push(lock([[39, -36], [47, -10], [47, 16], [42, 40]], 7.5, { pl: 1.2, pr: 1.0 }));
    H.shine.push({ cp: [[-32, -46], [-20, -56], [-6, -60]], w: 3.6 }, { cp: [[22, -56], [32, -48]], w: 2.4 });
  } else if (style === 'pony') {
    H.back.push(closed([[-44, -40], [-50, -6], [-46, 20], [0, 24], [46, 20], [50, -6], [44, -40], [0, -64]], 6));
    H.tails.push({
      // main sweep + a shorter inner lock that splits off near the end, so the tail ends in two
      // tips (one blade read as a stiff horn)
      shapes: [closed([[24, -64], [46, -80], [68, -75], [81, -52], [83, -20], [78, 14], [80, 46], [86, 72], [92, 94, 1], [76, 74], [66, 46], [63, 12], [64, -20], [56, -44], [36, -54]], 6),
        lock([[69, 4], [68, 34], [71, 58], [70, 80]], 6.5, { ql: 1.6, qr: 2.2, root: 0.8, belly: 0.2, n: 7 })],
      pivot: [30, -62], strands: [[[72, -40], [70, -6], [69, 30], [78, 60]]],
      shine: [{ cp: [[56, -72], [70, -66], [78, -50]], w: 3.2 }, { cp: [[76, -10], [76, 16]], w: 2.2 }], tipsFrom: 40,
    });
    H.ties.push({ x: 30, y: -62, r: 8.5, flat: true });
    H.front.push(capShape(-14));
    sweepFringe(H, 1);
    H.front.push(lock([[-39, -34], [-46, -10], [-42, 12], [-45, 30], [-40, 42]], 6.5, { ql: 1.6, qr: 2.4, root: 0.9, belly: 0.15, n: 7 }));
    H.front.push(lock([[39, -34], [45, -10], [42, 10], [45, 26], [41, 36]], 5.8, { ql: 2.4, qr: 1.6, root: 0.9, belly: 0.15, n: 7 }));
    // shine follows the pull-back toward the tie
    H.shine.push({ cp: [[-38, -36], [-30, -50], [-14, -59], [4, -63]], w: 3.6 }, { cp: [[30, -48], [38, -40]], w: 2.2 });
  } else if (style === 'bun') {
    H.back.push(closed([[-44, -40], [-49, -6], [-45, 18], [0, 22], [45, 18], [49, -6], [44, -40], [0, -64]], 6));
    H.back.push(closed([[-15, -62], [-19, -73], [-9, -83], [8, -84], [22, -77], [24, -65], [16, -56], [0, -55]], 6));
    H.ties.push({ x: 3, y: -63, r: 9, band: true });
    H.front.push(capShape(0, 1, -35));
    curtainFringe(H);
    // soft face-framing tendrils that curl in toward the jaw
    H.front.push(lock([[-39, -26], [-46, -2], [-44, 18], [-46, 32], [-40, 42]], 6, { ql: 1.6, qr: 2.4, root: 0.9, belly: 0.15, n: 7 }));
    H.front.push(lock([[39, -26], [46, -2], [44, 18], [46, 30], [40, 38]], 5.6, { ql: 2.4, qr: 1.6, root: 0.9, belly: 0.15, n: 7 }));
    H.strands.push([[-10, -76], [4, -80], [16, -72]]);
    H.shine.push({ cp: [[-38, -38], [-30, -50], [-17, -59]], w: 3.4 }, { cp: [[18, -60], [30, -52], [37, -42]], w: 2.6 });
    H.shineBack.push({ cp: [[-10, -82], [2, -86], [12, -84]], w: 2.6 });
  } else if (style === 'curls') {
    // bouncy RINGLETS: a soft crown + a mass whose outer edge is made of spiral coils. Each coil is a stack of
    // comma-shaped turns that alternate side and shrink toward a hooked tip; every turn gets its own shade rim
    // (perLock) and a C-shaped curl stroke so it reads as a spiral, never as a ring of circles.
    const coil = (x, y, s, n, w, hh, tilt = 0) => {
      const turns = [], marks = [];
      for (let i = 0; i < n; i++) {
        const k = 1 - i * 0.1, ww = w * k, h = hh * k, sd = i % 2 ? s : -s;
        const cx = x + sd * w * 0.16 + tilt * i, cy = y + i * hh * 0.68;
        turns.push(closed([[cx - sd * ww * 0.55, cy - h * 0.42], [cx + sd * ww * 0.2, cy - h * 0.55], [cx + sd * ww * 0.62, cy - h * 0.1], [cx + sd * ww * 0.42, cy + h * 0.42], [cx - sd * ww * 0.05, cy + h * 0.56], [cx - sd * ww * 0.5, cy + h * 0.28], [cx - sd * ww * 0.6, cy - h * 0.05]], 5));
        marks.push([[cx - sd * ww * 0.34, cy - h * 0.12], [cx - sd * ww * 0.02, cy + h * 0.3], [cx + sd * ww * 0.36, cy + h * 0.04]]);
      }
      const ly = y + (n - 1) * hh * 0.68, lx = x + (n % 2 ? -s : s) * w * 0.16 + tilt * (n - 1), ls = n % 2 ? s : -s;
      turns.push(lock([[lx, ly + hh * 0.3], [lx + ls * w * 0.1, ly + hh * 0.75], [lx + ls * w * 0.45, ly + hh * 0.95], [lx + ls * w * 0.62, ly + hh * 0.78]], w * 0.22, { ql: 1.4, qr: 2.2, root: 1, belly: 0.1, n: 6 }));
      return { turns: turns.reverse(), marks }; // bottom turns first so each upper turn overlaps the one below
    };
    H.back.push(closed([[-44, -42], [-55, -10], [-58, 22], [-54, 56], [-40, 72], [-20, 76], [0, 80], [20, 76], [40, 72], [54, 56], [58, 22], [55, -10], [44, -42], [20, -60], [0, -63], [-20, -60]], 6));
    H.curlMarks = [];
    const backCoils = [[-60, 6, 1, 5, 25, 25, -0.6], [-41, 30, -1, 4, 23, 23, 0], [-20, 44, 1, 3, 21, 21, 0], [2, 46, -1, 3, 21, 21, 0], [23, 44, 1, 3, 21, 21, 0], [43, 30, -1, 4, 23, 23, 0], [61, 6, 1, 5, 25, 25, 0.6]];
    for (const [x, y, s, n, w, hh, t] of backCoils) { const C = coil(x, y, s, n, w, hh, t); H.back.push(...C.turns); H.curlMarks.push(...C.marks); }
    H.front.push(capShape(-6, 1.08));
    const notches = [[-46, -22], [-27, -29], [-7, -33], [13, -31], [32, -26], [46, -18]];
    const tips = [[-37, -5], [-15, -13], [6, -9], [26, -12], [41, -3]];
    H.front.push(fringeShape(leafEdge(notches, tips, 0.13, [[0.34, -0.1], [0.34, -0.1], [0.34, -0.1], [0.34, -0.1], [0.34, -0.1]]), 1));
    H.parts.push([[-20, -58], [-26, -44], [-28, -34]], [[2, -60], [-2, -46], [-4, -38]], [[18, -58], [24, -44], [28, -34]]);
    // little curl hooks on the fringe tips so the bangs belong to the same curly head
    H.parts.push([[-34, -12], [-38, -8], [-35, -4]], [[-12, -19], [-16, -15], [-13, -11]], [[9, -16], [5, -12], [8, -8]], [[28, -18], [24, -14], [27, -10]]);
    H.castLocks = [H.front[H.front.length - 1]];
    // face-framing ringlets in front of the shoulders (own per-turn shading, see buildFrontHair)
    H.frontLocks = []; H.curlMarksFront = [];
    for (const [x, y, s, n, w, hh] of [[-50, -14, 1, 4, 17, 20], [51, -14, -1, 4, 17, 20]]) { const C = coil(x, y, s, n, w, hh, 0); H.frontLocks.push(...C.turns); H.curlMarksFront.push(...C.marks); }
    H.shine.push({ cp: [[-30, -50], [-18, -57], [-6, -59]], w: 3.2 }, { cp: [[30, -46], [37, -38]], w: 2.2 });
  } else if (style === 'starfall') {
    // hip-length cascade, long centre-parted curtain fringe, two long front locks; ends fade into the tips colour
    H.back.push(closed([[-44, -42], [-54, -6], [-58, 40], [-60, 90], [-64, 140], [-62, 176], [-52, 198], [-32, 190], [-14, 202], [6, 194], [26, 202], [46, 192], [62, 178], [66, 140], [62, 90], [58, 40], [54, -6], [44, -42], [20, -60], [0, -63], [-20, -60]], 6));
    [[-50, 1], [-24, -1], [4, 1], [30, -1], [54, 1]].forEach(([x, d], i) => H.back.push(lock([[x, 168], [x + d * 4, 188], [x - d * 2, 204], [x + d * 6, 218 - (i % 2) * 8]], 11, { pl: 1.0, pr: 1.2, root: 1 })));
    H.front.push(capShape(0, 1.04));
    // the parted window is a soft arch that clears the brows (a narrow 'door' cut the brows' inner ends into stubs)
    const notches = [[-47, -20], [-30, -18], [0, -40], [30, -18], [47, -20]];
    const tips = [[-44, 14], [-22, -15], [22, -15], [44, 14]];
    H.front.push(fringeShape(leafEdge(notches, tips, 0.12, [[0.14, 0.08], [0.08, 0.03], [0.03, 0.08], [0.08, 0.14]]), 1));
    H.parts.push([[-2, -60], [-12, -48], [-22, -30]], [[2, -60], [12, -48], [22, -30]]);
    H.castLocks = [H.front[H.front.length - 1]];
    H.front.push(lock([[-40, -26], [-48, 8], [-44, 44], [-50, 84], [-44, 120], [-50, 150]], 10.5, { pl: 1.0, pr: 1.0, belly: 0.2, root: 0.8 }));
    H.front.push(lock([[40, -26], [48, 8], [45, 44], [51, 84], [46, 118], [52, 146]], 10, { pl: 1.0, pr: 1.0, belly: 0.2, root: 0.8 }));
    H.strands.push([[-28, 120], [-26, 170]], [[24, 120], [28, 170]], [[-47, 30], [-47, 70]]);
    H.shine.push({ cp: [[-6, -60], [-20, -54], [-32, -44]], w: 3.6 }, { cp: [[22, -58], [32, -50], [38, -40]], w: 2.4 });
    H.tipsFrom = 118; H.stars = [[-60, 128], [58, 146], [-58, 178], [61, 186], [-49, 200]]; // on the back hair OUTSIDE the body (they sat on the dress before)
  }
  return H;
}

// hair cel shading WITHOUT masks: silhouette = S + S lifted toward the light (-1,-2);
// ink both, fill S in the shade tone, then the lifted copy in the base tone -> a shade rim stays on the
// down/right edge of every lock (perLock: interleaved per shape, so each lock gets its own rim).
export function drawHairGroup(parent, shapes, hp, opts = {}) {
  const d = opts.perLock ? [-1.0, -1.9] : [-1.0, -2.0];
  const lifted = shapes.map((q) => move(q, d[0], d[1]));
  const g = new PIXI.Graphics();
  ink(g, shapes.concat(lifted), hp.line, opts.perLock ? 1.45 : 1.25, opts.perLock ? 0.7 : 0.45);
  if (opts.perLock) shapes.forEach((q, i) => { fillP(g, q, hp.shade); fillP(g, lifted[i], hp.base); });
  else { for (const q of shapes) fillP(g, q, hp.shade); for (const q of lifted) fillP(g, q, hp.base); }
  parent.addChild(g);
  return g;
}
// dip-dyed ends: 2 flat bands (half-mix, then the tips colour) below y0, clipped to the hair; optional tiny 4-point stars
// blend toward the tips colour: straight RGB for near hues; far-apart hues (navy -> gold, sky -> pink)
// travel round the colour wheel instead, so the middle band is a clean in-between hue, never mud/olive
export function tipMix(a, b, k) {
  const A = toHsl(a), B = toHsl(b);
  let d = B[0] - A[0]; d = ((d + 540) % 360) - 180;
  if (Math.abs(d) < 100 || A[1] < 0.15 || B[1] < 0.15) return mix(a, b, k);
  k = Math.min(1, k * 1.12 + 0.05); // reach the tips colour a little sooner (the last band reads as the tips)
  return fromHsl(A[0] + d * k, lerp(A[1], B[1], k) * 0.7, lerp(A[2], B[2], k) + 0.15 * k * (1 - k));
}
// Each band repaints the hair shapes INSIDE the band with the same cel construction as drawHairGroup
// (shape in the band's shade, shape lifted toward the light in the band colour), so the dyed ends keep
// every lock rim instead of reading as a flat flag stripe. back = the 0.5 shade wash of back hair.
export function hairTips(parent, shapes, y0, item, hp, stars, o = {}) {
  const t = item.tips;
  if (item.tipsFrom != null) y0 = item.tipsFrom;
  // band edges are soft arcs (lower at the centre, like light catching a curved sheet of hair), never ruler lines
  const band = (yy, k) => {
    const q = []; for (let i = 0; i <= 12; i++) { const x = lerp(-110, 110, i / 12); q.push([x, yy + 10 * (1 - (x / 110) ** 2) + x * 0.05]); }
    const c = clip(parent, [q.concat([[110, 400], [-110, 400]])]);
    const col = tipMix(item.c1, t, k), pal = hairPal(col, col);
    const d = o.perLock ? [-1.0, -1.9] : [-1.0, -2.0];
    if (o.perLock) for (const s of shapes) { fillP(c, s, pal.shade); fillP(c, move(s, d[0], d[1]), col); }
    else { for (const s of shapes) fillP(c, s, pal.shade); for (const s of shapes) fillP(c, move(s, d[0], d[1]), col); }
    if (o.wash) for (const s of shapes) fillP(c, s, pal.shade, 0.5);
  };
  band(y0, 0.45); band(y0 + 30, 0.8);
  if (stars) {
    // two twinkle groups (character.js fades them in turn)
    const gs = [new PIXI.Graphics(), new PIXI.Graphics()];
    stars.forEach(([x, y], i) => motif(gs[i % 2], 'sparkle', x, y, 3.2, mix(t, 0xffffff, 0.5)));
    gs.forEach((g) => parent.addChild(g));
    return gs;
  }
  return null;
}
// tapered comma highlights that follow the lock flow (thick head, long thin tail)
export function drawShine(sh, hp, list) {
  const glint = mix(hp.shine, 0xffe4c6, 0.24);
  for (const s of list) {
    stroke(sh, s.cp, glint, [[0, s.w * 0.35], [0.22, s.w], [0.55, s.w * 0.7], [1, 0.1]], 0.8, 8);
  }
}
export function drawTie(g, t, color, hairLine) {
  const pal = clothPal(color); if (hairLine != null) pal.line = mix(pal.line, hairLine, 0.5);
  if (t.band) {
    // scrunchie band wrapped round the base of the bun (t.y = band centre)
    // the band wraps round the bun base, so it bows DOWN in the middle; soft gathered edge (small puffs)
    const top = [], bot = [], n = 8;
    for (let i = 0; i <= n; i++) {
      const u = i / n, x = lerp(-17, 18, u), bow = 3.2 * Math.sin(Math.PI * u), th = 2.2 + 1.4 * Math.sin(Math.PI * u), pf = i % 2 ? 0.7 : 0;
      top.push([x, bow - th - pf]); bot.push([x, bow + th + pf]);
    }
    const p = move(closed(top.concat(bot.reverse()), 4), t.x, t.y);
    ink(g, [p], pal.line, 1.1, 0.6); fillP(g, p, color);
    for (let i = 1; i < n; i += 2) { const u = i / n, x = lerp(-17, 18, u), bow = 3.2 * Math.sin(Math.PI * u); stroke(g, [[t.x + x - 0.6, t.y + bow - 1.8], [t.x + x + 0.6, t.y + bow + 2]], pal.shade, [[0, 0.3], [0.5, 1.3], [1, 0.3]], 0.8); }
    return;
  }
  // scrunchie: a soft gathered ring (7 shallow puffs), never a star
  const n = 14, pts = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; const r = t.r * (i % 2 ? 0.86 : 1.02); pts.push([t.x + Math.cos(a) * r * (t.flat ? 0.75 : 1), t.y + Math.sin(a) * r]); }
  const p = closed(pts, 4);
  ink(g, [p], pal.line, 1.2, 0.7); fillP(g, p, color);
  for (let i = 1; i < n; i += 2) { const a = (i / n) * Math.PI * 2; stroke(g, [[t.x + Math.cos(a) * t.r * 0.3, t.y + Math.sin(a) * t.r * 0.3], [t.x + Math.cos(a) * t.r * 0.72, t.y + Math.sin(a) * t.r * 0.72]], pal.shade, [[0, 0.3], [1, 1.2]], 0.9); }
  g.beginFill(pal.light, 0.9); g.drawEllipse(t.x - t.r * 0.35, t.y - t.r * 0.4, t.r * 0.28, t.r * 0.18); g.endFill();
}


/** Style key (unknown styles fall back to long). */
export function hairKey(style) { return ['long', 'bob', 'twin', 'pony', 'bun', 'curls', 'starfall'].includes(style) ? style : 'long'; }
/** Ears show only where the hair is pulled back. */
export const EARS_SHOWN = { pony: true, bun: true, twin: true };

/**
 * Back hair into the back-hair head container `c` (head-local units).
 * Returns { mass, tails: [{ c, pivot }], stars } for the idle animation.
 */
export function buildBackHair(c0, H, item, hp) {
  let c = c0;
  const out = { mass: null, tails: [], stars: null };
  const hasTips = item.tips != null;
  if (H.back.length) {
    // the mass + its dye bands + strands share one container so the sway skew moves them together
    const m = new PIXI.Container(); c.addChild(m); out.mass = m;
    c = m;
    const sh = drawHairGroup(c, H.back, hp, { perLock: true });
    sh.beginFill(hp.shade, 0.5); for (const s of H.back) sh.drawPolygon(s.flatMap((p) => [p[0], p[1]])); sh.endFill();
    drawShine(sh, hp, H.shineBack);
    if (H.tipsFrom != null && hasTips) out.stars = hairTips(c, H.back, H.tipsFrom, item, hp, H.stars, { perLock: true, wash: true });
    const gs = new PIXI.Graphics(); c.addChild(gs);
    for (const s of H.strands.filter((q) => q[0][1] > 60 || Math.abs(q[0][0]) > 60 || q[0][1] < -70)) stroke(gs, s, hp.line, [[0, 0.2], [0.4, 1.1], [1, 0.1]], 0.45);
    for (const s of H.curlMarks || []) stroke(gs, s, hp.line, [[0, 0.2], [0.5, 1.2], [1, 0.2]], 0.5);
  }
  // swaying tails (twin / pony): own container pivoting at the tie
  for (const T of H.tails) {
    const tc = new PIXI.Container(); tc.pivot.set(T.pivot[0], T.pivot[1]); tc.position.set(T.pivot[0], T.pivot[1]); c0.addChild(tc);
    const sh = drawHairGroup(tc, T.shapes, hp, { perLock: true });
    sh.beginFill(hp.shade, 0.5); for (const s of T.shapes) sh.drawPolygon(s.flatMap((p) => [p[0], p[1]])); sh.endFill();
    drawShine(sh, hp, T.shine || []);
    if (hasTips && T.tipsFrom != null) hairTips(tc, T.shapes, item.tipsFrom != null ? item.tipsFrom : T.tipsFrom, item, hp, null, { perLock: true, wash: true });
    const gs = new PIXI.Graphics(); tc.addChild(gs);
    for (const s of T.strands || []) stroke(gs, s, hp.line, [[0, 0.2], [0.4, 1.1], [1, 0.1]], 0.45);
    out.tails.push({ c: tc, pivot: T.pivot });
  }
  return out;
}

/** Front hair (cap, fringe, locks, shine, tips, ties) into the head container `c`, after the face. */
export function buildFrontHair(c, H, item, hp, tieColor) {
  const out = { stars: null };
  const sh = drawHairGroup(c, H.front, hp);
  if (H.frontLocks && H.frontLocks.length) {
    const fl = drawHairGroup(c, H.frontLocks, hp, { perLock: true });
    for (const s of H.curlMarksFront || []) stroke(fl, s, hp.line, [[0, 0.2], [0.5, 1.1], [1, 0.2]], 0.5);
  }
  if (H.lights) {
    const light = mix(hp.c2, 0xffdec3, 0.18);
    for (const [cp, width] of H.lights) {
      fillP(sh, lock(cp, width, { root: 0.05, n: 4 }), light, 0.48);
    }
  }
  for (const s of H.parts) stroke(sh, s, hp.shade, [[0, 0.3], [0.3, 1.6], [1, 0.1]], 1);
  drawShine(sh, hp, H.shine);
  if (H.tipsFrom != null && item.tips != null) hairTips(c, H.front.slice(-2), H.tipsFrom, item, hp);
  const tg = new PIXI.Graphics(); c.addChild(tg);
  for (const t of H.ties) drawTie(tg, t, tieColor, hp.line);
  return out;
}

/** Fine front strands (drawn last, over the brows-through-fringe). */
export function frontStrands(c, H, hp) {
  const gs = new PIXI.Graphics(); c.addChild(gs);
  for (const s of H.strands.filter((q) => !(q[0][1] > 60 || Math.abs(q[0][0]) > 60 || q[0][1] < -70))) stroke(gs, s, hp.line, [[0, 0.2], [0.4, 0.8], [1, 0.1]], 0.35);
}
