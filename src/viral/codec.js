// Compact, server-free codes for sharing a look or a challenge.
//
// A code is a few bytes packed and written as base64url (URL-safe, no
// padding), so a challenge link stays short and nothing but the look travels:
//
//   [0]      version << 4 | kind           kind 1 = look, 2 = challenge
//   [1..5]   skin + face features, one nibble each (skin, hairDye, eyeColor,
//            eyeShape, brows, mouth, lips, marks, blush, lashes)
//   [6]      bit mask of the outfit slots that are worn
//   [..]     2 bytes per worn slot: a 16-bit hash of the item id. Hashes (not
//            catalog positions) keep old links working when items are added.
//   challenge only: theme hash (2 bytes, 0 = none), rating x10 (0 = no score),
//            mode (0 battle, 1 fashion show, 2 photo booth)
//   [..]     name: length byte + UTF-8 bytes
//   [last]   checksum (catches a half-copied code)
//
// decodeCode() is defensive: wrong length, bad checksum, unknown version ->
// null; unknown items / themes are dropped; every number is range-checked;
// the name is re-sanitized (blocked words -> null).

import { ITEMS, byId, SKINS, DYES, EYE_COLORS, FEATURES } from '../items.js';
import { THEMES } from '../battle/themes.js';

const VERSION = 1;
export const KIND_LOOK = 1;
export const KIND_CHALLENGE = 2;
export const MODES = ['battle', 'show', 'booth'];
export const SLOTS = ['hair', 'dress', 'shoes', 'hat', 'neck', 'bag', 'special'];
const LOOK_KEYS = ['hairDye', 'eyeColor', 'eyeShape', 'brows', 'mouth', 'lips', 'marks', 'blush', 'lashes'];
const MAX_CODE_CHARS = 160;
const MAX_NAME = 14;

// ------------------------------------------------------------------ names
// Same idea as the server's BLOCKED list (server/server.js), plus words that
// would let a name pose as staff, and no long digit runs (kids typing phone
// numbers into a name that ends up in shared links).
const BLOCKED = ['fuck', 'shit', 'bitch', 'cunt', 'nigg', 'fag', 'rape', 'porn', 'sex', 'dick', 'pussy', 'whore', 'slut',
  'nazi', 'hitler', 'admin', 'moderator', 'crazygames', 'official', 'staff', 'penis', 'boob'];

/** Keep letters (any language), digits, spaces and . _ ' - ; trim to 14 chars. */
export function cleanName(raw) {
  let s = String(raw == null ? '' : raw);
  try { s = s.normalize('NFC'); } catch (e) { /* old engines */ }
  try { s = s.replace(/[^\p{L}\p{N} _.'-]/gu, ''); } catch (e) { s = s.replace(/[^A-Za-z0-9 _.'-]/g, ''); }
  return s.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME).trim();
}

/** null when the (already cleaned) name is fine, else a friendly reason. */
export function nameProblem(name) {
  const s = cleanName(name);
  if (s.length < 2) return 'Use at least 2 letters';
  if ((s.match(/\p{N}/gu) || []).length > 4) return 'Too many numbers';
  const leet = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b' };
  const low = s.toLowerCase().replace(/[0134578]/g, (c) => leet[c]).replace(/[^\p{L}]/gu, '');
  if (BLOCKED.some((w) => low.includes(w))) return 'Please pick a different name';
  return null;
}

/** A cleaned, allowed name or null. */
export function safeName(raw) {
  const s = cleanName(raw);
  return s && !nameProblem(s) ? s : null;
}

// ------------------------------------------------------------------ hashing
function h16(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return ((h ^ (h >>> 16)) & 0xffff) || 1; // 0 means "none"
}

let itemMaps = null;
let themeMap = null;
function maps() {
  if (!itemMaps) {
    itemMaps = {};
    for (const cat of SLOTS) itemMaps[cat] = new Map();
    for (const it of ITEMS) {
      const m = itemMaps[it.cat];
      if (!m) continue;
      const h = h16(it.id);
      if (!m.has(h)) m.set(h, it.id); // first one wins (collisions are checked in testing)
    }
    themeMap = new Map();
    for (const t of THEMES) if (!themeMap.has(h16(t.id))) themeMap.set(h16(t.id), t.id);
  }
  return { itemMaps, themeMap };
}

/** For tests: ids whose hash collides with another id of the same slot. */
export function hashCollisions() {
  const out = [];
  for (const cat of SLOTS) {
    const seen = new Map();
    for (const it of ITEMS.filter((i) => i.cat === cat)) {
      const h = h16(it.id);
      if (seen.has(h)) out.push([seen.get(h), it.id]);
      else seen.set(h, it.id);
    }
  }
  return out;
}

