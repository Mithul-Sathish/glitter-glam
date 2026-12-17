// "Challenge a Friend": a link that carries your look, the theme and your
// score. Opening it shows a splash ("Mia challenges you! Beat 8.7 ★ in Royal
// Ball") with her look, then a Style Battle in that theme with her look on the
// runway as one of the rivals (tagged CHALLENGER: it is her saved look, judged
// by the Glam Squad, not a live player). Her score is held at the number in
// the link, so "beat 8.7" means exactly that. Afterwards: "You beat Mia's
// look!" and a "Send it back!" link with your own look and score.
//
// Exports used by other files:
//   viralBoot()               { scene, params } when the page was opened from a challenge/look link (main.js)
//   startChallenge(ch)        go to the challenge battle
//   challengerFor(ch)         room option for createLocalRoom (src/battle/scene.js)
//   battleShare(resultsUI)    extra line + buttons for the Style Battle results (src/battle/finale.js)
//   showShareSticker(panel, pw, ph, { rating })   "Challenge a friend" sticker on Fashion Show results
//   openChallengeShare({ avatar, theme, rating, mode, beat })   the share sheet

import { G } from '../game.js';
import { save, earnCoins } from '../save.js';
import { emit } from '../events.js';
import { makeButton, makeIcon, textStyle, PALETTE } from '../ui.js';
import { characterAtHeight } from '../character.js';
import { sparkleBurst, confetti, floatHearts, floatText } from '../effects.js';
import { tween, Ease, delay } from '../tween.js';
import { Sfx } from '../sound.js';
import { darken, rand } from '../util.js';
import { needsOnboarding, setStep } from '../onboarding.js';
import { THEMES, themeById, themeScore } from '../battle/themes.js';
import { drawStageBg, themePill, stamp } from '../battle/widgets.js';
import { safeName } from './codec.js';
import {
  incoming, alreadyPlayed, markPlayed, addFriend, recordChallenge, setLastResult, challengeLink, lookLink, lookCode,
  heartFriend, friendByKey, friendAvatar, canHeart, BEAT_BONUS, social,
} from './social.js';
import { openShareSheet } from './sharesheet.js';
import { buildCard, cardCanvas } from './card.js';

export const CHALLENGER_COLOR = 0xf08a1a;

/** The theme an outfit fits best (for looks shared without a theme). */
export function bestThemeFor(avatar) {
  let best = THEMES[0], bs = -1;
  for (const t of THEMES) {
    const s = themeScore(avatar.eq, t, avatar.look).score;
    if (s > bs) { bs = s; best = t; }
  }
  return best;
}

/** Normalise a decoded link (or a saved friend) into a challenge object. */
export function challengeFrom(decoded, friendKey, key) {
  const theme = (decoded.theme && themeById[decoded.theme]) || bestThemeFor(decoded.avatar);
  return {
    key: key || friendKey,
    friendKey,
    name: decoded.name || 'Your friend',
    avatar: decoded.avatar,
    theme: theme.id,
    rating: decoded.rating || null,
    mode: decoded.mode || 'battle',
  };
}

/** Room option for createLocalRoom: the challenger joins as one of the 7 rivals. */
export function challengerFor(ch) {
  if (!ch || !ch.avatar) return null;
  return {
    name: safeName(ch.name) || 'Your friend',
    title: 'Your challenger!',
    avatar: ch.avatar,
    color: CHALLENGER_COLOR,
    ribbon: { label: 'CHALLENGER', color: 0xe07a10 },
    targetAvg: ch.rating ? Math.max(1.2, Math.min(4.95, ch.rating / 2)) : null,
  };
}

/** The page was opened from a challenge or look link: show the splash first. */
export function viralBoot() {
  const inc = incoming();
  if (!inc) return null;
  const f = addFriend(inc.data, inc.kind === 'challenge' ? 'challenge' : 'link');
  if (inc.kind === 'challenge' && alreadyPlayed(inc.key) && !needsOnboarding()) return null; // a reload: straight home
  return { scene: ChallengeScene, params: { kind: inc.kind, ch: challengeFrom(inc.data, f.key, inc.key) } };
}

