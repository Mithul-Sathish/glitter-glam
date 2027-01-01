# Handoff: Glitter & Glam — Dress Up!

This file has everything a new coding assistant needs to continue the project.
Read it, then `README.md`, which covers every feature and the developer guide.

## Goal

Ship this browser dress-up game on **CrazyGames** and have it pass their retention review. An earlier attempt was rejected for poor retention.

- **Audience:** mostly girls aged 8–14, many playing on phones.
- **Priorities:** it must make players want to come back, be cute and likable, and never break.

## Where things stand

- [GitHub Pages](https://mithul-sathish.github.io/glitter-glam/) publishes the static game from [main](https://github.com/Mithul-Sathish/glitter-glam/tree/main).
- New players can mix a complete outfit in one tap, preview free pieces, swipe through five runway stars and save their first look. The prize screen offers Coco’s Boutique request, Wardrobe and Home. All three choices work offline.
- The studio and runway send separate paired SDK gameplay signals. The first studio starts when its controls are ready, immediately after loading ends, even before a touch. Rotation keeps the SDK session and the draft or collected stars.
- After Coco, thank-you cards offer a choice of upcoming events, optional outfit comparisons and a two-character photo. The next trip Home highlights an unfinished request. Opening Pass or Pets shows its introduction on demand. Daily remains available on the first visit.
- Local Style Battle previews the theme before the timer starts, shows your look first and offers a Vote grid during the runway. Keep the full show available and preserve already cast votes.
- Local Chromium checks use a mock of CrazyGames SDK v3. Verify changes separately in the portal and on physical devices.

## Tech stack and architecture

- **No build step.** The game is plain ES modules plus a vendored **PixiJS 7.4.3 legacy build** (`vendor/pixi.min.js`, global `PIXI`). The legacy build has a Canvas fallback when there is no WebGL. Do not swap it for the non-legacy build.
- **Art** uses procedural Pixi `Graphics`. Scene changes use `src/curtain.js` and outfit effects use `src/glamfx.js`. The font is Fredoka in `vendor/fonts`, under the OFL licence.
- **Audio** uses three local CC0 recordings and one short effects pack. Keep [the credits](../vendor/music/CREDITS.md) and the CC0 notice in deployments. `src/sound.js` and `src/music.js` share one context. Player settings are separate from temporary ad and portal mutes.
- **Boot:** `index.html` → `src/main.js`.
  - It waits for the fonts and the portal SDK, then shows the onboarding scene for new saves and `MenuScene` for everyone else.
  - The app ticker waits until boot. Failed game scripts show a retry button through `window.__bootFail`.
- **Scenes** are classes with `build(W, H)`. Draw into `this.root`, and switch scenes with `G.go(SceneClass, params)`.
  - `G` lives in `src/game.js`.
  - `G.S` is the UI scale; `G.W` and `G.H` are the logical size.
- **Plug-in features.** Each feature is its own module, imported once in `src/plugins.js`. Features hook in through:
  - `src/features.js`:
    - `registerSideButton`
    - `registerMenuPopup`: a queue that shows at most one automatic popup per menu visit
    - `registerFeatureInit`
    - `registerPopupHold`
    - `registerDebutAction` for the first playable follow-up on the runway result
  - `src/events.js`: an `on`/`off`/`emit` bus. Events include `coins:earned`, `item:got`, `game:end`, `show:end`, `battle:start`, `battle:end`, `scene:mounted`, `menu:built`, `save:restored`, and others.
  - `src/save.js`: `ext(key, defaults)` gives each feature its own save namespace. `earnCoins`, `spendCoins` and `ownItem` emit events. Saves live in localStorage under `glitterglam_save_v1`, with a backup copy.
  - `src/requests/plugin.js` adds the Boutique activity via `boutique:built`. Saved cards in `styleRequests` contain only item IDs. The lazy Duo photo editor stores one outfit and pose recipe per earned card in `duoPhotos`. `src/runwayphotos.js` uses `show:start` for temporary scorecard pictures and destroys the textures with the scene.
- **Character** (public API, used by about 20 files — keep it exactly as is):
  - `createCharacter(eq, skinIdx, opts)` returns a container that has `root.charUpdate(ms)`.
  - `characterAtHeight(eq, skin, heightPx, opts)`.
  - `playerOpts()`.
  - The origin is on the ground between the feet, y is negative going up, and the design box is x −110..110, y −470..0. Pixi bounds already include small overhangs from strokes and poses. Compare with the previous version at the same animation time.
  - Modules:

    | File | What it draws |
    |---|---|
    | `charink.js` | colour, curve and clipping kit |
    | `charpaths.js` | cached vector paths for immutable character geometry on Canvas |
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
6. **Performance** matters most when a battle shows 8 characters or a player taps through outfits quickly. Test both Canvas and WebGL, and keep thumbnail work off the critical path.

## Run and test

- **Serve the game:** run `python3 -m http.server 8099` from the repo root, then open `http://localhost:8099/`.
  - Add `?portal=crazygames` to test the portal path. You will need a mock of `window.CrazyGames.SDK`, or the real CrazyGames preview.
  - Use a private window to see the new-player onboarding.
- **Syntax check:** run `node --check <file>` on every JS file you edit.
- Run the full automated suite with `node --test tests/*.test.mjs` on Node 22.7+.
- **Check in a real browser.** We used Playwright (Chromium) at 390×844, 844×390 and 1280×720, with both a fresh save and a returning save. Watch for page errors and console errors, and look at the screenshots.
- **Short landscape regression.** At 568×320, finish a Style Battle and tap Wardrobe immediately on returning Home. Reward notices should stay between the HUD pills. Return Home twice, open Pass and Pets manually, defer each and check that the free pet choices are still available.
- Run `python3 tests/portal-browser.py` with Python Playwright and Chromium to check the fresh studio, reload, returning Daily, Wardrobe, rotation and panel transitions. It accepts an optional unpacked build directory.
- **Returning saves.** Home, Daily and Friends stay idle. The [first gameplay signal](https://docs.crazygames.com/sdk/game/#gameplay-startstop) can wait for an activity. Wardrobe starts on entry, pauses for Snap and resumes on close. Verify a single stop on return Home.
- **Reload regression.** Compare the CrazyGames Safari warnings with browser request statuses, cache source and script errors on the same reload. Home imports `passui.js` and `leagueui.js` dynamically. A zero byte count in Resource Timing alone cannot establish a failed request.
- **Before shipping art changes,** build every item in every pose (`undefined`, `wave`, `hips`, `yay`, `peace`) and check:
  - nothing throws an exception
  - every character stays within its bounds

## Next steps, in order

1. **Upload to CrazyGames** through their developer portal, and test in their preview tool:
   - rewarded ads (the ×2 coins buttons)
   - midgame ads, and that game audio pauses and resumes around them
   - that `gameplayStart`/`gameplayStop` come in matched pairs
   - cloud save across two devices, or after clearing browser storage
   - that invite or challenge links open correctly
   - phone and desktop, portrait and landscape

   Fix anything that behaves differently from the mock.
2. **Submit to CrazyGames.** Use a short title and good thumbnails. Screenshots of Style Battle and the wardrobe sell the game best.
3. **After launch,** watch the CrazyGames retention numbers and tune:
   - **Economy:** coin payouts are in the battle and minigame files, and prices are in the item lists.
   - **First minute.** See `src/scenes/onboarding.js` for play and layout, `src/debut.js` for star placement and judging, `src/firstlook.js` for draft validation and one-time payment, and `src/onboarding.js` for migration and popup timing. Test interrupted studio drafts and older shop saves alongside fresh and returning saves.
   - **Popup pacing:** the `MAX_POPUPS_PER_VISIT` setting in `src/features.js`.
4. Multiplayer is planned for a future update. Keep `ONLINE_API` empty until then.

## Known small weak spots

- Face options live in `save.look` (`eyeShape`, `eyeColor`, `lashes`, `brows`, `mouth`, `lips`, `blush`, `marks`, `hairDye`, all index numbers).
- Cloud-save merge keeps coins from the richer copy only. Coins earned on the other device since the last sync are lost; owned items are not.
- Real-device testing is still needed on iPhone Safari (audio unlock) and on low-end Android (frame rate with 8 characters).
