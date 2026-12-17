// Procedurally drawn girl in the flat-cute "sticker" style (Toca / Avatar
// World charm, Gacha-sparkly eyes), with layered, customizable outfit pieces.
//
// =============================================================================
// PUBLIC API (unchanged, used all over the game)
//   createCharacter(eq, skinIdx, opts) -> PIXI.Container; root.charUpdate(ms)
//       animates it (ms = DELTA time). eq = { hair, dress, shoes, hat, neck,
//       bag, special } item ids. opts = { look, pose } where look = save.look
//       face features (items.js FEATURES) and pose = 'wave'|'hips'|'yay'|'peace'.
//   characterAtHeight(eq, skin, heightPx, opts) -> same, scaled by heightPx/560
//       (also picks a thicker outline for small figures; opts is not mutated).
//   playerOpts() -> { look: save.look }
//   Everything from ./charkit.js is re-exported (geometry + drawing kit).
//
// FRAME: origin (0,0) = ground between the feet, y negative is up. The figure
// fits x -110..110, y -470..0 (twin tails reach ±130, the bun top -480).
// Proportions ~2.8 heads: head centre HY -334 (radii 90 x 82), shoulder line
// NECK_Y -244, waist WAIST -184, hips HIP -150.
//
// GEOMETRY / ANCHORS (src/charkit.js -> GEO, ARM_POSES, SKIRT_FRAME_NEW):
//   GEO.hatY -434 (hair surface on the crown), GEO.hatSide (±52, -416),
//   GEO.halo (0, -466), GEO.chin (0, -248), GEO.ear (±88, -318),
//   GEO.neck (0, -244), GEO.collar (±18, -244), GEO.pendant (0, -226),
//   GEO.shoulder (±35, -222), torso half-width 36 @-222 / 27 @waist / 30 @hip,
//   GEO.waistBand {y -184, halfW 31}, GEO.skirtTop -182,
//   GEO.handDown (±52, -156), GEO.handHip (±37, -171),
//   GEO.legs (tubes), GEO.knees -80, GEO.feet (-21,0) & (28,0) (right = weight leg),
//   GEO.wingsAt (0, -215), GEO.specialsAt (0, -230),
//   GEO.bodyPivot (0, HIP) upper body, GEO.headPivot (0, -240) head + back hair.
//
// DRAWING KIT (charkit.js): M(x,y).L/Q/C(...).pts, ell, tube([x,y,r] nodes),
//   sym(rightHalf), clipBelow, shape(g, pts, fill, {band, fx, fy, inner, lw, ol})
//   = fill + ONE shade crescent (bottom-right) + inner details + tinted outline,
//   skinShape(...) for skin, outlineOf / shadeOf / hiOf / detailOf colour rules,
//   getLW() current outline width (set per character from its display size),
//   stroke(g, w, col, a) round-capped lines, sparkle(), heart().
//
// CONTAINER TREE (back to front)
//   wings -> lux shimmer -> backHair (pivots with the head; twin tails / pony
//   are sub-containers) -> legs (+ bare feet) -> shoes -> upper (pivot (0,HIP):
//   torso, [default top+shorts | dress], arms down/on hip, bag + hand over the
//   strap, wand, necklace) -> headG (pivot (0,-240): ears+neck+face shape,
//   face, side locks, bangs cap, hat) -> raised arms (copies upper's
//   transform) -> butterflies / orbit / planet / aura.
//
// IDLE ANIMATION (charUpdate): breathing 2.6 s (upper.scale.y ±1.2 %, head
// lifts 2.2 with a 120 ms lag), head tilt per character ±0.045 + slow sway,
// hair sway 2.1 s (tails/pony ±0.06, locks ±0.025, ringlets ±0.04, long back
// hair skew), blink 120 ms every 1.8-5 s (1 in 4 double), wave hand wiggle.
// Per-character default pose (hand on hip left/right or both down) and head
// tilt are seeded from hash(hair + dress + skin) so crowds don't look cloned.
//
// NOTES FOR THE NEXT IMPLEMENTERS (dress / shoes / hats / necklaces / bags /
// specials) -- the outfit drawers at the bottom of this file are the OLD art
// re-anchored with transforms (see LEGACY_*). Replace each with sticker-style
// shape() art in the new frame and drop its LEGACY transform:
//   * DRESSES + SHOES: done, in src/chardress.js (buildDress / drawShoes /
//     drawBareToes). Skirts are P(t,v) surfaces on SKIRT_FRAME-like frames
//     with every deco placed in (t,v); the high-low back panel sits behind
//     the legs with upper's transform; ball/gown skirts are parts.skirt
//     (sway); ball/gown/mermaid hide the feet -> toe caps after `upper`;
//     sleeves are drawn after each arm in that arm's layer (raised or not).
//   * drawHat(p): old topY -434 == new GEO.hatY, so hats line up; they now
//     live in headG (tilt with the head). Restyle with outlines.
//   * drawNecklace(p): shifted +40 (LEGACY_NECK_DY); new chain (±18,-244)
//     dipping to -234, pendant (0,-226), drawn on the bodice.
//   * drawBag(p): shifted +20 (LEGACY_BAG_DY) to hang from GEO.handDown; the
//     right mitten is redrawn over the strap.
//   * drawWand(p): grip moved to the left GEO.handDown.
//   * drawWings(p): attach moved to GEO.wingsAt and squashed; still spans
//     ±190 -- redraw within ±110.
// =============================================================================

import { byId, SKINS, DYES, EYE_COLORS, LIP_COLORS } from './items.js';
import { save } from './save.js';
import { rand, starPoints, drawHeart, drawSparkle, darken, lighten, drawDiamond, mixColor, colorFamily } from './util.js';
import {
  HY, NECK_Y, WAIST, HIP, EY, GEO, ARM_POSES,
  M, ell, tube, spinePts, sym, rotPts, scaleAbout, clipBelowFn, bbox,
  shape, skinShape, stroke, polyline, sparkle, heart,
  outlineOf, shadeOf, hiOf, detailOf, skinOutline, skinShade, skinHi, lum, mix,
  getLW, setLW, lwForHeight, hashStr,
} from './charkit.js';
import {
  drawHat, drawNecklace, drawBag, drawWand, drawWings, drawOrbit, updateOrbit,
  buildFlyers, updateFlyers, buildAura, updateAura,
} from './characc.js';
import { buildDress, drawShoes, drawBareToes } from './chardress.js';

export * from './charkit.js';

/** Options that draw the player's own face, hair dye and eye colour. */
export function playerOpts() { return { look: save.look }; }

// LEGACY frame of the not-yet-restyled outfit drawers below (old body).
const HEAD_Y = -352;
const HEAD_R = 86;
const SHOULDER_Y = -292;
const HIP_Y = -158;

const LASH = 0x3a1f2e; // plum lash/ink colour: never pure black

export function createCharacter(eq, skinIdx = 0, opts = {}) {
  const prev = getLW();
  setLW((opts && opts._lw) || 4.2);
  try {
    return buildCharacter(eq || {}, skinIdx || 0, opts || {});
  } finally {
    setLW(prev);
  }
}

