// Style Battle rooms: matchmaking, server-timed phases, votes and results.
//
// Used by server.js (handleBattle). Plain Node, no dependencies.
//
// The server does not know the game's items, themes or stylists. It only
// validates the SHAPE of what clients send, picks a theme NUMBER (clients map
// it onto their theme list) and seats Glam Squad bots by ordinal (clients map
// them onto stylists with the room seed and dress them deterministically, so
// every client sees the same bot outfits). Rooms are only matched with
// clients that report the same content key `v`, so all of that agrees.
//
// Theme scores (0..100) are computed by the clients, who all have the item
// data: when the runway starts each human reports a score for every look. The
// server uses the median of the reports made by OTHER humans (a player's own
// report only counts when nobody else reported), so one client cannot inflate
// its own score. Bots vote from those scores; humans vote for real.
//
// Phases:  lobby (up to LOBBY_MS, or until 8 humans) -> reveal (bots fill the
// empty seats, theme drawn) -> dress -> runway (one walk per stylist) -> vote
// -> results (kept for a while, then the room is deleted).

import crypto from 'node:crypto';

export const T = {
  lobbyMs: 15000,
  fillMs: 2600,      // bots stroll in before the theme reveal
  revealMs: 6200,
  dressMs: 75000,
  allReadyMs: 2500,  // everyone locked in: the runway starts this soon
  walkMs: 5200,
  walkAfterVoteMs: 1500,
  voteMs: 25000,
  tallyMs: 2200,
  doneMs: 1200,      // everyone finished voting: results this soon
  keepMs: 120000,    // results stay readable this long
  maxAgeMs: 12 * 60000,
  awayMs: 12000,     // no request for this long (and no open poll) = away
  holdMs: 15000,     // long-poll hold
};
// testing only: BATTLE_TIME_SCALE=0.2 makes every phase 5x shorter
const SCALE = Math.max(0.05, Math.min(1, Number(process.env.BATTLE_TIME_SCALE) || 1));
for (const k of ['lobbyMs', 'fillMs', 'revealMs', 'dressMs', 'walkMs', 'voteMs', 'tallyMs']) T[k] = Math.round(T[k] * SCALE);
const SEATS = 8;
const MAX_ROOMS = 400;
const MAX_WAITERS = 24;
const CATS = ['hair', 'dress', 'shoes', 'hat', 'neck', 'bag', 'special'];
const ID_RE = /^[a-z0-9_]{1,40}$/;
const COLORS = [0x3cb6e0, 0x46c791, 0xf5a91a, 0x7a5ad0, 0xff6fae, 0x2fbfb0, 0xff7a2a, 0x9a4ac0];

const rooms = new Map();
let nextNum = 1;

const rnd = (a, b) => a + Math.random() * (b - a);
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 0.5;
const expectedStars = (score) => 1.3 + 3.7 * Math.max(0, Math.min(1, (score - 18) / 66));
const median = (a) => { const s = a.slice().sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);

/** Returns a clean avatar or null when the shape is wrong. */
export function cleanAvatar(a) {
  if (!isObj(a) || !isObj(a.eq) || !isObj(a.look)) return null;
  const eq = {};
  const eqKeys = Object.keys(a.eq);
  if (eqKeys.length > CATS.length) return null;
  for (const k of eqKeys) {
    if (!CATS.includes(k)) return null;
    const v = a.eq[k];
    if (v === null) eq[k] = null;
    else if (typeof v === 'string' && ID_RE.test(v)) eq[k] = v;
    else return null;
  }
  const skin = a.skin;
  if (!Number.isInteger(skin) || skin < 0 || skin > 63) return null;
  const look = {};
  const lookKeys = Object.keys(a.look);
  if (lookKeys.length > 16) return null;
  for (const k of lookKeys) {
    const v = a.look[k];
    if (!/^[A-Za-z]{1,16}$/.test(k) || !Number.isInteger(v) || v < 0 || v > 63) return null;
    look[k] = v;
  }
  return { eq, skin, look };
}

