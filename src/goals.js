// "Next goal": the home screen always shows ONE clear thing to do next, picked
// from every feature by urgency (src/scenes/menu.js draws it as a banner).
//
//   registerGoal({ id, check() })
//       check() returns null (nothing to suggest right now) or
//       { score, title, sub?, icon, color, progress?, go(scene) }
//         score     urgency 0-100+ (higher wins; see the bands below)
//         title     short call to action ("Claim your free capsule!")
//         sub       optional second line ("Ready now · tap to open")
//         icon      a makeIcon() kind from ui.js
//         color     banner accent colour
//         progress  optional 0..1 bar under the text
//         tag       optional word on the banner's tab (default 'NEXT GOAL', or 'READY!' at 90+)
//         go(scene) what tapping the banner does (open a panel or G.go somewhere)
//
// Urgency bands used by the built-in goals:
//   90-100  something is waiting to be CLAIMED right now (daily gift, pass rewards,
//           free capsule, league results, full boutique till, star reward)
//   70-89   time-limited or care things (last day of the league week, pet care,
//           a daily quest one step from done, first win of the day)
//   45-69   progress that is close (a pass tier, the promotion zone, a buyable piece)
//   20-44   longer goals (saving up for a piece, next level, crowns, mythics)
// A goal's score may rise as it gets closer (e.g. a pass tier 90% done).

import { G } from './game.js';
import { save, level, levelThreshold, nextRank, rankFor } from './save.js';
import { popupsHeld } from './features.js';
import { dailyState, todaysChallenges, openDailyPanel } from './daily.js';
import { nextMythicGoal } from './mythic.js';
import { passSummary, quests, seasonInfo } from './pass.js';
import { leagueState, myStanding, tierInfo, boostLeft, TOP, ZONE } from './league.js';
import { freeReady, freeIn, capsuleState } from './capsule.js';
import { boutique, pending as tillPending, fullIn, ratePerHour } from './boutique.js';
import { ownedPets, equippedPet, careInfo, pet } from './pets.js';
import { unlockGoal, nextReward, starTotal, featuredGame, gameName } from './mastery.js';
import { battleStats, firstWinAvailable, themeCrowns, FIRST_WIN_TODAY } from './battle/stats.js';
import { fmt } from './util.js';

const goals = [];

export function registerGoal(def) {
  const i = goals.findIndex((g) => g.id === def.id);
  if (i >= 0) goals.splice(i, 1);
  goals.push(def);
}

/** Every goal that has something to say right now, most urgent first. */
export function allGoals() {
  const out = [];
  for (const g of goals) {
    let r = null;
    try { r = g.check(); } catch (e) { console.warn('[goals]', g.id, e); }
    if (r && r.title) out.push({ id: g.id, ...r });
  }
  out.sort((a, b) => b.score - a.score);
  return out;
}

/** The ONE goal the home screen shows (null while the first-session guide runs). */
export function nextGoal() {
  if (popupsHeld() && !save.onboard?.done) {
    // the first-session guide is pointing at the Wardrobe: the banner says the same thing
    const o = save.onboard;
    if (o && !o.done && o.step === 'shop') {
      return { id: 'onboard-shop', score: 1000, tag: 'START HERE', title: `Spend your ${fmt(save.coins)} coins!`, sub: 'Pick something pretty in the Wardrobe', icon: 'dress', color: 0xa66ae0, go: goTo('wardrobe') };
    }
    return null;
  }
  return allGoals()[0] || null;
}

// ------------------------------ helpers ------------------------------

const onboarded = () => !save.onboard || save.onboard.done;
const scenes = {
  hub: () => import('./scenes/gamehub.js').then((m) => m.GameHubScene),
  wardrobe: () => import('./scenes/wardrobe.js').then((m) => m.WardrobeScene),
  battle: () => import('./battle/scene.js').then((m) => m.StyleBattleScene),
  capsule: () => import('./scenes/capsule.js').then((m) => m.CapsuleScene),
  boutique: () => import('./scenes/boutique.js').then((m) => m.BoutiqueScene),
  pets: () => import('./scenes/pets.js').then((m) => m.PetScene),
};
const goTo = (key, params) => async () => { const S = await scenes[key](); G.go(S, params || {}); };
const rebuildRail = (scene) => () => { if (scene && scene.buildSideButtons) scene.buildSideButtons(); if (scene && scene.refreshGoal) scene.refreshGoal(true); };
const openPass = (tab) => async (scene) => {
  const { openPassPanel } = await import('./passui.js');
  openPassPanel(scene, { tab, onClose: rebuildRail(scene) });
};
const openLeague = async (scene) => {
  const { openLeaguePanel } = await import('./leagueui.js');
  openLeaguePanel(scene, { onClose: rebuildRail(scene) });
};
const plural = (n, w) => `${fmt(n)} ${w}${n === 1 ? '' : 's'}`;
function shortTime(ms) {
  const m = Math.max(1, Math.ceil(ms / 60000));
  if (m >= 60 * 24) return `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`;
  if (m >= 60) return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
  return `${m}m`;
}

