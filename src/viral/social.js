// Social state for the viral loops (no server needed): your stylist name,
// the friends' looks you collected from codes and challenge links, hearts you
// gave, challenge results, and the share links themselves.
//
// Saved in ext('social'). API for other features:
//   stylistName()          the player's chosen stylist name ('' when not set)
//   displayName()          stylistName() or 'You'
//   setStylistName(raw)    -> null on success, else a reason string
//   challengeLink(avatar, { theme, rating, mode })   share link (portal invite link on CrazyGames)
//   lookLink(avatar) / lookCode(avatar)              "Rate My Look" link / code
//   incoming()             { kind: 'challenge'|'look', data } the link this page was opened with (once)
//   friends()              [{ key, name, avatar, hearts, at, from, ch }] newest first
//   addFriend(decoded, from) -> friend entry
//   heartFriend(key)       -> { ok, first } (one heart per friend per day; first heart of the day pays a little)
//   lastResult()           your most recent battle/show result (what "Challenge a friend" sends)

import { save, ext, persist, earnCoins } from '../save.js';
import { emit } from '../events.js';
import { inviteLink, getInviteParam } from '../portal.js';
import { todayStr } from '../daily.js';
import { needsOnboarding } from '../onboarding.js';
import { encodeCode, decodeCode, lookKey, safeName, nameProblem, cleanName, KIND_LOOK, KIND_CHALLENGE } from './codec.js';

const DEFAULTS = {
  name: '',
  friends: [],        // { key, name, code, at, hearts, heartDay, from: 'code'|'challenge'|'link', ch: {theme, rating, result, mine} }
  sent: 0,            // share actions (copy / share / save)
  shareDay: '',       // last day the daily share bonus was paid
  heartDay: '',       // last day the first-heart bonus was paid
  taken: 0, beaten: 0, // challenges played / won
  handled: [],        // keys of challenge links already played (a reload never replays one)
  last: null,         // { avatar, theme, rating, mode, at }
  snaps: 0,           // photo booth pictures
};
const MAX_FRIENDS = 24;
export const SHARE_BONUS = 30;
export const HEART_BONUS = 15;
export const BEAT_BONUS = 120;

export function social() { return ext('social', DEFAULTS); }

export function stylistName() { return safeName(social().name) || ''; }
export function displayName() { return stylistName() || 'You'; }

export function setStylistName(raw) {
  const s = cleanName(raw);
  const bad = nameProblem(s);
  if (bad) return bad;
  social().name = s;
  persist();
  emit('social:name', { name: s });
  return null;
}

// ------------------------------------------------------------------ links
function avatarOf(a) {
  return { eq: { ...((a && a.eq) || save.eq) }, skin: a && a.skin != null ? a.skin : save.skin, look: { ...((a && a.look) || save.look) } };
}

export function challengeCode(avatar, { theme = null, rating = 0, mode = 'battle' } = {}) {
  return encodeCode(KIND_CHALLENGE, avatarOf(avatar), stylistName(), { theme, rating, mode });
}
export function challengeLink(avatar, opts = {}) {
  return inviteLink({ ch: challengeCode(avatar, opts) });
}
export function lookCode(avatar) { return encodeCode(KIND_LOOK, avatarOf(avatar), stylistName()); }
export function lookLink(avatar) { return inviteLink({ look: lookCode(avatar) }); }

/** Remember my latest result: "Challenge a friend" in the Friends panel sends it. */
export function setLastResult(avatar, { theme, rating, mode }) {
  social().last = { avatar: avatarOf(avatar), theme: theme || null, rating: Math.round((Number(rating) || 0) * 10) / 10, mode: mode || 'battle', at: Date.now() };
  persist();
}
export function lastResult() {
  const l = social().last;
  return l && l.avatar && l.avatar.eq ? l : null;
}

/** Count a share action; the first one each day pays a small bonus. Returns coins paid. */
export function noteShare(kind, method) {
  const s = social();
  s.sent++;
  let coins = 0;
  // (no coins during the guided first session: it would end the tutorial early)
  if (s.shareDay !== todayStr() && !needsOnboarding()) {
    s.shareDay = todayStr();
    coins = SHARE_BONUS;
  }
  persist();
  if (coins) earnCoins(coins, { source: 'social' });
  emit('share:sent', { kind, method, coins });
  return coins;
}

