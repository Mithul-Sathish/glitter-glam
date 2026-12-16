// Pets: adoptable companions drawn procedurally, a daily care loop and the
// hooks that put the equipped pet next to the player (home screen, Fashion
// Show runway, Style Battle runway, My Boutique).
//
//   drawPet(kind, { size, stage, acc, mood, tick, walk }) -> PIXI.Container
//       An animated pet, feet at (0,0), about `size` px tall when grown.
//       stage 0 baby | 1 teen | 2 grown (smaller + bigger head when young,
//       ribbon collar as a teen, gold heart-tag collar when grown).
//       acc: an accessory id from ACCS (bow, flower, scarf, shades, star, crown).
//       mood 'happy' | 'ok' | 'sad'. With tick (default true) it animates
//       itself on the app ticker until destroyed (idle bob, blink, tail wag);
//       pass tick:false and call .petUpdate(ms) yourself instead.
//       Methods: .hop() happy jump, .setMood(m), .petUpdate(ms).
//   petForCharacter(ch) -> pet | null
//       Adds the equipped pet beside a createCharacter() container (character
//       space: feet at 0,0, 560 units tall). Used by the runway scenes.
//
// Care loop (local calendar days, see careInfo()):
//   - happiness 0..100 drops HAP_DECAY a day (never below 0; pets never leave)
//   - once a day: Feed (+30) and Play (pet her PLAY_TAPS times, +30)
//   - a day with both = a "care day": pets grow baby -> teen (3) -> grown (7)
//   - the first full care of the day pays CARE_COINS
//   - a happy equipped pet (>= 60) gives My Boutique +10%
//   Clock guard: a date earlier than the last care date never counts as a new day.
//
// Getting pets: a free starter (kitten, puppy or bunny), the Pet Shop (coins),
// milestones (panda: 7-day daily streak, unicorn: Level 6) and Glam Capsules
// (bonus hatch chance on every capsule: the baby dragon only hatches there).
//
// Save: ext('pets'). Events:
//   'pet:adopt' { kind, source }        source 'starter'|'shop'|'milestone'|'capsule'
//   'pet:care'  { kind, action, hap }   action 'feed'|'play'
//   'pet:grow'  { kind, stage }         stage 1 teen, 2 grown
//   'pet:equip' { kind }
// Coins paid here use source 'pets'.

import { G } from './game.js';
import { save, ext, persist, earnCoins, spendCoins, level } from './save.js';
import { on, emit } from './events.js';
import { registerSideButton, registerMenuPopup, registerFeatureInit } from './features.js';
import { todayStr } from './daily.js';
import { floatHearts, sparkleBurst } from './effects.js';
import { tween, Ease, killTweensOf } from './tween.js';
import { Sfx } from './sound.js';
import { textStyle, makeIcon } from './ui.js';
import { rand, choice, drawHeart, starPoints, darken, lighten } from './util.js';

// ------------------------------------------------------------------ catalog

export const PETS = [
  { id: 'kitten', name: 'Kitten', defName: 'Mochi', price: 500, how: 'shop', starter: true },
  { id: 'puppy', name: 'Puppy', defName: 'Biscuit', price: 500, how: 'shop', starter: true },
  { id: 'bunny', name: 'Bunny', defName: 'Clover', price: 500, how: 'shop', starter: true },
  { id: 'fox', name: 'Fox', defName: 'Maple', price: 1200, how: 'shop' },
  { id: 'penguin', name: 'Penguin', defName: 'Pip', price: 1800, how: 'shop' },
  {
    id: 'panda', name: 'Panda', defName: 'Bao', how: 'milestone',
    goal: 'Reach a 7-day daily streak',
    check: () => ((save.daily && save.daily.best) || 0) >= 7,
    progress: () => `${Math.min(7, (save.daily && save.daily.best) || 0)}/7 days`,
  },
  {
    id: 'unicorn', name: 'Unicorn', defName: 'Stardust', how: 'milestone',
    goal: 'Reach Level 6',
    check: () => level() >= 6,
    progress: () => `Level ${Math.min(6, level())}/6`,
  },
  { id: 'dragon', name: 'Baby Dragon', defName: 'Ember', how: 'capsule', goal: 'Hatches from Glam Capsules' },
];
export const petDef = Object.fromEntries(PETS.map((p) => [p.id, p]));

export const ACCS = [
  { id: 'bow', name: 'Pink Bow', price: 150 },
  { id: 'flower', name: 'Daisy Clip', price: 220 },
  { id: 'scarf', name: 'Cozy Scarf', price: 320 },
  { id: 'shades', name: 'Heart Shades', price: 380 },
  { id: 'star', name: 'Star Clip', price: 450 },
  { id: 'crown', name: 'Tiny Crown', price: 900 },
];

export const STAGES = ['Baby', 'Teen', 'Grown-up'];
export const GROW_AT = [0, 3, 7]; // care days needed for each stage
export const HAP_DECAY = 20;
export const PLAY_TAPS = 6;
export const CARE_COINS = 30;
export const GROW_COINS = [0, 100, 250];
export const CAPSULE_HATCH = { royal: 0.12, other: 0.06 };

const NAMES = ['Mochi', 'Biscuit', 'Clover', 'Maple', 'Pip', 'Bao', 'Stardust', 'Ember', 'Peaches', 'Sprinkles',
  'Cupcake', 'Luna', 'Daisy', 'Marshmallow', 'Pudding', 'Bubbles', 'Cookie', 'Honey', 'Snowball', 'Jellybean',
  'Twinkle', 'Poppy', 'Waffles', 'Nugget', 'Pixie', 'Coco', 'Sugar', 'Button', 'Muffin', 'Velvet'];

const DEFAULTS = {
  owned: {},          // kind -> { name, care, hap, day, fed, played, taps, tapsDay, careDay, acc, got }
  eq: null,           // the companion that walks with you
  accs: [],           // accessories bought (any pet can wear them)
  starterSeen: false, // the "pick your first pet" popup was shown
  unlockSeen: [],     // milestone pets already announced
  rewardDay: '',      // last day the daily care coins were paid
  careTotal: 0,       // lifetime care days (all pets)
};