// ------------------------------------------------------------ rooms
function newRoom(v, now) {
  if (rooms.size >= MAX_ROOMS) return null;
  const room = {
    id: (nextNum++).toString(36) + crypto.randomBytes(5).toString('hex'),
    v, created: now, seq: 1, phase: 'lobby', endsAt: now + T.lobbyMs,
    seed: crypto.randomBytes(6).toString('hex'), theme: null,
    players: [], order: null, walkIdx: -1, walkEndsAt: 0, results: null,
    waiters: [], nBots: 0,
  };
  rooms.set(room.id, room);
  return room;
}

const humans = (room) => room.players.filter((p) => !p.isBot);
function present(p, now) { return !p.isBot && !p.left && (p.polling > 0 || now - p.seen < T.awayMs); }
const presentHumans = (room, now) => room.players.filter((p) => present(p, now));

function bump(room) {
  room.seq++;
  const ws = room.waiters.splice(0);
  for (const w of ws) w();
}

function findOpenRoom(v, now) {
  let best = null;
  for (const r of rooms.values()) {
    if (r.v !== v || r.phase !== 'lobby' || r.endsAt - now < T.lobbyMs * 0.2) continue;
    if (humans(r).filter((p) => !p.left).length >= SEATS) continue;
    if (!best || humans(r).length > humans(best).length) best = r;
  }
  return best;
}

function addBots(room, now) {
  // left lobby players already lost their seat, so count only active ones
  const free = SEATS - room.players.length;
  const skills = shuffle([0.88, 0.76, 0.66, 0.56, 0.46, 0.38, 0.3, 0.24]);
  for (let i = 0; i < free; i++) {
    const n = room.nBots++;
    room.players.push({
      id: 'b' + n, isBot: true, bot: n, name: '', skill: Math.max(0, Math.min(1, skills[i % skills.length] + rnd(-0.05, 0.05))),
      bias: rnd(-0.3, 0.3), ready: false, readyAt: 0, votes: {}, joined: now,
    });
  }
}

function setPhase(room, phase, dur, now) {
  room.phase = phase;
  room.endsAt = now + dur;
  bump(room);
}

function startReveal(room, now) {
  // players who left during the lobby give their seat back
  room.players = room.players.filter((p) => p.isBot || !p.left);
  addBots(room, now);
  room.theme = crypto.randomInt(0, 2 ** 31 - 1);
  setPhase(room, 'reveal', T.fillMs + T.revealMs, now);
}

function startDress(room, now) {
  for (const p of room.players) if (p.isBot) p.readyAt = now + T.dressMs * rnd(0.3, 0.92);
  setPhase(room, 'dress', T.dressMs, now);
}

function startRunway(room, now) {
  for (const p of room.players) {
    p.ready = true;
    if (!p.isBot) p.final = p.draft || p.avatar;
  }
  room.order = shuffle(room.players.map((p) => p.id));
  room.walkIdx = 0;
  room.walkEndsAt = now + T.walkMs;
  room.phase = 'runway';
  room.endsAt = now + T.walkMs * room.order.length;
  bump(room);
}

function ratedAll(room, p) {
  return room.players.every((q) => q.id === p.id || p.votes[q.id]);
}

function startVote(room, now) {
  room.walkIdx = room.order.length;
  const busy = presentHumans(room, now).some((p) => !p.done && !ratedAll(room, p));
  setPhase(room, 'vote', busy ? T.voteMs : T.tallyMs, now);
}

