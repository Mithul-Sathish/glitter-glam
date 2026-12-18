// Weekly Style Leagues on the server: real league groups (src/league.js is the
// client). Each ISO week (Monday 00:00 UTC) a signed-in player who earns Glam
// Points joins a group of up to 20 real players in her tier; the client fills
// empty seats with its in-game rival stylists (clearly labelled) and decides
// promotion / demotion from the final standings it saw.
//
//   GET  /api/league?week=2026-W51   -> { week, tier, players: [{ name, gp, you }] }
//                                       (players = the caller's group; empty if she has not joined yet)
//   POST /api/league { week, tier, gp } -> the same; joins a group on the first call of the week
//                                       (tier is fixed for the week once joined, gp only goes up)
//
// Stored in the same db file: db.league = { week, groups: { [tier]: [[userKey, ...], ...] } }
// for the current week only, and user.league = { week, tier, gp, g }.
// No dependencies.

export const LEAGUE_TIERS = 7;
export const GROUP_SIZE = 20;
const MAX_GP_WEEK = 60000; // far above what a week of real play earns
const DAY = 86400000;

function weekStart(t) {
  const d = new Date(t);
  const dow = (d.getUTCDay() + 6) % 7;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - dow * DAY;
}

/** ISO week key, e.g. "2026-W51" (same function as the client). */
export function weekKey(t = Date.now()) {
  const s = weekStart(t);
  const y = new Date(s + 3 * DAY).getUTCFullYear();
  const w1 = weekStart(Date.UTC(y, 0, 4));
  const n = Math.round((s - w1) / (7 * DAY)) + 1;
  return `${y}-W${String(n).padStart(2, '0')}`;
}

function leagueDb(db, touch) {
  const wk = weekKey();
  if (!db.league || db.league.week !== wk) {
    db.league = { week: wk, groups: {} };
    touch();
  }
  return db.league;
}

function groupView(db, me) {
  const L = me.league;
  const lg = db.league;
  if (!L || !lg || L.week !== lg.week) return { week: lg ? lg.week : weekKey(), tier: null, players: [] };
  const keys = ((lg.groups[L.tier] || [])[L.g]) || [];
  const players = [];
  for (const k of keys) {
    const u = db.users[k];
    if (!u || !u.league || u.league.week !== lg.week) continue;
    players.push({ name: u.name, gp: u.league.gp || 0, you: u === me });
  }
  players.sort((a, b) => b.gp - a.gp);
  return { week: lg.week, tier: L.tier, players };
}

/** Handles /api/league. Returns true when the request was answered. */
export async function handleLeague({ req, res, url, send, readBody, userFor, db, touch }) {
  if (url.pathname !== '/api/league') return false;
  const me = userFor(req);
  if (!me) { send(res, 401, { error: 'Please log in again' }); return true; }
  const lg = leagueDb(db, touch);

  if (req.method === 'GET') {
    const asked = url.searchParams.get('week');
    if (asked && asked !== lg.week) { send(res, 409, { error: 'Different week', week: lg.week }); return true; }
    send(res, 200, groupView(db, me));
    return true;
  }

  if (req.method === 'POST') {
    const { week, tier, gp } = await readBody(req, 1024);
    if (week !== lg.week) { send(res, 409, { error: 'Different week', week: lg.week }); return true; }
    if (!Number.isInteger(tier) || tier < 0 || tier >= LEAGUE_TIERS) { send(res, 400, { error: 'Bad tier' }); return true; }
    if (!Number.isInteger(gp) || gp < 0 || gp > MAX_GP_WEEK) { send(res, 400, { error: 'Points not accepted' }); return true; }
    const key = me.name.toLowerCase();
    if (!me.league || me.league.week !== lg.week) {
      // join: the newest group of this tier that still has a free seat
      const groups = lg.groups[tier] || (lg.groups[tier] = []);
      let g = groups.length - 1;
      if (g < 0 || groups[g].length >= GROUP_SIZE) { groups.push([]); g = groups.length - 1; }
      groups[g].push(key);
      me.league = { week: lg.week, tier, gp: 0, g };
    }
    if (gp > me.league.gp) me.league.gp = gp;
    touch();
    send(res, 200, groupView(db, me));
    return true;
  }

  send(res, 405, { error: 'Not allowed' });
  return true;
}