function buildCharacter(eq, skinIdx, opts) {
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

  const anim = { t: rand(0, 1000), blinkAt: rand(1500, 4000), blinking: 0, dbl: false, wingT: 0, butterflies: [] };

  // ---------- per-character variety (deterministic per outfit + skin) ----------
  const seed = hashStr(`${eq.hair || ''}|${eq.dress || ''}|${skinIdx}`);
  const holdsL = !!(special && special.p.style === 'wand');
  const holdsR = !!bag;
  const pose = armPose(opts.pose, holdsL, holdsR);
  if (!opts.pose) {
    const v = seed % 3;
    if (v === 0 && !holdsL) pose[-1] = 'hips';
    else if (v === 1 && !holdsR) pose[1] = 'hips';
  }
  anim.tilt = ((seed >> 5) & 1 ? 1 : -1) * 0.045;
  const lean = -0.02;   // contrapposto: upper body leans toward the relaxed (left) leg
  const hipShift = 2;   // ...and the hip line slides toward the weight (right) leg

  // ---------- special: behind layers ----------
  let wings = null;
  if (special && special.p.style === 'wings') {
    wings = drawWings(special.p);          // characc.js: drawn around (0,0) = GEO.wingsAt
    wings.position.set(GEO.wingsAt[0], GEO.wingsAt[1]);
    root.addChild(wings);
  }
  // A curtain of long / bob / curly hair hid all but the wing tips: there the
  // wings layer over the back hair (Gacha-style), still behind the body. Twin
  // tails and ponytails keep the wings behind them so the tails stay visible.
  const wingsOverHair = !!(wings && hair && !/^(twin|pony)$/.test(hair.p.style));
  // far half of the Ring of Stars passes behind her (characc.js updateFlyers)
  const fxBack = new PIXI.Container();
  root.addChild(fxBack);

  // Wearing any 5★ piece makes the whole look shimmer subtly.
  const maxRar = Math.max(0, ...Object.values(eq).filter(Boolean).map((id) => (byId[id] ? byId[id].rar : 0)));
  anim.maxRar = maxRar;
  if (maxRar >= 5) {
    const lux = new PIXI.Container();
    root.addChild(lux);
    anim.lux = lux;
  }

  // ---------- hair (built together: back pieces + front pieces) ----------
  // a crown / tiara / beret / headband sits on the crown: no cowlick poking out behind it
  const hairArt = hair ? buildHair(hair.p, { noCowlick: !!(hat && /^(crown|tiara|diadem|beret|bunny)$/.test(hat.p.style)) }) : null;
  const headPivotY = GEO.headPivot[1];
  const backHair = hairArt ? hairArt.back : null;
  if (backHair) {
    backHair.pivot.set(0, headPivotY);
    root.addChild(backHair);
  }
  if (wingsOverHair) root.addChild(wings); // re-parent above the back hair

  // ---------- dress (chardress.js): back panel behind the legs ----------
  const dressArt = dress ? buildDress(dress.p) : null;
  if (dressArt && dressArt.back) {
    const db = new PIXI.Container();
    db.pivot.set(0, HIP); db.position.set(hipShift, HIP); db.rotation = lean;
    db.addChild(dressArt.back);
    root.addChild(db);
  }

  // ---------- legs + feet ----------
  const longHem = !!(dressArt && dressArt.long);
  // open pumps (heels / crystal) show the top of the bare foot above the vamp
  const openShoe = !!(shoes && /^(heel|crystal)$/.test(shoes.p.style));
  root.addChild(drawLegs(skin, (!shoes || openShoe) && !longHem));
  if (shoes && !longHem) root.addChild(drawShoes(shoes.p));

  // ---------- upper body ----------
  const upper = new PIXI.Container();
  upper.pivot.set(0, HIP);
  upper.position.set(hipShift, HIP);
  upper.rotation = lean;
  const torso = new PIXI.Graphics();
  skinShape(torso, torsoPts(), skin, { band: 4 });
  upper.addChild(torso);
  const parts = {};
  if (dressArt) {
    upper.addChild(dressArt.front);
    if (dressArt.skirt) parts.skirt = dressArt.skirt; // ball / gown sway
  } else {
    upper.addChild(drawBasics());
  }

  // ---------- arms ----------
  const arms = new PIXI.Graphics();
  const raised = new PIXI.Container();
  raised.pivot.copyFrom(upper.pivot); raised.position.copyFrom(upper.position); raised.rotation = upper.rotation;
  const raisedG = new PIXI.Graphics();
  raised.addChild(raisedG);
  for (const s of [-1, 1]) {
    const P = ARM_POSES[pose[s]] || ARM_POSES.down;
    const up = P.h[1] < -240;
    if (!up) { drawArm(arms, s, P, skin); continue; }
    if (pose[s] === 'wave') {
      // upper arm in place, forearm + hand on a pivot at the elbow so it can wiggle
      drawArm(raisedG, s, P, skin, 'upper');
      const fore = new PIXI.Container();
      const fg = new PIXI.Graphics();
      drawArm(fg, s, P, skin, 'fore');
      fore.addChild(fg);
      fore.pivot.set(s * P.e[0], P.e[1]); fore.position.set(s * P.e[0], P.e[1]);
      raised.addChild(fore);
      anim.waveArm = fore; anim.waveSide = s;
    } else {
      drawArm(raisedG, s, P, skin);
    }
  }
  upper.addChild(arms);
  if (dressArt) { // sleeves / off-shoulder puffs over each arm, in that arm's layer
    const sleeves = new PIXI.Graphics();
    for (const s of [-1, 1]) {
      const P = ARM_POSES[pose[s]] || ARM_POSES.down;
      dressArt.sleeve(P.h[1] < -240 ? raisedG : sleeves, s, pose[s]);
    }
    upper.addChild(sleeves);
  }

  // ---------- bag (hangs from the right hand) ----------
  if (bag) {
    const b = drawBag(bag.p);              // characc.js: hangs from GEO.handDown
    upper.addChild(b);
    const hand = new PIXI.Graphics();   // mitten back over the strap
    drawArm(hand, 1, ARM_POSES.down, skin, 'hand');
    upper.addChild(hand);
  }

  // ---------- wand (left hand) ----------
  if (special && special.p.style === 'wand') {
    // held in FRONT of the hair (raised layer = upper's transform, above headG)
    // so long front locks never hide the star; the mitten is redrawn over the stick
    const w = drawWand(special.p);         // characc.js: pivots at the left GEO.handDown grip
    raised.addChild(w);
    anim.wand = w;
    const hand = new PIXI.Graphics();
    drawArm(hand, -1, ARM_POSES.down, skin, 'hand');
    raised.addChild(hand);
  }

  // ---------- necklace ----------
  if (neck) {
    const n = drawNecklace(neck.p);        // characc.js: on the bodice at GEO.collar / GEO.pendant
    upper.addChild(n);
  }
  root.addChild(upper);
  // toes peeking out in front of a floor-length hem
  if (longHem) root.addChild(shoes ? drawShoes(shoes.p, true) : drawBareToes(skin));

  // ---------- head ----------
  const headG = new PIXI.Container();
  headG.pivot.set(0, headPivotY);
  headG.addChild(drawHead(skin));
  const browCol = browColour(hair ? hair.p.c1 : 0x5b3a29, skin);
  const face = drawFace(look, skin, browCol);
  headG.addChild(face);
  anim.eyesOpen = face.eyesOpen;
  anim.eyesClosed = face.eyesClosed;
  if (hairArt) headG.addChild(hairArt.front);
  if (hat) headG.addChild(drawHat(hat.p, hair ? hair.p.style : '')); // characc.js, on GEO.hatY
  root.addChild(headG);
  root.addChild(raised);

  // where the neck sits after the lean, so the head follows the body
  const headX = hipShift + Math.sin(lean) * (HIP - headPivotY);
  anim.headX = headX;

  // ---------- butterflies / orbiting stars special ----------
  if (special && (special.p.style === 'butterflies' || special.p.style === 'orbit')) {
    const bl = new PIXI.Container();
    root.addChild(bl);
    anim.flyers = buildFlyers(bl, fxBack, special.p, special.p.style);
  }
  if (special && special.p.style === 'planet') {
    const o = drawOrbit(special.p);
    o.c.position.set(-112, -404);          // floating beside her head (left), clear of the face
    root.addChild(o.c);
    anim.moons = o.moons;
  }
  // ---------- auras (Glitter Aura, Heart Halo, Snow Shimmer): drawn IN FRONT so they are easy to see ----------
  if (special && special.p.style === 'aura') {
    anim.auraParts = buildAura(root, special.p);
  }
  anim.wings = wings;

  const hp = hairArt ? hairArt.parts : {};
  const TAU = Math.PI * 2;
  root.charUpdate = (ms) => {
    anim.t += ms;
    const t = anim.t;
    // breathing (2.6 s): chest rises, head follows a beat later
    const br = Math.sin((t / 2600) * TAU);
    const brLag = Math.sin(((t - 120) / 2600) * TAU);
    upper.scale.y = 1 + br * 0.012;
    raised.scale.y = upper.scale.y;
    const lift = -brLag * 2.2;
    const tilt = anim.tilt + Math.sin((t / 3200) * TAU) * 0.018;
    headG.position.set(headX, headPivotY + lift);
    headG.rotation = tilt;
    if (backHair) { backHair.position.set(headX, headPivotY + lift); backHair.rotation = tilt; }
    // hair sway (2.1 s)
    const sw = Math.sin((t / 2100) * TAU), sw2 = Math.sin(((t + 380) / 2100) * TAU);
    if (hp.tails) hp.tails.forEach((tc, i) => { tc.rotation = (i ? sw2 : -sw) * 0.05; });
    if (hp.pony) hp.pony.rotation = sw * 0.06;
    if (hp.locks) hp.locks.forEach((lc, i) => { lc.rotation = (i ? sw2 : sw) * 0.025; });
    if (hp.ringlets) hp.ringlets.forEach((rc, i) => { rc.rotation = (i % 2 ? sw2 : sw) * 0.04; });
    if (hp.mass) hp.mass.skew.x = sw * 0.015;
    if (hp.stars) hp.stars.forEach((st, i) => { st.alpha = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t / 420 + i * Math.PI)); });
    if (parts.skirt) parts.skirt.skew.x = sw * 0.008;
    if (anim.waveArm) anim.waveArm.rotation = anim.waveSide * Math.sin((t / 620) * TAU) * 0.18;
    // blink: 120 ms, every 1.8-5 s, one in four is a double blink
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
    const closed = anim.blinking > 0;
    anim.eyesOpen.visible = !closed;
    anim.eyesClosed.visible = closed;
    // wings flutter
    if (anim.wings) anim.wings.scale.x = 1 + Math.sin(anim.t / 260) * 0.06;
    // wand twinkle
    if (anim.wand) anim.wand.rotation = Math.sin(anim.t / 700) * 0.06;
    // auras
    if (anim.auraParts) updateAura(anim.auraParts, anim.t);
    // Cosmic Orbit moons
    if (anim.moons) updateOrbit(anim.moons, anim.t);
    // luxury shimmer for 5★ looks
    if (anim.lux && Math.random() < 0.05) {
      const g = new PIXI.Graphics();
      g.beginFill(Math.random() < 0.5 ? 0xffffff : 0xffe08a, 0.95);
      drawSparkle(g, 0, 0, rand(3, 7));
      g.endFill();
      g.x = rand(-95, 95); g.y = rand(-480, -10);
      anim.lux.addChild(g);
      g.meta = { life: 700, t: 0 };
    }
    if (anim.lux) {
      for (const g of [...anim.lux.children]) {
        g.meta.t += ms;
        g.alpha = 1 - g.meta.t / g.meta.life;
        g.rotation += ms / 300;
        if (g.meta.t >= g.meta.life) g.destroy();
      }
    }
    // butterflies / ring of stars
    if (anim.flyers) updateFlyers(anim.flyers, anim.t);
  };

  root.charUpdate(0); // place animated pieces so even a still photo shows them
  shareGeometries(root);
  return root;
}

// ============================== geometry cache ==============================
//
// Tessellating the vector art is the expensive part of a character (~15 ms of
// CPU per girl on its first frame; Style Battle shows 8 at once). Once a girl
// is built, every Graphics whose drawing commands match one already seen (same
// shapes, colours, line widths) is switched onto the cached, already
// tessellated GraphicsGeometry, so rebuilding a look (wardrobe taps, runway ->
// vote -> podium, the same skin/face/hair on several girls) costs almost
// nothing. Characters never redraw their Graphics after the build, so sharing
// is safe; the cache holds one extra reference per entry and evicts the oldest.

