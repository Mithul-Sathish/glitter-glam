// Style Battle ONLINE room — the same Room interface as createLocalRoom()
// (see the header of room.js), backed by the game server (server/battle.js).
//
// The server runs matchmaking and the clock: a lobby of up to 8 real players
// (~15 s), Glam Squad bots in the empty seats, a theme it picks, then dress ->
// runway -> vote -> results. This client long-polls the room state and turns
// state changes into the usual Room events, so the battle UI does not care
// whether it is online.
//
// Robustness:
//   - Server not configured, unreachable or full when joining -> the room
//     quietly becomes a normal local room (same events, same UI).
//   - Connection lost mid-match (or the room vanished) -> the match is
//     finished LOCALLY from where it was: the Glam Squad keep voting, other
//     real players keep the last look the server sent but cast no votes.
//   - A sleeping tab catches up from the latest state on wake (phases it
//     slept through are skipped, never replayed out of order).
//
// Extra state / events on top of the Room interface:
//   room.online        true while connected to a live room
//   room.status        'connecting' | 'online' | 'local' (never joined) | 'detached' (lost mid-match)
//   room.lobbyInfo()   { endsIn, real, filling } while waiting in the lobby (real = real players
//                      so far, filling = the lobby closed and the Glam Squad is taking the empty seats)
//   player.isHuman     true for real players (the UI shows a REAL PLAYER tag)
//   'mode'   { online, reason }   reason: 'joined' | 'offline' | 'lost'
//   'leave'  { playerId }         a real player left the lobby before the match

import { ITEMS, isMythic, isCapsule, isPassItem } from '../items.js';
import { THEMES, themeScore, dressBot, battleRack, bestOutfit } from './themes.js';
import { STYLISTS, stylistLook, stylistSignature, stylistSkin, seededRng } from './stylists.js';
import { createLocalRoom, expectedStars, evenVotes, LOCAL_TIMING } from './room.js';
import { apiBase, authHeaders } from '../online.js';

const GUEST_KEY = 'glitterglam_battle_guest_v1';
const PROTOCOL = 'b1';
const JOIN_TIMEOUT = 6000;
const POLL_TIMEOUT = 25000;   // server holds a poll up to 15 s
const LOST_AFTER = 9000;      // no answer for this long mid-match -> finish locally
const JOIN_GAP = 280;         // lobby arrivals are shown one by one
const MIN_RUNWAY_SHOWN = 1300; // never flash the runway screen for less than this

class Emitter {
  constructor() { this._h = {}; }
  on(evt, fn) {
    (this._h[evt] || (this._h[evt] = [])).push(fn);
    return () => { const l = this._h[evt]; if (l) { const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); } };
  }
  emit(evt, data = {}) {
    for (const fn of (this._h[evt] || []).slice()) {
      try { fn(data); } catch (e) { console.warn('[room]', evt, e); }
    }
  }
}

const rnd = (a, b) => a + Math.random() * (b - a);
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 0.5;
const clone = (o) => JSON.parse(JSON.stringify(o));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Short key of the content every client in a room must share (items, themes, stylists). */
export function contentKey() {
  let h = 0x811c9dc5;
  const feed = (s) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } };
  feed(PROTOCOL);
  for (const it of ITEMS) feed(it.id + ':' + it.cat + ':' + it.lvl + ';');
  for (const t of THEMES) feed(t.id + ';');
  for (const s of STYLISTS) feed(s.id + ';');
  return PROTOCOL + h.toString(36);
}

/** True when a game server is configured (the room may still fall back to local). */
export function onlineBattleAvailable() { return !!apiBase(); }

/** Same options as createLocalRoom(); used for the local fallback too. */
export function createOnlineRoom(opts) { return new OnlineRoom(opts); }

function seededShuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

const PROPS = ['players', 'meId', 'theme', 'rack', 'phase', 'order', 'walker', 'myVotes', 'results', 'revealMs'];

