// Style Battle progress + rewards, kept in the save under save.battle (ext()).
//
//   battleStats()  -> { played, wins, top3, bestAvg, bestTotal, streak, bestStreak,
//                       themes: { id: { plays, wins, best } }, form, lastWinDay,
//                       recent: [themeIds], rivals: { stylistId: { met, beat } }, judged }
//   recordBattle({ results, theme, myVotes, players }) -> reward summary (see below)
//   forfeitBattle() -> leaving mid-match ends the win streak
//
// A finished battle also counts as a runway show for the older systems:
// save.shows / save.wins / save.winStreak / save.bestShow (avg stars x 2 = a
// rating out of 10) and today's show counter, then emits
//   'battle:end' { place, stars, avg, theme, field, won, score }
//   'show:end'   { rating, place, won, field, theme, mode: 'battle' }

import { save, persist, earnCoins, ext, todayStats } from '../save.js';
import { emit } from '../events.js';
import { THEMES } from './themes.js';

const DEFAULTS = {
  played: 0, wins: 0, top3: 0, bestAvg: 0, bestTotal: 0, streak: 0, bestStreak: 0,
  themes: {}, form: 0, lastWinDay: '', recent: [], rivals: {}, judged: 0,
};

export function battleStats() { return ext('battle', DEFAULTS); }

// (integration economy pass: lower places pay a little more, so a tough battle still
// feels worth ~1.5 minigame rounds; a podium finish pays about two)
export const PLACE_COINS = [260, 190, 150, 120, 100, 85, 75, 65];
export const FIRST_WIN_TODAY = 120;

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Themes the player has won at least once ("theme crowns"). */
export function themeCrowns() {
  const st = battleStats();
  const won = THEMES.filter((t) => st.themes[t.id] && st.themes[t.id].wins > 0).length;
  return { won, total: THEMES.length };
}

export function firstWinAvailable() { return battleStats().lastWinDay !== today(); }

/** How closely my votes matched the rest of the room (0..1 per rival). */
function judgeScore(results, myVotes, meId) {
  let sum = 0, n = 0;
  for (const r of results) {
    if (r.id === meId || !myVotes[r.id]) continue;
    const others = Object.entries(r.received).filter(([v]) => v !== meId).map(([, s]) => s);
    if (!others.length) continue;
    const avg = others.reduce((a, b) => a + b, 0) / others.length;
    sum += 1 - Math.min(1, Math.abs(myVotes[r.id] - avg) / 3);
    n++;
  }
  return { closeness: n ? sum / n : 0, rated: n };
}

/**
 * Store the outcome and pay out. Returns
 * { place, won, avg, total, field, lines: [{ label, coins }], coins, levels,
 *   streak, newThemeBest, newCrown, crowns, firstWin }
 */
export function recordBattle({ results, theme, myVotes, meId, players }) {
  const st = battleStats();
  const me = results.find((r) => r.id === meId);
  const place = me.place;
  const won = place === 1;
  const field = results.length;
  const avg = Math.round(me.avg * 100) / 100;

  // ---- battle stats ----
  st.played++;
  if (place <= 3) st.top3++;
  st.bestAvg = Math.max(st.bestAvg, avg);
  st.bestTotal = Math.max(st.bestTotal, me.total);
  const th = st.themes[theme.id] || (st.themes[theme.id] = { plays: 0, wins: 0, best: 0 });
  const hadCrown = th.wins > 0;
  const newThemeBest = th.plays > 0 && avg > th.best;
  th.plays++;
  th.best = Math.max(th.best, avg);
  if (won) th.wins++;
  st.recent = [theme.id, ...st.recent.filter((id) => id !== theme.id)].slice(0, 6);
  st.form = Math.max(-3, Math.min(3, st.form + (won ? 1 : place > 3 ? -1 : 0)));
  const firstWin = won && st.lastWinDay !== today();
  if (won) {
    st.wins++;
    st.streak++;
    st.bestStreak = Math.max(st.bestStreak, st.streak);
    st.lastWinDay = today();
  } else st.streak = 0;
  for (const r of results) {
    if (r.id === meId) continue;
    const p = players.find((x) => x.id === r.id);
    if (!p || !p.isBot) continue;
    const rv = st.rivals[r.id] || (st.rivals[r.id] = { met: 0, beat: 0 });
    rv.met++;
    if (place < r.place) rv.beat++;
  }
  const judge = judgeScore(results, myVotes, meId);
  if (judge.rated) st.judged++;

  // ---- shared runway stats (daily challenges, mythic trials, rankings) ----
  const rating = Math.round(avg * 20) / 10; // out of 10
  save.shows = (save.shows || 0) + 1;
  todayStats().shows++;
  save.bestShow = Math.max(save.bestShow || 0, rating);
  if (won) {
    save.wins = (save.wins || 0) + 1;
    save.winStreak = (save.winStreak || 0) + 1;
    save.bestWinStreak = Math.max(save.bestWinStreak || 0, save.winStreak);
  } else save.winStreak = 0;

  // ---- coins ----
  const lines = [];
  const ord = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'][place - 1] || `${place}th`;
  lines.push({ label: `${ord} place`, coins: PLACE_COINS[Math.min(place, PLACE_COINS.length) - 1] });
  lines.push({ label: `Theme match ${me.score}%`, coins: Math.round(me.score * 0.8) });
  const judgeCoins = Math.round(40 * judge.closeness * Math.min(1, judge.rated / Math.max(1, field - 1)));
  if (judgeCoins > 0) lines.push({ label: "Judge's eye", coins: judgeCoins });
  if (won && st.streak >= 2) lines.push({ label: `Win streak x${st.streak}`, coins: Math.min(200, 40 * (st.streak - 1)) });
  if (firstWin) lines.push({ label: 'First win today', coins: FIRST_WIN_TODAY });
  const coins = lines.reduce((a, l) => a + l.coins, 0);
  persist();
  const { levels } = earnCoins(coins, { source: 'battle' });

  const realPlayers = players.filter((p) => p.isHuman && !p.isMe).length; // other people in an online room
  emit('battle:end', { place, stars: me.total, avg, theme: theme.id, field, won, score: me.score, realPlayers });
  emit('show:end', { rating, place, won, field, theme: theme.id, mode: 'battle' });

  const crowns = themeCrowns();
  return {
    place, won, avg, total: me.total, votes: me.votes, field, lines, coins, levels,
    streak: st.streak, newThemeBest, newCrown: won && !hadCrown, crowns, firstWin,
    judge: judge.closeness,
  };
}

/** Leaving after the dressing started forfeits the round: the streak ends. */
export function forfeitBattle() {
  const st = battleStats();
  st.streak = 0;
  save.winStreak = 0;
  persist();
}
