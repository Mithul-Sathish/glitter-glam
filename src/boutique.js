// My Boutique: an idle shop that earns coins while the player is away.
// (The storefront scene + popups are src/scenes/boutique.js.)
//
// Earnings per hour (rateParts()):
//   base 12 + 1 per style owned + outfit style (styleScore / 25)
//   + each unlocked mannequin: 3 empty, or 4 + styleScore/20 of the saved look it shows
//   x shop window (+20% per level, 5 levels)  x pet (+10% while the companion is happy)
// The till holds `storage hours` of earnings (4h, upgrades up to 8h), so a few
// short visits a day pay best. Upgrades are bought with coins.
//
// Clock guard: earnings are credited from `last` (the latest time already
// paid for). A clock set backwards earns nothing until real time passes
// `last` again (a rollback of more than 36 h re-anchors, e.g. a fixed clock);
// a huge jump forward only fills the till up to its cap.
//
// Save: ext('boutique'). Events:
//   'boutique:collect' { coins, doubled }   the till was emptied (coins source 'boutique')
//   'boutique:upgrade' { kind, lv }         kind 'window'|'storage'|'manq'
//   'boutique:tip'     { coins }            a customer tip tapped in the boutique scene

import { G } from './game.js';
import { save, ext, persist, earnCoins, spendCoins } from './save.js';
import { on, emit } from './events.js';
import { registerSideButton, registerMenuPopup, registerFeatureInit } from './features.js';
import { styleScore } from './items.js';
import { todayStr } from './daily.js';
import { petBoutiqueBonus } from './pets.js';
import { fmt } from './util.js';

export const BASE_HOURS = 4;
export const WINDOW_COSTS = [400, 900, 1600, 2600, 4000]; // window level 1..5 (+20% each)
export const STORAGE_COSTS = [500, 1100, 2000, 3200];     // +1h each: 5h .. 8h
export const MANQ_COSTS = [0, 600, 1500, 3000];           // mannequin slot 1 is free
export const MAX_MANQ = MANQ_COSTS.length;
export const TIPS_PER_DAY = 20;
export const WELCOME_COINS = 50;
const HOUR = 3600000;
const ROLLBACK_REANCHOR = 36 * HOUR;

const DEFAULTS = {
  last: 0,         // ms timestamp earnings are credited up to
  bank: 0,         // coins in the till (float)
  window: 0,       // shop window level 0..5
  storage: 0,      // storage upgrades 0..4
  manq: 1,         // mannequins unlocked 1..4
  collected: 0,    // lifetime coins collected
  lastCollect: 0,  // ms timestamp of the last collection
  introSeen: false,
  tipsDay: '',
  tips: 0,
  visits: 0,
};

export function boutique() {
  const st = ext('boutique', DEFAULTS);
  st.window = Math.max(0, Math.min(WINDOW_COSTS.length, st.window | 0));
  st.storage = Math.max(0, Math.min(STORAGE_COSTS.length, st.storage | 0));
  st.manq = Math.max(1, Math.min(MAX_MANQ, st.manq | 0));
  if (!(st.bank >= 0)) st.bank = 0;
  return st;
}

export const capHours = () => BASE_HOURS + boutique().storage;

/** The saved look a mannequin shows (null = empty dress form). */
export function mannequinLook(i) {
  const lk = save.looks && save.looks[i];
  return lk && lk.eq ? lk : null;
}

export function mannequinBonus(i) {
  const lk = mannequinLook(i);
  return lk ? 4 + Math.round(styleScore(lk.eq) / 20) : 3;
}

/** Where the hourly rate comes from (shown to the player). */
export function rateParts() {
  const st = boutique();
  const base = 12;
  const styles = (save.owned || []).length;
  const outfit = Math.round(styleScore(save.eq) / 25);
  let manq = 0;
  for (let i = 0; i < st.manq; i++) manq += mannequinBonus(i);
  const windowMul = 1 + 0.2 * st.window;
  const pet = petBoutiqueBonus();
  const total = Math.round((base + styles + outfit + manq) * windowMul * (1 + pet));
  return { base, styles, outfit, manq, windowMul, pet, total };
}

export const ratePerHour = () => rateParts().total;
export const capCoins = () => Math.round(ratePerHour() * capHours());

/** Coins in the till right now (without saving anything). */
export function pending(now = Date.now()) {
  const st = boutique();
  const cap = capCoins();
  if (!st.last) return Math.floor(st.bank);
  const dt = now - st.last;
  if (dt <= 0 || st.bank >= cap) return Math.floor(st.bank);
  return Math.floor(Math.min(cap, st.bank + (ratePerHour() * dt) / HOUR));
}

/** Credit earnings up to now (call before the rate changes or a collection). */
export function settle(now = Date.now()) {
  const st = boutique();
  if (!st.last) { st.last = now; persist(); return st; }
  const dt = now - st.last;
  if (dt < 0) {
    // the clock went backwards: no earnings until it catches up again
    if (-dt > ROLLBACK_REANCHOR) { st.last = now; persist(); }
    return st;
  }
  const cap = capCoins();
  if (st.bank < cap) st.bank = Math.min(cap, st.bank + (ratePerHour() * dt) / HOUR);
  st.last = now;
  persist();
  return st;
}

/** ms until the till is full (0 = full). */
export function fullIn(now = Date.now()) {
  const st = boutique();
  const cap = capCoins();
  const have = st.bank + (st.last && now > st.last ? (ratePerHour() * (now - st.last)) / HOUR : 0);
  if (have >= cap) return 0;
  return ((cap - have) / Math.max(1, ratePerHour())) * HOUR;
}

