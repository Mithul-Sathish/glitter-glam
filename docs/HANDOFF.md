# Handoff: Glitter & Glam — Dress Up!

This file has everything a new coding assistant needs to continue the project.
Read it, then `README.md`, which covers every feature and the developer guide.

## Goal

Ship this browser dress-up game on **CrazyGames** and have it pass their retention review. An earlier attempt was rejected for poor retention.

- **Audience:** mostly girls aged 8–14, many playing on phones.
- **Priorities:** it must make players want to come back, be cute and likable, and never break.

## Where things stand

- **Repo:** `Mithul-Sathish/glitter-glam`.
  - The work is on branch `claude/fervent-thompson-l3ac0k`.
  - Pull request #3 into `main` is open but not merged yet.
- **Playable build:** a private Claude artifact, so the next assistant can't open it. To play locally, run any static server from the repo root (see "Run and test").
- **Status:** everything listed below is built and passes the tests. Nothing has been checked on the real CrazyGames SDK yet; all SDK testing used a mock.

## Tech stack and architecture

- **No build step.** The game is plain ES modules plus a vendored **PixiJS 7.4.3 legacy build** (`vendor/pixi.min.js`, global `PIXI`). The legacy build has a Canvas fallback when there is no WebGL. Do not swap it for the non-legacy build.
- **Art and effects are code.** There are no image files. Art uses procedural Pixi `Graphics` and effects use Web Audio. The soundtrack uses two locally bundled CC0 recordings in `vendor/music/` (see its `CREDITS.md`). The font is Fredoka in `vendor/fonts`, under the OFL licence.
- **Boot:** `index.html` → `src/main.js`.
  - It waits for the fonts and the portal SDK, then shows the onboarding scene for new saves and `MenuScene` for everyone else.
  - Boot errors are shown on the splash screen through `window.__bootFail`.
- **Scenes** are classes with `build(W, H)`. Draw into `this.root`, and switch scenes with `G.go(SceneClass, params)`.
  - `G` lives in `src/game.js`.
  - `G.S` is the UI scale; `G.W` and `G.H` are the logical size.
- **Plug-in features.** Each feature is its own module, imported once in `src/plugins.js`. Features hook in through:
  - `src/features.js`:
    - `registerSideButton`
    - `registerMenuPopup`: a queue that shows at most one automatic popup per menu visit
    - `registerFeatureInit`
    - `registerPopupHold`
  - `src/events.js`: an `on`/`off`/`emit` bus. Events include `coins:earned`, `item:got`, `game:end`, `show:end`, `battle:start`, `battle:end`, `scene:mounted`, `menu:built`, `save:restored`, and others.
  - `src/save.js`: `ext(key, defaults)` gives each feature its own save namespace. `earnCoins`, `spendCoins` and `ownItem` emit events. Saves live in localStorage under `glitterglam_save_v1`, with a backup copy.
- **Character** (public API, used by about 20 files — keep it exactly as is):
  - `createCharacter(eq, skinIdx, opts)` returns a container that has `root.charUpdate(ms)`.
  - `characterAtHeight(eq, skin, heightPx, opts)`.
  - `playerOpts()`.
  - Coordinate frame: the origin is on the ground between the feet, y is negative going up, and the whole figure fits inside x −110..110, y −470..0.
  - Modules:

    | File | What it draws |
    |---|---|
    | `charink.js` | colour, curve and clipping kit |
    | `charbody.js` | body, hands, face, skin tones, eye shapes |
    | `charhair.js` | all 7 hairstyles |
    | `chardress.js` | dresses, tights, shoes |
    | `characc.js` | hats, necklaces, bags, specials |
    | `character.js` | assembles the parts; idle animation; geometry cache |

  - Thumbnails come from `src/thumbs.js`, which crops parts of a character.