function finish(room, now) {
  const reports = {}; // target -> [{from, score}]
  for (const p of room.players) if (!p.isBot && p.scores) {
    for (const [id, s] of Object.entries(p.scores)) (reports[id] || (reports[id] = [])).push({ from: p.id, s });
  }
  const tally = {};
  for (const p of room.players) {
    const rs = reports[p.id] || [];
    const others = rs.filter((r) => r.from !== p.id).map((r) => r.s);
    const own = rs.filter((r) => r.from === p.id).map((r) => r.s);
    const score = Math.round(others.length ? median(others) : own.length ? own[0] : 50);
    tally[p.id] = { id: p.id, total: 0, votes: 0, score, received: {} };
  }
  for (const voter of room.players) {
    for (const p of room.players) {
      if (p.id === voter.id) continue;
      let s;
      if (voter.isBot) s = Math.max(1, Math.min(5, Math.round(expectedStars(tally[p.id].score) + voter.bias + gauss() * 0.55)));
      else s = voter.votes[p.id];
      if (!s) continue;
      tally[p.id].total += s;
      tally[p.id].votes++;
      tally[p.id].received[voter.id] = s;
    }
  }
  // equal vote counts for everyone (a skipped vote counts as that look's rounded
  // average), so the star totals shown on the podium agree with the places
  const nVotes = Object.values(tally).reduce((m, r) => Math.max(m, r.votes), 0);
  for (const r of Object.values(tally)) {
    if (!r.votes || r.votes >= nVotes) continue;
    r.total += Math.round(r.total / r.votes) * (nVotes - r.votes);
    r.votes = nVotes;
  }
  const res = Object.values(tally).map((r) => ({ ...r, avg: r.votes ? Math.round((r.total / r.votes) * 1000) / 1000 : 0, tie: Math.random() }));
  res.sort((a, b) => b.avg - a.avg || b.score - a.score || a.tie - b.tie);
  res.forEach((r, i) => { r.place = i + 1; delete r.tie; });
  room.results = res;
  setPhase(room, 'results', T.keepMs, now);
}

/** Advance one room's clock. */
function tick(room, now) {
  if (now - room.created > T.maxAgeMs && room.phase !== 'results') { closeRoom(room); return; }
  switch (room.phase) {
    case 'lobby': {
      const active = humans(room).filter((p) => !p.left);
      if (!active.length) { closeRoom(room); return; }
      if (now >= room.endsAt || active.length >= SEATS) startReveal(room, now);
      break;
    }
    case 'reveal':
      if (now >= room.endsAt) startDress(room, now);
      break;
    case 'dress': {
      let changed = false;
      const ph = presentHumans(room, now);
      const humansReady = ph.length > 0 && ph.every((p) => p.ready);
      if (humansReady && room.endsAt > now + T.allReadyMs) {
        room.endsAt = now + T.allReadyMs;
        // the Glam Squad hurries up too
        let k = 0;
        for (const p of room.players) if (p.isBot && !p.ready) p.readyAt = Math.min(p.readyAt, now + 250 + 260 * k++);
        changed = true;
      }
      for (const p of room.players) if (p.isBot && !p.ready && now >= p.readyAt) { p.ready = true; changed = true; }
      if (now >= room.endsAt) startRunway(room, now);
      else if (changed) bump(room);
      break;
    }
    case 'runway':
      if (now >= room.walkEndsAt) {
        room.walkIdx++;
        if (room.walkIdx >= room.order.length) startVote(room, now);
        else { room.walkEndsAt = now + T.walkMs; bump(room); }
      }
      break;
    case 'vote': {
      const ph = presentHumans(room, now);
      if (ph.length && ph.every((p) => p.done || ratedAll(room, p)) && room.endsAt > now + T.doneMs) room.endsAt = now + T.doneMs;
      if (now >= room.endsAt) finish(room, now);
      break;
    }
    case 'results':
      if (now >= room.endsAt) closeRoom(room);
      break;
    default:
  }
}

function closeRoom(room) {
  room.phase = 'closed';
  bump(room);
  rooms.delete(room.id);
}

setInterval(() => {
  const now = Date.now();
  for (const room of Array.from(rooms.values())) tick(room, now);
}, 200).unref();

// ------------------------------------------------------------ views
function view(room, me, now) {
  const reveal = room.phase === 'runway' || room.phase === 'vote' || room.phase === 'results';
  return {
    id: room.id,
    seq: room.seq,
    phase: room.phase,
    endsIn: Math.max(0, room.endsAt - now),
    seed: room.seed,
    theme: room.theme,
    you: me ? me.id : null,
    players: room.players.map((p) => {
      const o = { id: p.id, ready: !!p.ready };
      if (p.isBot) { o.bot = p.bot; o.skill = Math.round(p.skill * 1000) / 1000; } else {
        o.name = p.name; o.color = p.color;
        o.avatar = reveal ? p.final : p.avatar;
        if (p.left) o.left = true;
        else if (!present(p, now)) o.away = true;
      }
      return o;
    }),
    order: room.order,
    walkIdx: room.walkIdx,
    walkEndsIn: room.phase === 'runway' ? Math.max(0, room.walkEndsAt - now) : 0,
    myVotes: me ? me.votes : {},
    results: room.results,
  };
}

