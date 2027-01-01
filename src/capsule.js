// Glam Capsule machine: logic, state and home-screen hooks.
// (The machine itself — art, crank, reveal — is src/scenes/capsule.js.)
//
// Tiers
//   sparkle  coins, cheap, mostly common/rare           (TIERS.sparkle.price)
//   royal    more coins, rare or better, best odds      (TIERS.royal.price)
//   free     one Sparkle capsule every 4 hours (come-back hook, badge on the
//            home-screen side button)
//   ad       optional rewarded video on CrazyGames only, Sparkle odds, a few a day
//   gift     a Sparkle capsule handed out by another feature (reward tracks,
//            events): openCapsule('gift') costs nothing and leaves the free timer alone
//
// Fairness, all shown to the player in the Odds sheet:
//   - fixed per-tier odds (TIERS[...].odds, in %)
//   - pity: an Epic-or-better is guaranteed within PITY_EPIC capsules and a
//     Legendary within PITY_LEG (counters carry across tiers)
//   - inside a rarity, half the drops come from the featured seasonal set
//     (when it has that rarity) and items you don't own yet are twice as likely
//   - duplicates turn into Glitter Dust; the Dust Exchange sells any capsule
//     item that is in the machine this week (Glam Classics + the featured set)
//   - finishing a whole set pays a one-time SET_BONUS of Dust
//
// Seasonal sets rotate every ISO week (Monday 00:00 local time), in SETS order.
//
// Save: ext('capsule') (see DEFAULTS). Events:
//   'capsule:open'     { tier, id, rarity, dup, dust }   a capsule was opened
//   'capsule:exchange' { id, cost }                      an item was bought with Glitter Dust
//   'capsule:set'      { set, bonus }                    a whole set was completed
// Items arrive through ownItem(id, 'capsule' | 'dust') -> 'item:got'.

import { G } from './game.js';
import { save, ext, persist, spendCoins, ownItem, isOwned } from './save.js';
import { emit, on } from './events.js';
import { registerSideButton, registerMenuPopup, registerFeatureInit } from './features.js';
import { canShowRewarded } from './portal.js';
import { byId } from './items.js';
import { CAPSULE_ITEMS, SETS, CORE_SET } from './capsuleitems.js';

export { SETS, CORE_SET, CAPSULE_ITEMS };

export const RARITIES = ['common', 'rare', 'epic', 'legendary'];
export const RARITY = {
  common: { name: 'Common', color: 0x5fd3a8, glow: 0xbff5e0 },
  rare: { name: 'Rare', color: 0x4f9ff5, glow: 0xa8d4ff },
  epic: { name: 'Epic', color: 0xb05ef0, glow: 0xe0b8ff },
  legendary: { name: 'Legendary', color: 0xffb81f, glow: 0xffe48a },
};

const SPARKLE_ODDS = { common: 60, rare: 30, epic: 8.5, legendary: 1.5 };
export const TIERS = {
  sparkle: { id: 'sparkle', name: 'Sparkle Capsule', price: 250, odds: SPARKLE_ODDS, shell: 0xff7ab8, shell2: 0xffffff },
  royal: { id: 'royal', name: 'Royal Capsule', price: 700, odds: { common: 0, rare: 65, epic: 28, legendary: 7 }, shell: 0x9a5ae8, shell2: 0xffd35c },
  free: { id: 'free', name: 'Free Capsule', price: 0, odds: SPARKLE_ODDS, shell: 0xff7ab8, shell2: 0xffffff },
  ad: { id: 'ad', name: 'Bonus Capsule', price: 0, odds: SPARKLE_ODDS, shell: 0xff7ab8, shell2: 0xffffff },
  gift: { id: 'gift', name: 'Gift Capsule', price: 0, odds: SPARKLE_ODDS, shell: 0xff7ab8, shell2: 0xffffff },
};

export const PITY_EPIC = 10;
export const PITY_LEG = 40;
export const FEATURED_SHARE = 0.5;
export const DUST_DUP = { common: 15, rare: 40, epic: 100, legendary: 250 };
export const DUST_PRICE = { common: 80, rare: 200, epic: 450, legendary: 1000 };
export const SET_BONUS = 200;
export const FREE_MS = 4 * 60 * 60 * 1000;
export const AD_PER_DAY = 3;