export async function startChallenge(ch) {
  // challenge links skip the guided start: the battle is the tutorial, and the
  // home screen then points at the Wardrobe for the first purchase
  if (needsOnboarding()) setStep('shop');
  emit('challenge:start', { from: ch.name, theme: ch.theme, rating: ch.rating });
  const { StyleBattleScene } = await import('../battle/scene.js');
  G.go(StyleBattleScene, { challenge: ch });
}

async function goHome() {
  if (needsOnboarding()) {
    const { OnboardingScene } = await import('../scenes/onboarding.js');
    G.go(OnboardingScene);
  } else {
    const { MenuScene } = await import('../scenes/menu.js');
    G.go(MenuScene);
  }
}

// ------------------------------------------------------------------ share
function themeName(id) { return (themeById[id] && themeById[id].name) || 'Style Battle'; }

/** Open the share sheet for a challenge with this look. */
export function openChallengeShare({ avatar, theme, rating, mode = 'battle', back = null }) {
  const th = themeById[theme] || bestThemeFor(avatar);
  const r = rating ? Math.round(rating * 10) / 10 : 0;
  const card = buildCard({
    avatar, poseId: back && back.beat ? 'yay' : 'hips', backdrop: 'theme', theme: th, frame: 'gold',
    line1: r ? `${r.toFixed(1)} ★  in  ${th.name}` : th.name,
    line2: back ? (back.beat ? `I beat ${back.name}'s look! Your turn ♥` : `Rematch, ${back.name}?`) : 'Can you beat my look?',
  });
  const canvas = cardCanvas(card);
  card.destroy({ children: true });
  const link = () => challengeLink(avatar, { theme: th.id, rating: r, mode });
  openShareSheet({
    kind: 'challenge',
    title: back ? 'Send it back!' : 'Challenge a friend!',
    sub: r ? `Your friend gets a Style Battle in ${th.name}: can she beat your ${r.toFixed(1)} ★?` : `Your friend battles your look in ${th.name}.`,
    canvas,
    askName: true,
    link,
    shareText: (l) => (r ? `Can you beat my ${r.toFixed(1)} ★ look in ${th.name}? ${l}` : `Can you beat my look in ${th.name}? ${l}`),
    filename: 'glitter-glam-challenge.png',
  });
}

/** Rate-My-Look share (code + link). */
export function openLookShare(avatar, canvas) {
  openShareSheet({
    kind: 'look',
    title: 'Rate my look!',
    sub: 'Friends paste your code in Friends → Add friend (or just open the link) to see your look and send you a heart.',
    canvas,
    askName: true,
    link: () => lookLink(avatar),
    code: () => 'GG-' + lookCode(avatar),
    codeLabel: 'Copy code',
    shareText: (l) => `Rate my look in Glitter & Glam! ${l}`,
    filename: 'glitter-glam-look.png',
  });
}

// ------------------------------------------------------------------ battle results hook
/**
 * Called by the Style Battle results screen. Returns
 * { line: string|null, buttons: [{ label, color, icon, onTap }], celebrate() }.
 */
