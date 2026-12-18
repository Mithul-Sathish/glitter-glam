// Minigame mastery: what keeps a player on "one more round".
//
//   - Mastery stars: every minigame awards 1-3 stars by score (STAR_SCORES).
//     Stars never go down. The star total (max 18) pays STAR_REWARDS once each.
//   - Daily Featured Game: one game per local day pays x2 coins (deterministic
//     by date, every game once per 6 days, never the same game two days running).
//   - First play of a game runs in an easier warm-up mode (scene.easy).
//   - Next-unlock goal: the outfit piece the player is saving up for, shown on
//     the results panel ("68 more coins to unlock Ruby Heels").
//
// Save: ext('mastery') { plays, stars, paid, goal, combo }.
// Events:
//   'mastery:star'   { gameId, stars, prev, total }   a game earned new star(s)
//   'mastery:reward' { at, reward, capsule }          a star-total reward was paid
//                    (coins source 'mastery'; capsule = openCapsule('gift') result or null)

import { save, ext, persist, earnCoins, level } from './save.js';
import { emit, on } from './events.js';
import { registerFeatureInit } from './features.js';
import { ITEMS, byId, isMythic, isCapsule, isPassItem } from './items.js';
import { capsuleState, openCapsule } from './capsule.js';

export const GAMES = [
  { id: 'starcatch', name: 'Star Catch' },
  { id: 'memory', name: 'Memory Match' },
  { id: 'bubble', name: 'Bubble Pop' },
  { id: 'rhythm', name: 'Runway Rhythm' },
  { id: 'stylematch', name: 'Style Rush' },
  { id: 'simon', name: 'Encore' },
];
export const gameName = (id) => (GAMES.find((g) => g.id === id) || { name: 'Minigame' }).name;

/** Score needed for 1, 2 and 3 stars in each game. */
export const STAR_SCORES = {
  starcatch: [250, 650, 1150],
  memory: [380, 560, 700],   // 8 pairs = 480 + speed bonus (420 minus 1 per 0.1 s)
  bubble: [250, 650, 1000],
  rhythm: [300, 800, 1450],
  stylematch: [350, 800, 1250],
  simon: [150, 450, 820],
};
export const MAX_STARS = GAMES.length * 3;

/** Star-total rewards, paid once each (at = stars needed). */
export const STAR_REWARDS = [
  { at: 2, coins: 100 },
  { at: 4, coins: 200 },
  { at: 6, capsule: 1 },
  { at: 9, coins: 400, dust: 100 },
  { at: 12, coins: 300, capsule: 1 },
  { at: 15, coins: 800, dust: 200 },
  { at: 18, coins: 1500, capsule: 2 },
];

const DEFAULTS = {
  plays: {},   // gameId -> rounds finished
  stars: {},   // gameId -> best star count (0..3)
  paid: 0,     // highest STAR_REWARDS.at already paid
  goal: null,  // item id the player is saving up for
  combo: {},   // gameId -> best streak/combo ever
};

export function masteryState() {
  const st = ext('mastery', DEFAULTS);
  for (const k of ['plays', 'stars', 'combo']) if (!st[k] || typeof st[k] !== 'object') st[k] = {};
  return st;
}

export function starsFor(gameId, score) {
  const t = STAR_SCORES[gameId];
  if (!t) return 0;
  let n = 0;
  for (const s of t) if (score >= s) n++;
  return n;
}

/** Stars a game has earned (from the save; never lower than the best score's). */
export function gameStars(gameId) {
  const st = masteryState();
  return Math.max(st.stars[gameId] || 0, starsFor(gameId, save.best[gameId] || 0));
}

export function starTotal() {
  let n = 0;
  for (const g of GAMES) n += gameStars(g.id);
  return n;
}

/** The next star target for a game: { stars, score } or null when mastered. */
export function nextStar(gameId) {
  const have = gameStars(gameId);
  const t = STAR_SCORES[gameId];
  if (!t || have >= 3) return null;
  return { stars: have + 1, score: t[have] };
}

export const gamePlays = (gameId) => masteryState().plays[gameId] || 0;
/** First round of a game: the scene runs its easier warm-up mode. */
export const isWarmup = (gameId) => gamePlays(gameId) === 0 && !(save.best[gameId] > 0);

export function nextReward() {
  const st = masteryState();
  return STAR_REWARDS.find((r) => r.at > st.paid) || null;
}

export function rewardLabel(r) {
  const parts = [];
  if (r.coins) parts.push(`${r.coins} coins`);
  if (r.capsule) parts.push(r.capsule > 1 ? `${r.capsule} Gift Capsules` : 'Gift Capsule');
  if (r.dust) parts.push(`${r.dust} Dust`);
  return parts.join(' + ');
}

