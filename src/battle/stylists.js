// The Glam Squad: recurring NPC stylists you battle in Style Battle.
// They are in-game characters (shown with a "GLAM SQUAD" ribbon), never
// presented as real players. Each one has a fixed face, skin and signature
// outfit so players recognise their rivals from match to match.

import { SKINS, DYES, EYE_COLORS, FEATURES, byCat, isMythic, isCapsule } from '../items.js';

export const STYLISTS = [
  { id: 'coco', name: 'Coco', title: 'Candy Queen', color: 0xff6fae, skin: 0, dye: 6, bias: 0.15 },
  { id: 'bella', name: 'Bella', title: 'Glam Guru', color: 0xf5a91a, skin: 2, dye: 3, bias: 0 },
  { id: 'ruby', name: 'Ruby', title: 'Red Carpet Pro', color: 0xd1274b, skin: 3, dye: 4, bias: -0.15 },
  { id: 'luna', name: 'Luna', title: 'Moonlight Muse', color: 0x7a5ad0, skin: 6, dye: 10, bias: 0.05 },
  { id: 'mimi', name: 'Mimi', title: 'Kawaii Star', color: 0xff8fc7, skin: 1, dye: 0, bias: 0.25 },
  { id: 'stella', name: 'Stella', title: 'Pop Diva', color: 0xff3d9a, skin: 4, dye: 7, bias: -0.05 },
  { id: 'posie', name: 'Posie', title: 'Flower Fairy', color: 0x46c791, skin: 0, dye: 9, bias: 0.2 },
  { id: 'violet', name: 'Violet', title: 'Velvet Vibes', color: 0x9a4ac0, skin: 5, dye: 2, bias: -0.25 },
  { id: 'jade', name: 'Jade', title: 'Jewel Collector', color: 0x2fbfb0, skin: 7, dye: 1, bias: 0 },
  { id: 'daisy', name: 'Daisy', title: 'Sunshine Girl', color: 0xffc83a, skin: 1, dye: 3, bias: 0.3 },
  { id: 'aria', name: 'Aria', title: 'Ballet Belle', color: 0xe58fb1, skin: 8, dye: 0, bias: 0.1 },
  { id: 'nova', name: 'Nova', title: 'Galaxy Girl', color: 0x4a5ad0, skin: 9, dye: 8, bias: -0.1 },
  { id: 'peaches', name: 'Peaches', title: 'Sweet Tooth', color: 0xff9a6a, skin: 2, dye: 5, bias: 0.2 },
  { id: 'kiki', name: 'Kiki', title: 'Y2K Darling', color: 0xc85ae0, skin: 6, dye: 7, bias: 0.05 },
  { id: 'ivy', name: 'Ivy', title: 'Ice Princess', color: 0x5bb8ec, skin: 6, dye: 11, bias: -0.2 },
  { id: 'sol', name: 'Sol', title: 'Beach Babe', color: 0xff7a2a, skin: 3, dye: 3, bias: 0.15 },
  { id: 'raven', name: 'Raven', title: 'Gothic Glam', color: 0x5a1a3e, skin: 6, dye: 2, bias: -0.3 },
  { id: 'gigi', name: 'Gigi', title: 'Paris Chic', color: 0xa93a4e, skin: 4, dye: 12, bias: 0 },
];
export const stylistById = Object.fromEntries(STYLISTS.map((s) => [s.id, s]));

/** Small deterministic RNG (mulberry32) from a string seed. */
export function seededRng(seed) {
  let h = 1779033703;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 3432918353), h = (h << 13) | (h >>> 19);
  let a = h >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A stylist's fixed face (same every match). */
export function stylistLook(st) {
  const rng = seededRng('look:' + st.id);
  const look = { hairDye: st.dye % DYES.length, eyeColor: Math.floor(rng() * EYE_COLORS.length) };
  for (const f of FEATURES) look[f.key] = Math.floor(rng() * f.opts.length);
  if (rng() < 0.5) look.marks = 0;
  if (look.blush === 3 && rng() < 0.6) look.blush = 0;
  return look;
}

/** Their lobby outfit: a repeatable signature look around the player's level. */
export function stylistSignature(st, lv) {
  const rng = seededRng('sig:' + st.id + ':' + Math.min(10, lv));
  const eq = { hair: null, dress: null, shoes: null, hat: null, neck: null, bag: null, special: null };
  const cap = Math.min(10, lv) + 1;
  for (const cat of Object.keys(eq)) {
    if (!['hair', 'dress', 'shoes'].includes(cat) && rng() > 0.5) continue;
    const pool = byCat(cat).filter((i) => i.lvl <= cap && !isMythic(i) && !isCapsule(i));
    if (pool.length) eq[cat] = pool[Math.floor(rng() * pool.length)].id;
  }
  return eq;
}

export function stylistSkin(st) { return st.skin % SKINS.length; }