export function petState() {
  const st = ext('pets', DEFAULTS);
  if (!st.owned || typeof st.owned !== 'object' || Array.isArray(st.owned)) st.owned = {};
  if (!Array.isArray(st.accs)) st.accs = [];
  if (!Array.isArray(st.unlockSeen)) st.unlockSeen = [];
  for (const k of Object.keys(st.owned)) if (!petDef[k]) delete st.owned[k];
  if (st.eq && !st.owned[st.eq]) st.eq = Object.keys(st.owned)[0] || null;
  return st;
}

function dayGap(a, b) {
  if (!a || !b) return 0;
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((new Date(y2, m2 - 1, d2) - new Date(y1, m1 - 1, d1)) / 86400000);
}

/** The owned record of a pet with today's happiness decay applied (or null). */
export function pet(kind) {
  const st = petState();
  const p = st.owned[kind];
  if (!p) return null;
  const today = todayStr();
  if (p.day !== today) {
    const gap = dayGap(p.day, today);
    if (gap > 0) {
      p.hap = Math.max(0, (p.hap || 0) - HAP_DECAY * Math.min(gap, 10));
      p.day = today;
      persist();
    } else if (!p.day) { p.day = today; persist(); }
    // gap < 0: the clock went backwards; keep the later date, no change
  }
  return p;
}

export const ownedPets = () => PETS.filter((d) => petState().owned[d.id]);
export const equippedPet = () => petState().eq;
export const isPetOwned = (kind) => !!petState().owned[kind];

export function stageOf(p) {
  const c = (p && p.care) || 0;
  return c >= GROW_AT[2] ? 2 : c >= GROW_AT[1] ? 1 : 0;
}
export function moodOf(p) {
  const h = (p && p.hap) || 0;
  return h >= 60 ? 'happy' : h >= 30 ? 'ok' : 'sad';
}

/** What can still be done for a pet today. */
export function careInfo(kind) {
  const p = pet(kind);
  if (!p) return null;
  const today = todayStr();
  // dates later than today (clock moved back) count as already done
  const fed = !!p.fed && p.fed >= today;
  const played = !!p.played && p.played >= today;
  const taps = p.tapsDay === today ? p.taps || 0 : 0;
  const stage = stageOf(p);
  const next = stage < 2 ? GROW_AT[stage + 1] - (p.care || 0) : 0;
  return { p, fed, played, taps, stage, next, mood: moodOf(p), pending: (fed ? 0 : 1) + (played ? 0 : 1) };
}

/** Pets with care still to do today (for badges). */
export function careNeeded() {
  let n = 0;
  for (const d of ownedPets()) { const ci = careInfo(d.id); if (ci && ci.pending) n++; }
  return n;
}

export function adopt(kind, source = 'shop') {
  const st = petState();
  if (!petDef[kind] || st.owned[kind]) return null;
  const today = todayStr();
  st.owned[kind] = {
    name: petDef[kind].defName, care: 0, hap: 80, day: today, fed: '', played: '', taps: 0, tapsDay: '',
    careDay: '', acc: null, got: Date.now(),
  };
  if (!st.eq) st.eq = kind;
  persist();
  emit('pet:adopt', { kind, source });
  if (st.eq === kind) emit('pet:equip', { kind });
  return st.owned[kind];
}

export function buyPet(kind) {
  const d = petDef[kind];
  if (!d || d.how !== 'shop' || isPetOwned(kind)) return false;
  if (!spendCoins(d.price)) return false;
  adopt(kind, 'shop');
  return true;
}

export function equipPet(kind) {
  const st = petState();
  if (kind && !st.owned[kind]) return;
  st.eq = kind;
  persist();
  emit('pet:equip', { kind });
}

export function renamePet(kind) {
  const p = pet(kind);
  if (!p) return null;
  const i = NAMES.indexOf(p.name);
  p.name = NAMES[(i + 1) % NAMES.length];
  persist();
  return p.name;
}

export function buyAcc(id) {
  const st = petState();
  const a = ACCS.find((x) => x.id === id);
  if (!a || st.accs.includes(id)) return false;
  if (!spendCoins(a.price)) return false;
  st.accs.push(id);
  persist();
  return true;
}

export function wearAcc(kind, id) {
  const p = pet(kind);
  if (!p) return;
  if (id && !petState().accs.includes(id)) return;
  p.acc = id || null;
  persist();
}

/**
 * Finish a care day if both actions are done. Returns { coins, grew } where
 * coins = daily care reward paid now (first full care of the day only) and
 * grew = the new stage when she just grew up (else 0).
 */
function checkCareDay(kind) {
  const st = petState();
  const ci = careInfo(kind);
  const p = ci.p;
  const today = todayStr();
  const res = { coins: 0, grew: 0, careDay: false };
  if (!ci.fed || !ci.played || (p.careDay && p.careDay >= today)) return res;
  const before = stageOf(p);
  p.careDay = today;
  p.care = (p.care || 0) + 1;
  st.careTotal = (st.careTotal || 0) + 1;
  res.careDay = true;
  const after = stageOf(p);
  let coins = 0;
  if (!(st.rewardDay && st.rewardDay >= today)) { st.rewardDay = today; coins += CARE_COINS; }
  if (after > before) { res.grew = after; coins += GROW_COINS[after]; }
  persist();
  if (coins) { earnCoins(coins, { countToday: false, source: 'pets' }); res.coins = coins; }
  if (res.grew) emit('pet:grow', { kind, stage: res.grew });
  return res;
}

/** Feed a pet (once a day). Returns null when already fed today. */
export function feedPet(kind) {
  const ci = careInfo(kind);
  if (!ci || ci.fed) return null;
  ci.p.fed = todayStr();
  ci.p.hap = Math.min(100, (ci.p.hap || 0) + 30);
  persist();
  emit('pet:care', { kind, action: 'feed', hap: ci.p.hap });
  return checkCareDay(kind);
}

/**
 * One pat. The PLAY_TAPS-th pat of the day counts as today's play.
 * Returns { taps, played (just now), ...checkCareDay } (taps keep counting after).
 */