/** Pay every star reward the current total has reached. Returns [{ at, reward, capsules }]. */
export function claimStarRewards() {
  const st = masteryState();
  const total = starTotal();
  const out = [];
  for (const r of STAR_REWARDS) {
    if (r.at <= st.paid || r.at > total) continue;
    st.paid = r.at;
    persist();
    const capsules = [];
    if (r.coins) earnCoins(r.coins, { source: 'mastery', countToday: false });
    if (r.dust) {
      const cs = capsuleState();
      cs.dust += r.dust;
      cs.dustEarned += r.dust;
      persist();
    }
    for (let i = 0; i < (r.capsule || 0); i++) {
      const res = openCapsule('gift');
      if (res && !res.error) capsules.push(res);
    }
    out.push({ at: r.at, reward: r, capsules });
    emit('mastery:reward', { at: r.at, reward: r, capsule: capsules[0] || null });
  }
  return out;
}

// ------------------------------ daily featured game ------------------------------

const DAY = 86400000;
function dayNum(d = new Date()) {
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);
}
/** Today's featured game id (local date): pays x2 coins all day. */
export function featuredGame(d = new Date(), offset = 0) {
  const n = dayNum(d) + offset;
  return GAMES[((n * 5 + 2) % 6 + 6) % 6].id; // 5 is coprime to 6: each game once per 6 days
}
export const isFeatured = (gameId) => featuredGame() === gameId;
/** ms until the featured game changes (local midnight). */
export function featuredLeft(d = new Date()) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1) - d;
}

// ------------------------------ next-unlock goal ------------------------------

function goalOk(it, lv) {
  return it && !save.owned.includes(it.id) && it.price > 0 && !isMythic(it) && !isCapsule(it) && !isPassItem(it) && it.lvl <= lv;
}

/** Shop items the player could buy right now. */
export function affordableCount() {
  const lv = level();
  let n = 0;
  for (const it of ITEMS) if (goalOk(it, lv) && it.price <= save.coins) n++;
  return n;
}

/**
 * The piece the player is saving up for: kept between rounds until bought.
 * Picks the cheapest unlockable piece she can't afford yet, preferring the
 * categories she has the fewest pieces in (variety feels like progress).
 * Returns { item, need, have, ready } or null (nothing left to buy).
 */
export function unlockGoal() {
  const st = masteryState();
  const lv = level();
  let it = st.goal && byId[st.goal];
  if (!goalOk(it, lv)) it = null;
  if (!it) {
    const owns = {};
    for (const id of save.owned) { const o = byId[id]; if (o) owns[o.cat] = (owns[o.cat] || 0) + 1; }
    let best = null, bestCost = Infinity;
    for (const c of ITEMS) {
      if (!goalOk(c, lv) || c.price <= save.coins) continue;
      // a piece in a sparse category counts as up to ~30% cheaper
      const cost = c.price * (1 - 0.1 * Math.max(0, 3 - (owns[c.cat] || 0)));
      if (cost < bestCost) { bestCost = cost; best = c; }
    }
    if (!best) {
      // everything unlockable is affordable: the cheapest one she can buy now
      for (const c of ITEMS) if (goalOk(c, lv) && (!best || c.price < best.price)) best = c;
    }
    it = best;
    st.goal = it ? it.id : null;
    persist();
  }
  if (!it) return null;
  return { item: it, need: Math.max(0, it.price - save.coins), have: save.coins, ready: save.coins >= it.price };
}

// ------------------------------ round bookkeeping ------------------------------

/**
 * Called by the minigame results (before 'game:end'). Counts the play,
 * updates stars and best combo. Returns { stars, prevStars, newStars, total }.
 */
export function recordRound(gameId, score, combo = 0) {
  const st = masteryState();
  const prevStars = gameStars(gameId);
  st.plays[gameId] = (st.plays[gameId] || 0) + 1;
  const got = starsFor(gameId, score);
  st.stars[gameId] = Math.max(prevStars, got);
  if (combo > (st.combo[gameId] || 0)) st.combo[gameId] = combo;
  persist();
  const stars = st.stars[gameId];
  const total = starTotal();
  if (stars > prevStars) emit('mastery:star', { gameId, stars, prev: prevStars, total });
  return { stars, got, prevStars, newStars: stars - prevStars, total };
}

registerFeatureInit(() => {
  const st = masteryState();
  // old saves: stars from existing best scores
  for (const g of GAMES) st.stars[g.id] = gameStars(g.id);
  persist();
  // the goal is re-picked after the player buys it
  on('item:got', ({ id }) => {
    const m = masteryState();
    if (m.goal === id) { m.goal = null; persist(); }
  });
});