class OnlineRoom extends Emitter {
  constructor(opts) {
    super();
    this.opts = { ...opts, firstBattle: false };
    this.status = 'connecting';
    this.local = null;          // fallback LocalRoom when we never got online
    this._players = [];
    this._meId = null;
    this._theme = null;
    this._rack = [];
    this._phase = 'lobby';
    this._order = [];
    this._walker = null;
    this._myVotes = {};
    this._results = null;
    this._revealMs = LOCAL_TIMING.revealMs;
    this.byServer = {};         // server id -> player
    this.toServer = {};         // client id -> server id
    this.joinQueue = [];
    this.joinT = 0;
    this.themeEmitted = false;
    this.endsAt = 0;            // in clock() units
    this.walkEndsAt = 0;
    this.lobbyEndsAt = 0;
    this.seq = 0;
    this.lat = 60;
    this.lt = 0;                // local clock (detached mode)
    this.timers = [];
    this.started = false;
    this.lv = Math.max(1, opts.level || 1);
    this.lastOk = 0;
    this.runwayShownAt = 0;
    this.draft = null;
    this.lookSent = null;
    this.lookTimer = null;
    this.votesDirty = false;
    this.scoresToSend = null;
    this.doneToSend = false;
    this.syncing = false;
    this.onVis = () => { if (!document.hidden && this.status === 'online') this.kick(); };
  }

  // delegate the Room state to the fallback LocalRoom once there is one
  get players() { return this.local ? this.local.players : this._players; }
  get meId() { return this.local ? this.local.meId : this._meId; }
  get theme() { return this.local ? this.local.theme : this._theme; }
  get rack() { return this.local ? this.local.rack : this._rack; }
  get phase() { return this.local ? this.local.phase : this._phase; }
  get order() { return this.local ? this.local.order : this._order; }
  get walker() { return this.local ? this.local.walker : this._walker; }
  get myVotes() { return this.local ? this.local.myVotes : this._myVotes; }
  get results() { return this.local ? this.local.results : this._results; }
  get revealMs() { return this.local ? this.local.revealMs : this._revealMs; }
  get online() { return this.status === 'online'; }

  clock() { return this.status === 'detached' ? this.lt : Date.now(); }
  me() { return this._players.find((p) => p.isMe); }

  lobbyInfo() {
    if (this.status !== 'online' || this._phase !== 'lobby' || this.themeEmitted) return null;
    return { endsIn: Math.max(0, this.lobbyEndsAt - Date.now()), real: this._players.filter((p) => p.isHuman).length, filling: !!this._theme };
  }