export function patPet(kind) {
  const ci = careInfo(kind);
  if (!ci) return null;
  const p = ci.p;
  const today = todayStr();
  if (p.tapsDay !== today) { p.tapsDay = today; p.taps = 0; }
  p.taps = (p.taps || 0) + 1;
  let res = { taps: p.taps, played: false, coins: 0, grew: 0 };
  if (!ci.played && p.taps >= PLAY_TAPS) {
    p.played = today;
    p.hap = Math.min(100, (p.hap || 0) + 30);
    persist();
    emit('pet:care', { kind, action: 'play', hap: p.hap });
    res = { ...res, ...checkCareDay(kind), played: true };
  } else persist();
  return res;
}

/** Boutique bonus: +10% while the equipped pet is happy. */
export function petBoutiqueBonus() {
  const k = equippedPet();
  if (!k) return 0;
  const p = pet(k);
  return p && p.hap >= 60 ? 0.1 : 0;
}

/** A new pet hatched from a capsule? (called on 'capsule:open') */
function rollCapsulePet(tier) {
  const pool = PETS.filter((d) => (d.how === 'shop' || d.how === 'capsule') && !isPetOwned(d.id));
  if (!pool.length) return null;
  const chance = tier === 'royal' ? CAPSULE_HATCH.royal : CAPSULE_HATCH.other;
  if (Math.random() >= chance) return null;
  // the dragon (capsule-only) is twice as likely as any shop pet
  const weights = pool.map((d) => (d.how === 'capsule' ? 2 : 1));
  let r = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) { r -= weights[i]; if (r <= 0) return pool[i].id; }
  return pool[pool.length - 1].id;
}

/** Milestone pets that are earned but not adopted yet. */
export function milestonesReady() {
  return PETS.filter((d) => d.how === 'milestone' && !isPetOwned(d.id) && d.check());
}

// ------------------------------------------------------------------ drawing

const LOOKS = {
  kitten: { body: 0xf9b872, belly: 0xfff1df, inner: 0xff9fbf, nose: 0xf0708f, mark: 0xe08a3e },
  puppy: { body: 0xf3d2a8, belly: 0xfff5e6, inner: 0xa8693f, nose: 0x3a2340, mark: 0xa8693f },
  bunny: { body: 0xfdf3f8, belly: 0xffffff, inner: 0xffb3cf, nose: 0xff8fb5, mark: 0xf0dce8 },
  fox: { body: 0xf2883a, belly: 0xfff7ef, inner: 0xffd2b0, nose: 0x3a2340, mark: 0x5b3424 },
  penguin: { body: 0x45548a, belly: 0xffffff, inner: 0xffa53c, nose: 0xffa53c, mark: 0xffa53c },
  panda: { body: 0xffffff, belly: 0xffffff, inner: 0x2f2a36, nose: 0x2f2a36, mark: 0x2f2a36 },
  unicorn: { body: 0xfff8ff, belly: 0xffffff, inner: 0xffb3d9, nose: 0xe8a0c8, mark: 0xd8c0f5 },
  dragon: { body: 0x8be0b4, belly: 0xfff3c8, inner: 0x5fc79a, nose: 0x3f9e74, mark: 0xff9fbf },
};
const RAINBOW = [0xff9fd0, 0xffd98a, 0x9fe8c0, 0x9fd8f5, 0xc8a0f5];
const EYE = 0x3a2340;


function drawTail(kind, L) {
  const g = new PIXI.Graphics();
  const c = L.body;
  if (kind === 'kitten') {
    g.lineStyle({ width: 9, color: c, cap: PIXI.LINE_CAP.ROUND });
    g.moveTo(0, 0); g.bezierCurveTo(16, 2, 22, -14, 16, -30);
    g.lineStyle({ width: 9, color: L.mark, cap: PIXI.LINE_CAP.ROUND });
    g.moveTo(16, -26); g.lineTo(16, -30);
    g.lineStyle(0);
  } else if (kind === 'puppy') {
    g.lineStyle({ width: 8, color: c, cap: PIXI.LINE_CAP.ROUND });
    g.moveTo(0, 0); g.quadraticCurveTo(14, -2, 18, -16);
    g.lineStyle(0);
  } else if (kind === 'bunny') {
    g.beginFill(0xffffff); g.drawCircle(4, -2, 9); g.endFill();
    g.beginFill(0xf3e6ee); g.drawCircle(6, 0, 5); g.endFill();
  } else if (kind === 'fox') {
    g.beginFill(c);
    g.moveTo(0, 4); g.bezierCurveTo(26, 8, 40, -14, 30, -38); g.bezierCurveTo(22, -24, 6, -14, -2, -6); g.closePath();
    g.endFill();
    g.beginFill(0xfff7ef);
    g.moveTo(30, -38); g.bezierCurveTo(36, -28, 34, -20, 30, -16); g.bezierCurveTo(26, -22, 24, -28, 30, -38);
    g.endFill();
  } else if (kind === 'penguin') {
    g.beginFill(darken(c, 0.15)); g.drawPolygon([-4, 0, 12, 2, 2, -8]); g.endFill();
  } else if (kind === 'panda') {
    g.beginFill(0xffffff); g.drawCircle(3, -2, 6); g.endFill();
  } else if (kind === 'unicorn') {
    RAINBOW.forEach((rc, i) => {
      g.lineStyle({ width: 6, color: rc, cap: PIXI.LINE_CAP.ROUND });
      g.moveTo(0, -2 + i * 1.5); g.bezierCurveTo(14, -4 + i * 2, 26, 6 + i * 2, 22 + i, 18 - i * 1.5);
    });
    g.lineStyle(0);
  } else if (kind === 'dragon') {
    g.beginFill(c);
    g.moveTo(-2, 2); g.bezierCurveTo(14, 8, 26, -2, 28, -16); g.lineTo(24, -16); g.bezierCurveTo(20, -6, 10, -4, -2, -8); g.closePath();
    g.endFill();
    g.beginFill(L.mark); g.drawPolygon([26, -14, 20, -24, 34, -24]); g.endFill();
  }
  return g;
}

