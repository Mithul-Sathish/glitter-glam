// Weekly Style Leagues (Duolingo-style). Every week (ISO week, Monday 00:00
// UTC) the player is put in a group of 20 stylists in her tier. Everything she
// plays earns Glam Points (GP): minigame rounds, Style Battles, Fashion Shows
// and Glam Pass quests (the first 3 rounds each day count double). When the
// week ends, the top 5 move up a tier and the bottom 5 move down (nobody drops
// out of Bronze), and every place pays a tier reward.
//
// Tiers: Bronze, Silver, Gold, Pink Diamond, Ruby, Crystal, Mythic Glam.
//
// Offline the other 19 are RIVAL STYLISTS: in-game characters (the Glam Squad
// from Style Battle plus more league regulars), always labelled "GLAM SQUAD",
// never presented as real people. Their points advance deterministically
// through the week (seeded by week + this save's league id + tier) in play
// "sessions" at varied paces (steady, early birds, weekend warriors, last-
// minute sprinters, casuals), scaled to the player's own recent weeks so the
// race stays close.
//
// Online (ONLINE_API set and signed in, see src/online.js): the server keeps
// real league groups (server/league.js). Real players in the group replace
// rivals and carry a "REAL PLAYER" tag; empty seats stay rival stylists.
//
// Save: ext('league') (see DEF). UI: src/leagueui.js (panel, popups, badges).
// Events emitted:
//   'league:points' { n, reason, gp, rank, tier }       Glam Points added (n after the daily x2 boost)
//   'league:rank'   { rank, prev, tier, passed }        the player's place changed after earning points
//                                                       (passed = names she just overtook)
//   'league:end'    { week, tier, newTier, rank, result, reward }  a week finished
//                                                       (result 'up' | 'down' | 'stay')
//   'league:claim'  { week, coins, dust, capsule }      week-end reward collected (coins source 'league')
// API: leagueState(), standings(), myStanding(), addPoints(n, reason), tierInfo(i), TIERS.

import { G } from './game.js';
import { persist, ext, earnCoins } from './save.js';
import { on, emit } from './events.js';
import { registerSideButton, registerMenuPopup, registerFeatureInit, popupsHeld } from './features.js';
import { STYLISTS, seededRng } from './battle/stylists.js';
import { GAME_NAMES } from './mythic.js';
import { onlineEnabled, account, apiBase, authHeaders } from './online.js';
import { capsuleState, openCapsule, RARITY } from './capsule.js';
import { toast } from './toast.js';
import { fmt } from './util.js';

// ------------------------------ tiers ------------------------------

export const TIERS = [
  { key: 'bronze', name: 'Bronze', short: 'BRONZE', color: 0xc9834e, light: 0xf8e2cf, deep: 0x6e3d1c, gem: 0xf0b27a, base: 250, coins: 100 },
  { key: 'silver', name: 'Silver', short: 'SILVER', color: 0x98a6bb, light: 0xeaeef5, deep: 0x46526a, gem: 0xdfe8f5, base: 400, coins: 150 },
  { key: 'gold', name: 'Gold', short: 'GOLD', color: 0xf0a414, light: 0xfff0c4, deep: 0x7a4c00, gem: 0xffe08a, base: 600, coins: 220 },
  { key: 'pink', name: 'Pink Diamond', short: 'PINK', color: 0xff5fae, light: 0xffe0ef, deep: 0x8a1f55, gem: 0xffc0e0, base: 850, coins: 300 },
  { key: 'ruby', name: 'Ruby', short: 'RUBY', color: 0xd1274b, light: 0xffd9e0, deep: 0x6a0f22, gem: 0xff7a90, base: 1150, coins: 400 },
  { key: 'crystal', name: 'Crystal', short: 'CRYSTAL', color: 0x3fb6e0, light: 0xdaf4ff, deep: 0x125a78, gem: 0xbff0ff, base: 1500, coins: 520 },
  { key: 'mythic', name: 'Mythic Glam', short: 'MYTHIC', color: 0x9a5ae0, light: 0xf0e2ff, deep: 0x3d1670, gem: 0xffd6ff, base: 2000, coins: 700 },
];
export const TOP = TIERS.length - 1;
export const tierInfo = (i) => TIERS[Math.max(0, Math.min(TOP, i | 0))];

