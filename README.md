# 💖 Glitter & Glam — Dress Up!

A girly dress-up game built entirely with **PixiJS**. Dress for a surprise
theme and battle 7 rival stylists on the runway, play cute minigames to earn
coins, collect an ever-growing wardrobe of sparkly outfits (plus capsule-only
and season-pass pieces), adopt a pet, run your own boutique, climb the weekly
style leagues and challenge your friends with a link.

Everything is drawn procedurally (Pixi `Graphics`, no image assets), effects use Web Audio,
music is bundled locally, and the whole game is playable offline.

## Play

It's a fully static site — no build step. Serve the folder and open it:

```bash
npx serve .        # or: python3 -m http.server 8080
```

Works on desktop and mobile (touch-first, responsive portrait & landscape).

## 🏠 The home screen

Your character stands on a sparkling pedestal (tap her for sparkles) with her
companion pet, framed by two button rails, with ONE "next goal" banner and the
mode cards underneath (`src/scenes/menu.js`):

- **Style Battle** is the hero card (pulsing halo, PLAY pill, live subtitle
  with your streak, wins and crowns, a "+120 FIRST WIN TODAY" ribbon).
  **Minigames** (×2 TODAY / STAR REWARD ribbon), **Wardrobe** (red badge =
  pieces you can afford right now) and **Fashion Show** sit under it: side by
  side tiles in portrait, a card stack beside the character in landscape.
- **Rails**: Daily, Glam Pass, League, Ranks and Friends on the left; Capsules,
  Boutique, Pets and Settings on the right. Every button is 44-50 px, has a
  short live label (`DAY 4`, `TIER 7`, `#3 GOLD`, `FREE!`, `+312`, `MOCHI`)
  and a pulsing red badge whenever something is claimable. Rails add rows,
  then columns, and the character shrinks to stay clear of them, so nothing
  overlaps from 360×640 phones to 1920×1080 desktops. Plug-in features add
  buttons with `registerSideButton()` (`src/features.js`) and land on the
  shorter rail.
- **Next goal** (`src/goals.js`): every feature proposes goals with an
  urgency score and the banner shows the most urgent one, re-checked every
  few seconds: something to claim now (daily gift, pass rewards, free
  capsule, league results, full boutique till, star reward: 90-100), then
  time-limited and care goals (last day of the league week, a hungry pet, a
  daily quest one step from done: 70-89), then close progress ("Pass tier 7
  is 40 XP away", "12 GP to reach Gold League!", "You can buy Ruby Heels!":
  45-69), then longer goals (saving up, next level, theme crowns, mythics).
  Tapping it goes straight there. After a first runway, the banner offers
  Coco's opening-day request until the player visits or ends the session.
  After styling a client, the next trip Home highlights an unfinished
  request by name and occasion, with the current card count.
- **Popups on arrival** (`registerMenuPopup`): at most one per visit, with the daily
  greeting first and other notices in priority order (boutique earnings, league
  results, last season's leftovers, "X overtook you!", earned pets and
  the capsule machine's new weekly set). Pass and Pets wait for a tap
  before showing their introductions. The free capsule opens directly
  from its button. Home uses a single short reward notice above the activity
  cards. On very small screens without space for that notice, the rail
  badges still show available rewards. Toasts can open the pass or league on
  Home and the game hub. Elsewhere taps go through to the controls beneath.
- **Cover Star** (COVERS camera button) lets you borrow studio looks for
  six illustrated magazine issues. Pick a dress, hairstyle and accessory,
  then tap the cover to switch poses. Saving an issue for the first time
  earns 35 coins. You can revisit or restyle any saved cover for free.
  The album stores your portrait and choices separately from your wardrobe.
- **Cover Quest** opens from any saved cover. Study and recreate three
  randomized outfits, with free peeks and no timer. Each issue awards a
  wardrobe piece on its first clear. Finish all six to earn Fairy Wings.
  Already own a prize? You receive 35 coins for it. Wear the new pieces
  straight from the result screen or keep them for later.
- Tap your stylist on the home screen to cycle through a wink, a wave and a cheer. Each pose lasts about a second.
- **Settings** (gear): sound, 🎵 music, 🌙 night mode, save code and (only
  when online play is configured, never on CrazyGames) the account.
- **Music** (`src/music.js`) plays [three CC0 disco and funk recordings by
  Fupi and Zane Little](vendor/music/CREDITS.md). Tap **Next** to switch
  tracks and save your preferred starting track. The playlist advances on its
  own without changing that preference. Playback is quieter at night and pauses
  in background tabs, during ads, when the portal requests silence and during
  Runway Rhythm and Encore. **Effects** and **Music** have separate switches.
  Audio loads after a player gesture, one track and one small effects pack at a time.

## The loop

1. **Minigames** (6 of them) earn coins:
   - ⭐ **Star Catch** — tap or swipe through falling stars and trace constellations for
     a bonus, grab shooting stars, dodge storm clouds
   - 🃏 **Memory Match** — find 8 fashion pairs, speed bonus for fast clears
   - 🫧 **Bubble Pop** — tap or swipe bubbles matching the banner’s colour and symbol. The target scores
     big, other colours are safe but worth less
   - 🎵 **Runway Rhythm** — 3-lane tap-to-the-beat (keys 1·2·3) that speeds up
     through 7 speed levels, with a drum beat and a visual pulse at the hit line
   - 👀 **Style Rush** — "find the Ruby Heels!" reaction rounds
   - 💎 **Encore** — repeat ever-longer gem sequences, 3 lives

   **Play Again** starts a replay with one short Ready cue. The first round
   still shows instructions and a full countdown.

2. **Coins** buy outfits in the **Wardrobe** (hair, dresses, shoes, hair deco,
   necklaces, bags and magic extras — fairy wings, heart halos, snow shimmer,
   glitter auras — all drawn procedurally in Pixi). Any item can be **tried
   on** before buying. Every card (and every card on the Style Battle rack)
   shows the real piece on a mini version of you: a portrait for hair and hair
   deco, the dress on your body, your feet in the shoes... (`src/thumbs.js`
   renders them a few per frame and caches them as textures).
3. **Mythic items** can't be bought with coins alone: each has trials (reach a
   level, win runways, collect items, beat minigame scores) shown in the
   wardrobe; finishing them unlocks the price tag.