function drawEars(kind, L, g) {
  const c = L.body;
  if (kind === 'kitten' || kind === 'fox') {
    for (const s of [-1, 1]) {
      g.beginFill(c);
      g.drawPolygon([s * 8, -20, s * 24, -38, s * 25, -12]);
      g.endFill();
      g.beginFill(kind === 'fox' ? L.mark : L.inner);
      g.drawPolygon(kind === 'fox' ? [s * 19.5, -32, s * 24, -38, s * 24.4, -27] : [s * 12, -19, s * 22, -32, s * 22.5, -15]);
      g.endFill();
      if (kind === 'fox') { g.beginFill(L.inner); g.drawPolygon([s * 12, -19, s * 20, -28, s * 22, -15]); g.endFill(); }
    }
  } else if (kind === 'bunny') {
    for (const s of [-1, 1]) {
      g.lineStyle({ width: 1.4, color: darken(c, 0.3), alpha: 0.45 });
      g.beginFill(c); g.drawEllipse(s * 10, -38, 7.5, 20); g.endFill();
      g.lineStyle(0);
      g.beginFill(L.inner); g.drawEllipse(s * 10, -37, 4, 15); g.endFill();
    }
  } else if (kind === 'panda') {
    for (const s of [-1, 1]) { g.beginFill(L.mark); g.drawCircle(s * 19, -19, 9); g.endFill(); }
  } else if (kind === 'unicorn') {
    for (const s of [-1, 1]) {
      g.beginFill(c); g.drawPolygon([s * 9, -20, s * 18, -36, s * 22, -16]); g.endFill();
      g.beginFill(L.inner); g.drawPolygon([s * 12, -20, s * 18, -31, s * 20, -18]); g.endFill();
    }
  } else if (kind === 'dragon') {
    for (const s of [-1, 1]) {
      g.beginFill(L.belly); g.drawPolygon([s * 8, -22, s * 14, -38, s * 17, -20]); g.endFill();
      g.beginFill(c); g.drawPolygon([s * 20, -10, s * 33, -18, s * 24, -2]); g.endFill();
    }
  }
}

function drawHeadShape(kind, L, g) {
  const c = L.body;
  g.lineStyle({ width: 1.6, color: darken(c, 0.3), alpha: 0.45 });
  g.beginFill(c);
  if (kind === 'penguin') g.drawEllipse(0, 0, 26, 25);
  else g.drawEllipse(0, 0, 27, 24.5);
  g.endFill();
  g.lineStyle(0);
  if (kind === 'kitten') {
    g.beginFill(L.mark);
    g.drawPolygon([-4, -24, 0, -14, 4, -24]);
    g.drawPolygon([-12, -22, -9, -15, -6, -23]);
    g.drawPolygon([12, -22, 9, -15, 6, -23]);
    g.endFill();
    g.beginFill(L.belly); g.drawEllipse(0, 9, 12, 8); g.endFill();
  } else if (kind === 'puppy') {
    g.beginFill(L.mark, 0.85); g.drawEllipse(10, -3, 9, 9); g.endFill();
    g.beginFill(L.belly); g.drawEllipse(0, 10, 13, 9); g.endFill();
  } else if (kind === 'fox') {
    g.beginFill(L.belly);
    g.moveTo(-27, 2); g.quadraticCurveTo(-14, 0, 0, 6); g.quadraticCurveTo(14, 0, 27, 2);
    g.quadraticCurveTo(20, 24, 0, 24.5); g.quadraticCurveTo(-20, 24, -27, 2);
    g.endFill();
  } else if (kind === 'penguin') {
    g.beginFill(L.belly);
    g.moveTo(0, -10); g.bezierCurveTo(-8, -22, -24, -14, -20, 2); g.bezierCurveTo(-18, 18, -6, 22, 0, 22);
    g.bezierCurveTo(6, 22, 18, 18, 20, 2); g.bezierCurveTo(24, -14, 8, -22, 0, -10);
    g.endFill();
  } else if (kind === 'panda') {
    g.beginFill(L.mark);
    g.drawPolygon([-17, -6, -5, -8, -5, 6, -15, 7]);
    g.drawPolygon([17, -6, 5, -8, 5, 6, 15, 7]);
    g.endFill();
    g.beginFill(L.mark); g.drawEllipse(-11, -1, 7, 8.5); g.drawEllipse(11, -1, 7, 8.5); g.endFill();
  } else if (kind === 'unicorn') {
    g.beginFill(0xffeefa); g.drawEllipse(0, 10, 14, 10); g.endFill();
  } else if (kind === 'dragon') {
    g.beginFill(L.belly); g.drawEllipse(0, 10, 13, 9); g.endFill();
    g.beginFill(L.mark);
    g.drawPolygon([-6, -23, 0, -31, 6, -23]);
    g.drawPolygon([-15, -19, -13, -27, -7, -22]);
    g.drawPolygon([15, -19, 13, -27, 7, -22]);
    g.endFill();
  } else if (kind === 'bunny') {
    g.beginFill(0xffffff); g.drawEllipse(0, 10, 11, 8); g.endFill();
  }
}

function drawMane(g) {
  // unicorn: rainbow curls across the forehead and down one side
  const pts = [[-20, -14], [-12, -21], [-2, -24], [8, -22], [17, -16], [23, -6], [25, 5]];
  pts.forEach(([x, y], i) => { g.beginFill(RAINBOW[i % RAINBOW.length]); g.drawCircle(x, y, 7.5 - Math.abs(i - 3) * 0.4); g.endFill(); });
}

function drawHorn(g) {
  g.beginFill(0xffd35c);
  g.drawPolygon([-5, -22, 5, -22, 0, -44]);
  g.endFill();
  g.lineStyle({ width: 1.5, color: 0xe0a91a });
  g.moveTo(-4, -27); g.lineTo(3.5, -29);
  g.moveTo(-3, -33); g.lineTo(2.5, -35);
  g.moveTo(-1.6, -38.5); g.lineTo(1.4, -40);
  g.lineStyle(0);
  g.beginFill(0xffffff, 0.6); g.drawPolygon([-2, -24, -0.5, -24, -0.5, -38]); g.endFill();
}