export const GROUP_SIZE = 20;
export const ZONE = 5;              // top 5 move up, bottom 5 move down
export const BOOST_ROUNDS = 3;      // first rounds each day pay double GP
const DAY = 86400000;
export const WEEK = 7 * DAY;

// ------------------------------ calendar (UTC ISO weeks) ------------------------------

export function weekStart(t = Date.now()) {
  const d = new Date(t);
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - dow * DAY;
}

/** ISO week key, e.g. "2026-W51" (the same on the server). */
export function weekKey(t = Date.now()) {
  const s = weekStart(t);
  const y = new Date(s + 3 * DAY).getUTCFullYear(); // the week's Thursday decides the year
  const w1 = weekStart(Date.UTC(y, 0, 4));
  const n = Math.round((s - w1) / WEEK) + 1;
  return `${y}-W${String(n).padStart(2, '0')}`;
}

export function weekLeft(t = Date.now()) { return weekStart(t) + WEEK - t; }

/** "3d 4h", "5h 12m", "8m". */
export function timeLeftStr(ms) {
  const m = Math.max(0, Math.floor(ms / 60000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${mm}m`;
  return `${Math.max(1, mm)}m`;
}

function localDay(t = Date.now()) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ------------------------------ rival stylists ------------------------------

// League regulars on top of the Glam Squad (all in-game characters).
const REGULARS = [
  ['pixie', 'Pixie', 'Glitter Sprite', 0xff7ad9], ['rosie', 'Rosie', 'Rose Petal', 0xe0507a],
  ['lulu', 'Lulu', 'Bubblegum Belle', 0xff8fc7], ['fifi', 'Fifi', 'Poodle Chic', 0xc77dff],
  ['bonbon', 'Bonbon', 'Candy Couture', 0xff6f91], ['twinkle', 'Twinkle', 'Star Sparkler', 0xffc83a],
  ['cherry', 'Cherry', 'Cherry Bomb', 0xd1274b], ['opal', 'Opal', 'Pearl Princess', 0x8fd3e8],
  ['tiara', 'Tiara', 'Little Royal', 0xf5a91a], ['cleo', 'Cleo', 'Golden Goddess', 0xd99a1a],
  ['honey', 'Honey', 'Honey Bunny', 0xffb347], ['zuzu', 'Zuzu', 'Neon Dreamer', 0x7a5ad0],
  ['pearl', 'Pearl', 'Ocean Muse', 0x5bc8ec], ['lilac', 'Lilac', 'Lavender Haze', 0xb48cff],
  ['skye', 'Skye', 'Cloud Walker', 0x6fb8f5], ['maple', 'Maple', 'Cozy Queen', 0xd2733a],
  ['juju', 'Juju', 'Jelly Bean', 0x46c791], ['sunny', 'Sunny', 'Lemon Drop', 0xf5c518],
  ['bijou', 'Bijou', 'Tiny Jewel', 0xe0409a], ['clover', 'Clover', 'Lucky Charm', 0x3fb37a],
  ['dottie', 'Dottie', 'Polka Pop', 0xff5f6e], ['minnie', 'Minnie', 'Bow Lover', 0xf06292],
];

/** Every rival who can appear in a league group. */
export const RIVALS = [
  ...STYLISTS.map((s) => ({ id: s.id, name: s.name, title: s.title, color: s.color, squad: s })),
  ...REGULARS.map(([id, name, title, color], i) => ({ id, name, title, color, skin: (i * 7 + 3) % 10, dye: (i * 5 + 1) % 13 })),
];
const rivalById = Object.fromEntries(RIVALS.map((r) => [r.id, r]));
export const rivalInfo = (id) => rivalById[id] || null;

// pace archetypes: relative effort per weekday (Mon..Sun)
const PACES = {
  steady: [1, 1, 1, 1, 1, 1, 1],
  early: [1.7, 1.5, 1.2, 0.8, 0.5, 0.3, 0.2],
  weekend: [0.3, 0.3, 0.4, 0.6, 1.1, 1.7, 1.6],
  late: [0.2, 0.25, 0.3, 0.45, 0.7, 1.2, 2.6],
  midweek: [0.4, 1, 1.6, 1.6, 1, 0.4, 0.3],
};
const PACE_KEYS = Object.keys(PACES);

/**
 * A rival's week: play sessions { s, e, pts, k } (ms from week start). Points
 * arrive in k chunks (one per "round") while a session runs.
 */
function rivalPlan(seed, total) {
  const rng = seededRng(seed);
  const pace = total < 30 ? 'casual' : PACE_KEYS[Math.floor(rng() * PACE_KEYS.length)];
  let weights;
  if (pace === 'casual') {
    weights = [0, 0, 0, 0, 0, 0, 0];
    const n = 1 + Math.floor(rng() * 3);
    for (let i = 0; i < n; i++) weights[Math.floor(rng() * 7)] += 1;
  } else {
    weights = PACES[pace].map((w) => (rng() < 0.18 ? 0 : w * (0.6 + rng() * 0.8)));
    if (!weights.some((w) => w > 0)) weights[Math.floor(rng() * 7)] = 1;
  }
  const sessions = [];
  weights.forEach((w, d) => {
    if (w <= 0) return;
    const n = 1 + (rng() < 0.55 ? 1 : 0) + (rng() < 0.2 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const s = d * DAY + (7 + rng() * 15.5) * 3600e3;
      const e = s + (12 + rng() * 48) * 60e3;
      sessions.push({ s, e, w: w * (0.5 + rng()) });
    }
  });
  const sum = sessions.reduce((a, b) => a + b.w, 0) || 1;
  let left = Math.round(total);
  sessions.sort((a, b) => a.s - b.s);
  sessions.forEach((ss, i) => {
    ss.pts = i === sessions.length - 1 ? left : Math.min(left, Math.round((total * ss.w) / sum));
    left -= ss.pts;
    ss.k = Math.max(1, Math.round(ss.pts / 30));
  });
  return { pace, sessions };
}

function planScore(plan, rel) {
  let gp = 0;
  for (const ss of plan.sessions) {
    if (rel >= ss.e) gp += ss.pts;
    else if (rel > ss.s) gp += Math.floor((ss.pts * Math.floor(((rel - ss.s) / (ss.e - ss.s)) * ss.k)) / ss.k);
  }
  return gp;
}

let groupCache = { key: '', rivals: [] };
/** The 19 rivals of the current group, each with a week plan (deterministic). */
function rivalGroup(st) {
  const key = `${st.week}:${st.pid}:${st.tier}:${st.ref}`;
  if (groupCache.key === key) return groupCache.rivals;
  const rng = seededRng('league:' + key);
  const pool = RIVALS.slice();
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const n = GROUP_SIZE - 1;
  // effort spread: a few barely-active stylists, a busy middle, a couple of stars
  const mults = [];
  for (let k = 0; k < n; k++) {
    const u = (k + 0.15 + rng() * 0.7) / n;
    mults.push(0.03 + 1.6 * Math.pow(u, 1.8));
  }
  for (let i = mults.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [mults[i], mults[j]] = [mults[j], mults[i]]; }
  const rivals = pool.slice(0, n).map((r, i) => {
    const total = Math.round(st.ref * mults[i] * (0.94 + rng() * 0.12));
    return { ...r, total, plan: rivalPlan(`${key}:${r.id}`, total) };
  });
  groupCache = { key, rivals };
  return rivals;
}

// ------------------------------ state ------------------------------

const DEF = {
  pid: '',          // random id that seeds this save's rival groups
  tier: 0,
  bestTier: 0,
  week: '',         // the current group's week key
  wstart: 0,        // that week's start (ms, UTC Monday)
  gp: 0,            // Glam Points this week
  joined: false,    // earned points this week (only then the week counts)
  ref: 0,           // rival pace for this group, fixed when it forms
  totalGp: 0,
  weeks: 0,         // weeks finished
  promotions: 0,
  firsts: 0,        // weeks finished #1
  hist: [],         // recent weeks, newest first: { week, tier, gp, rank, result }
  pending: null,    // a finished week waiting for its results popup
  seen: { rank: 0, at: 0 },   // the place she last saw (for "Bella overtook you!")
  nudged: '',       // week key of the last-day nudge
  boostDay: '',
  boostLeft: BOOST_ROUNDS,
  opened: false,    // has opened the league panel at least once
  online: null,     // last real group from the server { week, tier, players: [{ name, gp }], at }
};

function randomId() {
  try {
    const a = new Uint32Array(2);
    crypto.getRandomValues(a);
    return a[0].toString(36) + a[1].toString(36);
  } catch (e) { return Math.random().toString(36).slice(2) + Date.now().toString(36); }
}

function refFor(st) {
  const B = tierInfo(st.tier).base;
  const played = (st.hist || []).filter((h) => h.gp > 0).slice(0, 3);
  if (!played.length) return B;
  const avg = played.reduce((a, h) => a + h.gp, 0) / played.length;
  return Math.round(Math.max(0.7 * B, Math.min(1.8 * B, 0.5 * B + 0.5 * avg)));
}

/** The league save, rolled over to the current week (finishing the last one). */
export function leagueState(t = Date.now()) {
  const st = ext('league', DEF);
  let dirty = false;
  if (!st.pid) { st.pid = randomId(); dirty = true; }
  st.tier = Math.max(0, Math.min(TOP, st.tier | 0));
  if (!st.ref) { st.ref = refFor(st); dirty = true; }
  const ws = weekStart(t);
  if (st.week !== weekKey(t) && !(st.wstart && ws < st.wstart)) {
    if (st.week && st.joined) finishWeek(st);
    st.week = weekKey(t);
    st.wstart = ws;
    st.gp = 0;
    st.joined = false;
    st.ref = refFor(st);
    st.seen = { rank: 0, at: 0 };
    if (st.online && st.online.week !== st.week) st.online = null;
    dirty = true;
  }
  if (!st.ref) { st.ref = refFor(st); dirty = true; }
  if (dirty) persist();
  regButton(st.tier);
  return st;
}

/** All 20 rows at time t: [{ id, name, title, color, gp, kind: 'you'|'rival'|'real', rank }]. */
export function standings(t = Date.now(), st = leagueState(t)) {
  const rel = Math.max(0, Math.min(WEEK, t - st.wstart));
  const rivals = rivalGroup(st);
  let real = [];
  const on = st.online;
  if (on && on.week === st.week && on.tier === st.tier && Array.isArray(on.players)) {
    real = on.players.slice(0, GROUP_SIZE - 1).map((p) => ({ id: 'real:' + p.name, name: p.name, title: 'Real player', color: 0x1f9e8a, gp: Math.max(0, p.gp | 0), kind: 'real' }));
  }
  // real players take the seats of the quietest rivals
  const keep = rivals.slice().sort((a, b) => b.total - a.total).slice(0, GROUP_SIZE - 1 - real.length);
  const rows = [
    ...real,
    ...keep.map((r) => ({ id: r.id, name: r.name, title: r.title, color: r.color, gp: planScore(r.plan, rel), kind: 'rival', pace: r.plan.pace, live: rel < WEEK && r.plan.sessions.some((ss) => rel > ss.s && rel < ss.e) })),
    { id: 'me', name: 'You', title: account() ? account().name : 'That\'s you!', color: 0xff5f9e, gp: st.gp, kind: 'you' },
  ];
  // ties: the player goes first (she got there in real time, they are simulated)
  rows.sort((a, b) => b.gp - a.gp || (a.kind === 'you' ? -1 : b.kind === 'you' ? 1 : 0) || a.name.localeCompare(b.name));
  rows.forEach((r, i) => { r.rank = i + 1; });
  return rows;
}

/** 'up' | 'down' | 'stay' zone for a rank in a tier. */
export function zoneFor(rank, tier) {
  if (rank <= ZONE && tier < TOP) return 'up';
  if (rank > GROUP_SIZE - ZONE && tier > 0) return 'down';
  return 'stay';
}

/** The player's place now: { rank, gp, row, rows, ahead, toNext, toZone, zone }. */
export function myStanding(t = Date.now()) {
  const st = leagueState(t);
  const rows = standings(t, st);
  const i = rows.findIndex((r) => r.kind === 'you');
  const me = rows[i];
  const ahead = i > 0 ? rows[i - 1] : null;
  const zoneRow = rows[ZONE - 1];
  return {
    rank: me.rank, gp: me.gp, row: me, rows, ahead,
    toNext: ahead ? ahead.gp - me.gp + 1 : 0,
    toZone: me.rank > ZONE && zoneRow ? zoneRow.gp - me.gp + 1 : 0,
    zone: zoneFor(me.rank, st.tier),
    tier: st.tier, joined: st.joined, left: weekLeft(t),
  };
}

/** Week-end reward for a final place in a tier. */
export function rewardFor(tier, rank) {
  const T = tierInfo(tier);
  let mult = 0.25, dust = 0, capsule = false;
  if (rank === 1) { mult = 2; capsule = true; dust = 50 + tier * 25; }
  else if (rank === 2) { mult = 1.6; dust = 60 + tier * 20; }
  else if (rank === 3) { mult = 1.3; dust = 40 + tier * 15; }
  else if (rank <= ZONE) mult = 1;
  else if (rank <= GROUP_SIZE - ZONE) mult = 0.5;
  if (tier === TOP && rank <= ZONE) mult *= 1.5; // Mythic Glam champions
  return { coins: Math.round((T.coins * mult) / 5) * 5, dust, capsule };
}

function finishWeek(st) {
  const end = st.wstart + WEEK;
  const rows = standings(end - 1, st);
  const me = rows.find((r) => r.kind === 'you');
  const rank = me.rank;
  const zone = zoneFor(rank, st.tier);
  const from = st.tier;
  const to = zone === 'up' ? from + 1 : zone === 'down' ? from - 1 : from;
  const reward = rewardFor(from, rank);
  // an older result that was never collected is paid now (nothing is lost)
  if (st.pending && !st.pending.paid) payReward(st.pending, true);
  st.pending = {
    week: st.week, from, to, rank, gp: st.gp, result: zone, reward, paid: false,
    top: rows.slice(0, 3).map((r) => ({ id: r.id, name: r.name, gp: r.gp, kind: r.kind, color: r.color })),
  };
  st.hist = [{ week: st.week, tier: from, gp: st.gp, rank, result: zone }, ...(st.hist || [])].slice(0, 8);
  st.tier = to;
  st.bestTier = Math.max(st.bestTier || 0, to);
  st.weeks = (st.weeks || 0) + 1;
  if (zone === 'up') st.promotions = (st.promotions || 0) + 1;
  if (rank === 1) st.firsts = (st.firsts || 0) + 1;
  emit('league:end', { week: st.week, tier: from, newTier: to, rank, result: zone, reward });
}

/** Pay a finished week's reward once. Returns { coins, dust, capsule } (capsule = { item, rarity, ... }). */
function payReward(p, quiet = false) {
  if (!p || p.paid) return null;
  p.paid = true;
  persist();
  const out = { coins: p.reward.coins, dust: 0, capsule: null };
  if (p.reward.coins > 0) earnCoins(p.reward.coins, { countToday: false, source: 'league' });
  if (p.reward.dust > 0) {
    try {
      const cs = capsuleState();
      cs.dust += p.reward.dust;
      cs.dustEarned = (cs.dustEarned || 0) + p.reward.dust;
      out.dust = p.reward.dust;
    } catch (e) { /* no capsule machine */ }
  }
  if (p.reward.capsule) {
    let res = null;
    try { res = openCapsule('gift'); } catch (e) { res = null; }
    if (res && !res.error && res.item) {
      const R = RARITY[res.rarity] || {};
      out.capsule = { item: res.item, rarity: res.rarity, rarityName: R.name || res.rarity, color: R.color || 0xff5f9e, dup: res.dup, dust: res.dust };
    } else {
      earnCoins(250, { countToday: false, source: 'league' });
      out.coins += 250;
    }
  }
  persist();
  emit('league:claim', { week: p.week, coins: out.coins, dust: out.dust, capsule: out.capsule ? out.capsule.item.id : null, quiet });
  return out;
}

/** Collect the pending week-end reward (called by the results popup). */
export function claimPending() {
  const st = leagueState();
  return payReward(st.pending);
}

/** Close the results popup for good. */
export function dismissPending() {
  const st = leagueState();
  if (st.pending && !st.pending.paid) payReward(st.pending, true);
  st.pending = null;
  st.seen = { rank: myStanding().rank, at: Date.now() };
  persist();
}

// ------------------------------ earning points ------------------------------

function onboardingScene() {
  return !!(G.scene && G.scene.constructor && G.scene.constructor.name === 'OnboardingScene');
}

/** Today's double-points rounds left. */
export function boostLeft() {
  const st = ext('league', DEF);
  return st.boostDay === localDay() ? Math.max(0, st.boostLeft) : BOOST_ROUNDS;
}

let pending = null, toastTimer = null;

/** Add Glam Points. boost: a play round that can use today's x2 boost. */
export function addPoints(n, reason = '', { boost = false, delayMs = 1200 } = {}) {
  if (!(n > 0)) return { gain: 0 };
  const now = Date.now();
  const st = leagueState(now);
  const before = myStanding(now);
  let mult = 1;
  if (boost) {
    const d = localDay(now);
    if (st.boostDay !== d) { st.boostDay = d; st.boostLeft = BOOST_ROUNDS; }
    if (st.boostLeft > 0) { st.boostLeft--; mult = 2; }
  }
  const gain = Math.round(n * mult);
  const first = !st.joined;
  st.gp += gain;
  st.totalGp = (st.totalGp || 0) + gain;
  st.joined = true;
  const after = myStanding(now);
  st.seen = { rank: after.rank, at: now };
  persist();
  emit('league:points', { n: gain, reason, gp: st.gp, rank: after.rank, tier: st.tier });
  let passed = [];
  if (after.rank !== before.rank) {
    const beforeIds = new Set(before.rows.slice(0, before.rank - 1).map((r) => r.id));
    passed = after.rows.slice(after.rank).filter((r) => beforeIds.has(r.id)).map((r) => r.name);
    emit('league:rank', { rank: after.rank, prev: before.rank, tier: st.tier, passed });
  }
  queueSync();
  if (!onboardingScene()) {
    if (pending) {
      pending.gain += gain;
      pending.boost = pending.boost || mult > 1;
      pending.passed.push(...passed);
      pending.first = pending.first || first;
    } else {
      pending = { gain, reason, boost: mult > 1, passed, first, fromRank: before.rank };
    }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(flushToast, Math.max(150, delayMs));
  }
  return { gain, rank: after.rank };
}

function flushToast() {
  const p = pending;
  pending = null;
  if (!p) return;
  const s = myStanding();
  const T = tierInfo(s.tier);
  const where = `#${s.rank} in ${T.name} League`;
  let title = `+${fmt(p.gain)} Glam Points`;
  let sub = where;
  let sfx = null;
  const names = [...new Set(p.passed)];
  if (p.first) {
    title = `You joined the ${T.name} League!`;
    sub = `+${fmt(p.gain)} GP · ${where} · top ${ZONE} move up`;
    sfx = 'sparkle';
  } else if (s.rank < p.fromRank && s.rank <= ZONE && p.fromRank > ZONE && s.tier < TOP) {
    title = `Promotion zone! ${where}`;
    sub = `+${fmt(p.gain)} GP · stay top ${ZONE} until Monday`;
    sfx = 'perfect';
  } else if (names.length) {
    title = names.length === 1 ? `You passed ${names[0]}!` : `You passed ${names[0]} +${names.length - 1}!`;
    sub = `+${fmt(p.gain)} GP · now ${where}`;
    sfx = 'good';
  } else if (s.ahead) {
    sub = `${where} · ${fmt(s.toNext)} to pass ${s.ahead.name}`;
  }
  if (p.boost) sub = `×2 boost · ${sub}`;
  toast(title, { icon: 'league', color: T.color === 0x98a6bb ? 0x7a879c : darkTier(T), sub, sfx, dur: 2800, onTap: openFromToast });
}

function darkTier(T) {
  // a toast colour with enough contrast for white text
  const c = T.color;
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  const k = 0.82;
  return (Math.round(r * k) << 16) | (Math.round(g * k) << 8) | Math.round(b * k);
}

async function openFromToast() {
  if (!G.scene || !G.scene.root || onboardingScene()) return;
  const { openLeaguePanel } = await import('./leagueui.js');
  openLeaguePanel(G.scene, {});
}

/** Rivals who passed the player since she last looked. */
export function overtakers(t = Date.now()) {
  const st = leagueState(t);
  if (!st.joined || !st.seen || !st.seen.at || st.seen.at >= t) return [];
  const thenRows = standings(Math.max(st.wstart, st.seen.at), st);
  const nowRows = standings(t, st);
  const meThen = thenRows.findIndex((r) => r.kind === 'you');
  const meNow = nowRows.findIndex((r) => r.kind === 'you');
  if (meNow <= meThen) return [];
  const belowThen = new Set(thenRows.slice(meThen + 1).map((r) => r.id));
  return nowRows.slice(0, meNow).filter((r) => belowThen.has(r.id));
}

export function markSeen() {
  const st = leagueState();
  st.seen = { rank: myStanding().rank, at: Date.now() };
  persist();
}

// ------------------------------ online groups ------------------------------

let syncTimer = null, syncing = false;
function queueSync() {
  if (!onlineEnabled() || !account()) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => { syncOnline(true); }, 2000);
}

/**
 * Fetch (and with post = true, report) this week's real league group. Resolves
 * to true when the group changed. Never throws; offline it does nothing.
 */
export async function syncOnline(post = false) {
  if (!onlineEnabled() || !account() || syncing) return false;
  const st = leagueState();
  if (!st.joined && post) post = false;
  syncing = true;
  try {
    const api = apiBase();
    const res = post
      ? await fetch(api + '/api/league', { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() }, body: JSON.stringify({ week: st.week, tier: st.tier, gp: st.gp }) })
      : await fetch(api + '/api/league?week=' + encodeURIComponent(st.week), { headers: { ...authHeaders() } });
    if (!res.ok) return false;
    const data = await res.json();
    if (!data || data.week !== st.week || !Array.isArray(data.players)) return false;
    const me = account();
    const players = data.players
      .filter((p) => p && typeof p.name === 'string' && !p.you && (!me || p.name !== me.name))
      .map((p) => ({ name: p.name.slice(0, 16), gp: Math.max(0, Math.round(Number(p.gp) || 0)) }));
    const before = JSON.stringify(st.online && st.online.players);
    st.online = { week: data.week, tier: data.tier == null ? st.tier : data.tier, players, at: Date.now() };
    persist();
    return before !== JSON.stringify(players);
  } catch (e) {
    return false;
  } finally {
    syncing = false;
  }
}

