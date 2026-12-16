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
//
//   registerFeatureInit(fn)
//       Run once at startup, after the save is loaded (listen to events here).
//
//   registerPopupHold(fn) / popupsHeld()
//       fn() returns true while NO home-screen popup may open (e.g. during the
//       first-session onboarding). The menu's daily greeting honours it too.

export const sideButtons = [];
export const menuPopups = [];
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

/** Show the queued menu popups one after another (called by MenuScene). */
let popupBusy = false;
export function runMenuPopups(scene) {
  if (popupBusy || popupsHeld()) return;
  const shown = new Set(); // each popup at most once per visit to the menu
  const next = () => {
    if (!scene.root || scene.root.destroyed) { popupBusy = false; return; }
    const p = menuPopups.find((d) => { try { return !shown.has(d.id) && d.ready(); } catch (e) { return false; } });
    if (p) shown.add(p.id);
    if (!p) { popupBusy = false; return; }
    popupBusy = true;
    let finished = false;
    const done = () => { if (finished) return; finished = true; setTimeout(next, 250); };
    try { p.open(scene, done); } catch (e) { console.warn('[features] popup', p.id, e); done(); }
  };
  next();
}