const DEFAULTS = {
  freeAt: 0,          // next free capsule (ms timestamp); 0 = ready now
  pulls: 0,           // capsules opened, all tiers
  byTier: { sparkle: 0, royal: 0, free: 0, ad: 0 },
  sinceEpic: 0,       // capsules since the last Epic-or-better
  sinceLeg: 0,        // capsules since the last Legendary
  dust: 0,
  dustEarned: 0,
  legendaries: 0,
  setsDone: [],       // set ids whose completion bonus was paid
  adDay: '',
  adCount: 0,
  introSeen: false,
  seenWeek: -1,       // week index whose featured set the player has been told about
  history: [],        // last few pulls: { id, rarity, dup, tier, t }
};

export function capsuleState() {
  const st = ext('capsule', DEFAULTS);
  if (!st.byTier || typeof st.byTier !== 'object') st.byTier = { ...DEFAULTS.byTier };
  if (!Array.isArray(st.setsDone)) st.setsDone = [];
  if (!Array.isArray(st.history)) st.history = [];
  return st;
}

// ------------------------------ seasonal rotation ------------------------------

const DAY = 86400000;
const EPOCH_MONDAY = new Date(2024, 0, 1); // a Monday

function mondayOf(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
}

/** Weeks since the epoch Monday (local time): changes every Monday 00:00. */
export function weekIndex(now = new Date()) {
  return Math.round((mondayOf(now) - EPOCH_MONDAY) / (7 * DAY));
}

/** The featured seasonal set this week (or `offset` weeks from now). */
export function featuredSet(offset = 0, now = new Date()) {
  const w = weekIndex(now) + offset;
  return SETS[((w % SETS.length) + SETS.length) % SETS.length];
}

/** Time left for this week's set: { days (calendar days incl. today), ms, label }. */
export function setTimeLeft(now = new Date()) {
  const next = mondayOf(now);
  next.setDate(next.getDate() + 7);
  const ms = Math.max(0, next - now);
  const days = 7 - ((now.getDay() + 6) % 7);
  let label;
  if (days <= 1) label = `Last day! ${shortTime(ms)} left`;
  else label = `${days} days left`;
  return { days, ms, label };
}

/** Weeks until a set is featured again (0 = this week). */
export function weeksUntil(setId, now = new Date()) {
  for (let k = 0; k < SETS.length; k++) if (featuredSet(k, now).id === setId) return k;
  return SETS.length;
}

/** Items in a set ('core' or a seasonal id), best rarity first. */
export function setItems(setId) {
  return CAPSULE_ITEMS.filter((it) => it.set === setId)
    .sort((a, b) => RARITIES.indexOf(b.crar) - RARITIES.indexOf(a.crar));
}

export function setProgress(setId) {
  const items = setItems(setId);
  const owned = items.filter((it) => isOwned(it.id)).length;
  return { owned, total: items.length, done: owned === items.length };
}

/** Everything that can drop (or be exchanged for Dust) right now. */
export function machinePool(now = new Date()) {
  const fs = featuredSet(0, now);
  return CAPSULE_ITEMS.filter((it) => it.set === 'core' || it.set === fs.id);
}

export function isInMachine(item, now = new Date()) {
  return !!item && item.src === 'capsule' && (item.set === 'core' || item.set === featuredSet(0, now).id);
}

// ------------------------------ free + ad capsules ------------------------------

export function freeIn(now = Date.now()) {
  const st = capsuleState();
  // a clock set backwards must not lock the free capsule for days
  if (st.freeAt - now > FREE_MS) { st.freeAt = now + FREE_MS; persist(); }
  return Math.max(0, st.freeAt - now);
}
export const freeReady = () => freeIn() <= 0;

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

/** Rewarded-video capsules left today (0 off-portal, where no ad can play). */
export function adLeft() {
  const st = capsuleState();
  if (st.adDay !== todayKey()) return AD_PER_DAY;
  return Math.max(0, AD_PER_DAY - st.adCount);
}
export const canAdCapsule = () => canShowRewarded() && adLeft() > 0;