// ------------------------------ claimable now (90-100) ------------------------------

registerGoal({
  id: 'daily',
  check: () => {
    const st = dailyState();
    if (st.claimable) {
      return { score: 100, title: `Claim your Day ${((st.nextStreak - 1) % 7) + 1} gift!`, sub: st.streak >= 2 ? `🔥 ${st.streak}-day streak · keep it going` : 'Free coins every day you visit', icon: 'calendar', color: 0xe0596d, go: (scene) => openDailyPanel(scene, rebuildRail(scene)) };
    }
    const ready = todaysChallenges().filter((c) => c.done && !c.claimed);
    if (ready.length) {
      return { score: 91, title: 'Daily challenge done!', sub: `Claim ${plural(ready.reduce((a, c) => a + c.coins, 0), 'coin')}`, icon: 'check', color: 0xe0596d, go: (scene) => openDailyPanel(scene, rebuildRail(scene)) };
    }
    return null;
  },
});

registerGoal({
  id: 'league-result',
  check: () => (leagueState().pending ? { score: 99, title: 'Your league results are in!', sub: 'See where you finished · collect your reward', icon: 'league', color: tierInfo(leagueState().tier).color, go: openLeague } : null),
});

registerGoal({
  id: 'pass-claim',
  check: () => {
    const s = passSummary();
    if (s.prevLeft) return { score: 97, title: `Season rewards waiting!`, sub: `${plural(s.prevLeft, 'reward')} from last season · claim before they go`, icon: 'crown', color: 0x7a4fd0, go: openPass('rewards') };
    if (s.rewards) return { score: 95, title: `${plural(s.rewards, 'Glam Pass reward')} to claim!`, sub: `Tier ${s.tier} reached`, icon: 'crown', color: 0x7a4fd0, go: openPass('rewards') };
    if (s.quests) return { score: 93, title: `${s.quests === 1 ? 'A quest is' : plural(s.quests, 'quest') + ' are'} complete!`, sub: 'Claim the Glam XP', icon: 'check', color: 0x7a4fd0, go: openPass('quests') };
    return null;
  },
});

registerGoal({
  id: 'capsule-free',
  check: () => {
    if (!onboarded() || !freeReady()) return null;
    const first = !capsuleState().pulls;
    return { score: 94, title: first ? 'Your first capsule is FREE!' : 'Claim your free capsule!', sub: 'Turn the crank · what will you get?', icon: 'capsule', color: 0xb05ef0, go: goTo('capsule') };
  },
});

registerGoal({
  id: 'boutique',
  check: () => {
    const b = boutique();
    if (!b.introSeen) return null;
    const p = Math.floor(tillPending());
    if (p < 1) return null;
    const full = fullIn() <= 0;
    if (full) return { score: 92, title: 'Your boutique till is FULL!', sub: `Collect ${plural(p, 'coin')} before it stops filling`, icon: 'shop', color: 0xf0607e, go: goTo('boutique') };
    if (p >= Math.max(40, ratePerHour() * 1.5)) return { score: 62, title: `Collect ${plural(p, 'coin')} at your boutique`, sub: `Full in ${shortTime(fullIn())}`, icon: 'shop', color: 0xf0607e, progress: 1 - fullIn() / (fullIn() + (p / Math.max(1, ratePerHour())) * 3600e3), go: goTo('boutique') };
    return null;
  },
});

registerGoal({
  id: 'star-reward',
  check: () => {
    const nr = nextReward();
    if (!nr) return null;
    const have = starTotal();
    if (nr.at <= have) return { score: 90, title: 'A star reward is waiting!', sub: `${have} mastery stars · open Minigames`, icon: 'star', color: 0xf5a91a, go: goTo('hub') };
    return null;
  },
});

