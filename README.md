# 💖 Glitter & Glam — Dress Up!

A girly dress-up game built entirely with **PixiJS**. Play cute minigames to
earn coins, unlock an ever-growing wardrobe of sparkly outfits, and strut the
red carpet in an animated Fashion Show judged against three rivals.

## Play

It's a fully static site — no build step. Serve the folder and open it:

```bash
npx serve .        # or: python3 -m http.server 8080
```

Works on desktop and mobile (touch-first, responsive portrait & landscape).

## The loop

1. **Minigames** (6 of them) earn coins:
   - ⭐ **Star Catch** — tap falling stars, complete linked constellations for
     a bonus, grab shooting stars, dodge storm clouds
   - 🃏 **Memory Match** — find 8 fashion pairs, speed bonus for fast clears
   - 🫧 **Bubble Pop** — the banner names a target colour; that colour scores
     big, other colours are safe but worth less
   - 🎵 **Runway Rhythm** — 3-lane tap-to-the-beat (keys 1·2·3) that speeds up
     through 7 speed levels
   - 👀 **Style Rush** — "find the Ruby Heels!" reaction rounds
   - 💎 **Encore** — repeat ever-longer gem sequences, 3 lives
2. **Coins** buy outfits in the **Wardrobe** (hair, dresses, shoes, hair deco,
   necklaces, bags and magic extras — fairy wings, heart halos, snow shimmer,
   glitter auras — all drawn procedurally in Pixi). Any item can be **tried
   on** before buying.
3. **Mythic items** can't be bought with coins alone: each has trials (reach a
   level, win runways, collect items, beat minigame scores) shown in the
   wardrobe; finishing them unlocks the price tag.
4. **My Look**: 10 skin tones, hair dye, eye colours, eye shapes, brows,
   lashes, smiles, lip colours, blush and details. Save up to 4 looks, shuffle
   an outfit, or **snap a photo** of your character to download.
5. **Lifetime earnings level you up**. Each level pays a coin bonus, unlocks
   rarer tiers and earns stylist titles from Style Newbie to Queen of Glam.
6. **Fashion Show**: you + 3 NPC rivals walk the red carpet; every judges'
   rating is out of 10.

## 👑 Style Battle (headline mode)

The big card on the home screen. You against 7 **Glam Squad** stylists:
recurring in-game characters with their own names, faces and signature looks,
always marked with a "GLAM SQUAD" ribbon. They are not real players.

1. **Lobby**: the squad walks into 8 booths, then a slot-machine reel spins
   and lands on the **theme** (27 of them: Royal Ball, Beach Day, Pop Star,
   Winter Wonderland, Y2K, Fairy Garden, Gothic Night, Candy Land, Mermaid
   Lagoon, Red Carpet, Cottagecore, Galaxy Dreams, Unicorn Dreams...) with a
   "Think: ..." hint and a 3-2-1.
2. **Dressing** (75 s, 90 s on your first battle): your own wardrobe plus a
   **battle rack** of free on-theme loaners (marked LOAN), so brand-new
   players can compete. A live THEME MATCH meter fills star by star, a
   stylist HINT wand (2-3 per battle) points at your best upgrade, and the
   last 10 seconds tick red. Tap READY to lock in early.
3. **Runway**: everyone walks toward the camera, poses and twirls; the crowd
   claps, cheers and flashes cameras harder for better looks. **Rate each
   rival 1-5 stars** while she walks. Then a final-votes grid covers anyone
   you missed.
4. **Results**: drumroll, podium for the top 3, your place and stars, coins
   for your place + theme match + "judge's eye" (voting like the crowd) + win
   streak + first win of the day, a ×2 rewarded video on CrazyGames only,
   and full standings with your record against each rival.

Theme fit is judged by tags each item gets automatically from its colours,
silhouette and pattern (`src/battle/themes.js`), so new catalog items work
without extra data. Rivals dress with a skill that tracks your own wardrobe
and recent results, so an engaged player wins roughly 40% of battles and
places top 3 most of the time. Winning a theme earns its **theme crown**
(collect all 27). A battle also counts as a runway show for daily challenges,
Mythic trials and rankings (rating = average stars × 2). Code:
`src/battle/` (the scene talks only to the Room in `room.js`, a local offline
room with bots; an online room can use the same interface).

