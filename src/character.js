// Procedurally drawn girl in the WEBTOON style (soft-anime eyes from the gacha
// prototype), with layered, customizable outfit pieces. Owner-approved
// reference: scratchpad like/webtoon (proto.js, lineup.png, STYLE.md).
//
// =============================================================================
// PUBLIC API (unchanged, used all over the game)
//   createCharacter(eq, skinIdx, opts) -> PIXI.Container; root.charUpdate(ms)
//       animates it (ms = DELTA time). eq = { hair, dress, shoes, hat, neck,
//       bag, special } item ids. opts = { look, pose } where look = save.look
//       face features (items.js FEATURES / EYE_COLORS / LIP_COLORS / DYES) and
//       pose = 'wave'|'hips'|'yay'|'peace' (anything else = idle).
//       Optional extras: opts.expr ('smile'|'open'|'laugh'|'happy'|'wink'|
//       'surprise'), opts.tie (scrunchie colour).
//   characterAtHeight(eq, skin, heightPx, opts) -> same, scaled by heightPx/560
//       (also picks a heavier line for small figures; opts is not mutated).
//   playerOpts() -> { look: save.look }
//   Everything from ./charkit.js is re-exported (GEO, ARM_POSES, NECK_Y, ...).
//
// STYLE (never drift back to the rejected sticker art): thin warm ink (a
// darker tone of each part's own colour, never black; thin toward the light,
// heavier under/right), flat colour + ONE cel-shade tone, big soft-anime eyes
// (iris clipped by the lid, one soft catchlight, tapered lash
// line), shaped hair clumps with a designed fringe and 1-3 comma shines,
// matte fabric (no white gloss on cloth or shoes), real hands with thumbs.
// NEVER: white rings round irises, star sparkles on every eye, helmet hair,
// stamped shine bands, ball-joint elbows or mitten hands, glossy streaks on
// clothes, identical faces, visible circle construction, PIXI masks.
//
// FRAME (root units = this container's units): origin (0,0) = ground between
// the feet, y negative is up; the whole figure incl. hair fits x -110..110,
// y -470..0 (measured: x -91..93, y -471..0 at bun top). Body centre line x 0.
// ~4.5 heads: face 105 tall, legs 44 % of the height.
//   world (body modules) -> root:  (0.93 x, -4.6 + 0.93 y)
//   head-local (face centre 0,0)  -> root: (0.995 hx, -383.85 + 0.995 hy)
//
// ANCHORS (root units; charkit.js GEO has them all, viewer-right side unless
// both are given; mirror x for the left):
//   hair dome top (0,-450) (bun top -467)   hat line y -424 (GEO.hatY)
//   hat side clips (±46,-418) GEO.hatSide   halo (0,-463), ring ry <= 6
//   hairline -415   brows (±19.4,-396)       eyes (±19.4,-377)  GEO.EY
//   face centre (0,-384) GEO.HY              ears (±44,-379) (pony/bun/twin)
//   cheeks/blush (±24,-360)   nose (1.5,-357)   mouth (0.5,-347)
//   chin (0,-331) = head pivot GEO.headPivot (0,-330)
//   neck top -341 / base -319 GEO.NECK_Y (half-width 7); choker y -322 ±9
//   collar (±11,-309) GEO.collar; pendant (0,-300) GEO.pendant
//   shoulders (-31.6,-307) / (31.6,-303) GEO.shoulder; necklines y -291..-294
//   waist seam y -252 GEO.WAIST (= skirt top, half-width 21.4; belt -257..-248)
//   hips y -221 GEO.HIP (±34) = breathing pivot GEO.bodyPivot (0,-221)
//   crotch (2,-190)   knees y -114   ankles free (-23,-29) / weight (6.5,-22)
//   feet: free foot (-26,-4) turned out, heel lifted; weight foot (6.5,-4)
//   hands: relaxed grip L (-41,-198) (wand) / R (45,-196) (bag) GEO.handDown
//          on hip L (-34,-242) / R (37,-239) GEO.handHip
//   wings (0,-290) GEO.wingsAt; aura / orbit / butterflies (0,-236)
//   ARM_POSES[name].L/.R = { sh, el, wr, hand, up } for relax grip hip wave
//   peace yay (root units).
//
// MODULES
//   charink.js   math, colour palettes, ink/fill/clip/stroke primitives, motifs
//   charbody.js  legs + torso + bare feet, arms + hands, head, face system
//   charhair.js  the 7 hair styles (back + front parts, ties, dip-dye tips)
//   chardress.js the 7 dresses + decos, sleeves, default camisole
//   characc.js   shoes, hats / hair decos (fitted to each hair style's dome),
//                necklaces, bags (in the right grip fist), wand (left grip
//                fist), wings, orbit, flyers and auras - drawn at the anchors
//                below in the same ink / cel style
//   charkit.js   GEO / ARM_POSES anchors + the old sticker kit (re-exported)
//
// CONTAINER TREE (back to front)
//   wings (characc.js) -> fxBack -> lux shimmer -> fig (world units):
//     backHair (head transform; .mass sways, twin/pony tails sway) ->
//     lower (skirtBack, legs + bare feet, skirt shadow on the legs, shoes) ->
//     upper (pivot = hips: torso skin, neck shadow, collarbones, dress, bag,
//            arms + sleeves, necklace) ->
//     head (face, eyes open/closed, nose, mouth, brows, front hair, ties,
//           brows through the fringe, hats) ->
//     raised (copies upper's transform: raised arms in front of the hair, wand)
//   -> butterflies / orbit / planet / aura.
//
// IDLE ANIMATION (charUpdate): breathing 2.6 s (upper.scale.y ±1.2 %, head
// lifts 2.2 with a 120 ms lag), head tilt ±0.045 + slow sway about the chin
// (back hair shares it), hair sway 2.1 s (tails ±0.06, long/curly back mass
// skew), blink 120 ms every 1.8-5 s (1 in 4 double; the closed-eye frame is
// pre-built and toggled), wave arm sway, starfall stars twinkle.
//
// VARIETY: the face turn (±0.12), jaw (0.96-1.04), head tilt direction and the
// idle pose (both arms down / one hand on a hip) are seeded from the LOOK +
// skin, so the player's own girl looks and stands the same every time while
// rivals with other looks differ.
// =============================================================================