/** How many real people are in the player's group right now (0 offline). */
export function realCount() {
  const st = leagueState();
  const on = st.online;
  return on && on.week === st.week && on.tier === st.tier ? Math.min(GROUP_SIZE - 1, on.players.length) : 0;
}

// ------------------------------ wiring ------------------------------

const GP_BATTLE = [60, 45, 38, 32, 28, 25, 22, 20];
const GP_SHOW = [40, 30, 24, 18];

registerFeatureInit(() => {
  leagueState();

  on('game:end', ({ gameId, coins = 0, isRecord }) => {
    const n = 10 + Math.max(0, Math.min(30, Math.round(coins / 5))) + (isRecord ? 10 : 0);
    addPoints(n, GAME_NAMES[gameId] || 'Minigame', { boost: true, delayMs: 1500 });
  });

  on('show:end', ({ place = 4, mode }) => {
    const table = mode === 'battle' ? GP_BATTLE : GP_SHOW;
    const n = table[Math.max(0, Math.min(table.length - 1, place - 1))];
    addPoints(n, mode === 'battle' ? 'Style Battle' : 'Fashion Show', { boost: true, delayMs: 2600 });
  });

  on('pass:quest', ({ scope }) => {
    addPoints(scope === 'week' ? 40 : 20, 'Quest', { delayMs: 2200 });
  });

  on('menu:built', ({ scene }) => {
    if (onlineEnabled() && account()) syncOnline(false);
    import('./leagueui.js').then((m) => m.addHudBadge(scene)).catch((e) => console.warn('[league]', e));
  });

  on('scene:mounted', ({ scene }) => {
    if (scene && scene.constructor && scene.constructor.name === 'GameHubScene') {
      import('./leagueui.js').then((m) => m.addHudBadge(scene)).catch((e) => console.warn('[league]', e));
    }
  });
});

