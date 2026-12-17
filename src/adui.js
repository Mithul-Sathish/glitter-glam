// Optional rewarded-video buttons ("Watch a video: ×2 coins").
//
//   rewardedButton({ label, w, h, color, onReward }) -> PIXI.Container | null
//       A glossy pill with a play badge. Returns null (render nothing) unless
//       portal.canShowRewarded() is true, i.e. only on CrazyGames with the SDK
//       ready and no ad playing. onReward() runs only after a fully watched video.
//       evenIfGone: still pay if the button was destroyed while the video played
//       (screen rebuilt on rotate); only for rewards that don't need the UI.
//
//   doubleCoinsButton({ coins, hud, onDone }) -> PIXI.Container | null
//       The common case: watching pays the same coins again (source 'ad'),
//       with a coin flight into the HUD. onDone(true) after the reward.

import { G } from './game.js';
import { canShowRewarded, rewardedAd } from './portal.js';
import { earnCoins } from './save.js';
import { makeButton, PALETTE } from './ui.js';
import { coinFly, floatText, sparkleBurst } from './effects.js';
import { tween, Ease, killTweensOf, delay } from './tween.js';
import { Sfx } from './sound.js';
import { darken, fmt } from './util.js';

function playBadge(r, color) {
  const g = new PIXI.Graphics();
  g.beginFill(0xffffff);
  g.drawCircle(0, 0, r);
  g.endFill();
  g.beginFill(color);
  g.drawPolygon([-r * 0.32, -r * 0.48, r * 0.52, 0, -r * 0.32, r * 0.48]);
  g.endFill();
  return g;
}

export function rewardedButton({ label = '×2', w = 136, h = 46, color = 0x7a4fd0, fontSize, onReward, evenIfGone = false } = {}) {
  if (!canShowRewarded()) return null;
  const c = new PIXI.Container();
  let busy = false;
  let btn = null;
  const build = (text, enabled, fs) => {
    if (btn && !btn.destroyed) btn.destroy({ children: true });
    btn = makeButton(text, { w, h, color, fontSize: fs || fontSize || Math.min(20, h * 0.42), enabled, onTap: enabled ? tap : null });
    if (btn.label) btn.label.x = h * 0.22;
    const pb = playBadge(h * 0.27, color);
    pb.x = -w / 2 + h * 0.46;
    btn.addChild(pb);
    c.addChild(btn);
  };
  const tap = async () => {
    if (busy || c.destroyed) return;
    busy = true;
    killTweensOf(c.scale);
    c.scale.set(1);
    build('…', false, 18);
    const ok = await rewardedAd();
    if (c.destroyed) {
      // the screen was rebuilt while the video played (e.g. the phone was
      // turned): a watched video still pays when the reward doesn't need this UI
      if (ok && evenIfGone && onReward) { try { onReward(); } catch (e) { console.warn('[adui] reward', e); } }
      return;
    }
    if (ok) {
      try { if (onReward) onReward(); } catch (e) { console.warn('[adui] reward', e); }
      if (c.destroyed) return;
      build('✓ Done!', false, 16);
      tween(c, { alpha: 0 }, 400, { delay: 1400, onDone: () => { if (!c.destroyed) c.visible = false; } });
    } else {
      build('Not now', false, 16);
      tween(c, { alpha: 0 }, 400, { delay: 1100, onDone: () => { if (!c.destroyed) c.visible = false; } });
    }
  };
  build(label, true);
  // a gentle "look at me" wiggle every few seconds
  const wiggle = () => {
    if (c.destroyed || busy) return;
    tween(c.scale, { x: 1.08, y: 1.08 }, 180, {
      ease: Ease.quadOut,
      onDone: () => { if (!c.destroyed) tween(c.scale, { x: 1, y: 1 }, 380, { ease: Ease.elasticOut }); },
    });
    delay(2600, wiggle);
  };
  delay(900, wiggle);
  return c;
}

/** "▶ ×2" — watch a video to get the same coins again. */
export function doubleCoinsButton({ coins, hud, label = '×2 coins', w = 150, h = 46, fontSize, onDone } = {}) {
  if (!(coins > 0)) return null;
  const c = rewardedButton({
    label, w, h, fontSize, color: 0x7a4fd0, evenIfGone: true,
    onReward: () => {
      earnCoins(coins, { source: 'ad' });
      Sfx.fanfare();
      const p = c && !c.destroyed ? G.pt(c.getGlobalPosition()) : { x: G.W / 2, y: G.H / 2 };
      sparkleBurst(p.x, p.y, { n: 18, power: 1.2 });
      floatText(p.x, p.y - 34, `+${fmt(coins)}`, { size: 30, fill: 0xffe08a, stroke: darken(PALETTE.purple, 0.3) });
      const spot = hud && !hud.destroyed && hud.coinTarget ? hud.coinTarget() : { x: G.W - 130, y: 34 };
      coinFly(p.x, p.y, spot.x, spot.y, Math.min(12, Math.ceil(coins / 10)), () => {
        if (hud && !hud.destroyed && hud.bumpCoin) hud.bumpCoin();
      });
      if (onDone) onDone(true);
    },
  });
  return c;
}

/**
 * Put a ×2 coins button beside an existing coin row (same centre line),
 * shrinking the row if both would not fit in maxW. Does nothing and returns
 * null when no rewarded video can be offered. onDone runs after the reward.
 */
export function placeDoubleCoins(parent, row, { coins, hud, maxW = 360, onDone } = {}) {
  const w = 116, h = 44, gap = 12;
  const btn = doubleCoinsButton({ coins, hud, label: '×2', w, h, fontSize: 24, onDone });
  if (!btn) return null;
  const b = row.getLocalBounds();
  const s0 = row.scale.x || 1;
  const cx = row.x + (b.x + b.width / 2) * s0;
  const s = Math.min(s0, (maxW - gap - w) / b.width);
  row.scale.set(s);
  const total = b.width * s + gap + w;
  row.x = cx - total / 2 - b.x * s;
  btn.position.set(cx + total / 2 - w / 2, row.y + (b.y + b.height / 2) * s);
  parent.addChild(btn);
  return btn;
}
