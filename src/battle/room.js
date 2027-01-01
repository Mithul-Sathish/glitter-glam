// Style Battle ROOM — the one object the battle UI talks to.
//
// A Room runs one match: lobby -> theme reveal -> dressing -> runway (rate
// each rival while she walks) -> final votes -> results. The UI never decides
// who won; it renders whatever the Room says. createLocalRoom() below is the
// fully offline implementation with NPC stylists (the Glam Squad). An online
// implementation (real players + bot fill) must expose the SAME interface:
//
// ---------------------------------------------------------------- state
//   room.players   Player[]  in join order. Player = {
//                    id, name, title, color,       // title: short tagline, color: name-tag colour
//                    isMe, isBot,                   // isBot -> UI shows the "GLAM SQUAD" ribbon
//                    avatar: { eq, skin, look },    // lobby: current outfit; from 'runway': final look
//                    ready }                        // locked in their look this round
//   room.meId      id of the local player
//   room.theme     theme object from themes.js (null until revealed)
//   room.rack      item ids the local player may borrow this round (loaners)
//   room.phase     'lobby' | 'dress' | 'runway' | 'vote' | 'results' | 'closed'
//   room.order     player ids in runway order (set when 'runway' starts)
//   room.walker    id of the player on the runway right now (or null)
//   room.myVotes   { playerId: stars } the local player's votes so far
//   room.results   null, or Result[] best first. Result = {
//                    id, place (1-based), total (stars), votes (count), avg,
//                    score (0..100 theme score), received { voterId: stars } }
//   room.revealMs  how long the UI's theme reveal runs between 'theme' and 'dress'
//
// ---------------------------------------------------------------- methods
//   room.on(evt, fn) -> unsubscribe fn
//   room.start()               begin (local: pass {previewed: true} after showing room.preview)
//   room.update(ms)            call every frame; local rooms use it as their
//                              clock (so a hidden tab pauses the match)
//   room.timeLeft()            ms left in the current phase / current walk
//   room.updateLook(avatar)    live draft of my look while dressing (used if time runs out)
//   room.submitLook(avatar)    lock in my look (ready)
//   room.vote(playerId, stars) rate a rival 1..5 (runway or vote phase, never yourself)
//   room.doneVoting()          I've finished rating — speed up the vote phase
//   room.openBallot()          local only: switch from runway to voting on all looks
//   room.leave()               quit; the room closes and emits 'closed'
//
// ---------------------------------------------------------------- events
//   'join'    { player }                  someone entered the lobby
//   'theme'   { theme, rack, revealMs }   theme drawn — UI plays the reveal
//   'phase'   { phase, endsIn }           phase changed (endsIn ms, may shrink later)
//   'ready'   { playerId, count }         a stylist locked in her look
//   'walk'    { playerId, index, endsIn } next stylist on the runway
//   'voted'   { from, to, stars }         a vote was cast (local rooms only echo MY votes;
//                                         rival votes stay secret until results)
//   'results' { results }                 final standings
//   'closed'  {}

import { ITEMS, isMythic } from '../items.js';
import { THEMES, themeScore, bestOutfit, dressBot, battleRack } from './themes.js';
import { STYLISTS, stylistLook, stylistSignature, stylistSkin } from './stylists.js';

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
function gauss() { return (Math.random() + Math.random() + Math.random() - 1.5) / 0.5; } // ~N(0,1)

/** Expected stars an honest judge gives for a 0..100 theme score. */
export function expectedStars(score) {
  return 1.3 + 3.7 * Math.max(0, Math.min(1, (score - 18) / 66));
}

/**
 * Everyone is ranked on the same number of votes, so the star totals shown
 * on the podium always agree with the places (a rival you didn't rate, or a
 * stylist who can't vote for herself, would otherwise have fewer votes and a
 * lower total than someone she beat). A missing vote counts as that look's
 * rounded average. Mutates the tally rows { total, votes }.
 */
export function evenVotes(tally) {
  const rows = Object.values(tally);
  const n = rows.reduce((m, r) => Math.max(m, r.votes), 0);
  for (const r of rows) {
    if (!r.votes || r.votes >= n) continue;
    r.total += Math.round(r.total / r.votes) * (n - r.votes);
    r.votes = n;
  }
}

// Also used by OnlineRoom for server synchronization and disconnect recovery.
export const LOCAL_TIMING = {
  joinMs: 380,       // per stylist entering the lobby
  revealMs: 6200,    // theme slot machine + 3-2-1
  dressMs: 75000,
  dressMsFirst: 90000,
  walkMs: 5200,      // each runway walk
  walkAfterVoteMs: 1500,
  voteMs: 15000,
  tallyMs: 2200,
};

