// Tiny game-wide event bus. Features (pass, leagues, quests, pets...) listen
// here instead of editing the scenes that cause the events.
//
// Events emitted by the core game (payloads are plain objects):
//   'coins:earned'  { n, source }               any coins added through earnCoins()
//   'coins:spent'   { n }
//   'look:change'  { model, height, id }         changed a live try-on preview
//   'item:got'      { id, source }              'shop' | 'daily' | 'capsule' | 'pass' | ...
//   'puzzle:solved'                            daily picture puzzle completed
//   'cover:quest'  { index, items, coins }      first clear of an issue's three looks
//   'cover:saved'  { id, first }                magazine issue saved or restyled
//   'game:end'      { gameId, score, coins, isRecord }   a minigame round finished
//   'show:start'    { scene }                   attach the camera for this Fashion Show
//   'show:end'      { rating, place, won, field, theme }  a fashion show finished
//   'scene:mounted' { scene }                   any scene was built (scene.constructor.name)
//   'menu:built'    { scene }                   the home screen finished building
//   'level:up'      { lv, reward }
//   'portal:ready'  {}                          CrazyGames SDK initialised (portal.js)
//   'audio:unlock'  {}                          first audio gesture or resume after suspension
//   'audio:mute'    { muted }                   combined portal and ad mute changed
//   'music:track'   { title }                   selected soundtrack changed
//   'ad:start'      { kind }                    'rewarded' | 'midgame' ad began (game audio muted)
//   'ad:end'        { kind, ok }                ad over; ok = watched to the end
//   'save:restored' { from }                    a richer cloud save replaced the local one ('cloud')
//   'onboard:step'  { step }                    first-session flow: 'intro'|'gift'|'runway'|'shop'
//   'onboard:done'  { skipped }                 first-session flow finished (first purchase) or skipped
//   (coins/items granted by the first-session flow use source 'onboard'; rewarded videos use 'ad')
//   'battle:dressing' { ui }                    attach tools for this dressing phase
//   'battle:edit'   { ui, previous, undo }       one outfit change, including a whole remix
//   'battle:start'  { room }                    a Style Battle scene opened (room: src/battle/room.js)
//   'battle:end'    { place, stars, avg, theme, field, won, score, realPlayers }  a Style Battle finished
//                   (realPlayers = other real people in an online room, 0 offline; src/battle/onlineroom.js)
//                   (it ALSO emits 'show:end' with mode: 'battle' and rating = avg stars x 2,
//                   so show counters/challenges count battles; coins use source 'battle')
//   'capsule:open'  { tier, id, rarity, dup, dust }  a Glam Capsule was opened (src/capsule.js)
//                   tier 'sparkle'|'royal'|'free'|'ad'|'gift'; rarity 'common'|'rare'|'epic'|'legendary';
//                   dup = already owned (turned into `dust` Glitter Dust). New items: 'item:got' source 'capsule'
//   'capsule:exchange' { id, cost }             a capsule item bought with Glitter Dust ('item:got' source 'dust')
//   'capsule:set'   { set, bonus }              a whole capsule set completed (one-time Dust bonus)
//   'pass:xp'       { n, reason, xp, tier }     Glam XP added (src/pass.js addXp(); n after catch-up boost)
//   'pass:tier'     { tier, season }            a new Glam Pass tier was reached
//   'pass:claim'    { tier, row, reward }       a pass reward claimed (row 'free'|'gold'|'encore')
//   'pass:quest'    { id, kind, scope }         a weekly ('week') or daily ('day') quest was completed
//   'pass:gold'     { season }                  the Golden Row was unlocked (6 weekly quests)
//   'pass:title'    { id }                      a stylist title was earned or equipped (id null = none)
//   (pass items/coins use source 'pass'; on-screen notices: toast(text, opts) in src/toast.js)
//   'league:points' { n, reason, gp, rank, tier }  Glam Points added to this week's Style League (src/league.js)
//   'league:rank'   { rank, prev, tier, passed }  the player's league place changed (passed = names overtaken)
//   'league:end'    { week, tier, newTier, rank, result, reward }  a league week finished ('up'|'down'|'stay')
//   'league:claim'  { week, coins, dust, capsule, quiet }  week-end reward paid (coins source 'league')
//   'boutique:built' { scene, width }          room for a Boutique activity beside Back
//   'boutique:styled' { id, first, item, coins } a Glam Squad thank-you card saved or restyled
//   'boutique:collect' { coins, doubled }       My Boutique's till emptied (src/boutique.js; coins source 'boutique')
//   'boutique:upgrade' { kind, lv }             kind 'window'|'storage'|'manq'
//   'boutique:tip'  { coins }                   a shopper's tip tapped in the boutique scene
//   'pet:adopt'     { kind, source }            a new pet (src/pets.js); source 'starter'|'shop'|'milestone'|'capsule'
//   'pet:care'      { kind, action, hap }       daily care done: action 'feed'|'play'
//   'pet:grow'      { kind, stage }             a pet grew up (1 teen, 2 grown-up)
//   'pet:equip'     { kind }                    the companion pet changed (pet care coins use source 'pets')
//   'challenge:start' { from, theme, rating }   a friend's challenge link was accepted (src/viral/challenge.js)
//   'challenge:end' { from, beat, mine, theirs, theme, coins }  a challenge battle finished (coins source 'challenge')
//   'share:sent'    { kind, method, coins }     a link/code/photo was copied or shared (kind 'challenge'|'look'|'photo')
//   'friend:add'    { name, from }              a look code or link added a friend card (from 'challenge'|'link'|'code')
//   'friend:heart'  { name, hearts, coins }     a friend's look was hearted (share/heart coins use source 'social')
//   'social:name'   { name }                    the stylist name changed (src/viral/social.js stylistName())
//   'photo:snap'    { pose, backdrop, frame, stickers }  a Photo Booth picture was taken
//   'sync:complete' { player }                  finished five Bestie Sync picks (1 or 2)
//   'mastery:star'  { gameId, stars, prev, total }  a minigame earned new mastery star(s) (src/mastery.js)
//   'mastery:reward' { at, reward, capsule }    a star-total reward was paid (coins source 'mastery';
//                   capsule = openCapsule('gift') result or null). 'game:end' also carries
//                   stars (this game's 0-3), newStars and featured (today's x2 coins game)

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