const GEO_CACHE = new Map();
const GEO_CACHE_MAX = 900;

function hashNums(h, arr) {
  for (let i = 0; i < arr.length; i++) { h = Math.imul(h ^ ((arr[i] * 64) | 0), 16777619); }
  return h;
}
function geoSig(geo) {
  let h1 = 2166136261, h2 = 5381, n = 0;
  const add = (v) => { h1 = Math.imul(h1 ^ v, 16777619); h2 = (Math.imul(h2, 33) + v) | 0; n++; };
  const data = (d) => {
    const sh = d.shape;
    add(sh.type | 0);
    if (sh.points) { add(sh.points.length); h1 = hashNums(h1, sh.points); h2 = hashNums(h2 ^ 0x5bd1e995, sh.points); add(sh.closeStroke ? 1 : 0); }
    else { add((sh.x * 64) | 0); add((sh.y * 64) | 0); add(((sh.radius || sh.width || 0) * 64) | 0); add(((sh.height || 0) * 64) | 0); }
    const f = d.fillStyle, l = d.lineStyle;
    add(f.visible ? 1 : 0); if (f.visible) { add(f.color | 0); add((f.alpha * 255) | 0); add(f.texture && f.texture !== PIXI.Texture.WHITE ? 7 : 0); }
    add(l.visible ? 1 : 0);
    if (l.visible) { add(l.color | 0); add((l.alpha * 255) | 0); add((l.width * 64) | 0); add(((l.alignment || 0) * 64) | 0); add(l.native ? 1 : 0); add(l.cap === 'round' ? 1 : l.cap === 'square' ? 2 : 0); add(l.join === 'round' ? 1 : l.join === 'bevel' ? 2 : 0); }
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

// ============================== body ==============================

/** Torso silhouette (skin). The bodice is drawn over it. */
export function torsoPts() {
  return sym(M(0, NECK_Y - 2).L(14, NECK_Y - 2).C(30, NECK_Y - 2, 38, NECK_Y + 4, 36, NECK_Y + 22)
    .C(32, WAIST + 30, 26, WAIST + 10, 27, WAIST).C(30, HIP + 10, 34, HIP, 30, HIP + 6).Q(0, HIP + 12, 0, HIP + 12).pts);
}

/** Simple vest + shorts so a girl with no dress equipped still looks dressed. */
function drawBasics() {
  const g = new PIXI.Graphics();
  const top = 0xfff3f8, shorts = 0xff9ec8;
  const sh = sym(M(0, WAIST - 2).L(28, WAIST - 2).C(32, HIP + 4, 36, -132, 38, -118)
    .Q(22, -112, 7, -121).Q(3, -128, 0, -128).pts);
  shape(g, sh, shorts, { band: 4, inner: (h) => {
    stroke(h, 2.4, detailOf(shorts), 0.8); h.moveTo(0, WAIST + 4); h.lineTo(0, -128); h.lineStyle(0);
  } });
  const tank = sym(M(0, NECK_Y + 14).Q(12, NECK_Y + 14, 15, NECK_Y - 1).L(23, NECK_Y - 1)
    .C(33, NECK_Y + 2, 37, NECK_Y + 14, 36, NECK_Y + 26).C(33, WAIST + 30, 28, WAIST + 12, 30, WAIST + 6)
    .Q(0, WAIST + 11, 0, WAIST + 11).pts);
  shape(g, tank, top, { band: 5, ol: outlineOf(0xf2c6dc), inner: (h) => {
    heart(h, 0, NECK_Y + 36, 6.5, 0xff8fbe, 0.95);
  } });
  return g;
}

function drawLegs(skin, bareFeet) {
  const g = new PIXI.Graphics();
  const { L, R } = GEO.legs;
  skinShape(g, tube(L, 8), skin, { band: 4, fx: 0.2 });
  skinShape(g, tube(R, 8), skin, { band: 4, fx: 0.2 });
  // knee dimples
  stroke(g, 2.2, skinShade(skinShade(skin)), 0.7);
  g.moveTo(-21, -80); g.quadraticCurveTo(-17, -76, -13, -80);
  g.moveTo(20, -80); g.quadraticCurveTo(24, -76, 28, -80);
  g.lineStyle(0);
  if (bareFeet) {
    for (const [fx, s] of [[GEO.feet[0][0], -1], [GEO.feet[1][0], 1]]) {
      const p = rotPts(M(fx - 15, -1).L(fx + 15, -1).Q(fx + 19, -2, fx + 17, -9)
        .C(fx + 14, -19, fx - 14, -19, fx - 17, -9).Q(fx - 19, -2, fx - 15, -1).pts, fx, -8, s * 0.06);
      skinShape(g, p, skin, { band: 3, inner: (h) => {
        h.beginFill(skinHi(skin), 0.8); h.drawEllipse(fx - 6, -12, 4.5, 2.4); h.endFill();
        // four little toe creases along the front edge, so a bare foot never reads as a shoe
        stroke(h, 1.8, skinShade(skinShade(skin)), 0.75);
        for (let k = 0; k < 3; k++) { const tx = fx - 7.5 + k * 5.5 + s * 1.5; h.moveTo(tx, -1.5); h.lineTo(tx + 0.4, -5.5); }
        h.lineStyle(0);
      } });
    }
  }
  return g;
}

/**
 * One arm: shoulder -> elbow -> wrist tube plus a mitten hand.
 * part: 'all' | 'upper' (shoulder->elbow) | 'fore' (elbow->hand) | 'hand'.
 */
function drawArm(g, s, P, skin, part = 'all') {
  const [sx, sy] = GEO.shoulder;
  const ex = s * P.e[0], ey = P.e[1], hx = s * P.h[0], hy = P.h[1];
  let dx = hx - ex, dy = hy - ey; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
  const wx = hx - dx * 9, wy = hy - dy * 9;
  const sh = { band: 4, fx: s < 0 ? 0.75 : 0.15, fy: 0.1 };
  if (part === 'all' && P === ARM_POSES.down) skinShape(g, tube([[s * sx, sy, 10], [ex, ey, 9.5], [wx, wy, 8.5]], 8), skin, sh);
  else if (part === 'all') skinShape(g, bentArm(s * sx, sy, ex, ey, wx, wy), skin, sh); // one soft limb, no joint seam
  else if (part === 'upper') skinShape(g, tube([[s * sx, sy, 10], [ex, ey, 9.5]], 8), skin, sh);
  else if (part === 'fore') skinShape(g, tube([[ex, ey, 9.5], [wx, wy, 8.5]], 8), skin, sh);
  if (P === ARM_POSES.hips) { // mitten pressed flat on the hip, fingers toward the tummy, thumb tucked behind
    const rot = Math.atan2(dy, dx) - Math.PI / 2;
    const mit = rotPts(M(-9.5, -7).C(-12.5, 3, -8, 12, 0, 12.5).C(8, 12, 12.5, 3, 9.5, -7).Q(0, -12, -9.5, -7).pts.map((v, i) => v + (i % 2 ? hy : hx)), hx, hy, rot);
    skinShape(g, mit, skin, { band: 3, inner: (h) => {
      stroke(h, 1.6, skinShade(skinShade(skin)), 0.6);
      const a = rotPts([hx - 2.5, hy + 11, hx - 2, hy + 6.5, hx + 2.5, hy + 11, hx + 2.5, hy + 6.5], hx, hy, rot);
      h.moveTo(a[0], a[1]); h.lineTo(a[2], a[3]); h.moveTo(a[4], a[5]); h.lineTo(a[6], a[7]);
      h.lineStyle(0);
    } });
    return;
  }
  drawHand(g, s, hx, hy, dx, dy, skin, P);
}

/**
 * Bent arm as ONE tube: shoulder -> elbow -> wrist with the elbow rounded by a
 * quadratic curve (legs long enough that the inner edge never folds), so a hand
 * on the hip reads as a soft arm, not two jointed mannequin pieces.
 */
function bentArm(sx, sy, ex, ey, wx, wy) {
  const lerp = (a, b, t) => a + (b - a) * t;
  const ax = lerp(sx, ex, 0.45), ay = lerp(sy, ey, 0.45), bx = lerp(ex, wx, 0.4), by = lerp(ey, wy, 0.4);
  const nodes = [[sx, sy, 10]];
  for (let k = 1; k <= 3; k++) { const t = k / 3; nodes.push([lerp(sx, ax, t), lerp(sy, ay, t), 10 - 0.25 * t]); }
  for (let k = 1; k <= 8; k++) {
    const t = k / 8, u = 1 - t;
    nodes.push([u * u * ax + 2 * u * t * ex + t * t * bx, u * u * ay + 2 * u * t * ey + t * t * by, 9.75 - 0.4 * t]);
  }
  for (let k = 1; k <= 4; k++) { const t = k / 4; nodes.push([lerp(bx, wx, t), lerp(by, wy, t), 9.35 - 0.85 * t]); }
  return tube(nodes, 1);
}

/** Mitten hand at (hx,hy); (dx,dy) = unit direction of the forearm. */
function drawHand(g, s, hx, hy, dx, dy, skin, P) {
  const rot = Math.atan2(dy, dx) - Math.PI / 2;      // local +y = along the forearm
  let px = -dy, py = dx; if (px * s > 0) { px = -px; py = -py; } // toward the body
  const local = (pts) => rotPts(pts.map((v, i) => v + (i % 2 ? hy : hx)), hx, hy, rot);
  if (P.v) {
    // peace sign: two fingers in a V, then the fist over their roots
    for (const k of [-1, 1]) {
      const a = Math.atan2(dy, dx) + k * 0.28;
      const fx = hx + Math.cos(a) * 13, fy = hy + Math.sin(a) * 13;
      skinShape(g, ell(fx, fy, 4.2, 9.5, a - Math.PI / 2), skin, { band: 1.5, lw: getLW() * 0.85 });
    }
    skinShape(g, ell(hx, hy, 11, 10.5, rot), skin, { band: 3 });
    skinShape(g, ell(hx + px * 9, hy + py * 9 - 1, 5, 6.5, rot - s * 0.4), skin, { band: 2 });
    return;
  }
  if (P.open) {
    // open mitten, palm out: a smooth rounded paddle with two tiny finger
    // creases (finger bumps read as a lumpy paw at game size) + a thumb
    const tx = hx + px * 10.5 - dx * 1, ty = hy + py * 10.5 - dy * 1;
    skinShape(g, ell(tx, ty, 4.4, 7.2, Math.atan2(dy, dx) - Math.PI / 2 - s * 0.85), skin, { band: 2 });
    const open = local(M(-10, -7).C(-13, 2, -12.5, 10, -10, 15).C(-7, 21, 7, 21, 10, 15)
      .C(12.5, 10, 13, 2, 10, -7).Q(0, -12, -10, -7).pts);
    skinShape(g, open, skin, { band: 3, inner: (h) => {
      stroke(h, 1.7, skinShade(skinShade(skin)), 0.7);
      for (const fx of [-3.5, 3.5]) { const a = local([fx, 19.2, fx * 0.9, 14.2]); h.moveTo(a[0], a[1]); h.lineTo(a[2], a[3]); }
      h.lineStyle(0);
      h.beginFill(skinHi(skin), 0.7); const c0 = local([-4, 4]); h.drawEllipse(c0[0], c0[1], 3.2, 2.2); h.endFill();
    } });
    return;
  }
  const mit = local(M(-10, -8).C(-14, 6, -8, 14, 0, 14).C(9, 14, 13, 4, 10, -8).Q(0, -14, -10, -8).pts);
  skinShape(g, mit, skin, { band: 3 });
  skinShape(g, ell(hx + px * 10 - dx, hy + py * 10 - dy, 5, 6.5, rot - s * 0.4), skin, { band: 2 });
}

// ============================== head + face ==============================

function headPts() {
  const out = []; const n = 72;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2; const c = Math.cos(a), s = Math.sin(a);
    let x = GEO.HRX * Math.sign(c) * Math.pow(Math.abs(c), 0.82);
    let y = GEO.HRY * Math.sign(s) * Math.pow(Math.abs(s), 0.95);
    if (s > 0) { x *= 1 + 0.03 * s; y += s * 4; } // fuller cheeks, soft chin
    out.push(x, HY + y);
  }
  return out;
}

function drawHead(skin) {
  const g = new PIXI.Graphics();
  // ears
  for (const s of [-1, 1]) {
    skinShape(g, ell(s * (GEO.HRX - 2), HY + 16, 15, 17), skin, { band: 4, fx: s < 0 ? 0.6 : 0.2 });
    g.beginFill(skinShade(skinShade(skin)), 0.7); g.drawEllipse(s * (GEO.HRX + 1), HY + 17, 6, 8); g.endFill();
  }
  // neck with the chin's shadow
  g.beginFill(skin); g.drawPolygon(M(-13, HY + 70).L(13, HY + 70).L(14, NECK_Y + 6).L(-14, NECK_Y + 6).pts); g.endFill();
  g.beginFill(skinShade(skin)); g.drawEllipse(0, HY + 82, 15, 10); g.endFill();
  stroke(g, getLW(), skinOutline(skin)); g.moveTo(-13, HY + 72); g.lineTo(-14, NECK_Y - 3); g.moveTo(13, HY + 72); g.lineTo(14, NECK_Y - 3); g.lineStyle(0);
  // face
  skinShape(g, headPts(), skin, { band: 7, fx: 0.42, fy: 0.12, inner: (h) => {
    h.beginFill(skinHi(skin), 0.6); h.drawEllipse(-44, HY - 34, 16, 9); h.endFill();
  } });
  return g;
}

/** Brows follow the hair colour but always contrast with the skin. */
function browColour(hairC, skin) {
  let c = darken(hairC, lum(hairC) < 0.2 ? 0 : 0.25);
  // dark hair on deep skin: a deeper espresso brow reads natural (not lavender)
  if (Math.abs(lum(c) - lum(skin)) < 0.1 && lum(hairC) < 0.3) {
    const d = mix(hairC, 0x140a0c, 0.85);
    if (lum(skin) - lum(d) >= 0.08) return d;
  }
  if (Math.abs(lum(c) - lum(skin)) < 0.1) c = mix(hairC, 0x9a6fb8, 0.45);
  if (Math.abs(lum(c) - lum(skin)) < 0.1) c = lum(skin) < 0.4 ? mix(hairC, 0xe8d0ff, 0.55) : darken(c, 0.35);
  return c;
}

// eye radii per FEATURES.eyeShape: Round, Almond, Cat-eye, Sleepy, Sparkle
const EYE_RW = [18.5, 20, 19, 19, 19.5];
const EYE_RH = [22.5, 18, 19.5, 20, 23.5];

function drawFace(look, skin, browCol) {
  const face = new PIXI.Container();
  const iris = EYE_COLORS[(look.eyeColor || 0) % EYE_COLORS.length].hex;
  const shapeI = (look.eyeShape || 0) % 5;   // 0 round, 1 almond, 2 cat-eye, 3 sleepy, 4 sparkle
  const lashes = (look.lashes || 0) % 3;     // 0 classic, 1 long, 2 bare
  const brows = (look.brows || 0) % 4;       // 0 soft, 1 arched, 2 straight, 3 bold
  const mouth = (look.mouth || 0) % 5;       // 0 sweet, 1 grin, 2 smirk, 3 pout, 4 cat
  const lip = LIP_COLORS[(look.lips || 0) % LIP_COLORS.length];
  const blush = (look.blush || 0) % 4;       // 0 pink, 1 peach, 2 rosy, 3 none
  const marks = (look.marks || 0) % 6;       // 0 none, 1 freckles, 2 beauty mark, 3 dimples, 4 heart, 5 star
  const L = lum(skin);
  const deep = L < 0.42, veryDeep = L < 0.3;
  const EX = 37;
  // lash ink: plum on light skin, near-black plum on deep skin so lashes never vanish
  const lashC = veryDeep ? 0x12070e : deep ? 0x22101a : LASH;
  const rw = EYE_RW[shapeI], rh = EYE_RH[shapeI];

  // ---- cheeks (under the eyes): round candy blush + /// hatch + glint
  const cheeks = new PIXI.Graphics();
  if (blush !== 3) {
    const base = [0xff8fae, 0xffa98a, 0xff6f96][blush];
    const col = deep ? lighten(base, 0.15) : base;
    const bw = blush === 2 ? 17 : 15, bh = blush === 2 ? 11 : 10;
    cheeks.beginFill(col, deep ? 0.7 : 0.5);
    cheeks.drawEllipse(-58, HY + 46, bw, bh); cheeks.drawEllipse(58, HY + 46, bw, bh);
    cheeks.endFill();
    stroke(cheeks, 1.8, darken(col, 0.15), 0.6);
    for (const s of [-1, 1]) for (let k = -1; k <= 1; k++) {
      const x = s * 58 + k * 6;
      cheeks.moveTo(x - 2, HY + 50); cheeks.lineTo(x + 2, HY + 43);
    }
    cheeks.lineStyle(0);
    cheeks.beginFill(0xffffff, 0.85); cheeks.drawCircle(-50, HY + 41, 2.6); cheeks.drawCircle(66, HY + 41, 2.6); cheeks.endFill();
  }
  const ink = veryDeep ? mix(skin, 0x3a1020, 0.4) : mix(skin, 0x8a4a3a, 0.5);
  if (marks === 1) {
    cheeks.beginFill(ink, 0.85);
    for (const s of [-1, 1]) for (const [fx, fy] of [[44, 31], [55, 27], [66, 32]]) cheeks.drawCircle(s * fx, HY + fy, 2);
    cheeks.endFill();
  }

  // ---- brows (stay put while the eyes blink)
  const browsG = new PIXI.Graphics();
  stroke(browsG, brows === 3 ? 6.5 : 5, browCol);
  for (const s of [-1, 1]) {
    const ex = s * EX;
    const by = Math.max(EY - rh - 13, HY - 17);
    if (brows === 1) { browsG.moveTo(ex - s * 9, by + 3); browsG.quadraticCurveTo(ex + s * 3, by - 8, ex + s * 11, by + 1); }
    else if (brows === 2) { browsG.moveTo(ex - 9, by); browsG.lineTo(ex + 9, by - s * 0.01); }
    else if (brows === 3) { browsG.moveTo(ex - 10, by + 2); browsG.quadraticCurveTo(ex + s * 1, by - 4, ex + 10, by + 1); }
    else { browsG.moveTo(ex - 9, by + 2); browsG.quadraticCurveTo(ex + s * 1, by - 4, ex + 9, by + 2); }
  }
  browsG.lineStyle(0);

  // ---- open eyes
  const eyesOpen = new PIXI.Graphics();
  for (const s of [-1, 1]) {
    const ex = s * EX, ey = EY;
    const tilt = shapeI === 2 ? -s * 0.16 : shapeI === 1 ? -s * 0.08 : 0;
    const E = eyesOpen;
    // white rim so the eye pops on every skin tone
    E.beginFill(0xffffff); E.drawPolygon(ell(ex, ey, rw + 2.2, rh + 2.2, tilt)); E.endFill();
    // iris rim -> iris -> lid shadow (top third) -> glow crescents -> pupil
    E.beginFill(darken(iris, 0.45)); E.drawPolygon(ell(ex, ey, rw, rh, tilt)); E.endFill();
    E.beginFill(iris); E.drawPolygon(ell(ex, ey + 1.5, rw - 2.6, rh - 2.8, tilt)); E.endFill();
    E.beginFill(darken(iris, 0.25));
    E.drawPolygon(rotPts(M(ex - rw + 2.6, ey - rh * 0.15).C(ex - rw + 2, ey - rh * 1.1, ex + rw - 2, ey - rh * 1.1, ex + rw - 2.6, ey - rh * 0.15)
      .Q(ex, ey - rh * 0.02, ex - rw + 2.6, ey - rh * 0.15).pts, ex, ey, tilt));
    E.endFill();
    E.beginFill(lighten(iris, 0.45), 0.95); E.drawPolygon(ell(ex, ey + rh * 0.45, rw * 0.62, rh * 0.3, tilt)); E.endFill();
    E.beginFill(lighten(iris, 0.72), 0.9); E.drawPolygon(ell(ex, ey + rh * 0.56, rw * 0.34, rh * 0.13, tilt)); E.endFill();
    E.beginFill(darken(iris, 0.72)); E.drawPolygon(ell(ex, ey + 0.5, rw * 0.44, rh * 0.48, tilt)); E.endFill();
    // highlights, lit from the upper left
    E.beginFill(0xffffff);
    E.drawEllipse(ex - rw * 0.34, ey - rh * 0.34, rw * 0.38, rh * 0.34);
    E.drawCircle(ex + rw * 0.38, ey + rh * 0.3, rw * 0.16);
    E.endFill();
    sparkle(E, ex + rw * 0.32, ey - rh * 0.42, shapeI === 4 ? 7 : 4.2);
    if (shapeI === 4) sparkle(E, ex - rw * 0.2, ey + rh * 0.48, 4);
    if (shapeI === 3) {
      // sleepy = dreamy heavy upper lid (soft and sweet, not a squint): the lid
      // covers the top of the eye, the lash line follows it, a fresh glint sits
      // just under it. Drawn top-down so the blush below is never touched.
      // The lid is ARCHED (apex ~half-way down the eye), never a flat line:
      // a flat lid reads bored / unimpressed; an arched one reads dreamy.
      const lx0 = ex - rw - 3.5, lx1 = ex + rw + 3.5, ly = ey - rh * 0.1, lc = ey - rh * 1.08;
      // smiling lower lid: the cheek pushes up in a soft arc, so the eye reads
      // content and dreamy (half-lidded with a round bottom reads bored)
      E.beginFill(skin);
      E.drawPolygon(M(lx0, ey + rh * 0.78).Q(ex, ey + rh * 0.42, lx1, ey + rh * 0.78).L(lx1, ey + rh + 4).L(lx0, ey + rh + 4).pts);
      E.endFill();
      stroke(E, 2.4, lashC, 0.5);
      E.moveTo(ex - rw * 0.5, ey + rh * 0.63); E.quadraticCurveTo(ex, ey + rh * 0.52, ex + rw * 0.5, ey + rh * 0.63);
      E.lineStyle(0);
      E.beginFill(skin);
      E.drawPolygon(M(lx0, ly).Q(ex, lc, lx1, ly).L(lx1, ey - rh - 4).L(lx0, ey - rh - 4).pts);
      E.endFill();
      // a whisper of rosy shadow on the lid (glam, and it keeps the lid readable on every tone)
      E.beginFill(mix(skin, lip, deep ? 0.28 : 0.22), 0.85);
      E.drawPolygon(M(lx0 + 2, ly - 1).Q(ex, lc - 2, lx1 - 2, ly - 1).Q(ex, ey - rh * 1.25, lx0 + 2, ly - 1).pts);
      E.endFill();
      E.beginFill(0xffffff);
      E.drawEllipse(ex - rw * 0.3, ey - rh * 0.18, rw * 0.3, rh * 0.2);
      E.drawCircle(ex + rw * 0.38, ey + rh * 0.24, rw * 0.14);
      E.endFill();
      sparkle(E, ex + rw * 0.2, ey - rh * 0.14, 3.8);
      stroke(E, lashes === 2 ? 3.6 : 5.4, lashC);
      E.moveTo(lx0 + 1.5, ly); E.quadraticCurveTo(ex, lc, lx1 - 1.5, ly);
      if (lashes !== 2) {
        // outer flick + soft lashes off the lowered lid
        const ox = s < 0 ? lx0 + 1.5 : lx1 - 1.5;
        stroke(E, 4, lashC);
        E.moveTo(ox, ly); E.quadraticCurveTo(ox + s * 5, ly - 1, ox + s * 9, ly - 7);
        for (let k = 0; k < (lashes === 1 ? 3 : 2); k++) {
          const tt = 0.45 + k * 0.2, px = ex + s * rw * tt;
          const u = (px - lx0) / (lx1 - lx0), py = ly + 2 * u * (1 - u) * (lc - ly); // on the lid curve
          const a = -Math.PI / 2 + s * (0.7 + k * 0.28);
          E.moveTo(px, py - 1); E.lineTo(px + Math.cos(a) * 6, py - 1 + Math.sin(a) * 6);
        }
      }
      E.lineStyle(0);
      continue;
    }
    // upper lash line over the top of the eye, trimmed at the inner end
    stroke(E, lashes === 2 ? 3.4 : 5.2, lashC);
    const lp = [];
    for (let i = 0; i <= 16; i++) {
      const a = Math.PI + (i / 16) * Math.PI;
      const r = rotPts([ex + Math.cos(a) * (rw + 2), ey + Math.sin(a) * (rh + 1.5)], ex, ey, tilt); lp.push(r[0], r[1]);
    }
    const startI = s < 0 ? 0 : 4, endI = s < 0 ? lp.length / 2 - 5 : lp.length / 2 - 1;
    E.moveTo(lp[startI * 2], lp[startI * 2 + 1]);
    for (let i = startI + 1; i <= endI; i++) E.lineTo(lp[i * 2], lp[i * 2 + 1]);
    // outer flick + lash spikes
    const ox = ex + s * (rw + 1.5), oy = ey - rh * 0.2 + (shapeI === 2 ? -3 : 0);
    if (lashes !== 2) {
      stroke(E, 4, lashC);
      E.moveTo(ox - s * 1, oy - 2); E.quadraticCurveTo(ox + s * 5, oy - 4, ox + s * 9, oy - 10);
      for (let k = 0; k < (lashes === 1 ? 3 : 2); k++) {
        const a = -Math.PI / 2 + s * (0.55 + k * 0.3);
        const px = ex + s * rw * (0.45 + k * 0.2), py = ey - rh * (0.92 - k * 0.12);
        E.moveTo(px, py); E.lineTo(px + Math.cos(a) * 7, py + Math.sin(a) * 7);
      }
      if (lashes === 1 || shapeI === 2) { E.moveTo(ox - s * 5, oy - 9); E.quadraticCurveTo(ox, oy - 13, ox + s * 3, oy - 19); }
      if (lashes === 1) { // a couple of tiny lower lashes
        stroke(E, 2.2, lashC, 0.7);
        const lx = ex + s * (rw * 0.86 + 1.5), lyy = ey + rh * 0.56;
        E.moveTo(lx, lyy); E.lineTo(lx + s * 4.2, lyy + 2.2);
      }
    }
    E.lineStyle(0);
  }

  // ---- closed eyes (blink): soft lash curves with an outer tick
  const eyesClosed = new PIXI.Graphics();
  stroke(eyesClosed, 5, lashC);
  for (const s of [-1, 1]) {
    const ex = s * EX, ey = EY + 4;
    eyesClosed.moveTo(ex - 14, ey - 2); eyesClosed.quadraticCurveTo(ex, ey + 9, ex + 14, ey - 2);
    eyesClosed.moveTo(ex + s * 14, ey - 2); eyesClosed.lineTo(ex + s * 20, ey - 6);
  }
  eyesClosed.lineStyle(0);
  eyesClosed.visible = false;

  // ---- nose, mouth, marks
  const m = new PIXI.Graphics();
  m.beginFill(veryDeep ? mix(skin, 0x3a1020, 0.45) : skinShade(skinShade(skin))); m.drawEllipse(0, HY + 42, 5, 3.6); m.endFill();
  m.beginFill(mix(skin, 0xfff0e0, 0.5), 0.9); m.drawCircle(-1.6, HY + 40.6, 1.6); m.endFill();
  const my = HY + 54;
  // the smile line must contrast with every skin: rosy-light on deep tones,
  // deep berry on medium-tan ones, soft berry on light ones
  const mouthCol = veryDeep ? mix(lip, 0xffd0dc, 0.2) : deep ? mix(lip, 0xffc4d6, 0.35)
    : L < 0.55 ? mix(lip, 0x2a0612, 0.6) : mix(lip, 0x3a0a1c, 0.45);
  if (mouth === 1) { // big open grin
    m.beginFill(0x7a1f3a);
    m.moveTo(-12, my - 3); m.quadraticCurveTo(0, my, 12, my - 3);
    m.bezierCurveTo(11, my + 14, -11, my + 14, -12, my - 3); m.endFill();
    m.beginFill(0xff8fa8); m.drawEllipse(0, my + 7.5, 6.5, 3.6); m.endFill();
    stroke(m, 2.6, mouthCol);
    m.moveTo(-12, my - 3); m.quadraticCurveTo(0, my, 12, my - 3);
    m.bezierCurveTo(11, my + 14, -11, my + 14, -12, my - 3);
    m.lineStyle(0);
  } else if (mouth === 2) { // smirk: one corner up
    stroke(m, 3.8, mouthCol);
    m.moveTo(-9, my + 1); m.quadraticCurveTo(1, my + 7, 10, my - 3);
    m.lineStyle(0);
  } else if (mouth === 3) { // pout: little puckered heart lips (a kiss, not a bead)
    const lc = deep ? mix(lip, 0xffc4d6, 0.25) : lip;
    stroke(m, 2.2, deep ? mix(lip, 0xffd0dc, 0.45) : darken(lip, 0.3));
    heart(m, 0, my + 2.5, 7.2, lc);
    m.lineStyle(0);
    stroke(m, 1.6, darken(lc, 0.3), 0.8); m.moveTo(-4.2, my + 2.6); m.quadraticCurveTo(0, my + 4, 4.2, my + 2.6); m.lineStyle(0);
    m.beginFill(0xffffff, 0.7); m.drawEllipse(-3, my - 0.2, 1.8, 1.1); m.endFill();
  } else if (mouth === 4) { // cat
    stroke(m, 3.6, mouthCol);
    m.moveTo(-11, my - 1); m.quadraticCurveTo(-5.5, my + 7, 0, my); m.quadraticCurveTo(5.5, my + 7, 11, my - 1);
    m.lineStyle(0);
  } else { // sweet
    stroke(m, 3.8, mouthCol);
    m.moveTo(-9, my); m.quadraticCurveTo(0, my + 8, 9, my);
    m.lineStyle(0);
  }
  if (marks === 2) {
    m.beginFill(veryDeep ? mix(skin, 0x1a0610, 0.6) : LASH); m.drawCircle(24, HY + 50, 2.2); m.endFill();
  } else if (marks === 3) {
    stroke(m, 2, ink, 0.75);
    for (const s of [-1, 1]) { m.moveTo(s * 16, my - 3); m.quadraticCurveTo(s * 19, my - 0.5, s * 17, my + 2); }
    m.lineStyle(0);
  } else if (marks === 4) {
    heart(m, 68, HY + 27, 7, lip);
    m.beginFill(0xffffff, 0.8); m.drawCircle(65.5, HY + 24.5, 1.6); m.endFill();
  } else if (marks === 5) {
    m.beginFill(0xffc94a); m.drawPolygon(starPoints(68, HY + 27, 5, 8, 3.6)); m.endFill();
    m.beginFill(0xffffff, 0.8); m.drawCircle(66.5, HY + 25.5, 1.5); m.endFill();
  }

  face.addChild(cheeks, browsG, eyesOpen, eyesClosed, m);
  face.eyesOpen = eyesOpen;
  face.eyesClosed = eyesClosed;
  return face;
}

// ============================== hair ==============================
//
// Every style = back pieces (behind the body, in `back`, which tilts with the
// head) + front pieces (side locks under a bangs cap, in `front`, inside the
// head container). Animated sub-pieces are returned in `parts`.

// Fringe per style: lobes run right -> left as [indent x, indent y, lobe
// bottom y, lean] (y relative to HY); the last indent is always (-97, 8).
const FRINGE = {
  long: { part: 30, lobes: [[78, -38, -4, 4], [30, -58, -27, 6], [-10, -50, -25, -10], [-52, -44, -27, -8], [-97, 8, 0, -6]] },
  bob: { part: 6, lift: 10, lobes: [[66, -36, 4, -6], [33, -42, -25, 0], [0, -42, -25, 0], [-33, -42, -25, 0], [-66, -36, -24, 0], [-97, 8, 4, 6]] },
  twin: { part: 0, lobes: [[68, -36, 0, -3], [34, -46, -25, 2], [0, -66, -26, 6], [-34, -46, -26, -6], [-68, -36, -24, -2], [-97, 8, 0, 3]] },
  pony: { part: 34, partY: -98, lobes: [[52, -58, -18, 12], [-12, -68, -32, 10], [-97, 8, -22, -26]] },
  bun: { part: -8, lobes: [[70, -40, -4, 6], [24, -60, -27, 10], [-32, -52, -27, -6], [-97, 8, 0, -10]] },
  curls: { part: 10, curl: true, lobes: [[56, -42, -22, 0], [8, -52, -27, 0], [-44, -48, -26, 0], [-97, 8, -2, 0]] },
};
FRINGE.starfall = FRINGE.long;

function capPts(F) {
  const lift = F.lift || 0;
  const p = M(-97, HY + 8)
    .C(-104, HY - 72, -58, HY - 106 - lift, 4, HY - 104 - lift)
    .C(64, HY - 104 - lift, 106, HY - 70, 97, HY + 8);
  let ax = 97;
  for (const [bx, by, depth, lean] of F.lobes) {
    const d = HY + depth, w = bx - ax;
    p.C(ax + w * 0.05 + lean, d + 2, bx - w * 0.2 + lean, d + 2, bx, HY + by);
    ax = bx;
  }
  return p.pts;
}

/** Strand lines from the part toward each lobe, angel-ring shine dashes and a sparkle. */
function capDetails(g, F, c, ringCol) {
  const px = F.part, py = HY + (F.partY || -96);
  stroke(g, 2.6, detailOf(c), 0.9);
  let ax = 97;
  for (const [bx, , depth, lean] of F.lobes) {
    const cx = (ax + bx) / 2 + lean * 0.6, cy = HY + depth - 12;
    ax = bx;
    if (Math.abs(cx) > 82) continue;
    g.moveTo(px + (cx - px) * 0.08, py + 4);
    g.quadraticCurveTo(px + (cx - px) * 0.35, (py + cy) / 2 - 6, cx, cy);
  }
  g.lineStyle(0);
  if (F.curl) { // a little spiral on each curl lobe
    stroke(g, 2.6, detailOf(c), 0.85);
    let bx0 = 97;
    for (const [bx, , depth] of F.lobes) {
      const cx = (bx0 + bx) / 2, cy = HY + depth - 12; bx0 = bx;
      if (Math.abs(cx) > 82) continue;
      g.moveTo(cx + Math.cos(Math.PI * 0.9) * 6, cy + Math.sin(Math.PI * 0.9) * 6);
      g.arc(cx, cy, 6, Math.PI * 0.9, Math.PI * 2.3);
    }
    g.lineStyle(0);
  }
  stroke(g, 7, ringCol, 0.95);
  for (const [a0, a1] of [[-2.62, -2.3], [-2.16, -1.9], [-1.25, -1.0], [-0.86, -0.7]]) {
    const pts = [];
    for (let i = 0; i <= 6; i++) { const a = a0 + (a1 - a0) * (i / 6); pts.push(Math.cos(a) * 74, HY - 18 + Math.sin(a) * 60); }
    polyline(g, pts);
  }
  g.lineStyle(0);
  sparkle(g, -40, HY - 82, 5.5, 0xffffff, 0.95);
}

/** RGB <-> HSL helpers for the dip-dye blend (0..1 components). */
function toHsl(c) {
  const r = ((c >> 16) & 255) / 255, g = ((c >> 8) & 255) / 255, b = (c & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (d < 1e-6) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h /= 6; if (h < 0) h += 1;
  return [h, s, l];
}
function fromHsl(h, s, l) {
  const a = s * Math.min(l, 1 - l);
  const f = (n) => { const k = (n + h * 12) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return (f(0) << 16) | (f(8) << 8) | f(4);
}
/**
 * Dip-dye blend: walks the hue wheel the short way (navy -> violet -> pink ->
 * gold reads as a dusty sunset) instead of a straight RGB mix, which turns
 * blue + gold into a muddy olive. Greys borrow the other colour's hue.
 */
function dyeMix(a, b, t) {
  const A = toHsl(a), B = toHsl(b);
  if (A[1] < 0.08) A[0] = B[0];
  if (B[1] < 0.08) B[0] = A[0];
  let dh = B[0] - A[0];
  if (dh > 0.5) dh -= 1; else if (dh < -0.5) dh += 1;
  const h = (A[0] + dh * t + 1) % 1;
  // a far hue walk dips in saturation mid-way (dusty rose, not neon magenta)
  const dip = 1 - Math.min(0.45, Math.abs(dh) * 1.1) * Math.sin(Math.PI * t);
  return fromHsl(h, (A[1] + (B[1] - A[1]) * t) * dip, A[2] + (B[2] - A[2]) * t);
}

/**
 * Recolour the bottom of a hair shape in soft wavy steps toward `tips` (dip-dye).
 * range = { y0, y1 } pins the dye band to absolute heights (so the dark underside
 * behind the shoulders can share the steps of the outer mass).
 */
function tipBands(g, pts, c, tips, k, frac = 0.32, range = null) {
  const bb = bbox(pts);
  const inner = k ? scaleAbout(pts, k.ax, k.ay, k.kx, k.ky) : pts;
  const yEnd = range ? range.y1 : bb.y1;
  const y0 = range ? range.y0 : bb.y1 - bb.h * frac;
  const N = 5;
  for (let i = 0; i < N; i++) {
    const yy = y0 + ((yEnd - y0) * i) / N;
    const col = dyeMix(c, tips, Math.pow((i + 1) / N, 0.85) * 0.96);
    const f = (x) => yy + Math.sin(x * 0.085 + i * 1.7) * 6;
    const a = clipBelowFn(pts, f);
    if (a.length >= 6) { g.beginFill(shadeOf(col)); g.drawPolygon(a); g.endFill(); }
    const b = clipBelowFn(inner, f);
    if (b.length >= 6) { g.beginFill(col); g.drawPolygon(b); g.endFill(); }
  }
}

/** Union-of-circles silhouette (curls cloud), ray-cast from (cx, cy). */
function cloudPts(circles, cx, cy, n = 160) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a);
    let best = 0;
    for (const [x, y, r] of circles) {
      const ox = cx - x, oy = cy - y, b = ox * dx + oy * dy, cc = ox * ox + oy * oy - r * r, disc = b * b - cc;
      if (disc >= 0) { const t = -b + Math.sqrt(disc); if (t > best) best = t; }
    }
    out.push(cx + dx * best, cy + dy * best);
  }
  return out;
}