// A solo match can fill the booths immediately and spend less time on the
// reel. Keep the full dressing, judging and unskipped runway timers.
const SOLO_TIMING = {
  ...LOCAL_TIMING,
  joinMs: 160,
  revealMs: 4000,
  walkAfterVoteMs: 1000, // five stars take 880 ms to fly to the runway
};

/**
 * Offline room with 7 Glam Squad stylists.
 * opts: { me: { name, avatar }, owned: [ids], level, form (-3..3 recent results),
 *         firstBattle (bool), themeId?, recentThemes? [ids to avoid],
 *         challenger? { name, title, color, ribbon, avatar, targetAvg|null } (a friend's
 *         challenge-link look: replaces one rival, player.isChallenger, score held at targetAvg) }
 */
export function createLocalRoom(opts) {
  return new LocalRoom(opts);
}

class LocalRoom extends Emitter {
  constructor(opts) {
    super();
    this.opts = opts;
    this.T = { ...SOLO_TIMING, ...(opts.timing || {}) };
    this.t = 0;
    this.phase = 'lobby';
    this.meId = 'me';
    this.players = [];
    this.theme = null;
    this.rack = [];
    this.order = [];
    this.walker = null;
    this.myVotes = {};
    this.results = null;
    this.revealMs = this.T.revealMs;
    this.timers = [];
    this.endsAt = 0;
    this.started = false;
    this.lv = Math.max(1, opts.level || 1);

    const me = {
      id: this.meId, name: opts.me.name || 'You', title: 'That\'s you!', color: 0xff5f9e,
      isMe: true, isBot: false, avatar: structuredClone(opts.me.avatar), ready: false,
    };
    const chOpt = opts.challenger; // a friend's challenge link (src/viral/challenge.js)
    const squad = STYLISTS.slice().sort(() => Math.random() - 0.5).slice(0, chOpt ? 6 : 7);
    this.bots = squad.map((st) => ({
      id: st.id, name: st.name, title: st.title, color: st.color, isMe: false, isBot: true, ready: false,
      avatar: { eq: stylistSignature(st, this.lv), skin: stylistSkin(st), look: stylistLook(st) },
      bias: st.bias,
    }));
    if (chOpt) {
      // her saved look walks as one of the rivals (not a live player, not a bot:
      // isChallenger + its own ribbon); she judges like a neutral Glam Squad member
      this.challenger = {
        id: 'challenger', name: chOpt.name, title: chOpt.title, color: chOpt.color, isMe: false, isBot: false,
        isChallenger: true, ribbon: chOpt.ribbon, ready: false, avatar: structuredClone(chOpt.avatar),
        bias: 0, fixedEq: structuredClone(chOpt.avatar.eq), targetAvg: chOpt.targetAvg,
      };
      this.bots.splice(2 + Math.floor(Math.random() * 3), 0, this.challenger);
    }
    this.joinQueue = [me, ...this.bots];
    // Local matches can show the brief before the timer starts, without
    // simulating matchmaking. Challenge links always keep their own theme.
    const avoid = new Set(opts.recentThemes || []);
    const pool = THEMES.filter((t) => !avoid.has(t.id));
    this.preview = THEMES.find((t) => t.id === opts.themeId) || pool[Math.floor(Math.random() * pool.length)] || THEMES[0];
  }

  // ------------------------------------------------------------ clock
  at(ms, fn) { this.timers.push({ at: this.t + ms, fn }); }
  update(ms) {
    if (this.phase === 'closed' || !this.started) return;
    this.t += ms;
    // run due timers in time order (a timer may schedule more)
    for (;;) {
      let idx = -1;
      for (let i = 0; i < this.timers.length; i++) if (this.timers[i].at <= this.t && (idx < 0 || this.timers[i].at < this.timers[idx].at)) idx = i;
      if (idx < 0) break;
      const tm = this.timers.splice(idx, 1)[0];
      tm.fn();
      if (this.phase === 'closed') return;
    }
    if (this.phase === 'dress' && this.t >= this.endsAt) this.endDress();
    else if (this.phase === 'runway' && this.t >= this.endsAt) this.nextWalk();
    else if (this.phase === 'vote' && this.t >= this.endsAt) this.finish();
  }
  timeLeft() { return Math.max(0, this.endsAt - this.t); }
  setPhase(phase, dur) {
    this.phase = phase;
    this.endsAt = this.t + dur;
    this.emit('phase', { phase, endsIn: dur });
  }

