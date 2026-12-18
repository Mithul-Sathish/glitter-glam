# Glitter & Glam online server

Optional. The game works fully offline without it. Running this server adds:

- **Accounts**: a nickname and password (no email).
- **Cloud saves**: progress follows the player to any device they log in on.
- **World rankings**: best score per minigame and best runway rating.
- **Live Style Battle rooms**: up to 8 real players dress for the same theme
  and rate each other; empty seats are filled with Glam Squad bots so a match
  always starts within about 15 seconds (see "Style Battle rooms" below).

Payments are not part of this server.

## Run it

Needs Node 18 or newer. No packages to install.

```bash
node server/server.js
```

| Setting | Default | What it does |
| --- | --- | --- |
| `PORT` | `8787` | Port to listen on |
| `DATA_FILE` | `server/data/db.json` | Where accounts and scores are stored. Put it on a disk that survives restarts. |
| `ALLOWED_ORIGINS` | `*` | Comma-separated sites allowed to use the server, e.g. `https://yourname.github.io`; `https://*.example.com` allows every subdomain |
| `BATTLE_TIME_SCALE` | `1` | Testing only: `0.2` makes every battle phase 5x shorter |

## Turn it on in the game

1. Host this folder on any Node host that gives you an `https://` address and
   a persistent disk for `DATA_FILE`.
2. Set `ALLOWED_ORIGINS` to the address the game is served from.
3. Put the server address in `src/config.js`:
   ```js
   export const ONLINE_API = 'https://your-server.example.com';
   ```

With `ONLINE_API` empty the game shows no account button and makes no network
requests. Use that build for portals that do not allow outside servers.

To try it locally, run the server and open the game on localhost with
`?api=http://localhost:8787` added to the address.

## What is stored

Per player: nickname, a salted scrypt hash of the password, the game save,
best scores, and this week's Style League tier and points. Login tokens are stored hashed and expire after 90 days. Players
can delete their account from the game, which removes all of it.

There is no password reset, because no email is collected.

## Before going live

- The game is aimed at young players. Check the privacy rules that apply to
  you (for example COPPA in the US and GDPR in Europe) and publish a short
  privacy note.
- Scores are sent by the browser, so a determined player can fake one. The
  server only rejects impossible values. Remove a cheater by deleting their
  entry from the data file while the server is stopped.
- The nickname filter is a short blocklist, not full moderation.
- Data lives in one JSON file, which suits a few thousand players. Move to a
  database before growing past that.
- Back up `DATA_FILE`.

## Deploy

Any host that runs Node 18+ works (a small VPS, Render, Railway, Fly.io, a
Raspberry Pi behind HTTPS…). The server is one process with no packages:

1. Copy the `server/` folder to the host and start it with `node server.js`
   (or `npm start`). Keep it running with the host's process manager
   (systemd, pm2, the platform's own runner).
2. Serve it over **https** (most hosts do this for you; otherwise put it
   behind a reverse proxy such as Caddy or nginx). Browsers block plain-http
   calls from an https game page.
3. Point `DATA_FILE` at a persistent disk.
4. Set `ALLOWED_ORIGINS` to the sites that serve the game. For CrazyGames:
   ```
   ALLOWED_ORIGINS=https://crazygames.com,https://*.crazygames.com
   ```
   (`*.` allows every subdomain.) If CrazyGames serves your build from another
   domain, add that origin too: open the game, then check `location.origin` in
   the browser console. Add your own site if you also host the game yourself.
5. If the server sits behind a proxy, make sure the proxy sets
   `X-Forwarded-For`; rate limits are per address.
6. Put the server address in `src/config.js` (`ONLINE_API`) and rebuild/upload
   the game.

Battle rooms live in memory only (nothing about a match is written to disk),
so restarting the server just ends the matches in progress: players' games
notice and finish those matches offline.

## Style Battle rooms

Turned on automatically in the game when `ONLINE_API` is set and the server
answers. A player's very first Style Battle is always the friendly offline
one; after that each battle joins a live room. If the server can't be reached
(or is full) the game silently plays an offline battle instead, and if the
connection drops mid-match the game finishes that match offline.

How a room runs (all times are decided by the server):

| Phase | Length | What happens |
| --- | --- | --- |
| lobby | up to 15 s | Real players join (8 seats). Starts early when 8 real players are in. |
| reveal | ~9 s | Glam Squad bots fill the empty seats, the server draws the theme. |
| dress | 75 s | Everyone dresses. Ends 2.5 s after every connected player locked in. |
| runway | 5.2 s per stylist | Each stylist walks; players rate whoever is walking (1-5 stars). |
| vote | up to 25 s | Rate anyone you missed. Ends early when everyone is done. |
| results | kept 2 min | Final standings; then the room is deleted. |

What the server does and doesn't know: it never sees item, theme or stylist
data. It picks a theme *number* and seats bots by number; clients map those
onto their own lists and dress the bots from the room seed, so every client
sees the same bot outfits. Rooms only mix clients that send the same content
key (`v`), i.e. the same game build. Looks are checked for shape and size only
(known outfit slots, short lowercase ids, small integers).

Scoring: when the runway starts every player's game reports a 0-100 theme
score for each look. A look's score is the median of the reports from the
*other* players (a player's report about herself only counts when nobody else
reported), so nobody can inflate her own score. Bots vote from those scores;
real players' votes count as they were cast. Looks with fewer votes (a real
player who didn't vote for everyone) are topped up with their rounded average,
so everyone has the same vote count and the shown star totals match the places.
The result is each stylist's average stars; ties go to the higher theme score.

Names: signed-in players appear under their account name; everyone else gets a
guest name like `Stylist#1234` (kept on that device). Players can't type a
free-text name for battles. Other real players carry a **REAL PLAYER** tag in
the game; bots carry a **GLAM SQUAD** tag. The server never invents players.

Limits: at most 400 rooms at once (more joins get "full" and play offline);
per address 120 joins per 10 minutes, 900 room polls and 600 room actions per
minute; a room is deleted 2 minutes after its results or 12 minutes after it
was created, whichever comes first. Memory stays small (a room is a few KB).

### API

All bodies are JSON. Room actions need the `X-Battle-Key` header returned by
`join` (it identifies the player in that room only).

| Request | Body / query | Answer |
| --- | --- | --- |
| `POST /api/battle/join` | `{ v, avatar: {eq, skin, look}, guest? }` + optional `Authorization: Bearer <token>` | `{ room, key, you, name, guest, state }` |
| `GET /api/battle/room/:id` | `?since=<seq>&wait=1` long-polls up to 15 s for a change | `state` |
| `POST /api/battle/room/:id/look` | `{ avatar, ready? }` (lobby, reveal and dress only) | `{ ok }` |
| `POST /api/battle/room/:id/vote` | `{ votes: {playerId: 1-5}, scores?: {playerId: 0-100}, done? }` (runway and vote only; send the whole map each time) | `{ ok, myVotes }` |
| `POST /api/battle/room/:id/leave` | `{}` | `{ ok }` |
| `GET /api/battle/status` | | `{ waiting, playing, rooms }` (real players in lobbies / in matches) |

`state` is `{ id, seq, phase, endsIn, seed, theme, you, players, order,
walkIdx, walkEndsIn, myVotes, results }`. `phase` is `lobby`, `reveal`,
`dress`, `runway`, `vote`, `results` or `closed`. Each player is `{ id, ready }`
plus `bot` (seat number) and `skill` for bots, or `name`, `color`, `avatar`
(the lobby look until the runway, the final look after) and `away`/`left` for
real players. `results` is a list of `{ id, place, total, votes, avg, score,
received: {voterId: stars} }`, best first.

## Weekly Style Leagues

`server/league.js`. Signed-in players who earn Glam Points in a week (ISO
week, Monday 00:00 UTC) are put in a league group of up to 20 real players of
their tier: the newest group of that tier with a free seat. The game fills
empty seats with its in-game rival stylists (tagged **GLAM SQUAD**, real
people are tagged **REAL PLAYER**) and decides promotion and demotion from the
final standings it showed. The tier a player joins with is fixed for the week
and points only go up (at most 60000 a week). Only the current week's groups
are kept (`db.league`, reset when a new week starts).

| Request | Body / query | Answer |
| --- | --- | --- |
| `GET /api/league` | `?week=2026-W51` + `Authorization: Bearer <token>` | `{ week, tier, players: [{ name, gp, you }] }` (empty `players` and `tier: null` before she joins this week) |
| `POST /api/league` | `{ week, tier: 0-6, gp }` + `Authorization` | same answer; joins a group on the first call of the week |

A `week` that is not the server's current week answers `409 { error, week }`
(the game then just keeps its offline rivals).