import { byId, SKINS, DYES, EYE_COLORS, LIP_COLORS } from './items.js';
import { save } from './save.js';
import { cacheCanvasPaths } from './charpaths.js';
import { rand, drawSparkle, lighten } from './util.js';
import {
  GEO, LEGACY, FIG_SCALE, FIG_Y, HEAD_PIVOT_W, HEAD_SCALE, HEAD_INNER_Y,
  setLW, getLW, lwForHeight, hashStr,
} from './charkit.js';
import {
  clamp, mix, skinPal, hairPal, closed, xf, move, fillP, group, clip, stroke, ellipsePts,
  setInkLW, getInkLW, beginClips, finalizeClips,
} from './charink.js';
import {
  TORSO, legData, legShape, ARMS, armData, armShape, handShapes, drawHead, drawBrow,
} from './charbody.js';
import { hairStyle, hairKey, EARS_SHOWN, buildBackHair, buildFrontHair, frontStrands } from './charhair.js';
import { drawOutfit, drawSleeve, footSkins } from './chardress.js';
import {
  drawShoes, drawHat, drawNecklace, drawBag, drawWand, drawWings, drawOrbit, updateOrbit,
  buildFlyers, updateFlyers, buildAura, updateAura,
} from './characc.js';

export * from './charkit.js';

/** Options that draw the player's own face, hair dye and eye colour. */
export function playerOpts() { return { look: save.look }; }

const DEFAULT_HAIR = { style: 'bun', c1: 0x5b3a29, c2: 0x7a513a };
// Keep the fixed body curves and the finite set of hair/pose silhouettes.
// Colour, ink weight, clothes and animated layers stay per model.
const hairCurves = new Map();
const armCurves = new Map();
const legs = [legData(1), legData(-1)];
const legShapes = legs.map(leg => legShape(leg));
const withFeet = legShapes.concat(footSkins(legs));
const torso = closed(TORSO, 5);
const HIP_W = (GEO.HIP - FIG_Y) / FIG_SCALE; // breathing pivot in world units
const rootToWorld = (x, y) => [x / FIG_SCALE, (y - FIG_Y) / FIG_SCALE];

