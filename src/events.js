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
//   'portal:ready'  {}                          CrazyGames SDK initialised (portal.js)
//   'ad:start'      { kind }                    'rewarded' | 'midgame' ad began (game audio muted)
//   'ad:end'        { kind, ok }                ad over; ok = watched to the end
//   'save:restored' { from }                    a richer cloud save replaced the local one ('cloud')
//   'onboard:step'  { step }                    first-session flow: 'intro'|'gift'|'runway'|'shop'
//   'onboard:done'  { skipped }                 first-session flow finished (first purchase) or skipped
//   (coins/items granted by the first-session flow use source 'onboard'; rewarded videos use 'ad')
//   'battle:start'  { room }                    a Style Battle scene opened (room: src/battle/room.js)
//   'battle:end'    { place, stars, avg, theme, field, won, score }  a Style Battle finished
//                   (it ALSO emits 'show:end' with mode: 'battle' and rating = avg stars x 2,
//                   so show counters/challenges count battles; coins use source 'battle')
//   'capsule:open'  { tier, id, rarity, dup, dust }  a Glam Capsule was opened (src/capsule.js)
//                   tier 'sparkle'|'royal'|'free'|'ad'; rarity 'common'|'rare'|'epic'|'legendary';
//                   dup = already owned (turned into `dust` Glitter Dust). New items: 'item:got' source 'capsule'
//   'capsule:exchange' { id, cost }             a capsule item bought with Glitter Dust ('item:got' source 'dust')
//   'capsule:set'   { set, bonus }              a whole capsule set completed (one-time Dust bonus)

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