function drawEyesOpen(g, big, sad) {
  const rx = big ? 5.8 : 5, ry = big ? 7.4 : 6.4;
  for (const s of [-1, 1]) {
    g.beginFill(EYE); g.drawEllipse(s * 10, -1, rx, ry); g.endFill();
    g.beginFill(0xffffff); g.drawCircle(s * 10 - 1.8, -3.6, rx * 0.42); g.drawCircle(s * 10 + 1.8, 1.6, rx * 0.2); g.endFill();
    if (sad) {
      g.lineStyle({ width: 2, color: EYE, cap: PIXI.LINE_CAP.ROUND });
      g.moveTo(s * 5, -10); g.lineTo(s * 14, -12.5);
      g.lineStyle(0);
    }
  }
}
function drawEyesClosed(g) {
  g.lineStyle({ width: 2.4, color: EYE, cap: PIXI.LINE_CAP.ROUND });
  for (const s of [-1, 1]) { g.moveTo(s * 10 - 5, -1); g.quadraticCurveTo(s * 10, 3, s * 10 + 5, -1); }
  g.lineStyle(0);
}
function drawEyesHappy(g) {
  g.lineStyle({ width: 2.6, color: EYE, cap: PIXI.LINE_CAP.ROUND });
  for (const s of [-1, 1]) { g.moveTo(s * 10 - 5, 1); g.quadraticCurveTo(s * 10, -7, s * 10 + 5, 1); }
  g.lineStyle(0);
}

function drawMouth(kind, L, g, mood) {
  const sad = mood === 'sad';
  if (kind === 'penguin') {
    g.beginFill(L.nose); g.drawPolygon([-5, 5, 5, 5, 0, 11]); g.endFill();
    if (!sad) return;
  } else if (kind === 'unicorn' || kind === 'dragon') {
    g.beginFill(darken(L.nose, 0.1)); g.drawEllipse(-4, 7, 1.4, 1.8); g.drawEllipse(4, 7, 1.4, 1.8); g.endFill();
  } else {
    g.beginFill(L.nose);
    if (kind === 'puppy' || kind === 'fox' || kind === 'panda') g.drawEllipse(0, 6, 4.2, 3);
    else g.drawPolygon([-3, 5, 3, 5, 0, 8]);
    g.endFill();
  }
  g.lineStyle({ width: 1.8, color: EYE, alpha: 0.85, cap: PIXI.LINE_CAP.ROUND });
  if (sad) {
    g.moveTo(-4, 14.5); g.quadraticCurveTo(0, 11.5, 4, 14.5);
  } else {
    const y = kind === 'penguin' ? 11 : 9;
    g.moveTo(-6, y + 1); g.quadraticCurveTo(-3, y + 4, 0, y + 1); g.quadraticCurveTo(3, y + 4, 6, y + 1);
  }
  g.lineStyle(0);
  if (kind === 'bunny' && !sad) { g.beginFill(0xffffff); g.drawRoundedRect(-2.5, 10, 5, 4, 1); g.endFill(); }
  if (kind === 'kitten') {
    g.lineStyle({ width: 1.2, color: EYE, alpha: 0.35 });
    for (const s of [-1, 1]) { g.moveTo(s * 13, 6); g.lineTo(s * 25, 4); g.moveTo(s * 13, 9); g.lineTo(s * 25, 10); }
    g.lineStyle(0);
  }
}

function drawAccHead(id, kind, g) {
  const tall = kind === 'bunny' || kind === 'unicorn';
  if (id === 'bow') {
    const x = tall ? -15 : -17, y = tall ? -21 : -20;
    g.beginFill(0xff5f9e);
    g.drawPolygon([x, y, x - 11, y - 7, x - 10, y + 6]);
    g.drawPolygon([x, y, x + 11, y - 7, x + 10, y + 6]);
    g.endFill();
    g.beginFill(0xc2447c); g.drawCircle(x, y, 3.2); g.endFill();
    g.beginFill(0xffffff, 0.5); g.drawCircle(x - 6, y - 2, 1.5); g.drawCircle(x + 6, y - 2, 1.5); g.endFill();
  } else if (id === 'flower') {
    const x = 17, y = -19;
    g.beginFill(0xffffff);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; g.drawCircle(x + Math.cos(a) * 5, y + Math.sin(a) * 5, 3.8); }
    g.endFill();
    g.beginFill(0xffd35c); g.drawCircle(x, y, 3.2); g.endFill();
  } else if (id === 'star') {
    g.beginFill(0xffd35c); g.drawPolygon(starPoints(-16, -19, 5, 8, 3.6)); g.endFill();
    g.beginFill(0xffffff, 0.7); g.drawCircle(-17.5, -21, 1.4); g.endFill();
  } else if (id === 'crown') {
    const y = -24;
    g.beginFill(0xffc93c);
    g.drawPolygon([-12, y, -12, y - 9, -6, y - 4, 0, y - 13, 6, y - 4, 12, y - 9, 12, y]);
    g.endFill();
    g.beginFill(0xe0a91a); g.drawRect(-12, y - 2, 24, 3); g.endFill();
    g.beginFill(0xff5f9e); g.drawCircle(0, y - 5, 2.2); g.endFill();
    g.beginFill(0x8ecdf5); g.drawCircle(-7, y - 3.5, 1.6); g.drawCircle(7, y - 3.5, 1.6); g.endFill();
  } else if (id === 'shades') {
    g.beginFill(0xd1274b, 0.88);
    drawHeart(g, -10, -3, 8.5);
    drawHeart(g, 10, -3, 8.5);
    g.endFill();
    g.lineStyle({ width: 1.8, color: 0x8a1a3e });
    g.moveTo(-3, -2); g.lineTo(3, -2);
    g.lineStyle(0);
    g.beginFill(0xffffff, 0.55); g.drawCircle(-13, -5, 1.6); g.drawCircle(7, -5, 1.6); g.endFill();
  }
}