  // ------------------------------------------------------------ lobby
  start({ previewed = false } = {}) {
    if (this.started || this.phase === 'closed') return;
    this.started = true;
    if (previewed) {
      this.revealMs = 0;
      this.players = this.joinQueue.slice();
      for (const player of this.players) this.emit('join', { player });
      this.drawTheme();
      return;
    }
    this.joinQueue.forEach((p, i) => this.at(i === 0 ? 0 : 250 + i * this.T.joinMs, () => {
      this.players.push(p);
      this.emit('join', { player: p });
    }));
    this.at(250 + this.joinQueue.length * this.T.joinMs + 500, () => this.drawTheme());
  }

  drawTheme() {
    this.theme = this.preview;
    this.rack = battleRack(this.theme, this.opts.owned || [], this.lv);
    this.myPool = ITEMS.filter((it) => (this.opts.owned || []).includes(it.id) || this.rack.includes(it.id));
    this.planBots();
    this.emit('theme', { theme: this.theme, rack: this.rack.slice(), revealMs: this.revealMs });
    this.at(this.revealMs, () => this.startDress());
  }

  /** Decide each rival's final outfit now, tuned so matches are close. */
  planBots() {
    const theme = this.theme;
    const me = this.players.find((p) => p.isMe);
    const potential = themeScore(bestOutfit(this.myPool, theme, me.avatar.look), theme, me.avatar.look).score;
    const form = Math.max(-3, Math.min(3, this.opts.form || 0));
    // rubber band: a losing run eases the squad off more than a winning run toughens it
    let k = 1 + (form < 0 ? 0.06 : 0.03) * form;
    if (this.lv <= 4) k *= this.lv <= 2 ? 0.95 : 0.98; // small wardrobes: a gentler squad
    if (this.opts.firstBattle) k *= 0.86;
    const bands = [[0.95, 1.05], [0.89, 1.0], [0.8, 0.93], [0.7, 0.88], [0.6, 0.8], [0.5, 0.72], [0.4, 0.66]];
    // the squad shops the same racks the player can borrow from
    const cap = Math.max(6, this.lv + 2);
    const botPool = ITEMS.filter((it) => it.lvl <= cap && (!isMythic(it) || this.lv >= it.lvl));
    const order = this.bots.slice().sort(() => Math.random() - 0.5);
    order.forEach((b, i) => {
      if (b.fixedEq) { b.finalEq = b.fixedEq; b.readyAt = rnd(0.25, 0.6); return; }
      const [lo, hi] = bands[i];
      const target = potential * k * rnd(lo, hi);
      let best = null, bestD = Infinity;
      for (let n = 0; n < 16; n++) {
        const eq = dressBot(botPool, theme, Math.random());
        const s = themeScore(eq, theme, b.avatar.look).score;
        const d = Math.abs(s - target);
        if (d < bestD) { bestD = d; best = eq; }
      }
      b.finalEq = best;
      b.readyAt = rnd(0.3, 0.92);
    });
  }

  // ------------------------------------------------------------ dressing
  startDress() {
    const dur = this.opts.firstBattle ? this.T.dressMsFirst : this.T.dressMs;
    this.setPhase('dress', dur);
    for (const b of this.bots) this.at(dur * b.readyAt, () => this.botReady(b));
  }

  botReady(b) {
    if (this.phase !== 'dress' || b.ready) return;
    b.ready = true;
    this.emit('ready', { playerId: b.id, count: this.players.filter((p) => p.ready).length });
  }

  updateLook(avatar) {
    if (this.phase !== 'dress' && this.phase !== 'lobby') return;
    this.draft = structuredClone(avatar);
  }

  submitLook(avatar) {
    if (this.phase !== 'dress') return;
    const me = this.players.find((p) => p.isMe);
    if (me.ready) return;
    this.draft = structuredClone(avatar);
    me.ready = true;
    this.emit('ready', { playerId: me.id, count: this.players.filter((p) => p.ready).length });
    // Computer looks are already planned. Leave just enough time for the
    // lock-in animation, without waiting for each stylist in turn.
    for (const b of this.bots) this.botReady(b);
    this.endsAt = Math.min(this.endsAt, this.t + 600);
  }

  endDress() {
    if (this.phase !== 'dress') return;
    const me = this.players.find((p) => p.isMe);
    if (this.draft) me.avatar = this.draft;
    me.ready = true;
    for (const b of this.bots) { b.ready = true; b.avatar = { ...b.avatar, eq: b.finalEq }; }
    // scores are fixed now
    for (const p of this.players) p.score = themeScore(p.avatar.eq, this.theme, p.avatar.look).score;
    // Open with the player's finished look, even on a quick round.
    const others = this.bots.map((b) => b.id).sort(() => Math.random() - 0.5);
    this.order = [me.id, ...others];
    this.walkIdx = -1;
    this.phase = 'runway';
    this.emit('phase', { phase: 'runway', endsIn: this.order.length * this.T.walkMs });
    this.nextWalk();
  }