// ------------------------------------------------------------------ base64url
function toB64u(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64u(str) {
  const s = str.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
function checksum(bytes, n) {
  let c = 0x5a;
  for (let i = 0; i < n; i++) c = (c * 31 + bytes[i]) & 0xff;
  return c;
}

const nib = (v, max) => {
  const n = Math.floor(Number(v) || 0);
  return n >= 0 && n < Math.min(16, max) ? n : 0;
};
const featureMax = (key) => {
  if (key === 'hairDye') return DYES.length;
  if (key === 'eyeColor') return EYE_COLORS.length;
  const f = FEATURES.find((x) => x.key === key);
  return f ? f.opts.length : 1;
};

// ------------------------------------------------------------------ encode
/**
 * avatar: { eq, skin, look }; extra (challenge): { theme: id, rating: 0..10, mode: 'battle'|'show'|'booth' }
 * Returns the base64url code.
 */
export function encodeCode(kind, avatar, name, extra = {}) {
  const b = [];
  b.push((VERSION << 4) | kind);
  const look = (avatar && avatar.look) || {};
  const vals = [nib(avatar && avatar.skin, SKINS.length), ...LOOK_KEYS.map((k) => nib(look[k], featureMax(k)))];
  for (let i = 0; i < vals.length; i += 2) b.push((vals[i] << 4) | (vals[i + 1] || 0));
  const eq = (avatar && avatar.eq) || {};
  let mask = 0;
  const hs = [];
  SLOTS.forEach((cat, i) => {
    const it = eq[cat] && byId[eq[cat]];
    if (it && it.cat === cat) { mask |= 1 << i; hs.push(h16(it.id)); }
  });
  b.push(mask);
  for (const h of hs) b.push(h >> 8, h & 0xff);
  if (kind === KIND_CHALLENGE) {
    const th = extra.theme && THEMES.find((t) => t.id === extra.theme);
    const th16 = th ? h16(th.id) : 0;
    b.push(th16 >> 8, th16 & 0xff);
    b.push(Math.max(0, Math.min(100, Math.round((Number(extra.rating) || 0) * 10))));
    b.push(Math.max(0, MODES.indexOf(extra.mode || 'battle')));
  }
  const nm = new TextEncoder().encode(safeName(name) || '').slice(0, 40);
  b.push(nm.length);
  for (const x of nm) b.push(x);
  b.push(checksum(b, b.length));
  return toB64u(b);
}

// ------------------------------------------------------------------ decode
/**
 * Returns { kind, avatar: { eq, skin, look }, name|null, theme|null, rating|null, mode }
 * or null for anything malformed.
 */
export function decodeCode(raw) {
  try {
    let s = String(raw || '').trim();
    // accept a whole pasted link or a prefixed code
    const m = s.match(/[?&#](?:ch|look)=([A-Za-z0-9_-]+)/);
    if (m) s = m[1];
    s = s.replace(/^(GG|LOOK|CH)[-:]/i, '').replace(/\s+/g, '');
    if (!s || s.length > MAX_CODE_CHARS || !/^[A-Za-z0-9_-]+$/.test(s)) return null;
    const b = fromB64u(s);
    if (b.length < 9 || b.length > 120) return null;
    if (checksum(b, b.length - 1) !== b[b.length - 1]) return null;
    const ver = b[0] >> 4, kind = b[0] & 15;
    if (ver !== VERSION || (kind !== KIND_LOOK && kind !== KIND_CHALLENGE)) return null;
    let p = 1;
    const vals = [];
    for (let i = 0; i < 5; i++) { vals.push(b[p] >> 4, b[p] & 15); p++; }
    const skin = vals[0] < SKINS.length ? vals[0] : 0;
    const look = {};
    LOOK_KEYS.forEach((k, i) => { const v = vals[i + 1]; look[k] = v < featureMax(k) ? v : 0; });
    const mask = b[p++];
    if (mask > 127) return null;
    const { itemMaps: im, themeMap: tm } = maps();
    const eq = { hair: null, dress: null, shoes: null, hat: null, neck: null, bag: null, special: null };
    SLOTS.forEach((cat, i) => {
      if (!(mask & (1 << i))) return;
      if (p + 2 > b.length - 1) throw new Error('short');
      const h = (b[p] << 8) | b[p + 1];
      p += 2;
      const id = im[cat].get(h);
      if (id) eq[cat] = id; // unknown (newer) items are simply left off
    });
    // a look always has hair, a dress and shoes
    if (!eq.hair) eq.hair = 'hair_waves_choc';
    if (!eq.dress) eq.dress = 'dress_day_pink';
    if (!eq.shoes) eq.shoes = 'shoes_flat_pink';
    let theme = null, rating = null, mode = 'battle';
    if (kind === KIND_CHALLENGE) {
      if (p + 4 > b.length - 1) return null;
      const th = (b[p] << 8) | b[p + 1];
      p += 2;
      theme = th ? tm.get(th) || null : null;
      const r = b[p++];
      rating = r > 0 && r <= 100 ? r / 10 : null;
      mode = MODES[b[p++]] || 'battle';
    }
    if (p >= b.length - 1) return null;
    const n = b[p++];
    if (n > 40 || p + n !== b.length - 1) return null;
    let name = null;
    try { name = safeName(new TextDecoder('utf-8', { fatal: true }).decode(b.slice(p, p + n))); } catch (e) { name = null; }
    return { kind, avatar: { eq, skin, look }, name, theme, rating, mode };
  } catch (e) {
    return null;
  }
}

/** A short stable key for a look (dedupes friends; ignores the name). */
export function lookKey(avatar) {
  const c = encodeCode(KIND_LOOK, avatar, '');
  return c.slice(0, -2);
}

/** "GG-…": the code as shown to players (decodeCode accepts it with or without the prefix). */
export function prettyCode(code) {
  return 'GG-' + code;
}