/** An animated pet. See the header comment for options. */
export function drawPet(kind, opts = {}) {
  const L = LOOKS[kind] || LOOKS.kitten;
  const size = opts.size || 100;
  const stage = opts.stage ?? 2;
  const root = new PIXI.Container();
  root.kind = kind;
  const inner = new PIXI.Container(); // unit space, feet at 0,0, ~100 tall
  const st = [0.76, 0.88, 1][stage];
  inner.scale.set((size / 100) * st);
  root.addChild(inner);

  const shadow = new PIXI.Graphics();
  shadow.beginFill(0x5a1f3c, 0.16); shadow.drawEllipse(0, 0, 30, 6); shadow.endFill();
  inner.addChild(shadow);

  const bodyC = new PIXI.Container();
  inner.addChild(bodyC);

  // wings (dragon) behind everything
  let wings = null;
  if (kind === 'dragon') {
    wings = new PIXI.Container();
    for (const s of [-1, 1]) {
      const w = new PIXI.Graphics();
      w.beginFill(L.inner);
      w.drawPolygon([0, 0, s * 26, -20, s * 34, -8, s * 28, -2, s * 30, 6, s * 20, 4, s * 16, 10]);
      w.endFill();
      w.beginFill(0xc4f3dd, 0.8);
      w.drawPolygon([s * 4, -1, s * 24, -15, s * 28, -6, s * 18, 2]);
      w.endFill();
      w.position.set(s * 12, -34);
      w.meta = { s };
      wings.addChild(w);
    }
    bodyC.addChild(wings);
  }

  const tail = drawTail(kind, L);
  tail.position.set(16, -16);
  bodyC.addChild(tail);

  const body = new PIXI.Graphics();
  // feet
  const footC = kind === 'panda' ? L.mark : kind === 'penguin' ? L.nose : kind === 'unicorn' ? L.mark : darken(L.body, 0.06);
  body.beginFill(footC);
  body.drawEllipse(-12, -4, 8.5, 6);
  body.drawEllipse(12, -4, 8.5, 6);
  body.endFill();
  body.lineStyle({ width: 1.6, color: darken(L.body, 0.3), alpha: 0.45 });
  body.beginFill(L.body);
  body.drawEllipse(0, -24, 25, 22);
  body.endFill();
  body.lineStyle(0);
  body.beginFill(L.belly, kind === 'panda' || kind === 'bunny' || kind === 'unicorn' ? 0.0 : 1);
  if (kind === 'penguin') body.drawEllipse(0, -22, 17, 18);
  else body.drawEllipse(0, -20, 15, 14);
  body.endFill();
  if (kind === 'dragon') {
    body.lineStyle({ width: 1.5, color: darken(L.belly, 0.15) });
    for (let i = 0; i < 3; i++) { body.moveTo(-11 + i, -28 + i * 7); body.lineTo(11 - i, -28 + i * 7); }
    body.lineStyle(0);
  }
  if (kind === 'panda') {
    body.beginFill(L.mark);
    body.drawEllipse(-20, -26, 8, 12);
    body.drawEllipse(20, -26, 8, 12);
    body.endFill();
  } else if (kind === 'penguin') {
    body.beginFill(darken(L.body, 0.1));
    body.drawEllipse(-24, -24, 6, 13);
    body.drawEllipse(24, -24, 6, 13);
    body.endFill();
  } else {
    // little front paws
    body.beginFill(lighten(L.body, kind === 'unicorn' ? 0 : 0.08));
    body.drawEllipse(-9, -9, 6, 5);
    body.drawEllipse(9, -9, 6, 5);
    body.endFill();
    if (kind === 'unicorn') { body.beginFill(L.mark); body.drawEllipse(-9, -6, 6, 3); body.drawEllipse(9, -6, 6, 3); body.endFill(); }
  }
  bodyC.addChild(body);

  // collar (teen ribbon, grown gold + heart tag) and scarf
  const neck = new PIXI.Graphics();
  if (opts.acc === 'scarf') {
    neck.beginFill(0x5fc8c0); neck.drawRoundedRect(-19, -45, 38, 9, 4.5); neck.endFill();
    neck.beginFill(0x4aa8a0); neck.drawRoundedRect(8, -40, 8, 18, 3); neck.endFill();
    neck.beginFill(0xffffff, 0.8);
    for (let i = 0; i < 5; i++) neck.drawRect(-15 + i * 7, -42, 3, 3);
    neck.drawRect(10, -30, 4, 2.5);
    neck.endFill();
  } else if (stage === 2) {
    neck.beginFill(0xffc93c); neck.drawRoundedRect(-16, -44, 32, 6, 3); neck.endFill();
    neck.beginFill(0xff5f9e); drawHeart(neck, 0, -36, 5.5); neck.endFill();
  } else if (stage === 1) {
    neck.beginFill(0xff8fc7); neck.drawRoundedRect(-15, -44, 30, 5, 2.5); neck.endFill();
    neck.beginFill(0xff5f9e); neck.drawPolygon([0, -41, -6, -36, -6, -45]); neck.drawPolygon([0, -41, 6, -36, 6, -45]); neck.endFill();
  }
  bodyC.addChild(neck);

  // head
  const headC = new PIXI.Container();
  headC.position.set(0, -62);
  headC.scale.set([1.14, 1.05, 1][stage]);
  bodyC.addChild(headC);
  const ears = new PIXI.Graphics();
  drawEars(kind, L, ears);
  headC.addChild(ears);
  if (kind === 'puppy') {
    // floppy ears hang over the sides of the head
    for (const s of [-1, 1]) {
      const e = new PIXI.Graphics();
      e.beginFill(L.mark); e.drawEllipse(0, 10, 7.5, 14); e.endFill();
      e.position.set(s * 24, -14);
      e.rotation = s * 0.25;
      e.meta = { s };
      headC.addChildAt(e, 0);
      (headC.flop || (headC.flop = [])).push(e);
    }
  }
  const head = new PIXI.Graphics();
  drawHeadShape(kind, L, head);
  headC.addChild(head);
  if (kind === 'puppy') for (const e of headC.flop) headC.addChild(e);
  if (kind === 'unicorn') { const m = new PIXI.Graphics(); drawMane(m); headC.addChild(m); }
  const cheeks = new PIXI.Graphics();
  cheeks.beginFill(0xff7aa8, 0.45); cheeks.drawEllipse(-17, 7, 5, 3.2); cheeks.drawEllipse(17, 7, 5, 3.2); cheeks.endFill();
  headC.addChild(cheeks);

  const eyesOpen = new PIXI.Graphics();
  const eyesClosed = new PIXI.Graphics();
  const eyesHappy = new PIXI.Graphics();
  drawEyesClosed(eyesClosed);
  drawEyesHappy(eyesHappy);
  headC.addChild(eyesOpen, eyesClosed, eyesHappy);
  const mouth = new PIXI.Graphics();
  headC.addChild(mouth);
  const tear = new PIXI.Graphics();
  tear.beginFill(0x8ecdf5, 0.9); tear.drawEllipse(15, 6, 2, 3); tear.endFill();
  headC.addChild(tear);
  if (kind === 'unicorn') { const h = new PIXI.Graphics(); drawHorn(h); headC.addChild(h); }
  const acc = new PIXI.Graphics();
  if (opts.acc && opts.acc !== 'scarf') drawAccHead(opts.acc, kind, acc);
  headC.addChild(acc);

  // ---------- state + animation ----------
  const a = { t: rand(0, 3000), blinkAt: rand(1200, 3500), blink: 0, hop: 0, happy: 0, mood: opts.mood || 'happy', twitch: 0, twitchAt: rand(2000, 5000) };
  const setFace = () => {
    eyesOpen.clear();
    drawEyesOpen(eyesOpen, stage === 0, a.mood === 'sad');
    mouth.clear();
    drawMouth(kind, L, mouth, a.happy > 0 ? 'happy' : a.mood);
    tear.visible = a.mood === 'sad' && a.happy <= 0;
  };
  setFace();
  root.setMood = (m) => { a.mood = m; setFace(); };
  root.hop = () => {
    a.hop = 1;
    a.happy = 1100;
    setFace();
  };

  root.petUpdate = (ms) => {
    a.t += ms;
    const t = a.t;
    const walk = !!opts.walk;
    // hop
    let lift = 0;
    if (a.hop > 0) {
      a.hop = Math.max(0, a.hop - ms / 520);
      const u = 1 - a.hop;
      lift = Math.sin(u * Math.PI) * 26;
      const sq = u < 0.15 ? 1 - u * 1.2 : u > 0.85 ? 1 - (1 - u) * 1.2 : 1;
      bodyC.scale.set(2 - sq, sq * 1.04);
    } else {
      const b = Math.sin(t / (walk ? 160 : 380));
      bodyC.scale.set(1 - b * 0.018, 1 + b * 0.028);
      if (walk) lift = Math.abs(Math.sin(t / 160)) * 5;
    }
    bodyC.y = -lift;
    shadow.scale.set(1 - lift / 80);
    headC.rotation = Math.sin(t / 1300) * 0.07;
    // tail + wings
    const wag = a.happy > 0 || walk ? 110 : 320;
    tail.rotation = Math.sin(t / wag) * (kind === 'bunny' || kind === 'panda' ? 0.12 : 0.28);
    if (wings) for (const w of wings.children) w.rotation = w.meta.s * Math.sin(t / 150) * 0.22;
    if (headC.flop) for (const e of headC.flop) e.rotation = e.meta.s * (0.25 + Math.sin(t / 240) * 0.08);
    // ear twitch
    a.twitchAt -= ms;
    if (a.twitchAt <= 0) { a.twitch = 1; a.twitchAt = rand(2500, 6000); }
    if (a.twitch > 0) { a.twitch = Math.max(0, a.twitch - ms / 260); ears.rotation = Math.sin(a.twitch * Math.PI * 2) * 0.06; }
    // blink / happy face
    if (a.happy > 0) {
      a.happy -= ms;
      eyesOpen.visible = false; eyesClosed.visible = false; eyesHappy.visible = true;
      if (a.happy <= 0) setFace();
      return;
    }
    a.blinkAt -= ms;
    if (a.blinkAt <= 0) { a.blink = 130; a.blinkAt = rand(1800, 4500); }
    if (a.blink > 0) a.blink -= ms;
    eyesHappy.visible = false;
    eyesOpen.visible = a.blink <= 0;
    eyesClosed.visible = a.blink > 0;
  };
  root.petUpdate(0);

  if (opts.tick !== false && G.app) {
    const ticker = G.app.ticker;
    const fn = () => {
      if (root.destroyed) { ticker.remove(fn); return; }
      root.petUpdate(Math.min(100, ticker.deltaMS));
    };
    ticker.add(fn);
  }
  return root;
}