export function battleShare(ui) {
  const room = ui.room, R = ui.reward;
  const me = room.players.find((p) => p.isMe);
  const avatar = me.avatar;
  const rating = Math.round(R.avg * 20) / 10;
  setLastResult(avatar, { theme: room.theme.id, rating, mode: 'battle' });
  const chP = room.players.find((p) => p.isChallenger);
  const ch = ui.scene.params && ui.scene.params.challenge;
  if (!chP || !ch) {
    return {
      line: null,
      buttons: [{ label: 'Challenge a friend', color: PALETTE.pink, icon: 'crown', onTap: () => openChallengeShare({ avatar, theme: room.theme.id, rating }) }],
      celebrate: () => {},
    };
  }
  const myRes = ui.results.find((r) => r.id === room.meId);
  const herRes = ui.results.find((r) => r.id === chP.id);
  const beat = !!(myRes && herRes && myRes.place < herRes.place);
  const hers = herRes ? Math.round(herRes.avg * 20) / 10 : (ch.rating || 0);
  const firstBeat = beat && !(friendByKey(ch.friendKey) && friendByKey(ch.friendKey).ch && friendByKey(ch.friendKey).ch.result === 'won');
  recordChallenge(ch.friendKey, { beat, mine: rating });
  markPlayed(ch.key);
  let bonus = 0;
  if (firstBeat) { bonus = BEAT_BONUS; earnCoins(bonus, { source: 'challenge' }); }
  emit('challenge:end', { from: ch.name, beat, mine: rating, theirs: hers, theme: room.theme.id, coins: bonus });
  const name = ch.name;
  const line = beat
    ? `You beat ${name}'s look!  ${rating.toFixed(1)} vs ${hers.toFixed(1)}${bonus ? `  +${bonus}` : ''}`
    : `${name} wins this one:  ${hers.toFixed(1)} vs ${rating.toFixed(1)}`;
  const buttons = beat
    ? [{ label: 'Send it back!', color: PALETTE.pink, icon: 'crown', onTap: () => openChallengeShare({ avatar, theme: room.theme.id, rating, back: { beat: true, name } }) }]
    : [
      { label: 'Rematch!', color: 0xe07a10, icon: 'star', onTap: () => startChallenge(ch) },
      { label: 'Send yours', color: PALETTE.pink, icon: 'crown', onTap: () => openChallengeShare({ avatar, theme: room.theme.id, rating, back: { beat: false, name } }) },
    ];
  const celebrate = () => {
    const { W, H } = ui.scene;
    if (beat) {
      Sfx.cheer && Sfx.cheer();
      confetti(G.W, 120);
      stamp(ui.scene.top, W / 2, H * 0.3, `YOU BEAT ${name.toUpperCase()}'S LOOK!`, { size: Math.min(38, W * 0.075), hold: 1600, fill: 0xffe08a, stroke: 0xc2447c });
      if (bonus) delay(500, () => floatText(W / 2, H * 0.3 + 50, `Challenge won! +${bonus} coins`, { size: 24, fill: 0xffe08a }));
    } else {
      stamp(ui.scene.top, W / 2, H * 0.3, `${name} wins… rematch?`, { size: Math.min(32, W * 0.065), hold: 1500, fill: 0xffffff, stroke: 0xe07a10 });
    }
  };
  return { line, buttons, celebrate };
}

