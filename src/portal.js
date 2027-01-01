// CrazyGames SDK (v3) adapter.
//
// The SDK script is loaded DYNAMICALLY, and only when the page is running on
// CrazyGames (hostname, referrer or ancestor origin contains "crazygames", or
// the page was opened with ?portal=crazygames for testing). Everywhere else
// nothing is loaded, no request is made, and every export below is a safe
// no-op (or a sensible offline fallback), so the game behaves identically.
//
// Exports:
//   isPortal()                 true when we are on CrazyGames (SDK may still be loading)
//   portalInit()               load + SDK.init(); resolves true when the SDK is ready
//   portalReady()              true once SDK.init() finished
//   loadingStart/loadingStop   around boot
//   gameplayStart/gameplayStop around a round or a creative play session
//   happytime()                a celebration moment
//   canShowRewarded()          true when an optional rewarded video can be offered
//   rewardedAd() -> Promise<boolean>   true only when the video was watched to the end
//   midgameAd()  -> Promise<void>      a rare break ad between rounds (paced, see below)
//   portalUser() -> Promise<{username, profilePictureUrl}|null>
//   inviteLink(params) -> string       share link (CrazyGames invite link on portal)
//   getInviteParam(name) -> string|null
//   portalSettings()           { muteAudio, disableChat }
//   cloudGet(key) / cloudSet(key, str)  CrazyGames data module (syncs for logged-in users)
//
// Game audio is muted (sound.js setMuted) while an ad plays and while the
// portal's settings ask for muted audio.

import { setMuted } from './sound.js';
import { emit } from './events.js';

const SDK_URL = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';
const MIDGAME_GAP_MS = 3.5 * 60 * 1000;   // at most one break ad every 3.5 minutes
const MIDGAME_GRACE_MS = 2.5 * 60 * 1000; // never in the first 2.5 minutes of a session

function sdk() {
  try { return (window.CrazyGames && window.CrazyGames.SDK) || null; } catch (e) { return null; }
}

function detectPortal() {
  try {
    const q = new URLSearchParams(location.search).get('portal');
    if (q) return q.toLowerCase() === 'crazygames';
  } catch (e) { /* ignore */ }
  const has = (s) => typeof s === 'string' && /crazygames/i.test(s);
  try { if (has(location.hostname)) return true; } catch (e) { /* ignore */ }
  try { if (has(document.referrer)) return true; } catch (e) { /* ignore */ }
  try {
    const ao = location.ancestorOrigins;
    if (ao) for (let i = 0; i < ao.length; i++) if (has(ao[i])) return true;
  } catch (e) { /* ignore */ }
  return false;
}

const onPortal = detectPortal();
const sessionStart = Date.now();
let ready = false;
let initPromise = null;
let adPlaying = false;
let adPromise = Promise.resolve(false);
let lastMidgame = 0;
let adblock = false;
let loading = false;

export const isPortal = () => onPortal;
export const portalReady = () => ready;

function loadScript() {
  return new Promise((resolve, reject) => {
    if (sdk()) { resolve(); return; }
    const s = document.createElement('script');
    s.src = SDK_URL;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('sdk load failed'));
    document.head.appendChild(s);
  });
}

function applySettings(st) {
  try { setMuted('portal-settings', !!(st && st.muteAudio)); } catch (e) { /* ignore */ }
}

/** Load and initialise the SDK (on CrazyGames only). Resolves true when ready. */
export function portalInit() {
  if (!onPortal) return Promise.resolve(false);
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      await loadScript();
      const s = sdk();
      if (!s || !s.init) return false;
      await s.init();
      if (s.environment === 'disabled') return false;
      ready = true;
      // Boot can time out before init completes. Report only a still-active round.
      syncGameplay();
      try { applySettings(s.game && s.game.settings); } catch (e) { /* ignore */ }
      try { if (s.game && s.game.addSettingsChangeListener) s.game.addSettingsChangeListener(applySettings); } catch (e) { /* ignore */ }
      try {
        if (s.ad && s.ad.hasAdblock) Promise.resolve(s.ad.hasAdblock()).then((v) => { adblock = !!v; }).catch(() => {});
      } catch (e) { /* ignore */ }
      emit('portal:ready', {});
      return true;
    } catch (e) {
      return false; // SDK blocked or offline: the game simply runs without it
    }
  })();
  return initPromise;
}

function call(path, ...args) {
  if (!ready) return undefined;
  try {
    const s = sdk();
    const [mod, fn] = path.split('.');
    const m = s && s[mod];
    if (m && typeof m[fn] === 'function') return m[fn](...args);
  } catch (e) { /* never let the portal break the game */ }
  return undefined;
}

export function loadingStart() { if (!loading) { loading = true; call('game.loadingStart'); } }
export function loadingStop() {
  if (!loading) return;
  loading = false;
  call('game.loadingStop');
  syncGameplay();
}