// ------------------------------------------------------------------ incoming
let incomingCache;
/** The challenge / look this page was opened with, or null. Read once per page load. */
export function incoming() {
  if (incomingCache !== undefined) return incomingCache;
  incomingCache = null;
  let raw = null, kind = null;
  try {
    raw = getInviteParam('ch');
    kind = raw ? 'challenge' : null;
    if (!raw) { raw = getInviteParam('look'); kind = raw ? 'look' : null; }
  } catch (e) { raw = null; }
  if (!raw) return null;
  const data = decodeCode(raw);
  // strip it from the address bar so a reload or a re-shared URL doesn't carry it
  try {
    const u = new URL(location.href);
    if (u.searchParams.has('ch') || u.searchParams.has('look')) {
      u.searchParams.delete('ch');
      u.searchParams.delete('look');
      history.replaceState(null, '', u.toString());
    }
  } catch (e) { /* sandboxed iframe: fine */ }
  if (!data) return null;
  if (kind === 'challenge' && data.kind !== KIND_CHALLENGE) kind = 'look';
  incomingCache = { kind, data, key: lookKey(data.avatar) + ':' + (data.theme || '') + ':' + (data.rating || 0) };
  return incomingCache;
}
/** Was this challenge link already played on this device? */
export function alreadyPlayed(key) { return social().handled.includes(key); }
export function markPlayed(key) {
  const s = social();
  s.handled = [key, ...s.handled.filter((k) => k !== key)].slice(0, 20);
  persist();
}

// ------------------------------------------------------------------ friends
export function friends() {
  return social().friends.filter((f) => f && f.code && decodeCode(f.code));
}
export function friendByKey(key) { return social().friends.find((f) => f.key === key) || null; }
export function friendAvatar(f) { const d = f && decodeCode(f.code); return d ? d.avatar : null; }

/** Add (or refresh) a friend's look from a decoded code. */
export function addFriend(decoded, from = 'code') {
  const s = social();
  const key = lookKey(decoded.avatar) + '|' + (decoded.name || '');
  let f = s.friends.find((x) => x.key === key);
  const isNew = !f;
  if (!f) {
    f = { key, name: decoded.name || 'A friend', code: encodeCode(KIND_LOOK, decoded.avatar, decoded.name || ''), at: Date.now(), hearts: 0, heartDay: '', from, ch: null };
    s.friends.unshift(f);
  } else {
    s.friends = [f, ...s.friends.filter((x) => x !== f)];
    f.at = Date.now();
  }
  if (decoded.kind === KIND_CHALLENGE) {
    f.from = 'challenge';
    f.ch = { theme: decoded.theme, rating: decoded.rating, mode: decoded.mode, result: (f.ch && f.ch.result) || null, mine: (f.ch && f.ch.mine) || null };
  }
  if (s.friends.length > MAX_FRIENDS) s.friends.length = MAX_FRIENDS;
  persist();
  if (isNew) emit('friend:add', { name: f.name, from });
  return f;
}

export function removeFriend(key) {
  const s = social();
  s.friends = s.friends.filter((f) => f.key !== key);
  persist();
}

export function canHeart(f) { return !!f && f.heartDay !== todayStr(); }

/** One heart per friend per day. The first heart you give each day pays HEART_BONUS. */
export function heartFriend(key) {
  const s = social();
  const f = s.friends.find((x) => x.key === key);
  if (!f || !canHeart(f)) return { ok: false, coins: 0 };
  f.hearts = (f.hearts || 0) + 1;
  f.heartDay = todayStr();
  let coins = 0;
  if (s.heartDay !== todayStr() && !needsOnboarding()) { s.heartDay = todayStr(); coins = HEART_BONUS; }
  persist();
  if (coins) earnCoins(coins, { source: 'social' });
  emit('friend:heart', { name: f.name, hearts: f.hearts, coins });
  return { ok: true, coins };
}

/** Store how a challenge went (on the friend's entry). */
export function recordChallenge(friendKey, { beat, mine }) {
  const s = social();
  s.taken++;
  if (beat) s.beaten++;
  const f = s.friends.find((x) => x.key === friendKey);
  if (f && f.ch) {
    if (beat || f.ch.result !== 'won') f.ch.result = beat ? 'won' : 'lost';
    f.ch.mine = Math.max(f.ch.mine || 0, mine || 0);
  }
  persist();
}

/** Unseen friend-related things for the side button badge. */
export function friendsBadge() {
  return friends().filter((f) => canHeart(f) && f.hearts === 0).length;
}
