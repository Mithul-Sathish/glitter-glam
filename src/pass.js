// Glam Pass: a FREE season track with Glam XP, 30 tiers, weekly + daily quests,
// a Golden Row unlocked by finishing weekly quests (never by paying), pass-only
// outfit pieces and stylist titles. The panel/popups live in src/passui.js.
//
// Seasons last 14 days and are computed from a fixed UTC epoch, so every
// player shares the same season, the same weekly quests and the same countdown.
// Four season themes rotate (Starlight Gala, Pop Star Tour, Enchanted
// Masquerade, Tropical Getaway); each has 8 pass-only items (src/passitems.js)
// and 4 titles. When a theme comes back, items you already own pay coins.
//
// XP sources (all through src/events.js): minigame rounds (score-scaled via the
// coins they paid), Style Battles / Fashion Shows (place-scaled), the first
// home-screen visit of the day, capsule opens, shop purchases, level-ups, and
// quests. Players far behind the season pace get a x1.5 catch-up boost.
//
// Season end: rewards reached but not claimed stay claimable for GRACE_DAYS
// (a home-screen popup offers "Claim all"); then a new-season popup shows.
//
// Save: ext('pass') (see DEF). Events emitted:
//   'pass:xp'    { n, reason, xp, tier }   Glam XP was added (n after boosts)
//   'pass:tier'  { tier, season }          a new tier was reached
//   'pass:claim' { tier, row, reward }     a reward was claimed (row 'free'|'gold'|'encore')
//   'pass:quest' { id, kind, scope }       a quest was finished (scope 'week'|'day')
//   'pass:gold'  { season }                the Golden Row was unlocked
// API for other features: addXp(n, reason), passSummary(), equippedTitle(),
// passItemInfo(id), seasonInfo().

import { G } from './game.js';
import { save, persist, ext, earnCoins, ownItem, isOwned } from './save.js';
import { byId, DYES } from './items.js';
import { PASS_ITEMS } from './passitems.js';
import { on, emit } from './events.js';
import { registerSideButton, registerMenuPopup, registerFeatureInit, popupsHeld } from './features.js';
import { GAME_NAMES } from './mythic.js';
import { capsuleState, openCapsule, RARITY } from './capsule.js';
import { colorFamily, fmt } from './util.js';
import { toast } from './toast.js';

// ------------------------------ calendar ------------------------------

export const DAY = 86400000;
export const SEASON_DAYS = 14;
const SEASON_MS = SEASON_DAYS * DAY;
const WEEK_MS = 7 * DAY;
export const GRACE_DAYS = 3;
/** Season 1 starts Monday 14 Dec 2026, 00:00 UTC. Everything else is derived. */
export const EPOCH = Date.UTC(2026, 11, 14);

export const THEMES = [
  {
    key: 'gala', name: 'Starlight Gala', color: 0x4b3fb0, accent: 0xffd35c, light: 0xe9e5ff, deep: 0x231a5e,
    icon: 'star', blurb: 'Gowns, gold and a sky full of stars',
    titles: ['Starlet', 'Gala Darling', 'Constellation Queen', 'Starlight Legend'],
  },
  {
    key: 'pop', name: 'Pop Star Tour', color: 0xe0307f, accent: 0xb48cff, light: 0xffe3f1, deep: 0x5e1040,
    icon: 'note', blurb: 'Sequins, spotlights and screaming fans',
    titles: ['Rising Idol', 'Encore Queen', 'Chart Topper', 'Pop Icon'],
  },
  {
    key: 'masque', name: 'Enchanted Masquerade', color: 0x7a2a6e, accent: 0xffd35c, light: 0xf5e0f1, deep: 0x3a0f36,
    icon: 'crown', blurb: 'Velvet, lace and a little mystery',
    titles: ['Mystery Muse', 'Velvet Royalty', 'Masked Marvel', 'Masquerade Legend'],
  },
  {
    key: 'tropic', name: 'Tropical Getaway', color: 0x14a89c, accent: 0xff8a6a, light: 0xd9f7f2, deep: 0x0b4a46,
    icon: 'flower', blurb: 'Sunsets, surf and hibiscus everything',
    titles: ['Island Sweetie', 'Sunset Stylist', 'Wave Rider', 'Paradise Legend'],
  },
];

const now = () => Date.now();

/** Season by number (1-based). */
export function seasonByNum(num, t = now()) {
  const idx = Math.max(0, num - 1);
  const start = EPOCH + idx * SEASON_MS;
  const end = start + SEASON_MS;
  const k = idx % THEMES.length;
  return {
    num: idx + 1, idx, k, theme: THEMES[k], start, end,
    day: Math.max(0, Math.floor((t - start) / DAY)),
    left: Math.max(0, end - t),
    rerun: idx >= THEMES.length,
    title: `Season ${idx + 1}: ${THEMES[k].name}`,
  };
}