// (re-registered when the tier changes so the button wears the tier colour)
let buttonTier = -1;
function regButton(tier) {
  if (tier === buttonTier) return;
  buttonTier = tier;
  registerSideButton({
    id: 'league',
    icon: 'league',
    color: tier === 1 ? 0x7a879c : tierInfo(tier).color,
    order: 12,
    label: () => {
      const st = leagueState();
      const T = tierInfo(st.tier);
      if (!st.joined) return T.short;
      return `#${myStanding().rank} ${T.short}`;
    },
    badge: () => {
      const st = leagueState();
      return st.pending || !st.opened ? 1 : 0;
    },
    onTap: async (scene) => {
      const { openLeaguePanel } = await import('./leagueui.js');
      openLeaguePanel(scene, { onClose: () => scene.buildSideButtons && scene.buildSideButtons() });
    },
  });
}
regButton(0);

// Week results: promotion / demotion animation and the tier reward.
registerMenuPopup({
  id: 'league-result',
  priority: 80,
  ready: () => !!leagueState().pending,
  open: async (scene, done) => {
    try {
      const { openResultPopup } = await import('./leagueui.js');
      openResultPopup(scene, () => { if (scene.buildSideButtons) scene.buildSideButtons(); done(); });
    } catch (e) { console.warn('[league] result', e); dismissPending(); done(); }
  },
});