4. **My Look**: 10 skin tones, hair dye, eye colours, eye shapes, brows,
   lashes, smiles, lip colours, blush and details. Save up to 4 looks, shuffle
   an outfit, or **snap a photo** of your character to download.
5. **Lifetime earnings level you up**. Each level pays a coin bonus, unlocks
   rarer tiers and earns stylist titles from Style Newbie to Queen of Glam.
6. **Fashion Show** puts you and three Glam Squad rivals on the red carpet.
   When the gold corners appear, tap the stylist or **Snap!** to take a
   portrait for the scorecard. Each shot adds 5 coins at the end, up to 20.
   You can also sit back and watch. Photos use only the game artwork and
   disappear when you leave. The judges still rate every outfit out of 10.

## 👑 Style Battle (headline mode)

The big card on the home screen. You against 7 **Glam Squad** stylists:
recurring in-game characters with their own names, faces and signature looks,
always marked with a "GLAM SQUAD" ribbon. They are not real players.

1. **Theme preview.** Local battles show the theme and styling hint up
   front. Take as long as you like to read them. **Let's battle!** opens
   the rack and starts the clock.
2. **Dressing** (75 s, 90 s on your first battle): your own wardrobe plus a
   **battle rack** of free on-theme loaners (marked LOAN), so brand-new
   players can compete. **Remix** keeps your dress and tries up to three
   changes from your wardrobe and loaners. **Undo** steps back through the
   last 20 edits until you lock in. Neither uses a hint. The three most recent
   categories keep their scroll positions. A live THEME MATCH meter fills star by star, a
   stylist HINT wand (2-3 per battle) points at your best upgrade, and the
   last 10 seconds tick red. Tap READY to lock in early.
3. **Runway.** Your look walks first. Rate rivals as they walk or tap
   **Vote grid** to see the remaining looks together. Tap a portrait to
   inspect the outfit and give 1–5 stars. Earlier votes count either way.
   **Done** ends voting even if you leave some looks unrated.