- **Items:** 181 in total, in `src/items.js`, `capsuleitems.js` and `passitems.js`. Each item has `p: {style, c1, c2, deco, tips…}`. `FEATURES`, `SKINS` (10 tones), `EYE_COLORS` and similar lists are also in `items.js`.
- **CrazyGames:** `src/portal.js` loads SDK v3 only on CrazyGames hosts or when the URL has `?portal=crazygames`.
  - Ad UI is in `src/adui.js`.
  - Cloud save is in `src/cloudsave.js`. The copy with more lifetime coins wins, and owned items are combined from both copies.
- **Online server (optional):** in `server/` (Node), covering Style Battle rooms and leagues. The game connects only if `ONLINE_API` is set in `src/config.js`. It is empty, so the game is fully offline and uses NPC rivals.

## Rules for this project (keep following them)

1. **Be honest with players.**
   - NPC or simulated players must never be presented as real people. Rivals are labelled "Glam Squad".
   - No fake "players online" counts.
2. **Ads:** rewarded ads are always optional and appear only when the CrazyGames SDK is present.
3. **Network:** the client makes no requests unless `ONLINE_API` is set or the CrazyGames SDK is present.
4. **Shared code:**
   - Keep the character API and its bounding box unchanged.
   - Add new features as plug-in modules rather than editing core scenes.
5. **Art direction** (the owner rejected two earlier styles as "machine-like" and "weird and fake"):
   - Webtoon-teen style with soft-anime eyes.
   - No white rings around the irises, no stamped shine bands, no ball-joint elbows or knob hands, no glossy white streaks on clothes or shoes.
   - Every skin tone must look equally good.
   - Before any art change, render the result and actually look at it.
6. **Performance:** a battle shows 8 characters and the wardrobe redraws on every tap. Building a character currently costs about 1.3–1.8× the old version; don't make it heavier.

## Run and test

- **Serve the game:** run `python3 -m http.server 8099` from the repo root, then open `http://localhost:8099/`.
  - Add `?portal=crazygames` to test the portal path. You will need a mock of `window.CrazyGames.SDK`, or the real CrazyGames preview.
  - Use a private window to see the new-player onboarding.
- **Syntax check:** run `node --check <file>` on every JS file you edit.
- **Check in a real browser.** We used Playwright (Chromium) at 390×844, 844×390 and 1280×720, with both a fresh save and a returning save. Watch for page errors and console errors, and look at the screenshots.
- **Before shipping art changes,** build every item in every pose (`undefined`, `wave`, `hips`, `yay`, `peace`) and check:
  - nothing throws an exception
  - every character stays within its bounds

## Next steps, in order

1. **Review and merge PR #3** into `main`.
2. **Upload to CrazyGames** through their developer portal, and test in their preview tool:
   - rewarded ads (the ×2 coins buttons)
   - midgame ads, and that game audio pauses and resumes around them
   - that `gameplayStart`/`gameplayStop` come in matched pairs
   - cloud save across two devices, or after clearing browser storage
   - that invite or challenge links open correctly
   - phone and desktop, portrait and landscape

   Fix anything that behaves differently from the mock.
3. **Submit to CrazyGames.** Use a short title and good thumbnails. Screenshots of Style Battle and the wardrobe sell the game best.
4. **Optional: real multiplayer.** Deploy `server/` (see `server/README.md`), then set `ONLINE_API` in `src/config.js`. Bots still fill empty seats, and they must stay labelled as bots.
5. **After launch,** watch the CrazyGames retention numbers and tune:
   - **Economy:** coin payouts are in the battle and minigame files, and prices are in the item lists.
   - **First minute:** `src/onboarding.js` and `src/scenes/onboarding.js`.
   - **Popup pacing:** the `MAX_POPUPS_PER_VISIT` setting in `src/features.js`.

## Known small weak spots

- Face options live in `save.look` (`eyeShape`, `eyeColor`, `lashes`, `brows`, `mouth`, `lips`, `blush`, `marks`, `hairDye`, all index numbers).
- Cloud-save merge keeps coins from the richer copy only. Coins earned on the other device since the last sync are lost; owned items are not.
- Real-device testing is still needed on iPhone Safari (audio unlock) and on low-end Android (frame rate with 8 characters).