// "Bella overtook you!" on return, or a last-day push near a zone line.
export function nudgeInfo(t = Date.now()) {
  const st = leagueState(t);
  if (!st.joined || st.pending || popupsHeld()) return null;
  const left = weekLeft(t);
  const passed = st.seen && st.seen.at && t - st.seen.at > 20 * 60e3 ? overtakers(t) : [];
  if (passed.length) return { kind: 'passed', passed, left };
  if (left < DAY && st.nudged !== st.week) {
    const s = myStanding(t);
    const near = (st.tier < TOP && s.rank > ZONE && s.rank <= ZONE + 4) || s.zone === 'down';
    if (near) return { kind: 'lastday', passed: [], left };
  }
  return null;
}

registerMenuPopup({
  id: 'league-nudge',
  priority: 56,
  ready: () => !!nudgeInfo(),
  open: async (scene, done) => {
    const info = nudgeInfo();
    const st = leagueState();
    if (info && info.kind === 'lastday') st.nudged = st.week;
    markSeen();
    if (!info) { done(); return; }
    try {
      const { openNudgePopup } = await import('./leagueui.js');
      openNudgePopup(scene, info, () => { if (scene.buildSideButtons) scene.buildSideButtons(); done(); });
    } catch (e) { console.warn('[league] nudge', e); done(); }
  },
});