/** "3h 12m", "12m 05s", "45s". */
export function shortTime(ms) {
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${String(sec).padStart(2, '0')}s`;
  return `${sec}s`;
}

// ------------------------------ rolling ------------------------------

/** Pulls left until each guarantee (1 = the very next capsule). */
export function pityLeft() {
  const st = capsuleState();
  return { epic: Math.max(1, PITY_EPIC - st.sinceEpic), legendary: Math.max(1, PITY_LEG - st.sinceLeg) };
}

function rollRarity(odds, rng) {
  const total = RARITIES.reduce((a, r) => a + (odds[r] || 0), 0);
  let x = rng() * total;
  for (const r of RARITIES) {
    x -= odds[r] || 0;
    if (x < 0) return r;
  }
  return RARITIES.find((r) => odds[r] > 0);
}

function pickItem(rarity, rng, now) {
  const fs = featuredSet(0, now);
  const core = CAPSULE_ITEMS.filter((i) => i.set === 'core' && i.crar === rarity);
  const feat = CAPSULE_ITEMS.filter((i) => i.set === fs.id && i.crar === rarity);
  const pool = feat.length && (!core.length || rng() < FEATURED_SHARE) ? feat : core;
  const weights = pool.map((it) => (isOwned(it.id) ? 1 : 2));
  let x = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) {
    x -= weights[i];
    if (x < 0) return pool[i];
  }
  return pool[pool.length - 1];
}

function checkSet(setId, res, events) {
  const st = capsuleState();
  if (st.setsDone.includes(setId) || !setProgress(setId).done) return;
  st.setsDone.push(setId);
  st.dust += SET_BONUS;
  st.dustEarned += SET_BONUS;
  const set = setId === 'core' ? CORE_SET : SETS.find((s) => s.id === setId);
  res.setDone = set;
  res.setBonus = SET_BONUS;
  events.push(['capsule:set', { set: setId, bonus: SET_BONUS }]);
}

/** Emit a result's queued events exactly once (res.announce). */
function announcer(events) {
  let done = false;
  return () => {
    if (done) return;
    done = true;
    for (const [evt, data] of events) emit(evt, data);
  };
}

/** Can this tier be opened right now? Returns null or a reason string. */
export function cantOpen(tierId) {
  const t = TIERS[tierId];
  if (!t) return 'unknown';
  if (tierId === 'free') return freeReady() ? null : 'wait';
  if (tierId === 'ad') return adLeft() > 0 ? null : 'limit';
  if (tierId === 'gift') return null;
  return save.coins >= t.price ? null : 'coins';
}

/**
 * Open one capsule: pays (coins / free timer / ad allowance), rolls with pity,
 * grants the item or Glitter Dust, and saves. Call the 'ad' tier only after a
 * fully watched rewarded video. Returns { item, rarity, dup, dust, pity,
 * setDone, setBonus, tier, announce } or { error }.
 * Events ('item:got', 'capsule:set', 'capsule:open') fire right away, unless
 * opts.defer: then they fire when res.announce() is called (the machine calls
 * it when the reveal closes, so XP toasts don't cover the prize).
 */
export function openCapsule(tierId, rng = Math.random, { defer = false } = {}) {
  const tier = TIERS[tierId];
  const why = cantOpen(tierId);
  if (why) return { error: why };
  const st = capsuleState();
  const now = new Date();
  if (tierId === 'sparkle' || tierId === 'royal') {
    if (!spendCoins(tier.price)) return { error: 'coins' };
  } else if (tierId === 'free') {
    st.freeAt = Date.now() + FREE_MS;
  } else if (tierId === 'ad') {
    if (st.adDay !== todayKey()) { st.adDay = todayKey(); st.adCount = 0; }
    st.adCount++;
  }

  let rarity = rollRarity(tier.odds, rng);
  let pity = null;
  const rank = (r) => RARITIES.indexOf(r);
  if (st.sinceLeg + 1 >= PITY_LEG && rarity !== 'legendary') { rarity = 'legendary'; pity = 'legendary'; }
  else if (st.sinceEpic + 1 >= PITY_EPIC && rank(rarity) < rank('epic')) { rarity = 'epic'; pity = 'epic'; }
  if (rarity === 'legendary') { st.sinceLeg = 0; st.sinceEpic = 0; st.legendaries++; }
  else if (rarity === 'epic') { st.sinceEpic = 0; st.sinceLeg++; }
  else { st.sinceEpic++; st.sinceLeg++; }

  const item = pickItem(rarity, rng, now);
  const dup = isOwned(item.id);
  const events = [];
  const res = { item, rarity, dup, dust: 0, pity, tier: tierId, setDone: null, setBonus: 0, announce: announcer(events) };
  st.pulls++;
  st.byTier[tierId] = (st.byTier[tierId] || 0) + 1;
  st.introSeen = true;
  if (dup) {
    res.dust = DUST_DUP[rarity];
    st.dust += res.dust;
    st.dustEarned += res.dust;
  }
  st.history = [{ id: item.id, rarity, dup, tier: tierId, t: Date.now() }, ...st.history].slice(0, 12);
  if (!dup) {
    save.owned.push(item.id); // what ownItem() does, with its 'item:got' queued
    events.push(['item:got', { id: item.id, source: 'capsule' }]);
  }
  checkSet(item.set, res, events);
  persist();
  events.push(['capsule:open', { tier: tierId, id: item.id, rarity, dup, dust: res.dust }]);
  if (!defer) res.announce();
  return res;
}

/** Buy a capsule item that is in the machine this week with Glitter Dust. */
export function exchangeItem(id) {
  const it = byId[id];
  if (!it || it.src !== 'capsule') return { error: 'unknown' };
  if (isOwned(id)) return { error: 'owned' };
  if (!isInMachine(it)) return { error: 'season' };
  const st = capsuleState();
  const cost = DUST_PRICE[it.crar];
  if (st.dust < cost) return { error: 'dust', need: cost - st.dust };
  st.dust -= cost;
  const res = { item: it, cost, setDone: null, setBonus: 0 };
  ownItem(id, 'dust');
  const events = [];
  checkSet(it.set, res, events);
  persist();
  announcer(events)();
  emit('capsule:exchange', { id, cost });
  return res;
}

// ------------------------------ home-screen hooks ------------------------------

async function goMachine(params) {
  const { CapsuleScene } = await import('./scenes/capsule.js');
  G.go(CapsuleScene, params || {});
}

registerSideButton({
  id: 'capsule',
  icon: 'capsule',
  color: 0xb05ef0,
  order: 10,
  label: () => sideKey(),
  badge: () => (freeReady() ? 1 : 0),
  onTap: () => goMachine(),
});

// Keep the side button honest while the player sits on the home screen: the
// countdown label ticks down and the red "1" appears the moment it's free.
registerFeatureInit(() => {
  let timer = null;
  on('menu:built', ({ scene }) => {
    if (timer) clearInterval(timer);
    let last = sideKey();
    timer = setInterval(() => {
      if (!scene.root || scene.root.destroyed || G.scene !== scene) { clearInterval(timer); timer = null; return; }
      const k = sideKey();
      if (k !== last) { last = k; if (scene.buildSideButtons) scene.buildSideButtons(); }
    }, 1000);
  });
});
/** Side-button label: 'FREE!' or a minute-precision countdown ("3h 05m", "12m", "<1m"). */
function sideKey() {
  if (freeReady()) return 'FREE!';
  const m = Math.ceil(freeIn() / 60000);
  if (m >= 60) return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
  return m > 1 ? `${m}m` : '<1m';
}

// First visits go straight to the free crank via the Home button. Only
// returning collectors get news when the featured set changes.
registerMenuPopup({
  id: 'capsule-news',
  priority: 20,
  ready: () => {
    const onboarded = !save.onboard || save.onboard.done;
    if (!onboarded) return false;
    const st = capsuleState();
    // Gift capsules can count as pulls before a player visits the machine.
    return st.pulls > 0 && st.seenWeek >= 0 && st.seenWeek !== weekIndex();
  },
  open: async (scene, done) => {
    const st = capsuleState();
    st.seenWeek = weekIndex();
    persist();
    try {
      const { openCapsuleNews } = await import('./scenes/capsule.js');
      openCapsuleNews(scene, false, (go) => { done(); if (go) goMachine(); });
    } catch (e) { console.warn('[capsule] popup', e); done(); }
  },
});