// ------------------------------ time-limited / care (70-89) ------------------------------

registerGoal({
  id: 'pet-care',
  check: () => {
    const kind = equippedPet() || (ownedPets()[0] && ownedPets()[0].id);
    if (!kind) return null;
    const ci = careInfo(kind);
    if (!ci || !ci.pending) return null;
    const name = (pet(kind) && pet(kind).name) || 'Your pet';
    const next = ci.next > 0 ? ` · ${plural(ci.next, 'care day')} to grow up` : '';
    if (!ci.fed) return { score: 78, title: `${name} is hungry!`, sub: `Feed her a treat${next}`, icon: 'paw', color: 0xff8fc7, go: goTo('pets') };
    return { score: 74, title: `${name} wants pats!`, sub: `${Math.max(0, 6 - ci.taps)} more pats for today's care bonus`, icon: 'paw', color: 0xff8fc7, progress: Math.min(1, ci.taps / 6), go: goTo('pets') };
  },
});

registerGoal({
  id: 'league',
  check: () => {
    const st = leagueState();
    if (!st.joined || st.pending) return null;
    const s = myStanding();
    const T = tierInfo(st.tier);
    const lastDay = s.left < 86400e3;
    const left = shortTime(s.left);
    if (s.zone === 'down') {
      return { score: lastDay ? 88 : 68, title: `Danger zone! ${fmt(s.toNext)} GP to climb`, sub: `#${s.rank} in ${T.name} · ${left} left`, icon: 'league', color: 0xe8263f, go: openLeague };
    }
    if (st.tier < TOP && s.rank > ZONE && s.toZone > 0) {
      const next = tierInfo(st.tier + 1);
      const close = s.toZone <= 60;
      if (!close && !lastDay) return { score: 46, title: `${fmt(s.toZone)} GP to the promotion zone`, sub: `#${s.rank} in ${T.name} · ${next.name} is next`, icon: 'league', color: T.color, go: openLeague };
      return { score: lastDay ? 86 : 66, title: `${fmt(s.toZone)} GP to reach ${next.name}!`, sub: `#${s.rank} · promotion zone is top ${ZONE} · ${left} left`, icon: 'league', color: next.color, go: openLeague };
    }
    if (s.rank > 1 && s.toNext > 0 && s.toNext <= 80) {
      return { score: lastDay ? 72 : 52, title: `${fmt(s.toNext)} GP to pass ${s.ahead ? s.ahead.name : 'the next stylist'}`, sub: `#${s.rank} in ${T.name} · ${left} left`, icon: 'league', color: T.color, go: openLeague };
    }
    return null;
  },
});

registerGoal({
  id: 'quest-close',
  check: () => {
    // a daily quest that is at least half done (but not finished)
    const q = quests('day').filter((x) => !x.done && x.need > 0 && x.have / x.need >= 0.5).sort((a, b) => b.have / b.need - a.have / a.need)[0];
    if (!q) return null;
    const left = q.need - q.have;
    const near = left === 1 || q.have / q.need >= 0.8;
    return { score: near ? 76 : 56, title: q.text, sub: `Daily quest · ${fmt(q.have)}/${fmt(q.need)} · +${q.xp} Glam XP`, icon: 'check', color: 0x7a4fd0, progress: q.have / q.need, go: openPass('quests') };
  },
});

registerGoal({
  id: 'battle',
  check: () => {
    if (!onboarded()) return null;
    const st = battleStats();
    if (!st.played) return { score: (save.plays || 0) >= 1 ? 80 : 60, title: 'Try Style Battle!', sub: 'Dress for a surprise theme · beat 7 rivals', icon: 'trophy', color: 0xff3d8a, go: goTo('battle') };
    if (firstWinAvailable()) return { score: 58, title: `Win a Style Battle today`, sub: `First win of the day: +${FIRST_WIN_TODAY} bonus coins`, icon: 'trophy', color: 0xff3d8a, go: goTo('battle') };
    return null;
  },
});

registerGoal({
  id: 'first-round',
  check: () => (onboarded() && (save.plays || 0) === 0 ? { score: 84, title: 'Play a minigame!', sub: 'Earn coins for new outfits · first rounds pay ×2', icon: 'star', color: 0xff5f9e, go: goTo('hub') } : null),
});

// ------------------------------ close progress (45-69) ------------------------------