/** Line weight for a figure shown heightPx tall (thin ink at full size, heavier when tiny). */
export function inkForHeight(heightPx) { return clamp(Math.pow((1.19 * 560) / Math.max(40, heightPx), 0.43), 0.9, 2.4); }

export function createCharacter(eq, skinIdx = 0, opts = {}) {
  const prevLW = getLW(), prevInk = getInkLW();
  const o = opts || {};
  setInkLW(o._ink || 1.3);
  setLW(o._lw || 2.4);
  try {
    return buildCharacter(eq || {}, skinIdx || 0, o);
  } finally {
    setLW(prevLW); setInkLW(prevInk);
  }
}

/** Convenience: character scaled to a given pixel height (heavier lines when small). */
export function characterAtHeight(eq, skin, heightPx, opts) {
  const ch = createCharacter(eq, skin, { ...(opts || {}), _ink: inkForHeight(heightPx), _lw: lwForHeight(heightPx) * 0.55 });
  ch.scale.set(heightPx / 560);
  return ch;
}


/** Per-arm pose (ARMS keys) for the game pose; an arm that holds something uses 'grip'. */
function armPoses(pose, holdsL, holdsR, seed) {
  const out = { L: 'relax', R: 'relax' };
  // the star wand goes UP (fist beside her head) when she cheers or waves with it, or when the bag hand
  // is busy too - otherwise a wand + bag girl would stand with both arms hanging in every pose
  const wandUp = holdsL && (pose === 'wave' || pose === 'yay' || (holdsR && (pose === 'peace' || pose === 'hips')));
  if (pose === 'hips') { out.L = 'hip'; out.R = 'hip'; } else if (pose === 'hip') { out.R = 'hip'; } else if (pose === 'yay') { out.L = 'yay'; out.R = 'yay'; } else if (pose === 'wave') {
    if (!holdsL) out.L = 'wave'; // with the wand, waving the wand IS the wave
  } else if (pose === 'peace') {
    if (!holdsL) { out.L = 'peace'; out.R = 'hip'; } else if (!holdsR) { out.R = 'peace'; out.L = 'hip'; }
  } else {
    const v = seed % 3; // idle variety: both down, right hand on hip, left hand on hip
    if (v === 1) out.R = 'hip'; else if (v === 2) out.L = 'hip';
  }
  if (holdsL) out.L = wandUp ? 'gripUp' : 'grip';
  if (holdsR) out.R = 'grip';
  return out;
}