  // ------------------------------------------------------------ network
  async req(method, path, body, { timeout = 8000, signal = null } = {}) {
    const ctrl = new AbortController();
    const tm = setTimeout(() => ctrl.abort(), timeout);
    if (signal) signal.addEventListener('abort', () => ctrl.abort());
    const headers = { ...authHeaders() };
    if (body) headers['Content-Type'] = 'application/json';
    if (this.key) headers['X-Battle-Key'] = this.key;
    const t0 = Date.now();
    try {
      const res = await fetch(apiBase() + path, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: ctrl.signal });
      let data = {};
      try { data = await res.json(); } catch (e) { /* empty */ }
      if (!res.ok) { const e = new Error(data.error || 'HTTP ' + res.status); e.status = res.status; throw e; }
      if (method === 'POST') this.lat = Math.min(400, (this.lat * 2 + (Date.now() - t0) / 2) / 3);
      return data;
    } finally { clearTimeout(tm); }
  }

  // ------------------------------------------------------------ lifecycle
  start() {
    if (this.started) return;
    this.started = true;
    if (!apiBase()) { this.goLocal(); return; }
    this.join();
  }

  async join() {
    const me = this.opts.me;
    let guest = null;
    try { guest = localStorage.getItem(GUEST_KEY); } catch (e) { /* ignore */ }
    let data;
    try {
      data = await this.req('POST', '/api/battle/join', {
        v: contentKey(),
        avatar: { eq: me.avatar.eq, skin: me.avatar.skin | 0, look: me.avatar.look },
        guest: guest || undefined,
      }, { timeout: JOIN_TIMEOUT });
    } catch (e) {
      if (this.status === 'connecting') this.goLocal();
      return;
    }
    if (this.status !== 'connecting') { // left while joining
      this.key = data.key;
      this.req('POST', `/api/battle/room/${data.room}/leave`, {}).catch(() => {});
      return;
    }
    if (data.guest) { try { localStorage.setItem(GUEST_KEY, data.name); } catch (e) { /* ignore */ } }
    this.roomId = data.room;
    this.key = data.key;
    this._meId = data.you;
    this.myName = data.name;
    this.status = 'online';
    this.lastOk = Date.now();
    document.addEventListener('visibilitychange', this.onVis);
    this.emit('mode', { online: true, reason: 'joined' });
    this.apply(data.state);
    this.pollLoop();
  }

  /** Never got online: become an ordinary local room. */
  goLocal() {
    this.status = 'local';
    this.local = createLocalRoom(this.opts);
    for (const evt of ['join', 'theme', 'phase', 'ready', 'walk', 'voted', 'results', 'closed']) {
      this.local.on(evt, (d) => this.emit(evt, d));
    }
    this.emit('mode', { online: false, reason: 'offline' });
    this.local.start();
  }

  async pollLoop() {
    let fails = 0;
    while (this.status === 'online') {
      this.pollCtrl = new AbortController();
      try {
        const s = await this.req('GET', `/api/battle/room/${this.roomId}?since=${this.seq}&wait=1`, null, { timeout: POLL_TIMEOUT, signal: this.pollCtrl.signal });
        fails = 0;
        this.lastOk = Date.now();
        this.apply(s);
      } catch (e) {
        if (this.status !== 'online') return;
        if (e.status === 404) { this.detach(); return; }
        if (this.kicked) { this.kicked = false; continue; }
        fails++;
        if (Date.now() - this.lastOk > LOST_AFTER) { this.detach(); return; }
        await sleep(Math.min(2500, 400 * fails));
      }
    }
  }

  /** Re-poll right away (tab woke up). */
  kick() {
    if (this.pollCtrl) { this.kicked = true; this.pollCtrl.abort(); }
  }

  leave() {
    if (this.local) { this.local.leave(); return; }
    if (this._phase === 'closed') return;
    const wasOnline = this.status === 'online' || this.status === 'connecting';
    this._phase = 'closed';
    this.status = this.status === 'connecting' ? 'local' : this.status;
    this.stopNet();
    if (wasOnline && this.roomId) {
      try {
        fetch(apiBase() + `/api/battle/room/${this.roomId}/leave`, {
          method: 'POST', keepalive: true,
          headers: { 'Content-Type': 'application/json', 'X-Battle-Key': this.key }, body: '{}',
        }).catch(() => {});
      } catch (e) { /* ignore */ }
    }
    this.timers = [];
    this.emit('closed', {});
  }

  stopNet() {
    const wasOnline = this.status === 'online';
    if (wasOnline) this.status = 'stopped';
    document.removeEventListener('visibilitychange', this.onVis);
    clearTimeout(this.lookTimer);
    if (this.pollCtrl) this.pollCtrl.abort();
  }

  // ------------------------------------------------------------ players
  squad() {
    if (!this._squad) this._squad = seededShuffle(STYLISTS, seededRng('squad:' + this.seed));
    return this._squad;
  }

  makePlayer(sp) {
    if (sp.bot !== undefined) {
      const st = this.squad()[sp.bot % STYLISTS.length];
      if (this._players.some((p) => p.id === st.id)) return null;
      return {
        id: st.id, name: st.name, title: st.title, color: st.color, isMe: false, isBot: true, isHuman: false,
        avatar: { eq: stylistSignature(st, this.lv), skin: stylistSkin(st), look: stylistLook(st) },
        ready: false, bias: st.bias, skill: sp.skill, sid: sp.id,
      };
    }
    const isMe = sp.id === this._meId;
    return {
      id: sp.id, name: sp.name || 'Stylist', title: isMe ? 'That\'s you!' : 'Online stylist', color: sp.color || 0x3cb6e0,
      isMe, isBot: false, isHuman: true,
      avatar: sp.avatar ? clone(sp.avatar) : clone(this.opts.me.avatar), ready: false, sid: sp.id,
    };
  }

  /** The Glam Squad's final outfits: the same on every client (seeded). */
  dressBots() {
    const cap = 10;
    const pool = ITEMS.filter((it) => it.lvl <= cap && !isMythic(it) && !isCapsule(it) && !isPassItem(it));
    const theme = this._theme;
    const bots = this._players.filter((p) => p.isBot).sort((a, b) => (a.sid < b.sid ? -1 : 1));
    const best = themeScore(bestOutfit(pool, theme, {}), theme, {}).score;
    const used = new Set();
    for (const p of bots) {
      if (p.finalEq) { used.add(p.finalEq.dress); continue; }
      // a few seeded tries: closest to this stylist's skill level, in a dress nobody else wears
      const rng = seededRng('dress:' + this.seed + ':' + p.sid + ':' + theme.id);
      const skill = p.skill === undefined ? 0.6 : p.skill;
      const target = best * (0.3 + 0.6 * skill);
      let pick = null, pickD = Infinity;
      for (let n = 0; n < 12; n++) {
        const eq = dressBot(pool, theme, Math.min(1, skill + 0.1), rng);
        const d = Math.abs(themeScore(eq, theme, p.avatar.look).score - target) + (used.has(eq.dress) ? 18 : 0);
        if (d < pickD) { pickD = d; pick = eq; }
      }
      p.finalEq = pick;
      used.add(pick.dress);
    }
  }

  setTheme(key) {
    this._theme = THEMES[((key % THEMES.length) + THEMES.length) % THEMES.length];
    this._rack = battleRack(this._theme, this.opts.owned || [], this.lv);
    this.dressBots();
  }

  emitTheme(revealMs) {
    if (this.themeEmitted || !this._theme) return;
    this.flushJoins();
    this.themeEmitted = true;
    this._revealMs = Math.max(1800, revealMs);
    this.emit('theme', { theme: this._theme, rack: this._rack.slice(), revealMs: this._revealMs });
  }

  flushJoins() {
    while (this.joinQueue.length) this.emit('join', { player: this.joinQueue.shift() });
  }

  // ------------------------------------------------------------ server state -> events
  apply(S) {
    if (this.status !== 'online' || !S || this._phase === 'closed') return;
    if (S.seq < this.seq) return;
    this.seq = S.seq;
    this.lastState = S;
    const now = Date.now();
    const endsAt = now + Math.max(0, S.endsIn - this.lat);
    if (S.phase === 'closed') { if (this._phase !== 'results') this.detach(); return; }
    if (this.seed !== S.seed) this.seed = S.seed;

    // who is here
    const seen = new Set();
    for (const sp of S.players) {
      seen.add(sp.id);
      let p = this.byServer[sp.id];
      if (!p) {
        p = this.makePlayer(sp);
        if (!p) continue;
        this.byServer[sp.id] = p;
        this.toServer[p.id] = sp.id;
        this._players.push(p);
        if (p.isMe) this.emit('join', { player: p }); // you appear first, at once
        else this.joinQueue.push(p);
      }
      if (p.isHuman) { p.away = !!sp.away; p.left = !!sp.left; }
    }
    // players who left the lobby
    if (S.phase === 'lobby') {
      for (const p of this._players.slice()) {
        if (seen.has(p.sid) || p.isMe) continue;
        this._players.splice(this._players.indexOf(p), 1);
        delete this.byServer[p.sid];
        const qi = this.joinQueue.indexOf(p);
        if (qi >= 0) this.joinQueue.splice(qi, 1);
        else this.emit('leave', { playerId: p.id });
      }
    }

    if (S.theme !== null && S.theme !== undefined && !this._theme) this.setTheme(S.theme);
    this.dressBots();

    const sp = S.phase;
    if (sp === 'lobby') { this.lobbyEndsAt = endsAt; return; }
    if (sp === 'reveal') {
      this.revealEndsAt = endsAt;
      // the theme reveal starts once the arrivals have been shown (see update)
      if (!this.joinQueue.length) this.emitTheme(endsAt - now);
      return;
    }

    // ---- dress or later: never skip the dressing screen (it clears the reveal)
    if (this._phase === 'lobby') {
      this.emitTheme(0);
      for (const x of S.players) { const p = this.byServer[x.id]; if (p) p.ready = !!x.ready && sp === 'dress'; }
      this._phase = 'dress';
      this.endsAt = sp === 'dress' ? endsAt : now;
      this.emit('phase', { phase: 'dress', endsIn: Math.max(0, this.endsAt - now) });
    }

    if (sp === 'dress') {
      this.endsAt = endsAt;
      for (const x of S.players) {
        const p = this.byServer[x.id];
        if (p && x.ready && !p.ready) {
          p.ready = true;
          this.emit('ready', { playerId: p.id, count: this._players.filter((q) => q.ready).length });
        }
      }
      return;
    }

    // ---- runway or later: final looks are known
    if (this._phase === 'dress') this.fixLooks(S);

    if (sp === 'runway') {
      if (this._phase === 'dress') {
        this._phase = 'runway';
        this.runwayShownAt = now;
        this.endsAt = endsAt;
        this.emit('phase', { phase: 'runway', endsIn: S.endsIn });
      }
      const idx = Math.min(S.walkIdx, this._order.length - 1);
      const id = this._order[idx];
      this.walkEndsAt = now + Math.max(0, S.walkEndsIn - this.lat);
      if (id && id !== this._walker) {
        this.walkIdx = idx;
        this._walker = id;
        this.emit('walk', { playerId: id, index: idx, endsIn: S.walkEndsIn });
      }
      return;
    }

    if (this._phase === 'runway' && now - this.runwayShownAt < MIN_RUNWAY_SHOWN) {
      // give the runway screen a moment before switching (the scene builds it with a delay)
      clearTimeout(this.holdTimer);
      this.holdTimer = setTimeout(() => this.apply(this.lastState), MIN_RUNWAY_SHOWN - (now - this.runwayShownAt) + 20);
      return;
    }

    if (sp === 'vote') {
      if (this._phase !== 'vote') {
        this._walker = null;
        this.walkIdx = this._order.length;
        this._phase = 'vote';
        this.endsAt = endsAt;
        this.emit('phase', { phase: 'vote', endsIn: S.endsIn });
      } else this.endsAt = endsAt;
      return;
    }

    if (sp === 'results' && S.results) {
      const map = (sid) => (this.byServer[sid] ? this.byServer[sid].id : sid);
      const res = S.results.filter((r) => this.byServer[r.id]).map((r) => {
        const received = {};
        for (const [v, s] of Object.entries(r.received || {})) received[map(v)] = s;
        return { id: map(r.id), place: r.place, total: r.total, votes: r.votes, avg: r.avg, score: r.score, received };
      });
      res.forEach((r, i) => { r.place = i + 1; });
      this._results = res;
      this._walker = null;
      this._phase = 'results';
      this.endsAt = now;
      this.stopNet();
      this.emit('phase', { phase: 'results', endsIn: 0 });
      this.emit('results', { results: res });
    }
  }

  /** Runway started on the server: everyone's final look, runway order, my scores report. */
  fixLooks(S) {
    for (const x of S.players) {
      const p = this.byServer[x.id];
      if (!p) continue;
      p.ready = true;
      if (p.isBot) p.avatar = { ...p.avatar, eq: p.finalEq };
      else if (x.avatar) p.avatar = clone(x.avatar);
    }
    const me = this.me();
    if (me && !this.lastState.players.find((x) => x.id === me.sid && x.avatar) && this.draft) me.avatar = clone(this.draft);
    this._order = (S.order || []).map((sid) => this.byServer[sid] && this.byServer[sid].id).filter(Boolean);
    for (const p of this._players) p.score = themeScore(p.avatar.eq, this._theme, p.avatar.look).score;
    this.scoresToSend = {};
    for (const p of this._players) this.scoresToSend[p.sid] = p.score;
    this.sync();
  }

  // ------------------------------------------------------------ my actions
  timeLeft() {
    if (this.local) return this.local.timeLeft();
    const now = this.clock();
    if (this._phase === 'runway') return Math.max(0, this.walkEndsAt - now);
    if (this._phase === 'lobby' && this.status === 'online' && !this._theme) return Math.max(0, this.lobbyEndsAt - now);
    return Math.max(0, this.endsAt - now);
  }

  updateLook(avatar) {
    if (this.local) return this.local.updateLook(avatar);
    if (this._phase !== 'dress' && this._phase !== 'lobby') return;
    this.draft = clone(avatar);
    if (this.status === 'online' && !this.lookTimer) {
      this.lookTimer = setTimeout(() => { this.lookTimer = null; this.sendLook(false); }, 1500);
    }
  }

  async sendLook(ready) {
    if (this.status !== 'online' || !this.draft) return;
    const avatar = this.draft;
    const body = { avatar: { eq: avatar.eq, skin: avatar.skin | 0, look: avatar.look }, ready };
    const sent = JSON.stringify(body.avatar);
    if (!ready && sent === this.lookSent) return;
    try {
      await this.req('POST', `/api/battle/room/${this.roomId}/look`, body);
      this.lookSent = sent;
    } catch (e) {
      if (ready && this.status === 'online' && e.status !== 409) { await sleep(800); return this.sendLook(true); }
    }
  }

  submitLook(avatar) {
    if (this.local) return this.local.submitLook(avatar);
    if (this._phase !== 'dress') return;
    const me = this.me();
    if (!me || me.ready) return;
    this.draft = clone(avatar);
    me.ready = true;
    this.emit('ready', { playerId: me.id, count: this._players.filter((p) => p.ready).length });
    if (this.status === 'online') { clearTimeout(this.lookTimer); this.lookTimer = null; this.sendLook(true); } else this.hurryBots();
  }

  vote(playerId, stars) {
    if (this.local) return this.local.vote(playerId, stars);
    if (this._phase !== 'runway' && this._phase !== 'vote') return false;
    if (playerId === this._meId) return false;
    const p = this._players.find((x) => x.id === playerId);
    if (!p) return false;
    if (this._phase === 'runway' && this._order.indexOf(playerId) > this.walkIdx) return false;
    this._myVotes[playerId] = Math.max(1, Math.min(5, Math.round(stars)));
    this.emit('voted', { from: this._meId, to: playerId, stars: this._myVotes[playerId] });
    if (this.status === 'detached' && this._phase === 'runway' && playerId === this._walker) {
      this.walkEndsAt = Math.min(this.walkEndsAt, this.lt + LOCAL_TIMING.walkAfterVoteMs);
    }
    this.votesDirty = true;
    if (this._phase === 'vote' && this._players.every((q) => q.isMe || this._myVotes[q.id])) this.doneVoting();
    else this.sync();
    return true;
  }

  doneVoting() {
    if (this.local) return this.local.doneVoting();
    if (this._phase !== 'vote') return;
    if (this.status === 'detached') { this.endsAt = Math.min(this.endsAt, this.lt + 900); return; }
    this.doneToSend = true;
    this.sync();
  }

  /** Send votes / scores / done (whole state each time, so a retry is harmless). */
  async sync() {
    if (this.status !== 'online' || this.syncing) return;
    if (!this.votesDirty && !this.scoresToSend && !this.doneToSend) return;
    this.syncing = true;
    const votes = {};
    for (const [id, s] of Object.entries(this._myVotes)) if (this.toServer[id]) votes[this.toServer[id]] = s;
    const body = { votes };
    if (this.scoresToSend) body.scores = this.scoresToSend;
    if (this.doneToSend) body.done = true;
    const had = { v: this.votesDirty, s: this.scoresToSend, d: this.doneToSend };
    this.votesDirty = false;
    try {
      await this.req('POST', `/api/battle/room/${this.roomId}/vote`, body);
      if (had.s === this.scoresToSend) this.scoresToSend = null;
      if (had.d) this.doneToSend = false;
    } catch (e) {
      if (e.status === 409) { this.scoresToSend = null; this.doneToSend = false; } else this.votesDirty = this.votesDirty || had.v;
      if (e.status !== 409 && e.status !== 400) { this.syncing = false; await sleep(1000); }
    }
    this.syncing = false;
    if (this.votesDirty || this.scoresToSend || this.doneToSend) setTimeout(() => this.sync(), 50);
  }

  // ------------------------------------------------------------ clock
  update(ms) {
    if (this.local) { this.local.update(ms); return; }
    if (this._phase === 'closed') return;
    // lobby arrivals, one by one
    if (this.joinQueue.length) {
      this.joinT += ms;
      // once the theme is drawn, speed the arrivals up so the reveal keeps its full length
      const gap = this._theme ? Math.max(0, Math.min(JOIN_GAP, ((this.revealEndsAt || 0) - Date.now() - LOCAL_TIMING.revealMs) / this.joinQueue.length)) : JOIN_GAP;
      while (this.joinQueue.length && this.joinT >= gap) {
        this.joinT -= gap;
        this.emit('join', { player: this.joinQueue.shift() });
      }
      if (!this.joinQueue.length && this._theme && !this.themeEmitted && this.status === 'online') {
        this.emitTheme(this.revealEndsAt - Date.now());
      }
    } else this.joinT = 0;
    if (this.status === 'online') {
      // make sure the server has my latest look before the dressing ends
      if (this._phase === 'dress' && this.draft && !this.me().ready && this.timeLeft() < 2500 && !this.lastCall) {
        this.lastCall = true;
        clearTimeout(this.lookTimer);
        this.lookTimer = null;
        this.sendLook(false);
      }
      return;
    }
    if (this.status !== 'detached') return;
    // ---- detached: finish the match locally (clock pauses with the tab, like a local room)
    this.lt += ms;
    for (;;) {
      let idx = -1;
      for (let i = 0; i < this.timers.length; i++) if (this.timers[i].at <= this.lt && (idx < 0 || this.timers[i].at < this.timers[idx].at)) idx = i;
      if (idx < 0) break;
      this.timers.splice(idx, 1)[0].fn();
      if (this._phase === 'closed') return;
    }
    if (this._phase === 'lobby' && this._theme && this.lt >= this.endsAt) this.localDress();
    else if (this._phase === 'dress' && this.lt >= this.endsAt) this.localRunway();
    else if (this._phase === 'runway' && this.lt >= this.walkEndsAt) this.localWalk();
    else if (this._phase === 'vote' && this.lt >= this.endsAt) this.localFinish();
  }

  // ------------------------------------------------------------ detached (finish locally)
  detach() {
    if (this.status !== 'online') return;
    const now = Date.now();
    this.stopNet();
    clearTimeout(this.holdTimer);
    this.status = 'detached';
    this.lt = 0;
    this.endsAt = Math.max(0, this.endsAt - now);
    this.walkEndsAt = Math.max(0, this.walkEndsAt - now);
    this.emit('mode', { online: false, reason: 'lost' });
    const at = (ms, fn) => this.at(ms, fn);

    if (this._phase === 'lobby') {
      if (!this._theme) {
        // nobody has dressed yet: real players we can't reach step out, the squad fills in
        for (const p of this._players.slice()) {
          if (p.isMe || p.isBot) continue;
          this._players.splice(this._players.indexOf(p), 1);
          const qi = this.joinQueue.indexOf(p);
          if (qi >= 0) this.joinQueue.splice(qi, 1); else this.emit('leave', { playerId: p.id });
        }
        this.flushJoins();
        const used = new Set(this._players.map((p) => p.id));
        const extra = STYLISTS.filter((s) => !used.has(s.id)).sort(() => Math.random() - 0.5).slice(0, Math.max(0, 8 - this._players.length));
        extra.forEach((st, i) => {
          const p = {
            id: st.id, name: st.name, title: st.title, color: st.color, isMe: false, isBot: true, isHuman: false,
            avatar: { eq: stylistSignature(st, this.lv), skin: stylistSkin(st), look: stylistLook(st) },
            ready: false, bias: st.bias, skill: rnd(0.3, 0.9), sid: 'local:' + st.id,
          };
          this._players.push(p);
          at(250 + i * 300, () => this.emit('join', { player: p }));
        });
        if (!this.seed) this.seed = Math.random().toString(36).slice(2);
        const avoid = new Set(this.opts.recentThemes || []);
        const pool = THEMES.filter((t) => !avoid.has(t.id));
        const th = pool[Math.floor(Math.random() * pool.length)] || THEMES[0];
        at(250 + extra.length * 300 + 400, () => {
          this.setTheme(THEMES.indexOf(th));
          this.emitTheme(LOCAL_TIMING.revealMs);
          this.endsAt = this.lt + this._revealMs;
        });
        this.endsAt = Infinity;
      } else {
        this.flushJoins();
        this.emitTheme(Math.max(1800, this.endsAt));
        this.endsAt = Math.max(this.endsAt, this.lt + 1800);
      }
    } else if (this._phase === 'dress') {
      this.planBotReady();
    }
  }

  at(ms, fn) { this.timers.push({ at: this.lt + ms, fn }); }

  planBotReady() {
    for (const b of this._players) {
      if (!b.isBot || b.ready) continue;
      this.at(rnd(0.15, 0.9) * Math.max(0, this.endsAt - this.lt), () => this.botReady(b));
    }
  }

  botReady(b) {
    if (this._phase !== 'dress' || b.ready) return;
    b.ready = true;
    this.emit('ready', { playerId: b.id, count: this._players.filter((p) => p.ready).length });
  }

  hurryBots() {
    if (this.status !== 'detached') return;
    let k = 0;
    for (const b of this._players) if (b.isBot && !b.ready) this.at(250 + 220 * k++, () => this.botReady(b));
    if (this._players.every((p) => p.ready || p.isBot)) this.endsAt = Math.min(this.endsAt, this.lt + 600 + 220 * k + 700);
  }

  localDress() {
    this.flushJoins();
    this._phase = 'dress';
    this.endsAt = this.lt + LOCAL_TIMING.dressMs;
    this.emit('phase', { phase: 'dress', endsIn: LOCAL_TIMING.dressMs });
    this.planBotReady();
  }

  localRunway() {
    const me = this.me();
    if (this.draft) me.avatar = clone(this.draft);
    for (const p of this._players) {
      p.ready = true;
      if (p.isBot) p.avatar = { ...p.avatar, eq: p.finalEq };
      p.score = themeScore(p.avatar.eq, this._theme, p.avatar.look).score;
    }
    const others = this._players.filter((p) => !p.isMe).map((p) => p.id).sort(() => Math.random() - 0.5);
    others.splice(Math.min(others.length, 2 + Math.floor(Math.random() * 4)), 0, me.id);
    this._order = others;
    this.walkIdx = -1;
    this._phase = 'runway';
    this.emit('phase', { phase: 'runway', endsIn: this._order.length * LOCAL_TIMING.walkMs });
    this.localWalk();
  }

  localWalk() {
    this.walkIdx++;
    if (this.walkIdx >= this._order.length) {
      this._walker = null;
      const unrated = this._players.filter((p) => !p.isMe && !this._myVotes[p.id]).length;
      this._phase = 'vote';
      const dur = unrated ? LOCAL_TIMING.voteMs : LOCAL_TIMING.tallyMs;
      this.endsAt = this.lt + dur;
      this.emit('phase', { phase: 'vote', endsIn: dur });
      return;
    }
    this._walker = this._order[this.walkIdx];
    this.walkEndsAt = this.lt + LOCAL_TIMING.walkMs;
    this.emit('walk', { playerId: this._walker, index: this.walkIdx, endsIn: LOCAL_TIMING.walkMs });
  }

  localFinish() {
    if (this._phase !== 'vote') return;
    const tally = {};
    for (const p of this._players) {
      if (p.score === undefined) p.score = themeScore(p.avatar.eq, this._theme, p.avatar.look).score;
      tally[p.id] = { id: p.id, total: 0, votes: 0, score: p.score, received: {} };
    }
    // only the Glam Squad and you vote: we can't hear from the other real players
    for (const voter of this._players) {
      if (!voter.isBot) continue;
      for (const p of this._players) {
        if (p.id === voter.id) continue;
        const s = Math.max(1, Math.min(5, Math.round(expectedStars(p.score) + (voter.bias || 0) + gauss() * 0.55)));
        tally[p.id].total += s;
        tally[p.id].votes++;
        tally[p.id].received[voter.id] = s;
      }
    }
    for (const [id, s] of Object.entries(this._myVotes)) {
      if (!tally[id]) continue;
      tally[id].total += s;
      tally[id].votes++;
      tally[id].received[this._meId] = s;
    }
    evenVotes(tally);
    const res = Object.values(tally).map((r) => ({ ...r, avg: r.votes ? r.total / r.votes : 0 }));
    res.sort((a, b) => b.avg - a.avg || b.score - a.score);
    res.forEach((r, i) => { r.place = i + 1; });
    this._results = res;
    this._phase = 'results';
    this.endsAt = this.lt;
    this.emit('phase', { phase: 'results', endsIn: 0 });
    this.emit('results', { results: res });
  }
}