// Scene activity drives these events. A focus change, a resize or a data
// write is not a break in play. main.js ends play on navigation, and a
// second start without a stop is ignored (e.g. rebuilding the same editor).
let inGameplay = false, reportedPlay = false;

// A saved runway can start during the initial scene build. Wait for the
// load signal before reporting it, and omit rounds that already ended.
function syncGameplay() {
  if (!ready || loading || inGameplay === reportedPlay) return;
  reportedPlay = inGameplay;
  call(inGameplay ? 'game.gameplayStart' : 'game.gameplayStop');
}

/** The player can play or resume, including free dressing. */
export function gameplayStart() { inGameplay = true; syncGameplay(); }

/** The play session ended (results screen, back to menus). */
export function gameplayStop() { inGameplay = false; syncGameplay(); }

/** A celebratory moment: level up, fashion-show win, new record. */
export function happytime() { call('game.happytime'); }

/** Portal settings (CrazyGames can ask games to stay muted, or hide chat). */
export function portalSettings() {
  try { const st = ready && sdk().game.settings; if (st) return { muteAudio: !!st.muteAudio, disableChat: !!st.disableChat }; } catch (e) { /* ignore */ }
  return { muteAudio: false, disableChat: false };
}

// ------------------------------ ads ------------------------------

/** True when an optional rewarded video can be offered right now. */
export function canShowRewarded() {
  if (!ready || adPlaying || adblock) return false;
  try { const s = sdk(); return !!(s && s.ad && typeof s.ad.requestAd === 'function'); } catch (e) { return false; }
}

function playAd(kind) {
  adPromise = new Promise((resolve) => {
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      adPlaying = false;
      lastMidgame = Date.now(); // no break ad right after any ad
      setMuted('ad', false);
      emit('ad:end', { kind, ok });
      resolve(ok);
    };
    try {
      adPlaying = true;
      const request = sdk().ad.requestAd(kind, {
        adStarted: () => { if (!settled) { setMuted('ad', true); emit('ad:start', { kind }); } },
        adFinished: () => finish(true),
        adError: () => finish(false),
      });
      // Some SDK failures reject the request before an ad callback fires.
      Promise.resolve(request).catch(() => finish(false));
    } catch (e) { finish(false); }
  });
  return adPromise;
}

/**
 * Optional rewarded video. Resolves true only when it was watched to the end
 * (then call onReward / grant the reward yourself). Never shown off-portal.
 */
export async function rewardedAd(onReward) {
  if (!canShowRewarded()) return false;
  const ok = await playAd('rewarded');
  if (ok && onReward) { try { onReward(); } catch (e) { console.warn('[portal] reward', e); } }
  return ok;
}

/**
 * A break ad between rounds. Paced: never in the first minutes of a session,
 * at most one every few minutes, never during play. Resolves when the game
 * may continue (immediately when no ad is due).
 */
export async function midgameAd() {
  if (adPlaying) { await adPromise; return; } // e.g. a double tap: wait for the ad already showing
  if (!ready) return;
  const now = Date.now();
  if (now - sessionStart < MIDGAME_GRACE_MS) return;
  if (lastMidgame && now - lastMidgame < MIDGAME_GAP_MS) return;
  try { const s = sdk(); if (!s || !s.ad || typeof s.ad.requestAd !== 'function') return; } catch (e) { return; }
  lastMidgame = now;
  await playAd('midgame');
}

// ------------------------------ user / invites ------------------------------

/** The CrazyGames user, if they are logged in there (null elsewhere). */
export async function portalUser() {
  if (!ready) return null;
  try {
    const u = sdk().user;
    if (!u || u.isUserAccountAvailable === false || typeof u.getUser !== 'function') return null;
    return (await u.getUser()) || null;
  } catch (e) { return null; }
}

/** A link that opens the game with these params (CrazyGames invite link on the portal). */
export function inviteLink(params = {}) {
  const viaSdk = call('game.inviteLink', params);
  if (typeof viaSdk === 'string' && viaSdk) return viaSdk;
  try {
    const u = new URL(location.href);
    u.hash = '';
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v));
    return u.toString();
  } catch (e) { return ''; }
}

/** Read a param from an invite link (SDK on the portal, the page query elsewhere). */
export function getInviteParam(name) {
  const v = call('game.getInviteParam', name);
  if (v != null && v !== '') return String(v);
  try { return new URLSearchParams(location.search).get(name); } catch (e) { return null; }
}

// ------------------------------ cloud data ------------------------------

/** null means an empty slot. An unavailable read must not trigger a write. */
export function cloudGet(key) {
  if (!ready) return undefined;
  try { return sdk().data.getItem(key); } catch (e) { return undefined; }
}

/** Write to the CrazyGames data module. Returns true when it was accepted. */
export function cloudSet(key, value) {
  if (!ready) return false;
  try { const d = sdk().data; if (d && typeof d.setItem === 'function') { d.setItem(key, value); return true; } } catch (e) { /* ignore */ }
  return false;
}
