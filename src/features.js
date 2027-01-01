// Feature registry: lets new features plug into the home screen without each
// one editing menu.js.
//
//   registerSideButton({ id, icon, color, order, label(), badge(), onTap(scene) })
//       A round icon button in the home screen's side rail. icon is a makeIcon()
//       kind from ui.js. label() returns a short caps string, badge() a number
//       (0 = no red dot). Lower order sits higher. onTap gets the MenuScene.
//
//   registerMenuPopup({ id, priority, ready(), open(scene, done) })
//       Something to show when the player arrives on the home screen (offline
//       earnings, league results, a new season...). The menu shows at most one
//       popup at a time: highest priority first, the next one after done() is
//       called. ready() returns true when it has something to show right now.
//       At most MAX_POPUPS_PER_VISIT popups show per home-screen visit (the
//       daily greeting counts); the rest wait for the next visit.
//
//   registerFeatureInit(fn)
//       Run once at startup, after the save is loaded (listen to events here).
//
//   registerPopupHold(fn) / popupsHeld()
//       fn() returns true while NO home-screen popup may open (e.g. during the
//       first-session onboarding). The menu's daily greeting honours it too.

export const sideButtons = [];
export const menuPopups = [];
import { holdToasts } from './toast.js';

const inits = [];
let started = false;

export function registerSideButton(def) {
  const i = sideButtons.findIndex((b) => b.id === def.id);
  if (i >= 0) sideButtons.splice(i, 1);
  sideButtons.push({ order: 50, color: 0xff5f9e, label: () => '', badge: () => 0, ...def });
  sideButtons.sort((a, b) => a.order - b.order);
}

export function registerMenuPopup(def) {
  const i = menuPopups.findIndex((p) => p.id === def.id);
  if (i >= 0) menuPopups.splice(i, 1);
  menuPopups.push({ priority: 50, ...def });
  menuPopups.sort((a, b) => b.priority - a.priority);
}

const holds = [];
export function registerPopupHold(fn) { holds.push(fn); }
export function popupsHeld() {
  return holds.some((fn) => { try { return !!fn(); } catch (e) { return false; } });
}

export function registerFeatureInit(fn) {
  if (started) { try { fn(); } catch (e) { console.warn('[features] init', e); } }
  else inits.push(fn);
}

export function startFeatures() {
  if (started) return;
  started = true;
  for (const fn of inits) { try { fn(); } catch (e) { console.warn('[features] init', e); } }
}

// (a queue whose home screen was left while a popup was open, e.g. the player
// tapped through to another scene, no longer blocks the next home screen)
let popupBusy = false, busyScene = null, chain = 0;
// At most this many popups per visit to the home screen (the daily greeting
// counts): the rest stay ready() and show on a later visit, so a returning
// player is never buried in a stack of popups. Highest priority goes first.
export const MAX_POPUPS_PER_VISIT = 1;
/** Show the queued menu popups one after another (called by MenuScene).
 *  opts.shown: popups this visit already showed (e.g. 1 after the daily greeting). */
export function runMenuPopups(scene, { shown: already = 0 } = {}) {
  if (popupBusy && busyScene && busyScene.root && !busyScene.root.destroyed) return;
  if (popupsHeld()) return;
  popupBusy = false;
  const id = ++chain;
  const shown = new Set(); // each popup at most once per visit to the menu
  const next = () => {
    if (id !== chain) return; // a newer home screen runs its own queue
    if (!scene.root || scene.root.destroyed) { popupBusy = false; holdToasts(false); return; }
    if (shown.size > 0 && scene.refreshGoal) { try { scene.refreshGoal(); } catch (e) { /* ignore */ } }
    // (toasts wait while a popup is up, then slide in once the queue is done)
    if (already + shown.size >= MAX_POPUPS_PER_VISIT) { popupBusy = false; holdToasts(false); return; }
    const p = menuPopups.find((d) => { try { return !shown.has(d.id) && d.ready(); } catch (e) { return false; } });
    if (p) shown.add(p.id);
    if (!p) { popupBusy = false; if (shown.size || already) holdToasts(false); return; }
    popupBusy = true;
    busyScene = scene;
    holdToasts(true, 60000);
    let finished = false;
    const done = () => { if (finished) return; finished = true; setTimeout(next, 250); };
    try { p.open(scene, done); } catch (e) { console.warn('[features] popup', p.id, e); done(); }
  };
  next();
}

// After claiming the daily gift, its button can lead to a playable activity.
let dailyAction;
export function registerDailyAction(factory) { dailyAction = factory; }
export function dailyActivity() { return dailyAction?.(); }

// A plug-in can offer a playable next step on the debut scorecard.
let debutAction;
export function registerDebutAction(factory) { debutAction = factory; }
export function debutActivity() { return debutAction?.(); }

// The request album supplies the client and keeps its place during the photo.
let photoAction;
export function registerRequestPhoto(open) { photoAction = open; }
export function requestPhoto(scene, id) { return photoAction?.(scene, id); }

// A plug-in invite may take the player straight to a scene, even on a fresh save.
const inviteRoutes = [];
export function registerInviteRoute(route) { inviteRoutes.push(route); }
export function inviteScene() {
  for (const route of inviteRoutes) {
    const target = route();
    if (target) return target;
  }
  return null;
}