/** A "Challenge a friend" sticker button hanging on the Fashion Show results panel. */
export function showShareSticker(panel, pw, ph, { rating }) {
  const avatar = { eq: { ...save.eq }, skin: save.skin, look: { ...save.look } };
  const th = bestThemeFor(avatar);
  setLastResult(avatar, { theme: th.id, rating, mode: 'show' });
  const b = makeButton('Challenge!', { w: 150, h: 42, color: PALETTE.pink, fontSize: 17, icon: 'crown', onTap: () => openChallengeShare({ avatar, theme: th.id, rating, mode: 'show' }) });
  b.position.set(pw / 2 - 62, -ph / 2 - 6);
  b.rotation = 0.06;
  panel.addChild(b);
  tween(b, { rotation: -0.04 }, 700, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
  return b;
}

// ------------------------------------------------------------------ splash scene
export class ChallengeScene {
  constructor(params) {
    this.params = params || {};
    this.t = 0;
    this.alive = true;
  }

  build(W, H) {
    const r = this.root;
    const { ch, kind } = this.params;
    if (!ch) { delay(10, goHome); return; }
    const isLook = kind === 'look';
    const theme = themeById[ch.theme] || THEMES[0];
    this.theme = theme;
    const portrait = H > W * 0.95;
    const short = H < 520;
    r.addChild(drawStageBg(W, H, theme, { dark: 0.3 }));

    // where things go
    // portrait: the details column (pill, "Beat 6.9", text, buttons) goes under
    // her feet, so size her to leave it room and keep the buttons on screen
    const colNeed = isLook ? 356 : 282;
    const headBottom = 100;
    const charH = portrait
      ? Math.max(150, Math.min(H - 8 - colNeed - 84 - headBottom, W * 0.95, 380))
      : Math.min(H * 0.68, 460);
    const cx = portrait ? W / 2 : W * 0.3;
    const groundY = portrait
      ? Math.max(headBottom + charH, Math.min(H * 0.2 + 40 + charH, H - 8 - colNeed - 84))
      : Math.min(H * 0.5 + charH * 0.5 + 10, H - 64);
    const colX = portrait ? W / 2 : W * 0.68;

    // spotlight + pedestal
    const spot = new PIXI.Graphics();
    spot.beginFill(0xfff3c0, 0.13);
    spot.drawPolygon([cx - 40, 0, cx + 40, 0, cx + charH * 0.55, groundY + 10, cx - charH * 0.55, groundY + 10]);
    spot.endFill();
    spot.beginFill(0xffffff, 0.25);
    spot.drawEllipse(cx, groundY, charH * 0.36, charH * 0.07);
    spot.endFill();
    r.addChild(spot);
    this.spot = spot;

    const chr = characterAtHeight(ch.avatar.eq, ch.avatar.skin, charH, { look: ch.avatar.look, pose: isLook ? 'wave' : 'hips' });
    chr.position.set(cx, groundY);
    const s = chr.scale.x;
    chr.scale.set(0);
    tween(chr.scale, { x: s, y: s }, 600, { ease: Ease.backOut, delay: 200 });
    r.addChild(chr);
    this.char = chr;

    // name tag on the pedestal
    const tag = new PIXI.Container();
    const nm = new PIXI.Text(ch.name, textStyle(22, 0xffffff, darken(CHALLENGER_COLOR, 0.35), 5));
    nm.anchor.set(0.5);
    tag.addChild(nm);
    const rb = new PIXI.Container();
    const rt = new PIXI.Text(isLook ? 'FRIEND' : 'CHALLENGER', { ...textStyle(11, 0xffffff, 0x000000, 0), fontWeight: '900' });
    rt.anchor.set(0.5);
    const rw = rt.width + 14;
    const rg = new PIXI.Graphics();
    rg.beginFill(isLook ? 0x7a4ab0 : 0xe07a10);
    rg.drawRoundedRect(-rw / 2, -10, rw, 20, 10);
    rg.endFill();
    rb.addChild(rg, rt);
    rb.y = 24;
    tag.addChild(rb);
    tag.position.set(cx, groundY + (portrait ? 22 : 26));
    r.addChild(tag);

    // headline
    const headTxt = isLook ? `${ch.name} shared her look!` : `${ch.name} challenges you!`;
    const head = new PIXI.Text(headTxt, {
      ...textStyle(portrait ? Math.min(38, W * 0.09) : (short ? 30 : 42), 0xffffff, PALETTE.pinkDark, 8),
      fill: ['#fff7c2', '#ffd35c', '#ffb02e'], fillGradientType: 0,
    });
    head.anchor.set(0.5);
    const headMax = portrait ? W - 24 : W * 0.6 - 20;
    if (head.width > headMax) head.scale.set(headMax / head.width);
    head.position.set(colX, portrait ? 66 : (short ? 50 : H * 0.2));
    r.addChild(head);
    const hs = head.scale.x;
    head.scale.set(hs * 0.4);
    tween(head.scale, { x: hs, y: hs }, 500, { ease: Ease.elasticOut });
    this.head = head;

    // the details column
    const col = new PIXI.Container();
    col.position.set(colX, portrait ? groundY + 84 : head.y + (short ? 56 : 84));
    r.addChild(col);
    let y = 0;
    const pill = themePill(theme, short ? 16 : 19, Math.min(320, W - 40));
    pill.y = y;
    col.addChild(pill);
    y += short ? 46 : 56;
    let bigTxt, smallTxt;
    if (isLook) {
      bigTxt = 'Rate her look ♥';
      smallTxt = `Send a heart, then battle her look in ${theme.name}!`;
    } else if (ch.rating) {
      bigTxt = `Beat ${ch.rating.toFixed(1)} ★`;
      smallTxt = `in a Style Battle: dress for ${theme.name}, win the runway!`;
    } else {
      bigTxt = `Beat ${ch.name}'s look!`;
      smallTxt = `in a Style Battle: dress for ${theme.name}, win the runway!`;
    }
    const big = new PIXI.Text(bigTxt, textStyle(short ? 34 : 46, 0xffe08a, 0x5a1f3c, 8));
    big.anchor.set(0.5);
    big.y = y + (short ? 6 : 10);
    if (big.width > headMax) big.scale.set(headMax / big.width);
    col.addChild(big);
    this.big = big;
    y += short ? 44 : 60;
    const small = new PIXI.Text(smallTxt, { ...textStyle(short ? 14 : 16, 0xffffff, 0x3a1030, 4), wordWrap: true, wordWrapWidth: Math.min(360, headMax), lineHeight: short ? 18 : 22 });
    small.anchor.set(0.5, 0);
    small.y = y;
    col.addChild(small);
    y += small.height + (short ? 18 : 30);

    const played = social().handled.includes(ch.key);
    const btnW = Math.min(300, headMax);
    if (isLook) {
      const f = friendByKey(ch.friendKey);
      const heart = makeButton(f && !canHeart(f) ? 'Hearted today ♥' : 'Send a heart ♥', {
        w: btnW, h: short ? 50 : 60, color: PALETTE.pink, fontSize: short ? 19 : 22, enabled: !!(f && canHeart(f)),
        onTap: () => {
          const res = heartFriend(ch.friendKey);
          if (!res.ok) return;
          Sfx.perfect();
          floatHearts(cx, groundY - charH * 0.6, 8);
          sparkleBurst(cx, groundY - charH * 0.5, { n: 24, power: 1.4 });
          heart.label.text = 'Hearted ♥';
          if (res.coins) floatText(cx, groundY - charH * 0.8, `+${res.coins} coins`, { size: 24, fill: 0xffe08a });
        },
      });
      heart.y = y + 10;
      col.addChild(heart);
      y += short ? 62 : 74;
      const bat = makeButton('Battle her look!', { w: btnW, h: short ? 50 : 60, color: PALETTE.gold, fontSize: short ? 19 : 22, onTap: () => startChallenge(ch) });
      bat.y = y + 10;
      col.addChild(bat);
      this.cta = bat;
    } else {
      const go = makeButton(played ? 'Rematch!' : 'Accept challenge!', { w: btnW, h: short ? 54 : 66, color: PALETTE.gold, fontSize: short ? 21 : 25, onTap: () => startChallenge(ch) });
      go.y = y + 10;
      col.addChild(go);
      this.cta = go;
    }
    y += short ? 50 : 62;
    const later = new PIXI.Text(needsOnboarding() ? 'Not now, show me the game' : 'Maybe later', { ...textStyle(short ? 14 : 16, 0xffffff, 0x3a1030, 4) });
    later.anchor.set(0.5);
    later.y = y + 8;
    later.alpha = 0.85;
    later.eventMode = 'static';
    later.cursor = 'pointer';
    later.hitArea = new PIXI.Rectangle(-later.width / 2 - 20, -18, later.width + 40, 36);
    later.on('pointertap', () => { Sfx.tap(); goHome(); });
    col.addChild(later);
    // keep the column on screen
    const colH = y + 30;
    const room = portrait ? H - col.y - 8 : H - col.y - 8;
    if (colH > room) col.scale.set(Math.max(0.6, room / colH));
    if (this.cta) tween(this.cta.scale, { x: 1.06, y: 1.06 }, 620, { yoyo: true, repeat: -1, ease: Ease.sineInOut, delay: 900 });

    // entrance fanfare (quietly: there may not have been a tap yet)
    delay(350, () => { if (this.alive) { sparkleBurst(cx, groundY - charH * 0.5, { n: 30, power: 1.6 }); floatHearts(cx, groundY - charH * 0.7, 3, CHALLENGER_COLOR); } });
    this.cx = cx; this.groundY = groundY; this.charH = charH;
  }

  update(ms) {
    this.t += ms;
    if (this.char && !this.char.destroyed) {
      this.char.charUpdate(ms);
      this.char.rotation = Math.sin(this.t / 700) * 0.025;
    }
    if (this.big && !this.big.destroyed) this.big.rotation = Math.sin(this.t / 500) * 0.03;
    if (Math.random() < 0.03 && this.cx) sparkleBurst(this.cx + rand(-120, 120), this.groundY - rand(40, this.charH), { n: 3, power: 0.5 });
  }

  dispose() { this.alive = false; }
}

/** Battle a friend's saved look from the Friends panel. */
export function challengeFriend(f) {
  const avatar = friendAvatar(f);
  if (!avatar) return;
  const c = f.ch || {};
  startChallenge(challengeFrom({ avatar, name: f.name, theme: c.theme || null, rating: c.rating || null, mode: c.mode || 'battle' }, f.key, 'friend:' + f.key));
}
