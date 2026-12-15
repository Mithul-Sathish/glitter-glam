// Tiny game-wide event bus. Features (pass, leagues, quests, pets...) listen
// here instead of editing the scenes that cause the events.
//
// Events emitted by the core game (payloads are plain objects):
//   'coins:earned'  { n, source }               any coins added through earnCoins()
//   'coins:spent'   { n }
//   'item:got'      { id, source }              'shop' | 'daily' | 'capsule' | 'pass' | ...
//   'game:end'      { gameId, score, coins, isRecord }   a minigame round finished
//   'show:end'      { rating, place, won, field, theme }  a fashion show finished
//   'scene:mounted' { scene }                   any scene was built (scene.constructor.name)
//   'menu:built'    { scene }                   the home screen finished building
//   'level:up'      { lv, reward }

const handlers = {};

export function on(evt, fn) {
  (handlers[evt] || (handlers[evt] = [])).push(fn);
  return () => off(evt, fn);
}

export function off(evt, fn) {
  const list = handlers[evt];
  if (list) { const i = list.indexOf(fn); if (i >= 0) list.splice(i, 1); }
}

/** Call every listener; one failing listener never breaks the game. */
export function emit(evt, data = {}) {
  const list = handlers[evt];
  if (!list) return;
  for (const fn of list.slice()) {
    try { fn(data); } catch (e) { console.warn('[events]', evt, e); }
  }
}