// ------------------------------------------------------------ http
const GUEST_RE = /^Stylist#\d{4}$/;
const guestName = () => 'Stylist#' + String(crypto.randomInt(0, 10000)).padStart(4, '0');

/**
 * Handle /api/battle/* routes. Returns false when the path is not a battle route.
 * ctx: { req, res, url, ip, send, readBody, limited, userFor, nameProblem }
 */
export async function handleBattle(ctx) {
  const { req, res, url, ip, send, readBody, limited } = ctx;
  if (!url.pathname.startsWith('/api/battle/')) return false;
  const now = Date.now();

  if (req.method === 'GET' && url.pathname === '/api/battle/status') {
    if (limited(ip, 'bpoll', 900, 60e3)) return send(res, 429, { error: 'Slow down a little' }), true;
    let open = 0, playing = 0;
    for (const r of rooms.values()) {
      const n = humans(r).filter((p) => !p.left).length;
      if (r.phase === 'lobby') open += n; else if (r.phase !== 'results') playing += n;
    }
    return send(res, 200, { ok: true, waiting: open, playing, rooms: rooms.size }), true;
  }

  if (req.method === 'POST' && url.pathname === '/api/battle/join') {
    if (limited(ip, 'bjoin', 120, 600e3)) return send(res, 429, { error: 'Too many battles from here. Try again soon.' }), true;
    const body = await readBody(req, 4096);
    const v = body.v;
    if (typeof v !== 'string' || !/^[a-z0-9]{1,40}$/.test(v)) return send(res, 400, { error: 'Bad version' }), true;
    const avatar = cleanAvatar(body.avatar);
    if (!avatar) return send(res, 400, { error: 'Bad look' }), true;
    const user = ctx.userFor(req);
    let name = user && !ctx.nameProblem(user.name) ? user.name : null;
    if (!name) name = typeof body.guest === 'string' && GUEST_RE.test(body.guest) ? body.guest : guestName();
    let room = findOpenRoom(v, now);
    if (!room) room = newRoom(v, now);
    if (!room) return send(res, 503, { error: 'Battles are full right now' }), true;
    const taken = new Set(room.players.map((p) => p.color));
    const p = {
      id: 'p' + crypto.randomBytes(4).toString('hex'),
      key: crypto.randomBytes(16).toString('hex'),
      name, color: COLORS.find((c) => !taken.has(c)) || COLORS[0],
      avatar, draft: null, final: null, ready: false, votes: {}, scores: null, done: false,
      seen: now, polling: 0, joined: now,
    };
    room.players.push(p);
    bump(room);
    tick(room, now); // a full room starts right away
    return send(res, 200, { room: room.id, key: p.key, you: p.id, name, guest: !user, state: view(room, p, Date.now()) }), true;
  }

  const m = /^\/api\/battle\/room\/([a-z0-9]{1,40})(?:\/(look|vote|leave))?$/.exec(url.pathname);
  if (!m) return send(res, 404, { error: 'Not found' }), true;
  const room = rooms.get(m[1]);
  const keyHdr = String(req.headers['x-battle-key'] || '');
  const me = room ? room.players.find((p) => p.key && p.key === keyHdr) || null : null;
  const action = m[2];

  if (req.method === 'GET' && !action) {
    if (limited(ip, 'bpoll', 900, 60e3)) return send(res, 429, { error: 'Slow down a little' }), true;
    if (!room) return send(res, 404, { error: 'Room closed' }), true;
    if (me) me.seen = now;
    const since = Number(url.searchParams.get('since'));
    const wait = url.searchParams.get('wait') === '1';
    if (!wait || !(since >= room.seq) || room.waiters.length >= MAX_WAITERS) return send(res, 200, view(room, me, now)), true;
    // long-poll: answer as soon as anything changes (or after holdMs)
    if (me) me.polling++;
    await new Promise((resolve) => {
      let done = false;
      const fin = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        const i = room.waiters.indexOf(fin);
        if (i >= 0) room.waiters.splice(i, 1);
        resolve();
      };
      const timer = setTimeout(fin, T.holdMs);
      room.waiters.push(fin);
      res.on('close', fin); // the player closed the tab or the poll was aborted
    });
    if (me) { me.polling--; me.seen = Date.now(); }
    if (res.writableEnded || res.destroyed) return true;
    return send(res, 200, view(room, me, Date.now())), true;
  }

  if (req.method !== 'POST' || !action) return send(res, 404, { error: 'Not found' }), true;
  if (limited(ip, 'bpost', 600, 60e3)) return send(res, 429, { error: 'Slow down a little' }), true;
  if (!room) return send(res, 404, { error: 'Room closed' }), true;
  if (!me) return send(res, 403, { error: 'Not in this room' }), true;
  if (limited(me.key, 'bme', 120, 60e3)) return send(res, 429, { error: 'Slow down a little' }), true;
  me.seen = now;
  const body = await readBody(req, 4096);

  if (action === 'leave') {
    if (!me.left) {
      me.left = true;
      if (room.phase === 'lobby') room.players = room.players.filter((p) => p !== me);
      bump(room);
    }
    return send(res, 200, { ok: true }), true;
  }

  if (action === 'look') {
    if (room.phase !== 'dress' && room.phase !== 'reveal' && room.phase !== 'lobby') return send(res, 409, { error: 'Too late to change' }), true;
    const avatar = cleanAvatar(body.avatar);
    if (!avatar) return send(res, 400, { error: 'Bad look' }), true;
    if (room.phase === 'lobby') me.avatar = avatar; else me.draft = avatar;
    if (body.ready === true && room.phase === 'dress' && !me.ready) { me.ready = true; bump(room); tick(room, now); }
    return send(res, 200, { ok: true, seq: room.seq }), true;
  }

  // action === 'vote': { votes: {id: 1..5}, scores?: {id: 0..100}, done?: bool }
  if (room.phase !== 'runway' && room.phase !== 'vote') return send(res, 409, { error: 'Voting is closed' }), true;
  const ids = new Set(room.players.map((p) => p.id));
  const votes = body.votes, scores = body.scores;
  if (votes !== undefined && (!isObj(votes) || Object.keys(votes).length > SEATS)) return send(res, 400, { error: 'Bad votes' }), true;
  if (scores !== undefined && (!isObj(scores) || Object.keys(scores).length > SEATS)) return send(res, 400, { error: 'Bad scores' }), true;
  let changed = false;
  if (scores && !me.scores) {
    const clean = {};
    for (const [id, s] of Object.entries(scores)) {
      if (!ids.has(id) || !Number.isFinite(s) || s < 0 || s > 100) return send(res, 400, { error: 'Bad scores' }), true;
      clean[id] = Math.round(s);
    }
    me.scores = clean;
  }
  if (votes) {
    for (const [id, s] of Object.entries(votes)) {
      if (!ids.has(id) || id === me.id || !Number.isInteger(s) || s < 1 || s > 5) return send(res, 400, { error: 'Bad votes' }), true;
    }
    for (const [id, s] of Object.entries(votes)) {
      // during the runway you can only rate stylists who have walked
      if (room.phase === 'runway' && room.order.indexOf(id) > room.walkIdx) continue;
      if (me.votes[id] === s) continue;
      me.votes[id] = s;
      changed = true;
    }
  }
  if (body.done === true && !me.done) { me.done = true; changed = true; }
  if (changed) {
    if (room.phase === 'runway') {
      const walker = room.order[room.walkIdx];
      const judges = presentHumans(room, now).filter((p) => p.id !== walker);
      if (judges.length && judges.every((p) => p.votes[walker])) room.walkEndsAt = Math.min(room.walkEndsAt, now + T.walkAfterVoteMs);
    } else {
      const ph = presentHumans(room, now);
      if (ph.every((p) => p.done || ratedAll(room, p))) room.endsAt = Math.min(room.endsAt, now + T.doneMs);
    }
  }
  return send(res, 200, { ok: true, myVotes: me.votes }), true;
}

/** For tests and the health check. */
export function battleStats() { return { rooms: rooms.size }; }