/** Empty the till. mult 2 = rewarded-video double. Returns coins paid. */
export function collect(mult = 1) {
  const st = settle();
  const n = Math.floor(st.bank);
  if (n <= 0) return 0;
  st.bank -= n;
  st.collected = (st.collected || 0) + n * mult;
  st.lastCollect = Date.now();
  persist();
  earnCoins(n * mult, { countToday: false, source: 'boutique' });
  emit('boutique:collect', { coins: n * mult, doubled: mult > 1 });
  return n * mult;
}

/** Upgrade info for the shop cards. */
export function upgrades() {
  const st = boutique();
  return {
    window: { lv: st.window, max: WINDOW_COSTS.length, cost: WINDOW_COSTS[st.window] ?? null },
    storage: { lv: st.storage, max: STORAGE_COSTS.length, cost: STORAGE_COSTS[st.storage] ?? null, hours: capHours() },
    manq: { lv: st.manq, max: MAX_MANQ, cost: MANQ_COSTS[st.manq] ?? null },
  };
}

/** Buy an upgrade. Returns true, or { error: 'max' | 'coins', need }. */
export function buyUpgrade(kind) {
  const up = upgrades()[kind];
  if (!up) return { error: 'max' };
  if (up.cost == null) return { error: 'max' };
  if (save.coins < up.cost) return { error: 'coins', need: up.cost - save.coins };
  settle(); // earnings so far at the old rate
  if (!spendCoins(up.cost)) return { error: 'coins', need: up.cost - save.coins };
  const st = boutique();
  if (kind === 'window') st.window++;
  else if (kind === 'storage') st.storage++;
  else if (kind === 'manq') st.manq++;
  persist();
  emit('boutique:upgrade', { kind, lv: kind === 'manq' ? st.manq : st[kind] });
  return true;
}

/** Tips left today (tap a customer with a sparkle in the boutique). */
export function tipsLeft() {
  const st = boutique();
  const t = todayStr();
  if (st.tipsDay !== t) return TIPS_PER_DAY;
  return Math.max(0, TIPS_PER_DAY - (st.tips || 0));
}

export function takeTip() {
  if (tipsLeft() <= 0) return 0;
  const st = boutique();
  const t = todayStr();
  if (st.tipsDay !== t) { st.tipsDay = t; st.tips = 0; }
  st.tips++;
  const coins = 2 + Math.floor(Math.random() * 4);
  persist();
  earnCoins(coins, { countToday: false, source: 'boutique' });
  emit('boutique:tip', { coins });
  return coins;
}

export function shortTime(ms) {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m >= 60) return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
  return `${m}m`;
}

// ------------------------------ home-screen hooks ------------------------------

async function goBoutique(params) {
  const { BoutiqueScene } = await import('./scenes/boutique.js');
  G.go(BoutiqueScene, params || {});
}

const onboarded = () => !save.onboard || save.onboard.done;
const unlocked = () => boutique().introSeen;

function sideKey() {
  if (!unlocked()) return 'BOUTIQUE';
  const p = pending();
  if (fullIn() <= 0 && p > 0) return 'FULL!';
  return p >= 1 ? `+${fmt(p)}` : 'BOUTIQUE';
}

registerSideButton({
  id: 'boutique',
  icon: 'shop',
  color: 0xf0607e,
  order: 30,
  label: sideKey,
  badge: () => (unlocked() && pending() > 0 && fullIn() <= 0 ? 1 : 0),
  onTap: () => goBoutique(),
});

// "Welcome back" popup: once per visit (a fresh page load, or the tab was
// hidden for a while), when the till holds at least half an hour of earnings.
let armed = true;
let hiddenAt = 0;
const AWAY_MS = 10 * 60 * 1000;

registerFeatureInit(() => {
  if (boutique().introSeen) settle(); // credit the time away at the rate she left with
  try {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > AWAY_MS) armed = true;
    });
  } catch (e) { /* non-browser */ }
  // the side-button label follows the till while the player sits on the home screen
  let timer = null;
  on('menu:built', ({ scene }) => {
    if (timer) clearInterval(timer);
    let last = sideKey();
    timer = setInterval(() => {
      if (!scene.root || scene.root.destroyed || G.scene !== scene) { clearInterval(timer); timer = null; return; }
      const k = sideKey();
      if (k !== last) { last = k; if (scene.buildSideButtons) scene.buildSideButtons(); }
    }, 3000);
  });
  // the rate depends on the companion's mood: credit earnings before it changes
  // credit time so far whenever a scene opens (outfits / items change the rate in the wardrobe)
  on('scene:mounted', () => { if (unlocked()) settle(); });
  on('pet:equip', () => { if (unlocked()) settle(); });
  on('pet:care', () => { if (unlocked()) settle(); });
});

registerMenuPopup({
  id: 'boutique-collect',
  priority: 90, // coins first: before league results and season news (integration order)
  ready: () => {
    if (!onboarded()) return false;
    const st = boutique();
    if (!st.introSeen) return (save.plays || 0) + (save.shows || 0) >= 3;
    if (!armed) return false;
    const p = pending();
    return p >= Math.max(15, ratePerHour() * 0.5);
  },
  open: async (scene, done) => {
    armed = false;
    const st = boutique();
    const intro = !st.introSeen;
    if (intro) {
      st.introSeen = true;
      st.last = Date.now();
      st.bank = WELCOME_COINS;
      persist();
    }
    try {
      const { openCollectPopup } = await import('./scenes/boutique.js');
      openCollectPopup(scene, { intro }, (go) => { done(); if (go) goBoutique(); else if (scene.buildSideButtons) scene.buildSideButtons(); });
    } catch (e) { console.warn('[boutique] popup', e); done(); }
  },
});