4. **Results**: drumroll, podium for the top 3, your place and stars, coins
   for your place + theme match + "judge's eye" (voting like the crowd) + win
   streak + first win of the day, a ×2 rewarded video on CrazyGames only,
   and full standings with your record against each rival. Everyone is
   ranked on the same number of votes (a vote nobody cast for a look counts
   as that look's rounded average), so the star totals on the podium always
   agree with the places.

Theme fit is judged by tags each item gets automatically from its colours,
silhouette and pattern (`src/battle/themes.js`), so new catalog items work
without extra data. Rivals dress with a skill that tracks your own wardrobe
and recent results, so an engaged player wins roughly 40% of battles and
places top 3 most of the time. Winning a theme earns its **theme crown**
(collect all 27). A battle also counts as a runway show for daily challenges,
Mythic trials and rankings (rating = average stars × 2). Code:
`src/battle/` (the scene talks only to the Room in `room.js`, a local offline
room with bots; `onlineroom.js` is the online room with the same interface).

**Live rooms (when a server is set up)**: with `ONLINE_API` set, every battle
after your first joins a live room on the server (`server/battle.js`): up to 8
real players dress for the same server-picked theme, walk the same runway and
rate each other, and every player sees the same results. Other people carry a
**REAL PLAYER** tag (signed-in players show their account name, guests get a
name like `Stylist#1234`); empty seats go to the Glam Squad, so a match starts
within ~15 s even when nobody else is online. No server, server unreachable or
full: the battle is an ordinary offline one. Connection lost mid-match: a
"Connection lost" toast, and the match finishes offline from where it was.
Deploy notes and the API: `server/README.md`.

## 💊 Glam Capsules (capsule machine)

The capsule button on the home screen opens a glittering capsule-toy
machine (`src/scenes/capsule.js`, logic in `src/capsule.js`). Turn the crank,
catch the capsule, tap it open: it shakes, cracks, and its glow climbs through
the rarity colours (mint Common, blue Rare, purple Epic, gold Legendary).
Legendary adds a screen flash, double confetti and a fanfare. The prize is
shown on your own character with **Wear it!** and **open another**.

- **Sparkle Capsule** 250 coins (about 2-3 minigame rounds). **Royal
  Capsule** 700 coins, Rare or better. A **free capsule every 4 hours**: the
  side button counts down and shows a red badge when it's ready. On
  CrazyGames only, up to 3 optional **bonus capsules a day** for a fully
  watched rewarded video.
- **Honest odds**: the Odds sheet lists every rate (Sparkle 60/30/8.5/1.5%,
  Royal 0/65/28/7%) and the rules. **Pity**: Epic or better within 10
  capsules, Legendary within 40, shown as live meters on the machine.
- **56 capsule-exclusive items** (`src/capsuleitems.js`, `src: 'capsule'`):
  never sold for coins. The wardrobe shows them with a capsule badge and
  rarity border, and its button leads to the machine (or to the item's set
  when it's out of season).
- **Seasonal sets**: the always-on Glam Classics plus one featured set per
  week (Moonlight, Mermaid Lagoon, Candy Pop, Fairy Garden, Sunset Starlet,
  Snow Princess), rotating every Monday: "THIS WEEK ONLY · 5 days left".
  Half of each rarity's drops come from the featured set.
- **Glitter Dust**: duplicates turn into Dust. The **Dust Exchange** sells
  any piece that is in the machine this week. Completing a set pays a
  one-time +200 Dust. A Sets album shows progress and when each set returns.
- Events: `capsule:open`, `capsule:exchange`, `capsule:set` (see
  `src/events.js`). `openCapsule('gift')` gives a free capsule from other
  features without touching the 4-hour timer.

## 👑 Glam Pass (free season track, Glam XP, quests)

The crown button on the home screen (badge = rewards and quests ready to
claim) opens the season panel (`src/pass.js` logic, `src/passui.js` screens).
Everything is free: nothing in it is sold for money.

- **Seasons** last 14 days and are computed from a fixed date (Mon 14 Dec 2026
  UTC), so every player shares the same season, quests and countdown. Four
  themes rotate: Starlight Gala, Pop Star Tour, Enchanted Masquerade, Tropical
  Getaway (a returning theme is an "Encore season"; pieces you already own pay
  coins instead).
- **Glam XP** from everything: each minigame round (more for better rounds and
  records), Style Battles and Fashion Shows (more for higher places), the
  first home-screen visit of the day, capsule opens, new styles bought, level-ups
  and quests. A ×1.5 catch-up boost helps players far behind the season pace.
  XP toasts slide in after rounds (tap one to open the pass).
- **30 tiers**, two rows. The free row pays coins, Sparkle capsules, Glitter
  Dust, pass-only outfit pieces and stylist titles. The **Golden Row** (more
  coins, the season's star gown, more pieces and titles) unlocks by finishing
  6 weekly quests in the season, never by paying. After tier 30, an Encore Gift
  every 600 XP. The track is a horizontal scroller (drag, wheel or arrows) with
  claim animations, Claim all, and a showcase of your character in the next
  piece.
- **32 pass-exclusive items** (`src/passitems.js`, `src: 'pass'`, 8 per theme):
  never for sale. The wardrobe shows this season's pieces with a "Glam Pass
  reward" badge that opens the pass.
- **Stylist titles** (4 per theme, legend titles in gold) show as a ribbon
  under your character on the home screen; pick one on the Titles tab.
- **Quests**: 5 weekly quests (new every Monday 00:00 UTC, e.g. Win 3 Style
  Battles, Score 500 in Star Catch, Open 2 capsules, Wear a full pink outfit)
  and 3 daily quests (new at local midnight). Finished quests you forget to
  claim are paid when they reset.
- **Season end**: rewards reached but not claimed stay claimable for 3 days
  (a home-screen popup offers Claim all). Open Pass to see the season reveal.
- Events: `pass:xp`, `pass:tier`, `pass:claim`, `pass:quest`, `pass:gold`,
  `pass:title`. API: `addXp(n, reason)`, `passSummary()`, `equippedTitle()`.
  `toast(text, { icon, color, sub, bar, onTap })` in `src/toast.js` is a
  global notice any feature can use.

## 🏆 Weekly Style Leagues

The shield button on the home screen ("#4 GOLD") and the badge next to the
level pill open your league (`src/league.js` logic, `src/leagueui.js`
screens). Every week (Monday 00:00 UTC) you race 19 other stylists in a group
of 20 for **Glam Points (GP)**.

- **Tiers**: Bronze, Silver, Gold, Pink Diamond, Ruby, Crystal, Mythic Glam
  (each with its own shield: crowns from Gold, wings from Pink Diamond, light
  rays and a rainbow on the top tiers).
- **Glam Points** from everything you play: minigame rounds (more for better
  rounds and records), Style Battles and Fashion Shows (more for higher
  places) and Glam Pass quests. Your first 3 rounds each day count ×2.
- **Zones**: the top 5 move up a tier (green zone), the bottom 5 move down
  (red zone; nobody drops out of Bronze). In Mythic Glam the top 5 are
  champions with a ×1.5 reward.
- **The rivals** are in-game stylists (the Glam Squad plus league regulars,
  each with her own face, tagged GLAM SQUAD; never presented as real people).
  Their points grow through the week in play sessions at different paces
  (steady, early birds, weekend warriors, last-minute sprinters), seeded by
  the week and your save, and scaled to your own recent weeks so the race
  stays close.
- **Toasts** after each round: "+44 Glam Points · 12 to pass Coco", "You
  passed Bella!", "Promotion zone!". Coming back to the home screen after a
  while: a "Bella overtook you!" popup with the rivals zooming past you, and
  a last-day push when you are near a zone line.
- **Week end**: a results popup with the promotion (flash, new shield,
  confetti, fanfare) or demotion animation, the final top 3, and the tier
  reward: coins for every place, Glitter Dust for #1-3 and a free Glam
  Capsule for #1. A reward that was never collected is still paid.
- **Online** (server set up and signed in): the server keeps real league
  groups (`server/league.js`); real players replace rivals and are tagged
  REAL PLAYER. Offline and on portals without the server, everything works
  with the rival stylists only.
- Events: `league:points`, `league:rank`, `league:end`, `league:claim`. API:
  `addPoints(n, reason)`, `myStanding()`, `standings()`, `leagueState()`.

## 🛍️ My Boutique & 🐾 Pets

**Style Requests** lets you dress eight Glam Squad stylists for events
like a cupcake shop opening or a rooftop stargazing party. Match the picture
tags on a dress, hair accessory and bag to the customer's wishes. Each rack
has multiple solutions, free hints and no timer. Missing tags stay visible.
Once the look fits, compare it with another solution using **Remix** and
**Undo**. The first successful look for each customer earns 35 coins and a
thank-you card with the outfit you chose. Choose between two upcoming events
when at least two customers are waiting. Complete the album to earn the
wearable Heart Halo, or 100 bonus coins if you own it. You can restyle any
card for free. The plug-in and puzzles live in `src/requests/`.

**Duo photo** on an earned card lets you pose together, try matching
outfits and pick one of six backdrops. **Snap photo** saves one picture per
client as outfit and pose choices. The game draws it again when you return.
Retaking only replaces the previous picture when you confirm. No camera,
upload or wardrobe changes are involved. Loan pieces stay in the Boutique.

**My Boutique** (shop button on the home screen, `src/boutique.js` logic,
`src/scenes/boutique.js` scene): a storefront with a chasing-bulb sign,
striped awning and your **saved looks on mannequins** in the window. NPC
shoppers stroll in, the door bell rings, the cash register dings "Sold!" and
they leave with a bag; tap shoppers with a coin bubble for a small tip (20 a
day).

- The till fills while you're away: **+N coins/hour** from styles owned,
  the outfit you wear, each mannequin (more for a stylish saved look), the
  shop window level and a happy companion pet (+10%). The breakdown is shown.
- The till holds **4 hours** (Storage upgrades: up to 8 h), so short visits
  a few times a day pay best. The side button shows the till (`+312`,
  `FULL!` with a red badge).
- **Welcome back** popup on a new visit: "Your boutique earned 312 coins
  while you were away", a count-up, coin rain, and an optional rewarded
  **×2** on CrazyGames only. The first one (after 3 rounds) introduces the
  shop with a 50-coin welcome till.
- Upgrades for coins: Shop Window (+20% per level, 5 levels), Storage
  (+1 h, 4 levels), Mannequins (up to 4, each shows saved look 1-4; a
  "Dress my mannequins" button opens My Look while one stands empty).
- Clock guard: a clock moved backwards earns nothing until real time catches
  up (a rollback of more than 36 h restarts the timer); a jump forward only
  fills the till to its cap.

**Pets** (paw button, `src/pets.js` drawing + logic, `src/scenes/pets.js`
Pet Parlor): kitten, puppy, bunny, fox, penguin, panda, unicorn and baby
dragon, all drawn procedurally (idle bob, blinking, tail wag, happy hop,
sad face with a tear when neglected).

- **Getting them**: open Pets for a free starter (kitten, puppy or bunny).
  **Maybe later** keeps those choices free in the Pet Parlor. Other sources
  include the Pet Shop for coins (500-1800) and milestones (panda at a 7-day
  daily streak, unicorn at Level 6). Every Glam Capsule has a 6%
  bonus chance (Royal 12%) to hatch a pet you don't have yet, and the baby
  dragon only hatches there (the odds are shown in the parlor).
- **Daily care**: happiness drops 20 a day. Feed once a day (a treat flies
  into her mouth) and pat her 6 times (on the home screen too). Doing both is
  a care day: +30 coins (first one each day), and pets grow baby, then teen
  (3 care days, +100 coins), then grown-up (7, +250 coins). They get bigger
  with a ribbon collar, then a gold heart-tag collar. Pets never run away.
- **Accessories** for coins, wearable by any pet: bow, daisy clip, cozy
  scarf, heart shades, star clip, tiny crown. Tap the name tag to rename.
- The **companion** (Walk me!) stands beside you on the home screen (with a
  "yum?" or "pat!" bubble when she wants care), trots down the Fashion Show and
  Style Battle runways with you, and waits outside the boutique.
- Events: `boutique:collect`, `boutique:upgrade`, `boutique:tip`,
  `pet:adopt`, `pet:care`, `pet:grow`, `pet:equip` (see `src/events.js`).
  `petForCharacter(ch)` adds the companion beside any character, and
  `drawPet(kind, opts)` draws any pet.

## Bestie Sync

Tap **SYNC** on the home screen. Choose between two full looks five times,
from dress to finishing touch. Pass the phone with the outfit hidden or send
a friend the invite link. They get the same choices in the same order. Both
looks then appear together on the runway with a count of matching picks.
Share the reveal to send the result back, or start a new round.

- All pieces are previews. No ownership, currency or account is required.
- The eight-character `sync` code contains a version, deal seed, first picks,
  optional second picks and check digit. Picks are hidden in the UI but
  anyone with the link can decode them. There are no names or live connections.
  Each device renders the looks on its local avatar.
- Keep the v1 pairs in `src/twins/deck.js` stable for old invites. The plug-in
  uses the portal invite API and registers a startup route in `src/features.js`.
  Completing five choices emits `sync:complete` with the player number.

## 💌 Friends & Sharing (challenge links, look codes, Photo Booth)

Viral loops with no server: everything lives in the link or the code
(`src/viral/`). Only the outfit, a theme, a score and the stylist name are
encoded (about 40 characters, base64url, checksummed).

- **Challenge a friend**: Style Battle results and the Fashion Show
  ("Challenge!" sticker) make a link. On CrazyGames it is a portal invite link,
  elsewhere a `?ch=` URL. Opening it shows a splash ("Mia challenges you!
  Beat 8.7 ★ in Royal Ball") with her look, then a Style Battle in that theme
  with her as a rival scored at her rating. Beat her for +120 coins and a
  "You beat Mia's look!" stamp, then "Send it back!" (or "Rematch!"). The link
  works for brand-new players too: it skips the guided start, which picks up
  again afterwards.
- **Look codes** (`GG-…`): "My look code" in the FRIENDS hub (heart button
  on the home screen). Anyone can paste one into "Add a friend" to see the
  look, heart it (once a day per friend) or battle it. Friends are saved on
  this device only (up to 24).
- **Photo Booth**: pick a pose (wave, hands on hips, peace, yay…), a backdrop
  (or the challenge theme), drag and resize stickers, pick a frame, then SNAP.
  The share card shows the game title and can be shared (Web Share), copied as
  a challenge link, or saved as a PNG where the browser allows it.
- **Stylist name**: a "Sign it" box on every share sheet (or the FRIENDS
  hub), filtered with a client-side word list and never a real name. It signs
  your links and cards.
- Rewards: +30 coins for the first share each day, +15 for the first heart
  each day (not during the guided start). Copying uses the clipboard inside the
  tap, with a press-and-hold text box as the fallback.
- Decoding is defensive: size limits, checksum, unknown items dropped, names
  re-filtered. Links are read once, then removed from the address bar.
- Events: `challenge:start`, `challenge:end`, `share:sent`, `friend:add`,
  `friend:heart`, `social:name`, `photo:snap`. APIs: `challengeLink()`,
  `lookLink()`, `stylistName()` (`src/viral/social.js`), `buildCard()` /
  `cardCanvas()` (`src/viral/card.js`), `createCharacter(..., { pose })`, and
  `createLocalRoom({ challenger })` for a fixed-look rival.

## ⭐ Minigame mastery & "one more round"

Every minigame round ends on a results panel built to send her straight back
in (`src/results.js`, logic in `src/mastery.js`):

- **Giant PLAY AGAIN** (Enter / Space on desktop), with Games and Wardrobe
  underneath (the Wardrobe button shows how many pieces she can buy now).
- **Near-miss messaging**: "Sooo close!", "Best: 700 · you're 60 away!", or
  "You beat your old best by 85!".
- **Next unlock**: "68 more coins to unlock Ruby Heels" with a bar that fills
  from the coins before the round to now. The goal is the cheapest piece she
  can't afford yet (favouring the categories she owns least) and stays the
  same until she buys it; tapping it opens the Wardrobe with it tried on.
- **Mastery stars**: 1-3 stars per game by score (thresholds in
  `STAR_SCORES`), popping in one by one, plus "40 more points for 2 ★". The
  star total (max 18) pays one-time rewards at 2, 4, 6, 9, 12, 15 and 18 stars:
  coins, Glitter Dust and gift Glam Capsules. The game hub shows each game's
  stars, best score and a NEW ribbon. Its star track opens the full reward
  list, and any rewards she has reached are paid when she opens the hub.
- **Daily Featured Game**: one game a day pays ×2 coins. It is chosen from the
  local date, so every game takes its turn once every 6 days. The hub card and
  the home-screen Minigames card wear a "×2 TODAY" ribbon.
- **Warm-up first round**: the first play of each game is gentler, and the
  intro card says so:
  - Star Catch: slower stars, fewer clouds, more gems.
  - Memory: a free 2-second peek at every card.
  - Bubble Pop: fewer thorns, more of the target colour.
  - Runway Rhythm: wider timing windows and a gentler speed ramp.
  - Style Rush: starts with 4 big cards.
  - Encore: slower playback.
- **Juice** (`src/juice.js`): each streak hit plays a note one step higher.
  Milestones get a big call-out ("×10 COMBO!", "×5 STREAK!", "×3 IN A ROW!",
  "×3 FLAWLESS!"), an arpeggio and a small screen shake. Memory adds "LUCKY!" and
  "PERFECT GAME!", and Encore adds "PERFECT!" for each clean round. The best
  streak is shown on the results panel.
- XP and league toasts wait until the stars have popped in. On wide screens the
  panel uses two columns so it stays readable.
- Events: `mastery:star`, `mastery:reward`. `game:end` also carries `stars`,
  `newStars` and `featured`. Subclasses of `MinigameScene` can read `this.easy`
  and call `this.hitStreak(n, opts)`.

## 📅 Daily, rankings, saving, night mode

**Daily**: an attendance calendar pays coins for each day in a row (a gift
item on day 7, one missed day is forgiven), plus three daily challenges with a
bonus for finishing all of them. **Rankings** (medal button) show a medal and
a league position for every minigame (the rivals are in-game characters, not
real players) along with runway records.

**Daily Puzzle** appears after you collect the daily gift. Every local day
brings a new picture of your character in a themed outfit. Tap two tiles or
drag one onto another to swap them. Correct tiles stay in place. Peek at
the full picture whenever you like. The 3×3 and 4×4 boards award 40 and 60
coins respectively on the first solve each day. Replay either board to
improve your move count. Switching sizes keeps both boards in progress
until you leave the puzzle.

**Saving**: progress is written to `localStorage` after every round, purchase
and outfit change, again whenever the tab is hidden or closed, and to a backup
key that is used if the main save is damaged. Settings → Save code gives a
copyable code for moving progress to another browser or device. Every feature
keeps its own namespace in the save (`ext(key, defaults)` in `src/save.js`),
created lazily, so old saves always load.

🌙 **Night mode** (Settings): the whole game switches to a starry evening
theme (crescent moon, deepened colors, brighter sparkles, plum scene
transitions); every scene keeps its hue identity, just after dark. Persisted
with the save.

## 💰 Economy at a glance

Coins come from everything, so the first hour has a reward every minute or
two, while the catalog, capsules and seasons keep long-term goals:

| Earn | Coins |
| --- | --- |
| Minigame round | about 80-170 (×2 for the Daily Featured Game, ×2 for the first 3 rounds ever) |
| Style Battle | 65-260 by place + theme match (up to 80) + judge's eye (up to 40) + win streak + 120 for the first win of the day |
| Fashion Show | 40-300 by place + up to 150 for style and 20 for photos |
| Style Requests | 35 per new card + Heart Halo or 100 coins for the full album |
| Level-up | 100 + 50 × level (levels come from lifetime coins earned) |
| Daily | about 40-210 a day (more at higher levels; a gift item on day 7) + challenges 60-110 each + a bonus for all three |
| Boutique | about 20-200 an hour while away (till holds 4-8 h) + tips |
| Glam Pass, quests, leagues, mastery stars, pets, sharing | coins, Glitter Dust and gift capsules |

| Spend | Coins |
| --- | --- |
| Wardrobe | 45-230 at levels 1-2, up to ~3,400 by level 10, then 9,000-60,000 showpieces; Mythics also need trials |
| Glam Capsules | 250 (Sparkle) / 700 (Royal); free every 4 h |
| Pets | 500-1,800; accessories 150-900 |
| Boutique upgrades | 400-4,000 |

A new player starts with 120 coins. Completing the debut earns 250 and
reaching level 2 adds another 200. Players can keep all 570 coins, shop
for pieces, or adopt an affordable pet.

## 🌐 Online server (optional)

The small Node server in `server/` (no dependencies) adds nickname accounts,
cloud saves, real-player world rankings, real league groups and **live Style
Battle rooms**. It is off unless `ONLINE_API` is set in `src/config.js` (or
`?api=http://localhost:8787` on a localhost page); left empty, the game has no
accounts and makes no network requests. Deploy steps, settings, limits and the
full API: `server/README.md`. Real people are always tagged **REAL PLAYER**;
the Glam Squad and league regulars are always tagged **GLAM SQUAD**. The game
never shows an "online players" count.

## Desktop & portal readiness

- Global UI scale: the interface renders at 1× on phones and up to 2× on
  large screens, so nothing looks tiny on desktop; text re-rasterizes crisply.
- Keyboard controls on desktop: Runway Rhythm (arrows / D·F·J / 1-2-3) and
  Encore (arrows / 1-4); every game also plays with mouse or touch.
- Fully self-contained: no external requests (fonts, CDNs, analytics), no
  login, instant load — iframe-friendly for game portals. (The one exception
  is the CrazyGames SDK, loaded only on CrazyGames.)
- Audio starts only after a user gesture (autoplay-policy safe). The unlock
  listens to touchend/click too (iOS) and the context is resumed after a phone
  call or tab switch.
- Arrow keys, space and the mouse wheel never scroll the host page around the
  game iframe. `gameplayStart/Stop` are paired and idempotent, and leaving a
  round mid-way (close button, scene change) always sends `gameplayStop`.
- A minigame round pays full coins up to 1.4× its 3-star score; points beyond
  that pay a quarter, so an auto-clicker can't flood the economy.
- **CrazyGames SDK v3** (`src/portal.js`): the SDK script is loaded
  dynamically *only* when the page runs on CrazyGames (hostname, referrer or
  ancestor origin contains "crazygames"; add `?portal=crazygames` to test
  locally). Everywhere else nothing is loaded and every call is a no-op.
  Boot uses `loadingStart/Stop`. Play starts when a round or creative editor
  is ready. New players start in the interactive studio. Returning players
  can browse Home, Daily and Friends before the first `gameplayStart`.
  Wardrobe starts on entry, pauses behind its blocking panels and stops
  on exit. Changing clothes, rotating the phone or losing focus doesn't
  start a new session. Wins, records and level-ups trigger `happytime`.
  The game respects portal mute settings and mutes audio during ads.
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

Run `node --test tests/*.test.mjs` with Node 22.7+ for the full suite,
including delayed SDK startup, cloud saves, ad muting and rewarded ads
against a local SDK mock.

**CrazyGames release checklist**

- Upload the folder as an HTML5 game; `index.html` is the entry point. Keep
  `ONLINE_API` empty unless the server is deployed with
  `ALLOWED_ORIGINS=https://crazygames.com,https://*.crazygames.com`.
- With Python Playwright and Chromium available, run `python3 tests/portal-browser.py`
  for a local regression with a mock SDK. Use the CrazyGames preview for
  real SDK checks including loading events at boot, gameplay start/stop,
  rewarded ×2 buttons only after a full video, break ads only between rounds,
  mute setting respected, cloud save restoring on a second browser.
- Rewarded videos are always optional and only exist where the SDK says an ad
  can be shown; the game never asks for money.

## The first minute (new players)

New players enter the studio directly. **Skip** is available throughout
styling and the playable part of the runway. On CrazyGames the studio
reports gameplay as soon as the controls are ready and loading ends.

1. **The mirror.** Choose a skin tone and hair, tap the model for a pose, or
   try a complete look with **Mix it!**. Mixing keeps the chosen skin tone,
   any manually selected hair and a pinned accessory.
2. **Your free outfit.** Tap a dress or hair accessory to preview a pair.
   Pick a different piece or go back to change hair. **Wear both!** keeps
   the final pieces for free. The studio remembers unfinished choices across
   reloads without adding preview items to the wardrobe.
3. **Runway debut.** Swipe through the five stars in either direction or
   tap them in any order. Each one adds 0.2 to the score, up to 10.0.
   Eight seconds of inactivity advances to judging. Everyone earns the same
   coin prize and gets a snapshot of their outfit in the first free look
   slot, if available. Existing looks are never overwritten.
4. **Choose what to do next.** Style Coco for her cupcake shop opening,
   try an affordable piece in the Wardrobe, or go Home. No purchase or ad
   is required. The Boutique plug-in provides the Coco button through
   `registerDebutAction`.

The first trip Home stays free of automatic popups, including after a
request. Daily gifts are available through **Daily** throughout that session.
The automatic greeting waits for a later session or another day. Other
notices resume after a completed activity and that first visit, or on reload.
Returning players with progress bypass the studio. Older saves waiting for
a first purchase keep their existing rewards and go straight Home.

## For developers: plugging in a feature

- `src/plugins.js` imports every feature module once (one line each).
- `src/features.js`: `registerSideButton`, `registerMenuPopup`,
  `registerFeatureInit`, `registerPopupHold`, `registerDebutAction`, `registerRequestPhoto`.
- `src/goals.js`: `registerGoal({ id, check() })` returns
  `{ score, title, sub, icon, color, progress, go(scene) }` for the home
  screen's next-goal banner (urgency bands are documented in the file).
- `src/events.js`: `on(evt, fn)` / `emit(evt, data)`; every event any feature
  emits is listed in its header (coins, items, rounds, battles, capsules,
  pass, league, boutique, pets, sharing, onboarding, ads).
- `src/save.js`: `ext(key, defaults)` for a feature's own save namespace,
  `earnCoins(n, { source })`, `spendCoins(n)`, `ownItem(id, source)`,
  `persist()`.
- UI kit: `src/ui.js` (`makeButton`, `makePanel`, `iconButton`, `makeIcon`,
  `textStyle`, `PALETTE`), `src/effects.js`, `src/tween.js`, `src/toast.js`
  (`toast()`, `holdToasts()` around big reveals), `src/sound.js` (`Sfx`),
  `src/theme.js` (`isNight`, `nite`).

## Tech notes

- PixiJS v7.4.3 vendored at `vendor/pixi.min.js` (MIT).
- ES modules, no bundler. Scenes live in `src/scenes/`, minigames share a
  base class (`minigame.js`) that provides intro cards, countdowns, scoring,
  results and coin payouts.
- All art uses Pixi `Graphics`. Canvas reuses vector paths for static
  character geometry. WebGL uses Pixi's own batches. Include `vendor/music/`
  in static deployments for the soundtrack and recorded Web Audio effects.
- Scene changes use two moving panels in `src/curtain.js`. Live try-ons
  trigger `src/glamfx.js` through `look:change`. Reduced motion uses a
  short fade and simplifies celebrations. Fashion Show attaches its
  optional portrait controls through `show:start` in `src/runwayphotos.js`.
- Sparkles, confetti, floating hearts and coin flights run through one shared
  particle layer (`src/effects.js`); a mini tween engine (`src/tween.js`)
  drives every animation. Day/night theming lives in `src/theme.js`.