registerGoal({
  id: 'shop',
  check: () => {
    const g = unlockGoal();
    if (!g) return null;
    if (g.ready) return { score: 64, title: `You can buy ${g.item.name}!`, sub: `${fmt(g.item.price)} coins · try it on in the Wardrobe`, icon: 'dress', color: 0xa66ae0, progress: 1, go: goTo('wardrobe', { cat: g.item.cat, focus: g.item.id }) };
    const frac = g.have / g.item.price;
    return { score: 30 + Math.round(frac * 25), title: `${fmt(g.need)} more coins for ${g.item.name}`, sub: 'Play minigames and battles to earn them', icon: 'coin', color: 0xf5a91a, progress: frac, go: goTo('hub') };
  },
});

registerGoal({
  id: 'pass-tier',
  check: () => {
    const s = passSummary();
    const p = s.progress;
    if (!p || p.max) return null;
    const left = p.need - p.into;
    return { score: 40 + Math.round(p.frac * 22), title: `Pass tier ${p.tier + 1} is ${fmt(left)} XP away`, sub: `Glam Pass · ${seasonInfo().theme.name}`, icon: 'crown', color: 0x7a4fd0, progress: p.frac, go: openPass('rewards') };
  },
});

registerGoal({
  id: 'league-boost',
  check: () => {
    const st = leagueState();
    const n = boostLeft();
    if (!onboarded() || !n || (save.plays || 0) === 0) return null;
    return { score: st.joined ? 44 : 38, title: `${n} ×2 Glam Point round${n === 1 ? '' : 's'} left today`, sub: `${tierInfo(st.tier).name} League · play any minigame`, icon: 'league', color: tierInfo(st.tier).color, go: goTo('hub') };
  },
});

registerGoal({
  id: 'featured',
  check: () => (onboarded() && (save.plays || 0) > 0 ? { score: 34, title: `${gameName(featuredGame())} pays ×2 today`, sub: 'Daily Featured Game · double coins all day', icon: 'star', color: 0xf5a91a, go: goTo('hub') } : null),
});

// ------------------------------ longer goals (20-44) ------------------------------

registerGoal({
  id: 'capsule-timer',
  check: () => {
    if (!onboarded() || freeReady() || !capsuleState().pulls) return null;
    const ms = freeIn();
    return { score: ms < 20 * 60e3 ? 50 : 26, title: `Free capsule in ${shortTime(ms)}`, sub: 'Glam Capsules · a free one every 4 hours', icon: 'capsule', color: 0xb05ef0, progress: 1 - ms / (4 * 3600e3), go: goTo('capsule') };
  },
});

registerGoal({
  id: 'crowns',
  check: () => {
    const st = battleStats();
    if (!st.played) return null;
    const c = themeCrowns();
    if (c.won >= c.total) return null;
    return { score: 24, title: `Collect theme crowns: ${c.won}/${c.total}`, sub: 'Win a Style Battle in a new theme', icon: 'crown', color: 0xff3d8a, progress: c.won / c.total, go: goTo('battle') };
  },
});

registerGoal({
  id: 'level',
  check: () => {
    const lv = level();
    const next = levelThreshold(lv + 1);
    if (!next || next <= save.earned) return null;
    const cur = levelThreshold(lv);
    const nr = nextRank(lv);
    const frac = (save.earned - cur) / Math.max(1, next - cur);
    return { score: 22 + Math.round(frac * 16), title: `Level ${lv + 1} in ${fmt(next - save.earned)} coins`, sub: nr && nr.lv === lv + 1 ? `Become a ${nr.name}!` : `${rankFor().name} · level-up bonus coins`, icon: 'star', color: 0xff5f9e, progress: frac, go: goTo('hub') };
  },
});

registerGoal({
  id: 'mythic',
  check: () => {
    if (level() < 6) return null;
    const g = nextMythicGoal();
    if (!g) return null;
    return { score: 21, title: `Mythic: ${g.item.name}`, sub: `Trials ${g.rep.done}/${g.rep.total} done`, icon: 'mythic', color: 0x9a6ee0, progress: g.rep.done / Math.max(1, g.rep.total), go: goTo('wardrobe', { cat: g.item.cat, focus: g.item.id }) };
  },
});

registerGoal({
  id: 'fallback',
  check: () => ({ score: 1, title: 'Battle for a new theme crown!', sub: 'Style Battle · 7 rivals, one winner', icon: 'trophy', color: 0xff3d8a, go: goTo('battle') }),
});