function hairPalette(p) {
  const c = p.c1;
  const c2 = p.c2 != null ? p.c2 : lighten(c, 0.3);
  const ringCol = Math.abs(lum(c2) - lum(c)) >= 0.08 ? mix(c2, 0xffffff, 0.35) : hiOf(c);
  const fam = colorFamily(c);
  const tieCol = fam === 'pink' || fam === 'red' ? 0x7fd8ff : 0xff5f9e;
  return { c, c2, ringCol, tieCol, tips: p.tips };
}

function buildHair(p, o = {}) {
  const style = FRINGE[p.style] ? p.style : 'long';
  const { c, ringCol, tieCol, tips } = hairPalette(p);
  const back = new PIXI.Container();
  const front = new PIXI.Container();
  const parts = {};
  const bg = new PIXI.Graphics();
  back.addChild(bg);
  const inside = darken(shadeOf(c), 0.12);
  const smallCap = () => {
    const right = M(0, HY - 106).C(62, HY - 108, 108, HY - 76, 100, HY + 10).Q(80, HY + 44, 0, HY + 40).pts;
    shape(bg, sym(right), c, { band: 6 });
  };

  // ------------------------------------------------ back pieces
  if (style === 'long' || style === 'starfall') {
    const sf = style === 'starfall';
    const right = sf
      ? M(0, HY - 108).C(62, HY - 110, 114, HY - 80, 106, HY - 4).C(122, HY + 50, 108, -222, 118, -186)
        .C(126, -150, 108, -122, 114, -96).C(118, -74, 104, -58, 92, -62).Q(78, -48, 64, -62).Q(48, -50, 32, -64).Q(16, -52, 0, -62).pts
      : M(0, HY - 108).C(62, HY - 110, 112, HY - 80, 104, HY - 4).C(120, HY + 50, 106, -236, 116, -214)
        .C(126, -194, 106, -182, 112, -164).C(118, -146, 104, -130, 92, -136).Q(80, -122, 66, -138)
        .Q(50, -124, 34, -140).Q(18, -128, 0, -138).pts;
    const pts = sym(right);
    const mass = new PIXI.Graphics();
    shape(mass, pts, c, { band: 9, fy: 0.05, inner: (h, k) => {
      const t2 = tips != null ? tips : sf ? lighten(c, 0.55) : null;
      const frac = sf ? 0.42 : 0.3;
      if (t2 != null) tipBands(h, pts, c, t2, k, frac);
      // the dark underside seen between the arms and the locks, drawn over the
      // dye so it keeps its depth (dyed in darker steps at the same heights)
      const insidePts = M(-70, sf ? -110 : -150).C(-80, -210, -60, HY + 60, 0, HY + 50).C(60, HY + 60, 80, -210, 70, sf ? -110 : -150).Q(0, sf ? -120 : -160, -70, sf ? -110 : -150).pts;
      h.beginFill(inside); h.drawPolygon(insidePts); h.endFill();
      if (t2 != null) {
        const bb = bbox(pts);
        tipBands(h, insidePts, inside, darken(shadeOf(t2), 0.12), null, 0, { y0: bb.y1 - bb.h * frac, y1: bb.y1 });
      }
      stroke(h, 2.6, detailOf(t2 != null ? mix(c, t2, 0.3) : c), 0.8);
      const by = sf ? -90 : -160;
      for (const s of [-1, 1]) {
        h.moveTo(s * 100, HY + 30); h.bezierCurveTo(s * 112, HY + 80, s * 92, -220, s * 104, by);
        h.moveTo(s * 86, -228); h.quadraticCurveTo(s * 96, -190, s * 84, by + 12);
      }
      h.lineStyle(0);
      if (sf) {
        stroke(h, 7, ringCol, 0.55);
        for (const s of [-1, 1]) { h.moveTo(s * 104, HY + 60); h.quadraticCurveTo(s * 112, -230, s * 106, -200); }
        h.lineStyle(0);
      }
    } });
    mass.pivot.set(0, HY - 60); mass.position.set(0, HY - 60);
    back.removeChild(bg);
    back.addChild(mass);
    parts.mass = mass;
    if (sf) {
      // stars caught in the night-sky fall; two twinkle groups in charUpdate
      parts.stars = [new PIXI.Graphics(), new PIXI.Graphics()];
      [[-104, -248, 8], [100, -266, 7], [-96, -150, 6], [106, -170, 8], [-110, -96, 5], [98, -84, 6], [-108, -312, 5], [110, -330, 5]].forEach(([x, y, sz], i) => {
        const st = parts.stars[i % 2];
        st.beginFill(0xfff3b0, 0.95); st.drawPolygon(starPoints(x, y, 5, sz, sz * 0.45)); st.endFill();
        st.beginFill(0xffffff, 0.9); st.drawCircle(x - sz * 0.2, y - sz * 0.2, sz * 0.22); st.endFill();
      });
      parts.stars.forEach((st) => back.addChild(st));
    }
  } else if (style === 'bob') {
    const right = M(0, HY - 118).C(66, HY - 118, 114, HY - 80, 110, HY - 4)
      .Q(116, HY + 14, 109, HY + 30)
      .C(118, HY + 54, 116, HY + 82, 104, HY + 96)
      .Q(92, HY + 108, 78, HY + 99)
      .Q(70, HY + 92, 76, HY + 85)
      .Q(40, HY + 92, 0, HY + 88).pts;
    const pts = sym(right);
    shape(bg, pts, c, { band: 8, fy: 0.05, inner: (h) => {
      h.beginFill(inside); h.drawEllipse(0, HY + 64, 66, 26); h.endFill();
      // shade crescent under the curled-in ends
      stroke(h, 6, shadeOf(c), 0.9);
      for (const s of [-1, 1]) { h.moveTo(s * 108, HY + 70); h.quadraticCurveTo(s * 104, HY + 92, s * 86, HY + 96); }
      h.lineStyle(0);
    } });
  } else if (style === 'twin') {
    smallCap();
    parts.tails = [];
    for (const s of [-1, 1]) {
      const tc = new PIXI.Container();
      const t = new PIXI.Graphics();
      const tp = M(s * 82, HY - 70)
        .C(s * 128, HY - 84, s * 134, HY - 10, s * 116, HY + 34)
        .C(s * 102, HY + 66, s * 126, HY + 96, s * 116, HY + 130)
        .C(s * 110, HY + 152, s * 94, HY + 160, s * 90, HY + 142)
        .Q(s * 98, HY + 140, s * 96, HY + 124)
        .C(s * 92, HY + 100, s * 76, HY + 80, s * 84, HY + 40)
        .C(s * 92, HY + 10, s * 92, HY - 20, s * 80, HY - 36).pts;
      shape(t, tp, c, { band: 7, fx: s < 0 ? 0.6 : 0.25, fy: 0.05, inner: (h, k) => {
        if (tips != null) tipBands(h, tp, c, tips, k, 0.3);
        stroke(h, 6, ringCol, 0.9);
        h.moveTo(s * 106, HY - 52); h.quadraticCurveTo(s * 122, HY - 30, s * 118, HY + 2);
        h.moveTo(s * 110, HY + 92); h.quadraticCurveTo(s * 117, HY + 104, s * 115, HY + 118);
        stroke(h, 2.6, detailOf(c), 0.85);
        h.moveTo(s * 96, HY - 30); h.quadraticCurveTo(s * 112, HY + 10, s * 100, HY + 50);
        h.moveTo(s * 104, HY + 80); h.quadraticCurveTo(s * 112, HY + 110, s * 102, HY + 140);
        h.lineStyle(0);
      } });
      tc.addChild(t);
      tc.pivot.set(s * 88, HY - 56); tc.position.set(s * 88, HY - 56);
      back.addChild(tc);
      parts.tails.push(tc);
    }
  } else if (style === 'pony') {
    smallCap();
    // the tail arcs over the crown from a high tie and falls behind the right shoulder
    const tc = new PIXI.Container();
    const t = new PIXI.Graphics();
    const nodes = [[34, HY - 100, 12], [58, HY - 122, 17], [88, HY - 110, 20], [96, HY - 52, 20], [86, HY + 12, 17], [95, HY + 70, 12], [86, -206, 3]];
    const tp = tube(nodes, 9);
    shape(t, tp, c, { band: 7, fx: 0.2, fy: 0.05, inner: (h, k) => {
      if (tips != null) tipBands(h, tp, c, tips, k, 0.3);
      const sp = spinePts(nodes, 6);
      stroke(h, 2.6, detailOf(c), 0.85);
      polyline(h, sp.slice(4, sp.length - 3).flatMap((q) => [q[0] - q[2] * 0.3, q[1]]));
      stroke(h, 6, ringCol, 0.9);
      polyline(h, sp.slice(6, 14).flatMap((q) => [q[0] + q[2] * 0.4, q[1] - q[2] * 0.2]));
      h.lineStyle(0);
    } });
    tc.addChild(t);
    tc.pivot.set(34, HY - 96); tc.position.set(34, HY - 96);
    back.addChild(tc);
    parts.pony = tc;
  } else if (style === 'bun') {
    smallCap();
  } else if (style === 'curls') {
    const circles = [[0, HY, 92], [0, HY - 94, 30], [-44, HY - 88, 29], [44, HY - 88, 29], [-78, HY - 60, 27], [78, HY - 60, 27],
      [-88, HY - 16, 25], [88, HY - 16, 25], [-88, HY + 28, 25], [88, HY + 28, 25], [-80, HY + 72, 24], [80, HY + 72, 24],
      [-60, HY + 104, 22], [60, HY + 104, 22], [-24, HY + 116, 22], [24, HY + 116, 22]];
    const pts = cloudPts(circles, 0, HY + 10);
    shape(bg, pts, c, { band: 8, fy: 0.05, inner: (h, k) => {
      h.beginFill(inside); h.drawEllipse(0, HY + 70, 70, 40); h.endFill();
      if (tips != null) tipBands(h, pts, c, tips, k, 0.3);
      stroke(h, 6, ringCol, 0.85);
      for (const [x, y, r] of circles.slice(1)) {
        if (y > HY + 40) continue;
        const a0 = x < -10 ? -2.7 : x > 10 ? -2.2 : -2.4;
        h.moveTo(x + Math.cos(a0) * (r - 8), y + Math.sin(a0) * (r - 8));
        h.arc(x, y, r - 8, a0, a0 + 0.55);
      }
      stroke(h, 2.6, detailOf(c), 0.8);
      for (const [x, y, r] of circles.slice(1)) {
        if (Math.abs(x) < 60 && y < HY) continue;
        h.moveTo(x + Math.cos(0.2) * (r - 9), y + Math.sin(0.2) * (r - 9));
        h.arc(x, y, r - 9, 0.2, 1.5);
      }
      h.lineStyle(0);
    } });
  }

  // ------------------------------------------------ front pieces (under the bangs cap)
  const fg = new PIXI.Graphics();
  front.addChild(fg);
  if (style === 'long' || style === 'starfall') {
    parts.locks = [];
    for (const s of [-1, 1]) {
      const lc = new PIXI.Graphics();
      const nodes = style === 'starfall'
        ? [[s * 84, HY - 30, 12], [s * 96, HY + 30, 17], [s * 84, HY + 92, 16], [s * 98, -196, 15], [s * 84, -150, 12], [s * 94, -110, 4]]
        : [[s * 84, HY - 30, 12], [s * 96, HY + 30, 17], [s * 84, HY + 92, 16], [s * 96, -196, 15], [s * 82, -162, 11], [s * 90, -140, 4]];
      const tp = tube(nodes, 9);
      const t2 = tips != null ? tips : style === 'starfall' ? lighten(c, 0.55) : null;
      shape(lc, tp, c, { band: 6, fx: s < 0 ? 0.7 : 0.2, inner: (h, k) => {
        if (t2 != null) tipBands(h, tp, c, t2, k, 0.35);
        stroke(h, 6, ringCol, 0.9); h.moveTo(s * 92, HY + 14); h.quadraticCurveTo(s * 100, HY + 40, s * 94, HY + 66);
        h.moveTo(s * 88, -220); h.quadraticCurveTo(s * 94, -206, s * 94, -194);
        stroke(h, 2.4, detailOf(c), 0.85); h.moveTo(s * 86, HY + 40); h.quadraticCurveTo(s * 80, HY + 90, s * 90, -200);
        h.lineStyle(0);
      } });
      lc.pivot.set(s * 88, HY - 20); lc.position.set(s * 88, HY - 20);
      front.addChild(lc);
      parts.locks.push(lc);
    }
  } else if (style === 'bob') {
    for (const s of [-1, 1]) {
      const pp = M(s * 70, HY - 40).C(s * 120, HY - 34, s * 120, HY + 60, s * 106, HY + 86)
        .Q(s * 102, HY + 104, s * 88, HY + 98).Q(s * 78, HY + 108, s * 66, HY + 92)
        .Q(s * 76, HY + 86, s * 78, HY + 66)
        .C(s * 82, HY + 30, s * 82, HY, s * 66, HY - 20).pts;
      shape(fg, pp, c, { band: 6, fx: s < 0 ? 0.7 : 0.2, inner: (h) => {
        stroke(h, 6, ringCol, 0.9); h.moveTo(s * 100, HY - 6); h.quadraticCurveTo(s * 106, HY + 24, s * 102, HY + 50);
        stroke(h, 2.4, detailOf(c), 0.85); h.moveTo(s * 86, HY + 20); h.quadraticCurveTo(s * 92, HY + 60, s * 82, HY + 92);
        h.lineStyle(0);
      } });
    }
  } else if (style === 'curls') {
    // spring ringlets: a tapered corkscrew lock (spring coils drawn across it), on its own pivot
    parts.ringlets = [];
    for (const s of [-1, 1]) {
      for (const [x0, y0, len, r0] of [[84, HY - 14, 96, 12], [102, HY + 34, 78, 10.5]]) {
        const rc = new PIXI.Graphics();
        const nodes = [];
        for (let k = 0; k <= 4; k++) nodes.push([s * (x0 + (k % 2 ? 4 : -2) + k * 1.5), y0 + (len * k) / 4, r0 * (1 - k * 0.12)]);
        nodes[4][2] = 4.5;
        const tp = tube(nodes, 7);
        shape(rc, tp, c, { band: 4, fx: s < 0 ? 0.65 : 0.2, inner: (h) => {
          const sp = spinePts(nodes, 7);
          stroke(h, 2.4, detailOf(c), 0.9);
          for (let i = 3; i < sp.length - 3; i += 4) {
            const [x, y, r] = sp[i], [x2, y2] = sp[i + 1];
            let dx = x2 - x, dy = y2 - y; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
            h.moveTo(x - dy * r * 0.95, y + dx * r * 0.95);
            h.quadraticCurveTo(x + dx * 7, y + dy * 7, x + dy * r * 0.95, y - dx * r * 0.95);
          }
          stroke(h, 4.5, ringCol, 0.85);
          for (let i = 2; i < sp.length - 6; i += 8) { const [x, y, r] = sp[i]; h.moveTo(x - s * r * 0.35, y); h.lineTo(x - s * r * 0.3, y + 6); }
          h.lineStyle(0);
        } });
        rc.pivot.set(s * x0, y0); rc.position.set(s * x0, y0);
        front.addChild(rc);
        parts.ringlets.push(rc);
      }
    }
  } else { // twin / pony / bun: wispy tendrils in front of the ears
    for (const s of [-1, 1]) {
      const tp = tube([[s * 80, HY - 24, 8], [s * 80, HY + 14, 7], [s * 72, HY + 46, 5.5], [s * 78, HY + 66, 2.5]], 8);
      shape(fg, tp, c, { band: 4, fx: s < 0 ? 0.7 : 0.2 });
    }
  }

  // ------------------------------------------------ bangs cap (always on top of the face)
  const capG = new PIXI.Graphics();
  front.addChild(capG);
  const F = FRINGE[style];
  if (style !== 'bun' && style !== 'pony' && !o.noCowlick) {
    // a little cowlick curl at the part
    const cx = F.part - 4;
    shape(capG, tube([[cx, HY - 96, 6], [cx + 4, HY - 116, 5], [cx + 16, HY - 128, 4], [cx + 26, HY - 122, 3], [cx + 22, HY - 112, 1.5]], 7), c, { band: 2, lw: getLW() * 0.85 });
  }
  shape(capG, capPts(F), c, { band: 7, fx: 0.4, fy: 0.05, inner: (h) => capDetails(h, F, c, ringCol) });
  if (style === 'bun') {
    for (let i = 0; i < 5; i++) {
      const tt = i / 4, x = -30 + tt * 60, y = HY - 82 + Math.sin(tt * Math.PI) * 6;
      shape(capG, ell(x, y, 12, 10), tieCol, { band: 2.5, lw: getLW() * 0.8, inner: (h) => { h.beginFill(0xffffff, 0.7); h.drawCircle(x - 3, y - 3, 2); h.endFill(); } });
    }
    const bx = 0, by = HY - 112;
    shape(capG, ell(bx, by, 40, 34), c, { band: 7, inner: (h) => {
      stroke(h, 2.6, detailOf(c), 0.85);
      h.moveTo(bx - 26, by + 6); h.quadraticCurveTo(bx - 20, by - 26, bx + 10, by - 24);
      h.moveTo(bx - 12, by + 14); h.quadraticCurveTo(bx + 4, by - 10, bx + 26, by - 2);
      stroke(h, 6, ringCol, 0.95); h.moveTo(bx - 24, by - 14); h.quadraticCurveTo(bx - 12, by - 28, bx + 4, by - 28);
      h.lineStyle(0);
      sparkle(h, bx + 18, by - 16, 4.5, 0xffffff, 0.9);
    } });
  } else if (style === 'pony') {
    // scrunchie of five puffs around the tie
    const tx = 34, ty = HY - 98;
    for (let i = 0; i < 5; i++) {
      const a = Math.PI * (0.95 + i * 0.27);
      const x = tx + Math.cos(a) * 15, y = ty + Math.sin(a) * 8 + 2;
      shape(capG, ell(x, y, 10, 8.5), tieCol, { band: 2.5, lw: getLW() * 0.8, inner: (h) => { h.beginFill(0xffffff, 0.7); h.drawCircle(x - 2.5, y - 2.5, 1.8); h.endFill(); } });
    }
  } else if (style === 'twin') {
    for (const s of [-1, 1]) {
      const tx = s * 88, ty = HY - 56;
      shape(capG, ell(tx, ty, 12, 12), tieCol, { band: 3, inner: (h) => { h.beginFill(0xffffff, 0.85); h.drawCircle(tx - 4, ty - 4, 3.2); h.endFill(); } });
      shape(capG, ell(tx + s * 12, ty + 14, 9, 9), tieCol, { band: 3, inner: (h) => { h.beginFill(0xffffff, 0.85); h.drawCircle(tx + s * 12 - 3, ty + 11, 2.4); h.endFill(); } });
    }
  }
  return { back, front, parts };
}

// ============================== poses ==============================

/**
 * Which arm takes the photo-booth pose (opts.pose): per side (-1 left, 1 right)
 * an ARM_POSES name. A hand that holds the bag (right) or the wand (left)
 * always stays down.
 */
function armPose(pose, holdsLeft, holdsRight) {
  const out = { [-1]: 'down', [1]: 'down' };
  if (!pose || pose === 'down' || !ARM_POSES[pose]) return out;
  if (pose === 'hips' || pose === 'yay') {
    if (!holdsLeft) out[-1] = pose;
    if (!holdsRight) out[1] = pose;
  } else if (pose === 'wave') {
    if (!holdsLeft) out[-1] = pose; else if (!holdsRight) out[1] = pose;
  } else if (!holdsRight) out[1] = pose; else if (!holdsLeft) out[-1] = pose;
  return out;
}

/** Convenience: character scaled to a given pixel height (thicker outlines when small). */
export function characterAtHeight(eq, skin, heightPx, opts) {
  const ch = createCharacter(eq, skin, { ...(opts || {}), _lw: lwForHeight(heightPx) });
  const s = heightPx / 560;
  ch.scale.set(s);
  return ch;
}