/** The equipped pet drawn with its own stage / accessory / mood. */
export function drawMyPet(kind = equippedPet(), opts = {}) {
  if (!kind) return null;
  const p = pet(kind);
  if (!p) return null;
  return drawPet(kind, { stage: stageOf(p), acc: p.acc, mood: moodOf(p), ...opts });
}

/**
 * Put the equipped pet beside a character (createCharacter space: feet at
 * 0,0, 560 units tall). She trots along with the character on the runway.
 */
export function petForCharacter(ch, { side = 1 } = {}) {
  try {
    if (!ch || ch.destroyed) return null;
    const p = drawMyPet(equippedPet(), { size: 150, walk: true });
    if (!p) return null;
    p.position.set(side * 150, 0);
    ch.addChild(p);
    ch.pet = p;
    return p;
  } catch (e) { console.warn('[pets] runway', e); return null; }
}

// ------------------------------------------------------------------ home screen

async function goParlor(params) {
  const { PetScene } = await import('./scenes/pets.js');
  G.go(PetScene, params || {});
}

/** The equipped pet beside the player on the home screen. */
export function homePet(scene) {
  if (scene.homePet && !scene.homePet.destroyed) scene.homePet.destroy({ children: true });
  scene.homePet = null;
  const kind = equippedPet();
  if (!kind || !scene.char || scene.char.destroyed || !scene.root || scene.root.destroyed) return;
  const r = scene.root;
  const charH = (scene.charScale || 0.5) * 560;
  let size = Math.max(64, Math.min(150, charH * 0.36));
  let side = scene.portrait ? -1 : 1;
  let x = scene.char.x + side * charH * 0.38;
  const y = scene.floorY + 2;
  // the home screen can pick a spot clear of its button rails: { x, side, size }
  if (scene.petSpot) { const s = scene.petSpot(size); if (s) ({ x, side, size } = s); }
  const c = new PIXI.Container();
  c.position.set(x, y);
  const pt = drawMyPet(kind, { size });
  if (!pt) return;
  c.addChild(pt);
  pt.scale.x = -side; // face toward the character
  r.addChildAt(c, r.getChildIndex(scene.char) + 1);
  c.eventMode = 'static';
  c.cursor = 'pointer';
  c.hitArea = new PIXI.Rectangle(-size * 0.45, -size * 1.05, size * 0.9, size * 1.1);
  // thought bubble when she wants something today
  let bubble = null;
  const makeBubble = () => {
    if (bubble && !bubble.destroyed) bubble.destroy({ children: true });
    bubble = null;
    const ci = careInfo(kind);
    if (!ci || !ci.pending) return;
    const b = new PIXI.Container();
    const g = new PIXI.Graphics();
    g.beginFill(0xffffff, 0.96);
    g.drawRoundedRect(-30, -20, 60, 34, 17);
    g.drawCircle(side * 12, 20, 5);
    g.drawCircle(side * 6, 28, 3);
    g.endFill();
    g.lineStyle({ width: 2.5, color: 0xff8fc7 });
    g.drawRoundedRect(-30, -20, 60, 34, 17);
    g.lineStyle(0);
    b.addChild(g);
    const ic = makeIcon(ci.fed ? 'heart' : 'paw', 20, ci.fed ? 0xff5f9e : 0xffa53c);
    ic.position.set(-12, -3);
    b.addChild(ic);
    const tx = new PIXI.Text(ci.fed ? 'pat!' : 'yum?', textStyle(13, 0xc2447c, 0xffffff, 0));
    tx.anchor.set(0, 0.5);
    tx.position.set(-1, -3);
    b.addChild(tx);
    b.position.set(-side * size * 0.15, -size * 1.05 - 18);
    b.eventMode = 'static';
    b.cursor = 'pointer';
    b.on('pointertap', (e) => { e.stopPropagation(); Sfx.tap(); goParlor(); });
    c.addChild(b);
    tween(b, { y: b.y - 6 }, 700, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
    bubble = b;
  };
  makeBubble();
  c.on('pointertap', () => {
    pt.hop();
    Sfx.petHappy();
    const gp = G.pt(c.getGlobalPosition());
    floatHearts(gp.x, gp.y - size * 0.8, 3);
    const res = patPet(kind);
    if (res && res.played) {
      sparkleBurst(gp.x, gp.y - size * 0.5, { n: 16 });
      Sfx.good();
      makeBubble();
      if (scene.buildSideButtons) scene.buildSideButtons();
      if (res.coins && scene.hud) { scene.hud.refresh(); }
    }
  });
  scene.homePet = c;
}

registerSideButton({
  id: 'pets',
  icon: 'paw',
  color: 0xff8fc7,
  order: 36,
  label: () => {
    const k = equippedPet();
    return k ? pet(k).name.toUpperCase().slice(0, 9) : 'PETS';
  },
  badge: () => {
    if (!ownedPets().length) return milestonesReady().length ? 1 : 0;
    return careNeeded();
  },
  onTap: () => goParlor(),
});

registerFeatureInit(() => {
  on('menu:built', ({ scene }) => { try { homePet(scene); } catch (e) { console.warn('[pets] home', e); } });
  // capsules sometimes hatch a pet: shown once the capsule reveal closes
  on('capsule:open', ({ tier }) => {
    const kind = rollCapsulePet(tier);
    if (!kind) return;
    adopt(kind, 'capsule');
    // wait until no capsule reveal is running, then celebrate on whatever scene is up
    const show = async (tries) => {
      const sc = G.scene;
      if (sc && sc.busy && tries < 60) { setTimeout(() => show(tries + 1), 500); return; }
      try {
        const { openAdoptCelebration } = await import('./scenes/pets.js');
        openAdoptCelebration(G.scene, kind, 'capsule');
      } catch (e) { console.warn('[pets] hatch', e); }
    };
    setTimeout(() => show(0), 450);
  });
});

/** "Pick your first pet!" (after the first round, never during onboarding). */
registerMenuPopup({
  id: 'pets-starter',
  priority: 26,
  ready: () => {
    const onboarded = !save.onboard || save.onboard.done;
    const st = petState();
    return onboarded && !st.starterSeen && !ownedPets().length && (save.plays || 0) + (save.shows || 0) >= 1;
  },
  open: async (scene, done) => {
    petState().starterSeen = true;
    persist();
    try {
      const { openStarterPicker } = await import('./scenes/pets.js');
      openStarterPicker(scene, (go) => {
        done();
        if (go) goParlor();
        else { homePet(scene); if (scene.buildSideButtons) scene.buildSideButtons(); }
      });
    } catch (e) { console.warn('[pets] starter', e); done(); }
  },
});

/** A milestone pet (panda, unicorn) was earned: adopt it with a celebration. */
registerMenuPopup({
  id: 'pets-milestone',
  priority: 25,
  ready: () => {
    const onboarded = !save.onboard || save.onboard.done;
    return onboarded && milestonesReady().length > 0;
  },
  open: async (scene, done) => {
    const d = milestonesReady()[0];
    adopt(d.id, 'milestone');
    const st = petState();
    if (!st.unlockSeen.includes(d.id)) st.unlockSeen.push(d.id);
    persist();
    try {
      const { openAdoptCelebration } = await import('./scenes/pets.js');
      openAdoptCelebration(scene, d.id, 'milestone', (go) => {
        done();
        if (go) goParlor({ kind: d.id });
        else { homePet(scene); if (scene.buildSideButtons) scene.buildSideButtons(); }
      });
    } catch (e) { console.warn('[pets] milestone', e); done(); }
  },
});