**Daily**: an attendance calendar pays coins for each day in a row (a gift
item on day 7, one missed day is forgiven), plus three daily challenges with a
bonus for finishing all of them. **Rankings** show a medal and a league
position for every minigame (the rivals are in-game characters, not real
players) along with runway records.

**Saving**: progress is written to `localStorage` after every round, purchase
and outfit change, again whenever the tab is hidden or closed, and to a backup
key that is used if the main save is damaged. The save button on the home
screen gives a copyable save code for moving progress to another browser or
device.

**Accounts and world rankings (optional)**: the small server in `server/`
adds nickname accounts, cloud saves and real-player rankings. It is off unless
`ONLINE_API` is set in `src/config.js`; see `server/README.md`. Left empty, the
game has no accounts and makes no network requests.

🌙 **Night mode**: the moon button on the home screen switches the whole
boutique into a starry evening theme (crescent moon, deepened colors, brighter
sparkles); every scene keeps its hue identity, just after dark. Persisted with
the save.

## Desktop & portal readiness

- Global UI scale: the interface renders at 1× on phones and up to 2× on
  large screens, so nothing looks tiny on desktop; text re-rasterizes crisply.
- Keyboard controls on desktop: Runway Rhythm (arrows / D·F·J / 1-2-3) and
  Encore (arrows / 1-4); every game also plays with mouse or touch.
- Fully self-contained: no external requests (fonts, CDNs, analytics), no
  login, instant load — iframe-friendly for game portals. (The one exception
  is the CrazyGames SDK, loaded only on CrazyGames.)
- Audio starts only after a user gesture (autoplay-policy safe).
- **CrazyGames SDK v3** (`src/portal.js`): the SDK script is loaded
  dynamically *only* when the page runs on CrazyGames (hostname, referrer or
  ancestor origin contains "crazygames"; add `?portal=crazygames` to test
  locally). Everywhere else nothing is loaded and every call is a no-op.
  On the portal: `loadingStart/Stop` around boot, `gameplayStart/Stop` around
  every round, `happytime` on wins/records/level-ups, the portal's mute
  setting is respected, and game audio is muted while an ad plays.
- **Ads (portal only, always optional)**: a "▶ ×2" button on minigame and
  Fashion Show results pays the coins again after a fully watched rewarded
  video (`src/adui.js`; it only renders when an ad can be shown). Break ads
  are rare: only between rounds (Play again / Encore), never in the first
  2.5 minutes of a session, at most one every 3.5 minutes.
- **Cloud save on CrazyGames** (`src/cloudsave.js`): the save is mirrored to
  the CrazyGames data module (synced for logged-in CrazyGames players). On
  boot the copy with more lifetime progress wins; boot waits at most 1.5 s
  for the SDK, a later answer is reconciled when it arrives. The game's own
  account button is hidden on CrazyGames.
- Invites: `inviteLink(params)` / `getInviteParam(name)` use CrazyGames invite
  links on the portal and plain URL query parameters elsewhere.

## The first minute (new players)

New players skip the menu and get a quick, skippable guided start
(`src/scenes/onboarding.js`, state in `src/onboarding.js`):

1. **"Hi! I'm you!"** — pick a skin tone and a hairstyle (2 taps).
2. **Welcome gift** — open a present and pick a free dress (shown on
   mini versions of your character), then wear it.
3. **Runway debut** — tap the sparkles to fill the WOW meter (the crowd warms
   up on its own too, so nobody can lose), the judges hold up 9+ cards,
   *YOU WIN!*, +250 coins and the first level-up.
4. **Home screen** — a pulsing finger and "coins to spend!" sticker lead to
   the Wardrobe, which opens on an affordable accessory with a glow and a
   finger: try it on, buy it, confetti. That first purchase lands within
   about two minutes.

The daily reward and every other home-screen popup wait until the guided
start is finished (`registerPopupHold` in `src/features.js`). Saves that
already have progress never see it.

## Tech notes

- PixiJS v7.4.3 vendored at `vendor/pixi.min.js` (MIT).
- ES modules, no bundler. Scenes live in `src/scenes/`, minigames share a
  base class (`minigame.js`) that provides intro cards, countdowns, scoring,
  results and coin payouts.
- All art is Pixi `Graphics` (no image assets); sound is a tiny WebAudio synth
  (no audio assets).
- Sparkles, confetti, floating hearts and coin flights run through one shared
  particle layer (`src/effects.js`); a mini tween engine (`src/tween.js`)
  drives every animation. Day/night theming lives in `src/theme.js`.