/** The season running right now (same for every player). */
export function seasonInfo(t = now()) {
  const st = save.pass;
  let num = Math.max(1, Math.floor((t - EPOCH) / SEASON_MS) + 1);
  // a clock turned backwards never rewinds a season the save already reached
  if (st && st.season > num) num = st.season;
  return seasonByNum(num, t);
}

function weekIdx(t = now()) { return Math.floor((t - EPOCH) / WEEK_MS); }
export function weekLeft(t = now()) { return EPOCH + (weekIdx(t) + 1) * WEEK_MS - t; }
function localDay(t = now()) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function dayLeft(t = now()) {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1) - d;
}

/** "12d 4h", "5h 12m", "8m". */
export function timeLeftStr(ms) {
  const m = Math.max(0, Math.floor(ms / 60000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${mm}m`;
  return `${Math.max(1, mm)}m`;
}

// ------------------------------ tiers & rewards ------------------------------

export const TIERS = 30;
export const GOLD_NEED = 6;            // weekly quests per season that unlock the Golden Row
export const ENCORE_XP = 600;          // after tier 30: one Encore Gift per this much XP
export const ENCORE_COINS = 150;
const ENCORE_MAX = 30;
const DUP_COINS = 300;                 // a returning pass item you already own

export function tierCost(t) {
  if (t <= 1) return 100;
  if (t === 2) return 150;
  if (t === 3) return 200;
  if (t <= 10) return 250;
  if (t <= 20) return 350;
  return 450;
}
const CUM = [0];
for (let t = 1; t <= TIERS; t++) CUM[t] = CUM[t - 1] + tierCost(t);
export const TOTAL_XP = CUM[TIERS];
export const xpForTier = (t) => CUM[Math.max(0, Math.min(TIERS, t))];

export function tierFor(xp) {
  let t = 0;
  while (t < TIERS && xp >= CUM[t + 1]) t++;
  return t;
}

/** Progress inside the current tier: { tier, into, need, frac } (need 0 at max). */
export function tierProgress(xp) {
  const tier = tierFor(xp);
  if (tier >= TIERS) {
    const over = xp - TOTAL_XP;
    return { tier, into: over % ENCORE_XP, need: ENCORE_XP, frac: (over % ENCORE_XP) / ENCORE_XP, max: true };
  }
  const into = xp - CUM[tier];
  const need = tierCost(tier + 1);
  return { tier, into, need, frac: into / need, max: false };
}

// Season items in passitems.js order: [hero dress, dress 2, hair, hat, neck, shoes, bag, magic]
const FREE_ITEMS = { 5: 6, 12: 5, 20: 3, 30: 1 };
const GOLD_ITEMS = { 3: 4, 10: 2, 18: 7, 30: 0 };
const FREE_TITLES = { 2: 0, 25: 2 };
const GOLD_TITLES = { 8: 1, 26: 3 };
const FREE_CAPSULE = { 9: 1, 17: 1 };
const GOLD_CAPSULE = { 14: 1, 22: 1 };
const FREE_DUST = { 27: 60 };
const GOLD_DUST = { 6: 40, 28: 120 };

const round5 = (v) => Math.round(v / 5) * 5;
export const seasonItems = (k) => PASS_ITEMS.filter((it) => it.season === k);

export function titleId(k, i) { return `${THEMES[k].key}_${i}`; }
export function titleInfo(id) {
  if (!id) return null;
  const [key, i] = String(id).split('_');
  const k = THEMES.findIndex((th) => th.key === key);
  if (k < 0 || !THEMES[k].titles[+i]) return null;
  return { id, name: THEMES[k].titles[+i], k, theme: THEMES[k], legend: +i === 3 };
}

/** The 30-tier track of a season theme: [{ t, free, gold }] with reward descriptors. */
const trackCache = {};
export function trackFor(k) {
  if (trackCache[k]) return trackCache[k];
  const items = seasonItems(k);
  const out = [];
  for (let t = 1; t <= TIERS; t++) {
    let free, gold;
    if (FREE_ITEMS[t] != null) free = { kind: 'item', id: items[FREE_ITEMS[t]].id };
    else if (FREE_TITLES[t] != null) free = { kind: 'title', id: titleId(k, FREE_TITLES[t]) };
    else if (FREE_CAPSULE[t]) free = { kind: 'capsule', n: 1 };
    else if (FREE_DUST[t]) free = { kind: 'dust', n: FREE_DUST[t] };
    else free = { kind: 'coins', n: t === 1 ? 100 : round5((40 + t * 6) * (t % 5 === 0 ? 2 : 1)) };
    if (GOLD_ITEMS[t] != null) gold = { kind: 'item', id: items[GOLD_ITEMS[t]].id };
    else if (GOLD_TITLES[t] != null) gold = { kind: 'title', id: titleId(k, GOLD_TITLES[t]) };
    else if (GOLD_CAPSULE[t]) gold = { kind: 'capsule', n: 1 };
    else if (GOLD_DUST[t]) gold = { kind: 'dust', n: GOLD_DUST[t] };
    else gold = { kind: 'coins', n: round5((80 + t * 10) * (t % 5 === 0 ? 1.5 : 1)) };
    out.push({ t, free, gold });
  }
  trackCache[k] = out;
  return out;
}

/** Where a pass item sits in the CURRENT season, or null if it isn't in it. */
export function passItemInfo(id) {
  const it = byId[id];
  if (!it || it.src !== 'pass') return null;
  const se = seasonInfo();
  if (it.season !== se.k) return { current: false, season: se, theme: THEMES[it.season] };
  for (const row of trackFor(se.k)) {
    if (row.free.kind === 'item' && row.free.id === id) return { current: true, tier: row.t, row: 'free', season: se, theme: se.theme };
    if (row.gold.kind === 'item' && row.gold.id === id) return { current: true, tier: row.t, row: 'gold', season: se, theme: se.theme };
  }
  return null;
}

/** Human label for a reward descriptor. */
export function rewardLabel(r) {
  switch (r.kind) {
    case 'coins': return `${fmt(r.n)} coins`;
    case 'item': return byId[r.id] ? byId[r.id].name : 'Outfit piece';
    case 'title': return `Title: ${titleInfo(r.id) ? titleInfo(r.id).name : ''}`;
    case 'capsule': return 'Sparkle Capsule';
    case 'dust': return `${fmt(r.n)} Glitter Dust`;
    case 'encore': return `Encore Gift: ${fmt(r.n)} coins`;
    default: return '';
  }
}

// ------------------------------ quests ------------------------------

function hash(str) {
  let h = 2166136261;
  for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}
const GAMES = Object.keys(GAME_NAMES);
const DAILY_SCORE = { starcatch: 250, memory: 180, bubble: 300, rhythm: 350, stylematch: 220, simon: 140 };
const WEEKLY_SCORE = { starcatch: 500, memory: 400, bubble: 600, rhythm: 750, stylematch: 450, simon: 300 };
const FAM_WORDS = { pink: 'pink', blue: 'blue', purple: 'purple' };

// k: what the quest counts. need: target. xp: reward.
const DAILY_POOLS = [
  [
    { k: 'play', need: 2, xp: 60, text: 'Play 2 minigames' },
    { k: 'play', need: 3, xp: 80, text: 'Play 3 minigames' },
    { k: 'earn', need: 250, xp: 70, text: 'Earn 250 coins' },
  ],
  [
    ...GAMES.map((g) => ({ k: 'score', game: g, need: DAILY_SCORE[g], xp: 80, text: `Score ${DAILY_SCORE[g]}+ in ${GAME_NAMES[g]}` })),
    ...GAMES.map((g) => ({ k: 'playGame', game: g, need: 1, xp: 50, text: `Play a round of ${GAME_NAMES[g]}` })),
  ],
  [
    { k: 'show', need: 1, xp: 70, text: 'Walk the runway once' },
    { k: 'top3', need: 1, xp: 90, text: 'Finish top 3 in a Style Battle' },
    { k: 'buy', need: 1, xp: 60, text: 'Buy a new style' },
    { k: 'capsule', need: 1, xp: 70, text: 'Open a Glam Capsule' },
  ],
];
const WEEKLY_POOLS = [
  [
    { k: 'battleWin', need: 3, xp: 450, text: 'Win 3 Style Battles' },
    { k: 'top3', need: 5, xp: 400, text: 'Finish top 3 in 5 Style Battles' },
    { k: 'battle', need: 6, xp: 400, text: 'Play 6 Style Battles' },
  ],
  GAMES.map((g) => ({ k: 'score', game: g, need: WEEKLY_SCORE[g], xp: 400, text: `Score ${WEEKLY_SCORE[g]} in ${GAME_NAMES[g]}` })),
  [
    { k: 'play', need: 15, xp: 400, text: 'Play 15 minigames' },
    { k: 'earn', need: 2500, xp: 400, text: 'Earn 2,500 coins' },
    { k: 'show', need: 8, xp: 400, text: 'Walk the runway 8 times' },
  ],
  [
    ...Object.keys(FAM_WORDS).map((f) => ({ k: 'wear', fam: f, need: 1, xp: 300, text: `Wear a full ${FAM_WORDS[f]} outfit`, hint: `a ${f} dress + 3 more ${f} pieces` })),
    { k: 'wearAll', need: 1, xp: 300, text: 'Wear something in every slot', hint: 'all 7: hair to magic' },
    { k: 'buy', need: 3, xp: 350, text: 'Buy 3 new styles' },
    { k: 'capsule', need: 2, xp: 350, text: 'Open 2 Glam Capsules' },
  ],
  [
    { k: 'days', need: 4, xp: 450, text: 'Visit on 4 different days' },
    { k: 'dq', need: 8, xp: 450, text: 'Finish 8 daily quests' },
    { k: 'fsWin', need: 2, xp: 400, text: 'Win 2 Fashion Shows' },
  ],
];

function pickQuests(pools, key, prefix) {
  const h = hash(key);
  return pools.map((pool, i) => {
    const q = pool[(h >>> (i * 5)) % pool.length];
    return { ...q, id: `${prefix}${i}_${q.k}${q.game ? '_' + q.game : ''}${q.fam ? '_' + q.fam : ''}` };
  });
}
const weeklyFor = (key) => pickQuests(WEEKLY_POOLS, 'glampass-week-' + key, 'w');
const dailyFor = (key) => pickQuests(DAILY_POOLS, 'glampass-day-' + key, 'd');

/** Quests with live { have, done, claimed } for a scope ('week' | 'day'). */
export function quests(scope) {
  const st = passState();
  const bucket = scope === 'week' ? st.week : st.day;
  const list = scope === 'week' ? weeklyFor(bucket.key) : dailyFor(bucket.key);
  return list.map((q) => {
    const have = Math.min(q.need, bucket.prog[q.id] || 0);
    return { ...q, scope, have, done: have >= q.need, claimed: bucket.claimed.includes(q.id) };
  });
}

// ------------------------------ state ------------------------------

const DEF = {
  season: 0,          // season number this track state belongs to
  xp: 0,
  claimed: [],        // free-row tiers claimed
  gclaimed: [],       // golden-row tiers claimed
  gold: false,        // Golden Row unlocked this season
  wq: 0,              // weekly quests finished (claimed) this season
  bonus: 0,           // Encore Gifts claimed this season
  seen: 0,            // season whose intro popup was shown
  prev: null,         // last season's leftovers during the grace period
  prevNag: '',        // local day the leftovers popup was last shown
  titles: [],         // owned title ids
  title: null,        // equipped title id
  week: { key: '', prog: {}, claimed: [] },
  day: { key: '', prog: {}, claimed: [] },
  login: '',          // local day the daily-visit XP was paid
  lifetimeXp: 0,
  seasons: 0,         // seasons played (got any XP)
  bestTier: 0,
};

let rolling = false;
/** The pass save, rolled over to the current season / week / day. */
export function passState() {
  const st = ext('pass', DEF);
  if (!Array.isArray(st.claimed)) st.claimed = [];
  if (!Array.isArray(st.gclaimed)) st.gclaimed = [];
  if (!Array.isArray(st.titles)) st.titles = [];
  if (!rolling) {
    rolling = true;
    try { rollover(st); } finally { rolling = false; }
  }
  return st;
}

function autoCollect(st, bucket, list, scope) {
  // quests finished but never claimed are paid when their week/day ends
  let xp = 0;
  for (const q of list) {
    if ((bucket.prog[q.id] || 0) >= q.need && !bucket.claimed.includes(q.id)) {
      bucket.claimed.push(q.id);
      xp += q.xp;
      if (scope === 'week') st.wq++;
    }
  }
  return xp;
}

function rollover(st) {
  const t = now();
  let late = 0;
  const dk = localDay(t);
  if (st.day.key !== dk) {
    if (st.day.key) late += autoCollect(st, st.day, dailyFor(st.day.key), 'day');
    st.day = { key: dk, prog: {}, claimed: [] };
  }
  const wk = String(weekIdx(t));
  if (st.week.key !== wk) {
    if (st.week.key) late += autoCollect(st, st.week, weeklyFor(st.week.key), 'week');
    st.week = { key: wk, prog: {}, claimed: [] };
  }
  if (late > 0) {
    st.xp += late;
    st.lifetimeXp += late;
    if (st.wq >= GOLD_NEED) st.gold = true;
  }
  const cur = Math.max(1, Math.floor((t - EPOCH) / SEASON_MS) + 1);
  if (st.season === 0) {
    st.season = cur;
  } else if (cur > st.season) {
    const oldEnd = seasonByNum(st.season).end;
    const snap = { season: st.season, xp: st.xp, claimed: st.claimed, gclaimed: st.gclaimed, gold: st.gold, bonus: st.bonus, end: oldEnd };
    st.prev = unclaimedOf(snap).length && t < oldEnd + GRACE_DAYS * DAY ? snap : null;
    st.season = cur;
    st.xp = 0;
    st.claimed = [];
    st.gclaimed = [];
    st.gold = false;
    st.wq = 0;
    st.bonus = 0;
  }
  if (st.prev && t >= st.prev.end + GRACE_DAYS * DAY) st.prev = null;
  if (late > 0) persist();
}

/** Every reward reached but not claimed in a track state: [{ t, row, reward }]. */
export function unclaimedOf(s) {
  const k = seasonByNum(s.season).k;
  const tier = tierFor(s.xp);
  const out = [];
  for (const row of trackFor(k)) {
    if (row.t > tier) break;
    if (!s.claimed.includes(row.t)) out.push({ t: row.t, row: 'free', reward: row.free });
    if (s.gold && !s.gclaimed.includes(row.t)) out.push({ t: row.t, row: 'gold', reward: row.gold });
  }
  const enc = encoreReady(s);
  for (let i = 0; i < enc; i++) out.push({ t: TIERS + 1 + s.bonus + i, row: 'encore', reward: { kind: 'encore', n: ENCORE_COINS } });
  return out;
}

export function encoreEarned(s) {
  return s.xp <= TOTAL_XP ? 0 : Math.min(ENCORE_MAX, Math.floor((s.xp - TOTAL_XP) / ENCORE_XP));
}
export function encoreReady(s) { return Math.max(0, encoreEarned(s) - (s.bonus || 0)); }

/** Claimable quests (finished, not yet claimed) in both scopes. */
export function questsReady() {
  return quests('week').filter((q) => q.done && !q.claimed).length + quests('day').filter((q) => q.done && !q.claimed).length;
}

/** Quick numbers for buttons, badges and other features. */
export function passSummary() {
  const st = passState();
  const se = seasonInfo();
  const pr = tierProgress(st.xp);
  const rewards = unclaimedOf(st).length;
  const qs = questsReady();
  const prevLeft = st.prev ? unclaimedOf(st.prev).length : 0;
  return { season: se, xp: st.xp, tier: pr.tier, progress: pr, rewards, quests: qs, prevLeft, badge: rewards + qs + (prevLeft ? 1 : 0), gold: st.gold, wq: st.wq, boost: catchUpMult(st, se) };
}

export function catchUpMult(st, se = seasonInfo()) {
  if (se.day < 2 || st.xp >= TOTAL_XP) return 1;
  const expected = TOTAL_XP * Math.min(1, se.day / 12);
  return st.xp < expected * 0.5 ? 1.5 : 1;
}

// ------------------------------ XP ------------------------------

function onboardingScene() {
  return !!(G.scene && G.scene.constructor && G.scene.constructor.name === 'OnboardingScene');
}

let toastTimer = null;
let pendingXp = null;
/** Add Glam XP. Returns { gain, tiers: [newly reached tiers] }. */
export function addXp(n, reason = '', { quiet = false, delayMs = 0 } = {}) {
  if (!(n > 0)) return { gain: 0, tiers: [] };
  const st = passState();
  const se = seasonInfo();
  const mult = catchUpMult(st, se);
  const gain = Math.round(n * mult);
  const before = st.xp;
  const t0 = tierFor(before);
  if (st.xp === 0) st.seasons = (st.seasons || 0) + 1;
  st.xp += gain;
  st.lifetimeXp = (st.lifetimeXp || 0) + gain;
  const t1 = tierFor(st.xp);
  st.bestTier = Math.max(st.bestTier || 0, t1);
  persist();
  const tiers = [];
  for (let t = t0 + 1; t <= t1; t++) tiers.push(t);
  emit('pass:xp', { n: gain, reason, xp: st.xp, tier: t1 });
  for (const t of tiers) emit('pass:tier', { tier: t, season: se.num });
  const encBefore = encoreEarned({ xp: before }), encAfter = encoreEarned(st);
  if (!quiet && !onboardingScene()) {
    // merge XP that arrives in the same moment (a round can pay several sources)
    if (pendingXp) {
      pendingXp.gain += gain;
      pendingXp.tiers.push(...tiers);
      pendingXp.enc = pendingXp.enc || encAfter > encBefore;
      if (mult > 1) pendingXp.boost = true;
    } else {
      pendingXp = { gain, reason, from: before, tiers, boost: mult > 1, enc: encAfter > encBefore };
    }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(flushXpToast, Math.max(120, delayMs));
  }
  return { gain, tiers };
}

function flushXpToast() {
  const p = pendingXp;
  pendingXp = null;
  if (!p) return;
  const st = passState();
  const pr = tierProgress(st.xp);
  const from = p.tiers.length ? 0 : tierProgress(p.from).frac;
  const label = pr.max ? 'Encore Gift' : `Tier ${pr.tier + 1}`;
  toast(`+${fmt(p.gain)} Glam XP`, {
    icon: 'star', color: 0x7a4fd0,
    sub: `${p.reason ? p.reason + ' · ' : ''}${p.boost ? 'catch-up ×1.5 · ' : ''}${fmt(pr.into)}/${fmt(pr.need)} to ${label}`,
    bar: { from, to: pr.frac }, sfx: null, onTap: openFromToast,
  });
  if (p.tiers.length) {
    const top = p.tiers[p.tiers.length - 1];
    toast(p.tiers.length > 1 ? `Glam Pass: Tier ${top}! (+${p.tiers.length})` : `Glam Pass: Tier ${top}!`, {
      icon: 'crown', color: 0xe0a01a, sub: 'New reward ready to claim', sfx: 'perfect', dur: 3000, onTap: openFromToast,
    });
  } else if (p.enc) {
    toast('Encore Gift ready!', { icon: 'gift', color: 0xe0a01a, sub: 'Claim it in the Glam Pass', sfx: 'perfect', onTap: openFromToast });
  }
}

async function openFromToast() {
  if (!G.scene || !G.scene.root || onboardingScene()) return;
  const { openPassPanel } = await import('./passui.js');
  openPassPanel(G.scene, {});
}

// ------------------------------ quest progress ------------------------------

function bump(kind, amount = 1, match = {}) {
  const st = passState();
  for (const scope of ['week', 'day']) {
    const bucket = scope === 'week' ? st.week : st.day;
    const list = scope === 'week' ? weeklyFor(bucket.key) : dailyFor(bucket.key);
    for (const q of list) {
      if (q.k !== kind) continue;
      if (q.game && q.game !== match.game) continue;
      const before = bucket.prog[q.id] || 0;
      if (before >= q.need) continue;
      const next = match.max ? Math.max(before, amount) : before + amount;
      bucket.prog[q.id] = next;
      if (next >= q.need) questDone(q, scope);
    }
  }
  persist();
}

function questDone(q, scope) {
  emit('pass:quest', { id: q.id, kind: q.k, scope });
  if (onboardingScene()) return;
  setTimeout(() => toast(scope === 'week' ? 'Weekly quest complete!' : 'Daily quest complete!', {
    icon: 'check', color: 0x2fae76, sub: `${q.text} · claim +${q.xp} XP`, sfx: 'good', dur: 2800, onTap: () => openQuestsFromToast(),
  }), 900);
}

async function openQuestsFromToast() {
  if (!G.scene || !G.scene.root || onboardingScene()) return;
  const { openPassPanel } = await import('./passui.js');
  openPassPanel(G.scene, { tab: 'quests' });
}

/** Pieces of an outfit in a colour family: { dress, others }. */
function famWorn(fam) {
  let dress = false, others = 0;
  for (const [cat, id] of Object.entries(save.eq)) {
    const it = id && byId[id];
    if (!it) continue;
    let c = it.p.c1;
    if (cat === 'hair' && save.look && save.look.hairDye) {
      const dye = DYES[save.look.hairDye];
      if (dye && dye.hex != null) c = dye.hex;
    }
    if (colorFamily(c) !== fam) continue;
    if (cat === 'dress') dress = true; else others++;
  }
  return { dress, others };
}

/** Outfit quests latch: once worn, they stay done even after changing clothes. */
export function checkOutfitQuests() {
  const st = passState();
  let changed = false;
  for (const scope of ['week', 'day']) {
    const bucket = scope === 'week' ? st.week : st.day;
    const list = scope === 'week' ? weeklyFor(bucket.key) : dailyFor(bucket.key);
    for (const q of list) {
      if ((bucket.prog[q.id] || 0) >= q.need) continue;
      let ok = false;
      if (q.k === 'wear') { const w = famWorn(q.fam); ok = w.dress && w.others >= 3; }
      else if (q.k === 'wearAll') ok = Object.values(save.eq).every(Boolean) && Object.keys(save.eq).length >= 7;
      if (ok) { bucket.prog[q.id] = q.need; changed = true; questDone(q, scope); }
    }
  }
  if (changed) persist();
}

/** Claim a finished quest. Returns { xp, gold } or null. */
export function claimQuest(id) {
  const st = passState();
  for (const scope of ['week', 'day']) {
    const q = quests(scope).find((x) => x.id === id);
    if (!q) continue;
    if (!q.done || q.claimed) return null;
    const bucket = scope === 'week' ? st.week : st.day;
    bucket.claimed.push(id);
    let gold = false;
    if (scope === 'week') {
      st.wq++;
      if (!st.gold && st.wq >= GOLD_NEED) { st.gold = true; gold = true; }
    }
    persist();
    if (scope === 'day') bump('dq', 1);
    addXp(q.xp, scope === 'week' ? 'Weekly quest' : 'Daily quest', { quiet: true });
    if (gold) emit('pass:gold', { season: st.season });
    return { xp: q.xp, gold, scope };
  }
  return null;
}

// ------------------------------ claiming rewards ------------------------------

let granting = false; // a pass reward capsule is being opened right now

/** Pay one reward descriptor. Returns a result for the UI. */
function grant(r, k) {
  const res = { reward: r, coins: 0, item: null, title: null, dust: 0, capsule: null, converted: false };
  switch (r.kind) {
    case 'coins':
    case 'encore':
      res.coins = r.n;
      earnCoins(r.n, { countToday: false, source: 'pass' });
      break;
    case 'item':
      if (isOwned(r.id)) {
        res.converted = true;
        res.coins = DUP_COINS;
        earnCoins(DUP_COINS, { countToday: false, source: 'pass' });
      } else {
        res.item = byId[r.id];
        ownItem(r.id, 'pass');
      }
      break;
    case 'title': {
      const st = passState();
      if (!st.titles.includes(r.id)) st.titles.push(r.id);
      if (!st.title) st.title = r.id;
      res.title = titleInfo(r.id);
      persist();
      emit('pass:title', { id: r.id });
      break;
    }
    case 'dust': {
      const cs = capsuleState();
      cs.dust += r.n;
      cs.dustEarned = (cs.dustEarned || 0) + r.n;
      res.dust = r.n;
      persist();
      break;
    }
    case 'capsule': {
      // a free gift capsule (Sparkle odds), opened right here; the machine's
      // own 4-hour free timer is left alone
      granting = true; // its 'capsule:open' still counts for quests, but pays no XP
      let out;
      try { out = openCapsule('gift'); } finally { granting = false; }
      if (out && !out.error) {
        res.capsule = { item: out.item, rarity: out.rarity, rarityName: RARITY[out.rarity] ? RARITY[out.rarity].name : out.rarity, color: RARITY[out.rarity] ? RARITY[out.rarity].color : 0xff5f9e, dup: out.dup, dust: out.dust };
      } else {
        res.coins = 250;
        earnCoins(250, { countToday: false, source: 'pass' });
      }
      break;
    }
    default: break;
  }
  return res;
}

/** Claim one tier reward of the current season. row: 'free' | 'gold' | 'encore'. */
export function claimTier(t, row) {
  const st = passState();
  const se = seasonInfo();
  const tier = tierFor(st.xp);
  let res = null;
  if (row === 'encore') {
    if (encoreReady(st) <= 0) return null;
    st.bonus++;
    persist();
    res = grant({ kind: 'encore', n: ENCORE_COINS }, se.k);
  } else {
    if (t < 1 || t > tier) return null;
    const def = trackFor(se.k)[t - 1];
    if (row === 'gold') {
      if (!st.gold || st.gclaimed.includes(t)) return null;
      st.gclaimed.push(t);
    } else {
      if (st.claimed.includes(t)) return null;
      st.claimed.push(t);
    }
    persist();
    res = grant(row === 'gold' ? def.gold : def.free, se.k);
  }
  emit('pass:claim', { tier: t, row, reward: res.reward });
  return res;
}

/** Claim everything ready in the current season. Returns the results. */
export function claimAllCurrent() {
  const st = passState();
  return unclaimedOf(st).map((u) => claimTier(u.t, u.row)).filter(Boolean);
}

/** Claim all leftovers of the season that just ended. */
export function claimPrevAll() {
  const st = passState();
  const p = st.prev;
  if (!p) return [];
  const k = seasonByNum(p.season).k;
  const list = unclaimedOf(p);
  const out = [];
  for (const u of list) {
    if (u.row === 'encore') p.bonus++;
    else if (u.row === 'gold') p.gclaimed.push(u.t);
    else p.claimed.push(u.t);
    out.push(grant(u.reward, k));
  }
  st.prev = null;
  persist();
  return out;
}

// ------------------------------ titles ------------------------------

export function equippedTitle() {
  const st = save.pass;
  return st && st.title ? titleInfo(st.title) : null;
}

export function setTitle(id) {
  const st = passState();
  if (id && !st.titles.includes(id)) return false;
  st.title = id || null;
  persist();
  emit('pass:title', { id: st.title });
  return true;
}

/** Every title in every season theme: [{ id, name, k, owned, tier, row }]. */
export function allTitles() {
  const st = passState();
  const out = [];
  THEMES.forEach((th, k) => {
    const tr = trackFor(k);
    th.titles.forEach((name, i) => {
      const id = titleId(k, i);
      let tier = 0, row = 'free';
      for (const r of tr) {
        if (r.free.kind === 'title' && r.free.id === id) { tier = r.t; row = 'free'; }
        if (r.gold.kind === 'title' && r.gold.id === id) { tier = r.t; row = 'gold'; }
      }
      out.push({ id, name, k, owned: st.titles.includes(id), tier, row, legend: i === 3 });
    });
  });
  return out;
}

// ------------------------------ wiring ------------------------------

const SHOW_XP_BATTLE = [100, 80, 70, 55, 50, 45, 40, 40];
const SHOW_XP_FASHION = [70, 50, 40, 30];

registerFeatureInit(() => {
  passState();

  on('game:end', ({ gameId, score = 0, coins = 0, isRecord }) => {
    bump('play', 1);
    bump('playGame', 1, { game: gameId });
    bump('score', score, { game: gameId, max: true });
    const xp = 15 + Math.max(0, Math.min(40, Math.round(coins / 5))) + (isRecord ? 10 : 0);
    addXp(xp, `${GAME_NAMES[gameId] || 'Minigame'}${isRecord ? ' record' : ''}`, { delayMs: 700 });
  });

  on('show:end', ({ place = 4, won, mode }) => {
    bump('show', 1);
    const battle = mode === 'battle';
    if (battle) {
      bump('battle', 1);
      if (place <= 3) bump('top3', 1);
      if (won) bump('battleWin', 1);
    } else if (won) bump('fsWin', 1);
    const table = battle ? SHOW_XP_BATTLE : SHOW_XP_FASHION;
    const xp = table[Math.max(0, Math.min(table.length - 1, place - 1))];
    const ord = ['1st', '2nd', '3rd'][place - 1] || `${place}th`;
    addXp(xp, `${battle ? 'Style Battle' : 'Fashion Show'} · ${ord}`, { delayMs: 1600 });
  });

  on('coins:earned', ({ n = 0, source }) => {
    if (source === 'pass' || !(n > 0)) return;
    bump('earn', n);
  });

  on('item:got', ({ id, source }) => {
    if (source !== 'shop') return;
    bump('buy', 1);
    const it = byId[id];
    // Let the first purchase celebration stand on its own. Stacked XP
    // toasts can follow players Home and hide the next activity.
    addXp(20 + (it ? Math.min(6, it.rar) * 5 : 0), 'New style', { delayMs: 500, quiet: popupsHeld() });
  });

  on('capsule:open', () => {
    bump('capsule', 1);
    if (!granting) addXp(30, 'Capsule', { delayMs: 1800 });
  });

  on('level:up', ({ lv }) => addXp(60, `Level ${lv}`, { delayMs: 900 }));

  on('scene:mounted', () => {
    if (!onboardingScene()) checkOutfitQuests();
  });

  on('menu:built', ({ scene }) => {
    const st = passState();
    const d = localDay();
    // G.scene is still the previous scene while the menu builds.
    // Award the visit after a debut or skip, even on a quiet home screen.
    if (st.login !== d && (save.onboard?.done || !popupsHeld())) {
      st.login = d;
      persist();
      bump('days', 1);
      // A visit toast would cover the next-goal button on landscape phones.
      addXp(50, 'Daily visit', { delayMs: 900, quiet: popupsHeld() || (G.W > G.H && G.H < 536) });
    }
    import('./passui.js').then((m) => m.addMenuNameplate(scene)).catch((e) => console.warn('[pass]', e));
  });
});

registerSideButton({
  id: 'pass',
  icon: 'crown',
  color: 0x7a4fd0,
  order: 10,
  label: () => {
    const s = passSummary();
    return s.tier >= TIERS ? 'PASS ★' : `TIER ${s.tier}`;
  },
  badge: () => passSummary().badge,
  onTap: async (scene) => {
    const { openPassPanel } = await import('./passui.js');
    openPassPanel(scene, {});
  },
});

// Last season's leftovers: offered once a day during the grace period.
registerMenuPopup({
  id: 'pass-leftovers',
  priority: 72,
  ready: () => {
    const st = passState();
    return !!st.prev && unclaimedOf(st.prev).length > 0 && st.prevNag !== localDay();
  },
  open: async (scene, done) => {
    const st = passState();
    st.prevNag = localDay();
    persist();
    const { openLeftoversPopup } = await import('./passui.js');
    openLeftoversPopup(scene, done);
  },
});

// A new season (or the very first one): a big reveal of its theme and rewards.
registerMenuPopup({
  id: 'pass-season',
  priority: 68,
  ready: () => {
    const st = passState();
    // after last season's leftovers were offered (they come first)
    return st.seen !== st.season && (!st.prev || st.prevNag === localDay());
  },
  open: async (scene, done) => {
    const st = passState();
    const first = !st.seen; // this player's very first look at the Glam Pass
    st.seen = st.season;
    persist();
    const { openSeasonPopup } = await import('./passui.js');
    openSeasonPopup(scene, done, { first });
  },
});