  // ------------------------------------------------------------ runway
  nextWalk() {
    this.walkIdx++;
    if (this.walkIdx >= this.order.length) return this.openBallot();
    this.walker = this.order[this.walkIdx];
    this.walkStartedAt = this.t;
    this.endsAt = this.t + this.T.walkMs;
    this.emit('walk', { playerId: this.walker, index: this.walkIdx, endsIn: this.T.walkMs });
  }

  openBallot() {
    if (this.phase !== 'runway') return;
    this.walker = null;
    const unrated = this.bots.some((b) => !this.myVotes[b.id]);
    // Give the player time to inspect looks they skipped, up to another
    // ballot's worth. Done still goes straight to the tally.
    const skipped = Math.max(0, this.order.length - this.walkIdx - 1);
    const extra = Math.min(this.T.voteMs, skipped * this.T.walkMs);
    this.setPhase('vote', unrated ? this.T.voteMs + extra : this.T.tallyMs);
  }

  vote(playerId, stars) {
    if (this.phase !== 'runway' && this.phase !== 'vote') return false;
    if (playerId === this.meId) return false;
    const p = this.players.find((x) => x.id === playerId);
    if (!p) return false;
    // during the runway you can only rate stylists who have walked already
    if (this.phase === 'runway' && this.order.indexOf(playerId) > this.walkIdx) return false;
    this.myVotes[playerId] = Math.max(1, Math.min(5, Math.round(stars)));
    this.emit('voted', { from: this.meId, to: playerId, stars: this.myVotes[playerId] });
    if (this.phase === 'runway' && playerId === this.walker) {
      // Even an instant tap should let the stylist reach the front and pose.
      const firstPose = this.walkStartedAt + 2400;
      this.endsAt = Math.min(this.endsAt, Math.max(firstPose, this.t + this.T.walkAfterVoteMs));
    }
    if (this.phase === 'vote' && this.bots.every((b) => this.myVotes[b.id])) this.doneVoting();
    return true;
  }

  doneVoting() {
    if (this.phase === 'vote') this.endsAt = Math.min(this.endsAt, this.t + 900);
  }

  // ------------------------------------------------------------ results
  finish() {
    if (this.phase !== 'vote') return;
    const tally = {};
    for (const p of this.players) tally[p.id] = { id: p.id, total: 0, votes: 0, score: p.score, received: {} };
    for (const voter of this.bots) {
      for (const p of this.players) {
        if (p.id === voter.id) continue;
        // the home crowd is a little kinder to you (extra kind on your first battle)
        const home = p.isMe ? (this.opts.firstBattle ? 0.45 : 0.1) : 0;
        const e = expectedStars(p.score) + voter.bias + home + gauss() * 0.55;
        const s = Math.max(1, Math.min(5, Math.round(e)));
        tally[p.id].total += s;
        tally[p.id].votes++;
        tally[p.id].received[voter.id] = s;
      }
    }
    for (const [id, s] of Object.entries(this.myVotes)) {
      if (!tally[id]) continue;
      tally[id].total += s;
      tally[id].votes++;
      tally[id].received[this.meId] = s;
    }
    if (this.challenger) this.pinChallenger(tally[this.challenger.id]);
    evenVotes(tally);
    const res = Object.values(tally).map((r) => ({ ...r, avg: r.pinned != null ? r.pinned : r.votes ? r.total / r.votes : 0 }));
    res.sort((a, b) => b.avg - a.avg || b.score - a.score);
    res.forEach((r, i) => { r.place = i + 1; });
    this.results = res;
    this.phase = 'results';
    this.endsAt = this.t;
    this.emit('phase', { phase: 'results', endsIn: 0 });
    this.emit('results', { results: res });
  }

  /**
   * A challenge link's look keeps the score it was sent with: the squad's
   * votes for her are spread so her total matches, and her average is held
   * at exactly that number (so "beat 8.7" means beat 8.7).
   */
  pinChallenger(t) {
    if (!t) return;
    const target = this.challenger.targetAvg != null ? this.challenger.targetAvg : expectedStars(t.score);
    const mine = t.received[this.meId] || 0;
    const voters = Object.keys(t.received).filter((id) => id !== this.meId);
    if (voters.length) {
      let left = Math.round(target * t.votes) - mine;
      voters.forEach((id, i) => {
        const s = Math.max(1, Math.min(5, Math.round(left / (voters.length - i))));
        t.received[id] = s;
        left -= s;
      });
      t.total = Object.values(t.received).reduce((a, b) => a + b, 0);
    }
    t.pinned = Math.round(target * 100) / 100;
  }

  leave() {
    if (this.phase === 'closed') return;
    this.phase = 'closed';
    this.timers = [];
    this.emit('closed', {});
  }
}