function buildCharacter(eq, skinIdx, opts) {
  beginClips();
  const root = new PIXI.Container();
  const skin = SKINS[((skinIdx % SKINS.length) + SKINS.length) % SKINS.length];
  const look = opts.look || {};
  let hair = eq.hair ? byId[eq.hair] : null;
  // hair dye recolours any hairstyle (Mythic hair keeps its own night-sky palette)
  const dye = look.hairDye ? DYES[look.hairDye % DYES.length] : null;
  if (hair && dye && dye.hex != null && hair.rar < 6) {
    hair = { ...hair, p: { ...hair.p, c1: dye.hex, c2: lighten(dye.hex, 0.3), tips: undefined } };
  }
  const dress = eq.dress ? byId[eq.dress] : null;
  const shoes = eq.shoes ? byId[eq.shoes] : null;
  const hat = eq.hat ? byId[eq.hat] : null;
  const neck = eq.neck ? byId[eq.neck] : null;
  const bag = eq.bag ? byId[eq.bag] : null;
  const special = eq.special ? byId[eq.special] : null;
  const hairP = hair ? { ...hair.p, style: hairKey(hair.p.style), c2: hair.p.c2 != null ? hair.p.c2 : lighten(hair.p.c1, 0.3) } : DEFAULT_HAIR;

  const anim = { t: rand(0, 1000), blinkAt: rand(1500, 4000), blinking: 0, dbl: false };

  // ---------- per-girl variety, seeded from the face + skin (never from the outfit) ----------
  const seed = hashStr(`${skinIdx}|${look.eyeShape | 0}|${look.lashes | 0}|${look.brows | 0}|${look.mouth | 0}|${look.lips | 0}|${look.blush | 0}|${look.marks | 0}|${look.eyeColor | 0}`);
  const turn = (((seed >> 3) % 7) - 3) * 0.04;
  const jaw = 0.96 + ((seed >> 7) % 5) * 0.02;
  anim.tilt = ((seed >> 11) & 1 ? 1 : -1) * (0.03 + ((seed >> 12) % 3) * 0.008);
  const holdsL = !!(special && special.p.style === 'wand');
  const holdsR = !!bag;
  const arms = armPoses(opts.pose, holdsL, holdsR, seed >> 15);
  const expr = opts.expr || (opts.pose === 'yay' || opts.pose === 'wave' ? 'open' : 'smile');

  const sp = skinPal(skin);
  const hp = hairPal(hairP.c1, hairP.c2);
  const eyeHex = EYE_COLORS[((look.eyeColor || 0) % EYE_COLORS.length + EYE_COLORS.length) % EYE_COLORS.length].hex;
  const lipHex = LIP_COLORS[((look.lips || 0) % LIP_COLORS.length + LIP_COLORS.length) % LIP_COLORS.length];
  const face = {
    expr, turn, jaw, eye: eyeHex, lip: lipHex, tie: opts.tie,
    eyeShape: (look.eyeShape || 0) % 5, lashes: (look.lashes || 0) % 3, brows: (look.brows || 0) % 4,
    mouth: (look.mouth || 0) % 5, blush: (look.blush || 0) % 4, marks: (look.marks || 0) % 6,
  };

  // ---------- special: behind layers ----------
  let wings = null;
  if (special && special.p.style === 'wings') {
    wings = drawWings(special.p, special.id); wings.position.set(GEO.wingsAt[0], GEO.wingsAt[1]);
    root.addChild(wings);
  }
  const fxBack = new PIXI.Container(); // far half of the Ring of Stars passes behind her
  root.addChild(fxBack);
  const maxRar = Math.max(0, ...Object.values(eq).filter(Boolean).map((id) => (byId[id] ? byId[id].rar : 0)));
  if (maxRar >= 5) { anim.lux = new PIXI.Container(); root.addChild(anim.lux); }

  // ---------- the figure (world units) ----------
  const fig = new PIXI.Container(); fig.position.set(0, FIG_Y); fig.scale.set(FIG_SCALE); root.addChild(fig);
  const mkHead = () => {
    const c = new PIXI.Container(); c.position.set(HEAD_PIVOT_W[0], HEAD_PIVOT_W[1]); c.scale.set(HEAD_SCALE);
    const inner = new PIXI.Container(); inner.y = HEAD_INNER_Y; c.addChild(inner);
    return [c, inner];
  };
  const [backHairC, hbi] = mkHead();
  const lower = new PIXI.Container();
  const L = {};
  for (const k of ['skirtBack', 'legs', 'legShade', 'shoes']) { L[k] = new PIXI.Container(); lower.addChild(L[k]); }
  const upper = new PIXI.Container(); upper.pivot.set(0, HIP_W); upper.position.set(0, HIP_W);
  for (const k of ['torso', 'dress', 'bag', 'arms', 'neck']) { L[k] = new PIXI.Container(); upper.addChild(L[k]); }
  const [headC, hfi] = mkHead();
  const raised = new PIXI.Container(); raised.pivot.set(0, HIP_W); raised.position.set(0, HIP_W);
  fig.addChild(backHairC, lower, upper, headC, raised);
  if (wings && !/^(twin|pony)$/.test(hairP.style)) {
    // a curtain of long / bob / curly hair hid all but the wing tips: wings layer over the back hair, still behind the body
    const wc = new PIXI.Container(); wc.addChild(wings.children[0]);
    const ww = rootToWorld(GEO.wingsAt[0], GEO.wingsAt[1]); wc.position.set(ww[0], ww[1]); wc.scale.set(1 / FIG_SCALE);
    fig.addChildAt(wc, 1);
    root.removeChild(wings); wings.destroy(); wings = fig.getChildAt(1);
  }

  // ---------- hair (back) ----------
  if (!hairCurves.has(hairP.style)) hairCurves.set(hairP.style, hairStyle(hairP.style));
  const H = hairCurves.get(hairP.style);
  const backArt = buildBackHair(hbi, H, hairP, hp);

  // ---------- legs + bare feet (lower), torso (upper): one skin look, two ink passes ----------
  const bareFeet = !shoes || shoes.p.style !== 'boot';
  group(L.legs, bareFeet ? withFeet : legShapes, sp.base, sp.line, 1.45, 1.1);
  const lg = new PIXI.Graphics(); L.legs.addChild(lg);
  for (const l of legs) { const k = l.knee; stroke(lg, [[k[0] - 3, k[1] + 2], [k[0] + 1, k[1] + 4.5], [k[0] + 4, k[1] + 2.5]], sp.soft, [[0, 0.2], [0.5, 1], [1, 0.2]], 0.6); }
  group(L.torso, [torso], sp.base, sp.line, 1.45, 1.1);
  // chin cast shadow on the neck
  const nc = clip(L.torso, [torso]);
  fillP(nc, move(closed([[-40, -380], [-30, -362], [-8, -350], [0, -348], [8, -350], [30, -362], [40, -380]], 5), 0, 6), sp.shade);
  const dp = dress ? dress.p : null;
  if (dp && (dp.style === 'highlow' || dp.style === 'gown' || dp.style === 'ball' || (dp.style === 'aline' && dp.deco !== 'lace'))) {
    const cg = new PIXI.Graphics(); L.torso.addChild(cg); // collarbones on open necklines
    stroke(cg, [[-20, -326], [-12, -328], [-5, -326]], sp.soft, [[0, 0.2], [0.5, 1], [1, 0.2]], 0.55);
    stroke(cg, [[20, -323], [12, -326], [5, -325]], sp.soft, [[0, 0.2], [0.5, 1], [1, 0.2]], 0.55);
  }

  // ---------- outfit ----------
  const outfit = drawOutfit(L, { dress: dp }, sp, legs);
  if (shoes) drawShoes(L.shoes, shoes.p, legs, sp, shoes.id); // characc.js
  if (outfit.sleeves && outfit.sleeves.type === 'strap') {
    const g = new PIXI.Graphics(); L.dress.addChild(g);
    for (const s of [-1, 1]) stroke(g, [[s * 19, -309], [s * 22, -320], [s * 24, -330 + (s > 0 ? 3 : 0)]], outfit.sleeves.pal.base, [[0, 2.4], [1, 2.0]]);
  }

  // ---------- bag (behind the holding hand, so the fist closes over the strap) ----------
  if (bag) L.bag.addChild(drawBag(bag.p, bag.id));
  // ---------- wand (raised layer: in front of the hair; the left arm is redrawn over its stick) ----------
  let wandHost = raised;
  if (holdsL) {
    if (arms.L === 'gripUp' && opts.pose === 'wave') {
      // waving the wand: arm + wand sway together about the shoulder
      const a = ARMS.gripUp.L, wc = new PIXI.Container(); wc.pivot.set(a.sh[0], a.sh[1]); wc.position.set(a.sh[0], a.sh[1]);
      raised.addChild(wc); wandHost = wc; anim.waveArm = wc; anim.waveSide = -1;
    }
    const w = drawWand(special.p, arms.L); // pivots at the grip
    wandHost.addChild(w);
    anim.wand = w;
  }

  // ---------- arms ----------
  for (const side of ['L', 'R']) {
    const a = ARMS[arms[side]][side], s = side === 'L' ? -1 : 1;
    let layer = side === 'L' && holdsL ? wandHost : a.up ? raised : L.arms;
    if (arms[side] === 'wave') {
      const wc = new PIXI.Container(); wc.pivot.set(a.sh[0], a.sh[1]); wc.position.set(a.sh[0], a.sh[1]);
      layer.addChild(wc); layer = wc;
      anim.waveArm = wc; anim.waveSide = s;
    }
    drawArm(layer, a, s, sp, outfit.sleeves);
  }

  // ---------- necklace (on the neck / neckline, after the arms) ----------
  if (neck) L.neck.addChild(drawNecklace(neck.p, neck.id));

  // ---------- head ----------
  const lash = mix(hp.line, 0x26121a, 0.55);
  const hinfo = drawHead(hfi, sp, { ...face, lash, ears: !!EARS_SHOWN[hairP.style] }, H.castLocks.concat([H.front[0]]), H.back);
  anim.eyesOpen = hinfo.eyesOpen; anim.eyesClosed = hinfo.eyesClosed;
  const [lift, tiltB] = hinfo.ex.brow;
  const browC = mix(mix(hp.line, lash, 0.3), sp.line, 0.25);
  const brows = (g, a) => {
    drawBrow(g, -hinfo.exs + hinfo.fx - 1, hinfo.ey - 19, -1, lift, tiltB, browC, face.brows, a);
    drawBrow(g, hinfo.exs + hinfo.fx - 1.5, hinfo.ey - 19, 1, lift + (expr === 'wink' ? -1 : 0), tiltB + (expr === 'wink' ? 1.2 : 0), browC, face.brows, a);
  };
  const bg = new PIXI.Graphics(); hfi.addChild(bg); brows(bg, 0.9);
  const frontArt = buildFrontHair(hfi, H, hairP, hp, opts.tie != null ? opts.tie : tieColour(hairP.c1));
  const bo = new PIXI.Graphics(); hfi.addChild(bo); brows(bo, 0.32); // brows read faintly through the fringe
  frontStrands(hfi, H, hp);
  if (hat) {
    // head-local art sized to each hair style's dome (characc.js); far parts go behind the back hair
    drawHat(hfi, hbi, hat.p, hairP.style, hat.id);
  }

  // ---------- specials in front ----------
  if (special && (special.p.style === 'butterflies' || special.p.style === 'orbit')) {
    const bl = new PIXI.Container(); root.addChild(bl);
    anim.flyers = buildFlyers(bl, fxBack, special.p, special.p.style, special.id);
  }
  if (special && special.p.style === 'planet') {
    const o = drawOrbit(special.p);
    root.addChild(o.c);
    anim.moons = o.moons;
  }
  if (special && special.p.style === 'aura') anim.auraParts = buildAura(root, special.p, special.id);
  anim.wings = wings;

  finalizeClips();

  const stars = [].concat(backArt.stars || [], frontArt.stars || []);
  const TAU = Math.PI * 2;
  const headY = HEAD_PIVOT_W[1];
  root.charUpdate = (ms) => {
    anim.t += ms;
    const t = anim.t;
    // breathing (2.6 s): chest rises, head follows a beat later
    const br = Math.sin((t / 2600) * TAU), brLag = Math.sin(((t - 120) / 2600) * TAU);
    upper.scale.y = 1 + br * 0.012;
    raised.scale.y = upper.scale.y;
    const hy = headY - (brLag * 2.2) / FIG_SCALE;
    const tilt = anim.tilt + Math.sin((t / 3200) * TAU) * 0.018;
    headC.y = hy; headC.rotation = tilt;
    backHairC.y = hy; backHairC.rotation = tilt;
    // hair sway (2.1 s)
    const sw = Math.sin((t / 2100) * TAU), sw2 = Math.sin(((t + 380) / 2100) * TAU);
    backArt.tails.forEach((tl, i) => { tl.c.rotation = (backArt.tails.length > 1 ? (i ? sw2 : -sw) : sw) * 0.06; });
    if (outfit.update) outfit.update(t); // skirt swish (chardress.js)
    if (backArt.mass && !backArt.tails.length) backArt.mass.skew.x = sw * 0.012;
    for (let i = 0; i < stars.length; i++) stars[i].alpha = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t / 420 + i * Math.PI));
    if (anim.waveArm) anim.waveArm.rotation = anim.waveSide * Math.sin((t / 620) * TAU) * 0.07;
    // blink: 120 ms, every 1.8-5 s, one in four is a double blink
    if (anim.eyesClosed) {
      anim.blinkAt -= ms;
      if (anim.blinking > 0) {
        anim.blinking -= ms;
        if (anim.blinking <= 0) {
          if (anim.dbl) { anim.dbl = false; anim.second = true; anim.blinkAt = 110; } else anim.blinkAt = rand(1800, 5000);
        }
      } else if (anim.blinkAt <= 0) {
        anim.dbl = !anim.second && Math.random() < 0.25;
        anim.second = false;
        anim.blinking = 120;
      }
      const shut = anim.blinking > 0;
      anim.eyesOpen.visible = !shut;
      anim.eyesClosed.visible = shut;
    }
    if (anim.wings) anim.wings.scale.x = Math.abs(anim.wings.scale.y) * (1 + Math.sin(t / 260) * 0.06);
    if (anim.wand) anim.wand.rotation = Math.sin(t / 700) * 0.06;
    if (anim.auraParts) updateAura(anim.auraParts, t);
    if (anim.moons) updateOrbit(anim.moons, t);
    // luxury shimmer for 5-star looks
    if (anim.lux && Math.random() < 0.05) {
      const g = new PIXI.Graphics();
      g.beginFill(Math.random() < 0.5 ? 0xffffff : 0xffe08a, 0.95);
      drawSparkle(g, 0, 0, rand(3, 7));
      g.endFill();
      g.x = rand(-95, 95); g.y = rand(-470, -10);
      anim.lux.addChild(g);
      g.meta = { life: 700, t: 0 };
    }
    if (anim.lux) {
      for (let i = anim.lux.children.length - 1; i >= 0; i--) {
        const g = anim.lux.children[i];
        g.meta.t += ms;
        g.alpha = 1 - g.meta.t / g.meta.life;
        g.rotation += ms / 300;
        if (g.meta.t >= g.meta.life) g.destroy();
      }
    }
    if (anim.flyers) updateFlyers(anim.flyers, t);
  };

  root.charUpdate(0); // place animated pieces so even a still photo shows them
  shareGeometries(root);
  return root;
}

/** Scrunchie colour that pops against the hair: warm gold on pink / red hair, candy pink on the rest. */
function tieColour(c) {
  const r = ((c >> 16) & 255) / 255, g = ((c >> 8) & 255) / 255, b = (c & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  if (mx - mn < 0.12) return 0xff7aa8; // greys / white / near-black
  let h = mx === r ? ((g - b) / (mx - mn)) * 60 : mx === g ? ((b - r) / (mx - mn) + 2) * 60 : ((r - g) / (mx - mn) + 4) * 60;
  if (h < 0) h += 360;
  return h >= 300 || h < 15 ? 0xffd166 : 0xff7aa8;
}

function armOutline(a, s) {
  const A = armData(a);
  const shapes = [armShape(A)];
  const w = A.sp[A.sp.length - 1], w0 = A.sp[A.sp.length - 3];
  let ang = Math.atan2(w[1] - w0[1], w[0] - w0[0]) - Math.PI / 2;
  if (a.hand === 'hip') ang = s * 0.55; // fingers point down + in, wrist bent back
  if (a.hand === 'relax' || a.hand === 'grip') ang += s * -0.1;
  const hand = handShapes(a.hand, w[0], w[1], ang, s > 0 ? a.hand !== 'hip' : a.hand === 'hip');
  shapes.push(...hand.shapes);
  shapes.push(ellipsePts(a.sh[0], a.sh[1] + 1, 8.6, 8.8, 20));
  return { A, hand, shapes };
}

/** Each ARMS definition belongs to one side (s = -1 left / +1 right). */
function drawArm(layer, a, s, sp, sleeves) {
  if (!armCurves.has(a)) armCurves.set(a, armOutline(a, s));
  const { A, hand, shapes } = armCurves.get(a);
  group(layer, shapes, sp.base, sp.line, 1.4, 1.0);
  const ag = new PIXI.Graphics(); layer.addChild(ag);
  for (const ln of hand.lines) stroke(ag, ln, sp.soft, [[0, 0.2], [0.5, 1.0], [1, 0.2]], 0.7);
  if (sleeves && (sleeves.type === 'strap' || sleeves.bare)) {
    // bare shoulder: hide the inner arc of the deltoid so arm and torso read as one body
    ag.beginFill(sp.base); ag.drawEllipse(a.sh[0] - s * 5.5, a.sh[1] + 1.5, 6.2, 8.2); ag.endFill();
    stroke(ag, [[a.sh[0] - s * 6, a.sh[1] + 8], [a.sh[0] - s * 3, a.sh[1] + 12]], sp.soft, [[0, 0.2], [0.5, 1], [1, 0.2]], 0.5);
  }
  const sg = new PIXI.Graphics(); layer.addChild(sg);
  drawSleeve(sg, A, sleeves, s);
}

// ============================== geometry cache ==============================
//
// Every Graphics whose drawing commands match one already seen (same shapes,
// colours, line widths) is switched onto the cached, already tessellated
// GraphicsGeometry, so rebuilding a look (wardrobe taps, runway -> vote ->
// podium, the same skin/face/hair on several girls) costs almost nothing.
// Characters never redraw their Graphics after the build, so sharing is safe;
// the cache holds one extra reference per entry and evicts the oldest.

const GEO_CACHE = new Map();
const GEO_CACHE_MAX = 900;

// one pass, two independent hashes (FNV-1a style + djb2 style) over the quantised points
let HA = 0, HB = 0;
function hashNums(arr) {
  let a = HA, b = HB;
  for (let i = 0; i < arr.length; i++) { const v = (arr[i] * 64) | 0; a = Math.imul(a ^ v, 16777619); b = (Math.imul(b, 33) + v) | 0; }
  HA = a; HB = b;
}
function geoSig(geo) {
  let h1 = 2166136261, h2 = 5381, n = 0;
  const add = (v) => { h1 = Math.imul(h1 ^ v, 16777619); h2 = (Math.imul(h2, 33) + v) | 0; n++; };
  const data = (d) => {
    const sh = d.shape;
    add(sh.type | 0);
    if (sh.points) { add(sh.points.length); HA = h1; HB = h2; hashNums(sh.points); h1 = HA; h2 = HB; add(sh.closeStroke ? 1 : 0); }
    else { add((sh.x * 64) | 0); add((sh.y * 64) | 0); add(((sh.radius || 0) * 64) | 0); add(((sh.width || 0) * 64) | 0); add(((sh.height || 0) * 64) | 0); }
    const f = d.fillStyle, l = d.lineStyle;
    add(f.visible ? 1 : 0); if (f.visible) { add(f.color | 0); add((f.alpha * 255) | 0); add(f.texture && f.texture !== PIXI.Texture.WHITE ? 7 : 0); }
    add(l.visible ? 1 : 0);
    if (l.visible) { add(l.color | 0); add((l.alpha * 255) | 0); add((l.width * 64) | 0); add(((l.alignment || 0) * 64) | 0); add(l.native ? 1 : 0); add(l.cap === 'round' ? 1 : l.cap === 'square' ? 2 : 0); add(l.join === 'round' ? 1 : l.join === 'bevel' ? 2 : l.join === 'miter' ? 3 : 0); add(((l.miterLimit || 0) * 16) | 0); }
    if (d.matrix) { const m = d.matrix; add((m.a * 1e4) | 0); add((m.b * 1e4) | 0); add((m.c * 1e4) | 0); add((m.d * 1e4) | 0); add((m.tx * 64) | 0); add((m.ty * 64) | 0); }
    add(d.holes ? d.holes.length : 0);
    if (d.holes) d.holes.forEach(data);
  };
  geo.graphicsData.forEach(data);
  return `${geo.graphicsData.length}:${n}:${h1 >>> 0}:${h2 >>> 0}`;
}
function shareGeometries(node) {
  if (node instanceof PIXI.Graphics) {
    const geo = node._geometry;
    if (geo && geo.graphicsData && geo.graphicsData.length && !(node.batches && node.batches.length)) {
      const key = geoSig(geo);
      cacheCanvasPaths(node);
      const hit = GEO_CACHE.get(key);
      if (hit && hit !== geo) {
        geo.refCount--; if (geo.refCount <= 0) geo.dispose();
        node._geometry = hit; hit.refCount++;
        GEO_CACHE.delete(key); GEO_CACHE.set(key, hit); // most recently used last
      } else if (!hit) {
        GEO_CACHE.set(key, geo); geo.refCount++;
        if (GEO_CACHE.size > GEO_CACHE_MAX) {
          const [k0, g0] = GEO_CACHE.entries().next().value;
          GEO_CACHE.delete(k0);
          g0.refCount--; if (g0.refCount <= 0) g0.dispose();
        }
      }
    }
  }
  if (node.children) for (const c of node.children) shareGeometries(c);
}
