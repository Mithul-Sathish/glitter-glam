// Minigame juice: streak sounds that climb in pitch, big call-outs
// ("×10 COMBO!", "PERFECT!") and small screen shakes on milestones.
//
//   streakHit(scene, n, { every, word, color, stroke, shakePower })
//       Call on every streak/combo hit with the new streak length n. Plays a
//       note one step higher per hit; every `every` hits it shows a big
//       "×n WORD!" call-out, plays a milestone arpeggio and shakes the scene.
//       Tracks scene.bestCombo (shown on the results panel). Returns true on a
//       milestone.
//   comboPop(scene, text, { color, stroke, size, y })
//       The big call-out on its own. One reused PIXI.Text per scene, so a long
//       streak never allocates a new text per hit.

import { textStyle } from './ui.js';
import { tween, Ease, killTweensOf } from './tween.js';
import { Sfx } from './sound.js';
import { shake } from './effects.js';

export function comboPop(scene, text, { color = 0xffe08a, stroke = 0xc2447c, size = 44, y } = {}) {
  const root = scene && scene.root;
  if (!root || root.destroyed) return;
  let t = scene._popText;
  if (!t || t.destroyed) {
    t = new PIXI.Text('', textStyle(size, color, stroke, 8));
    t.anchor.set(0.5);
    t.eventMode = 'none';
    scene._popText = t;
  }
  root.addChild(t); // (re)adding keeps it above the board
  if (t.text !== text) t.text = text;
  if (t.style.fill !== color) t.style.fill = color;
  if (t.style.stroke !== stroke) t.style.stroke = stroke;
  if (t.style.fontSize !== size) t.style.fontSize = size;
  const W = scene.W || 400, H = scene.H || 700;
  const baseY = y ?? Math.max(150, H * 0.3);
  const k = Math.min(1, (W - 24) / Math.max(1, t.width / (t.scale.x || 1)));
  killTweensOf(t);
  killTweensOf(t.scale);
  t.position.set(W / 2, baseY);
  t.alpha = 1;
  t.rotation = (Math.random() - 0.5) * 0.14;
  t.scale.set(0.35 * k);
  tween(t.scale, { x: k, y: k }, 300, { ease: Ease.backOut });
  tween(t, { rotation: 0 }, 300, { ease: Ease.quadOut });
  tween(t, { alpha: 0, y: baseY - 36 }, 320, { delay: 620, ease: Ease.quadIn });
}

export function streakHit(scene, n, { every = 5, word = 'COMBO', color, stroke, shakePower = 5 } = {}) {
  Sfx.combo(n);
  if (n > (scene.bestCombo || 0)) scene.bestCombo = n;
  if (n < every || n % every !== 0) return false;
  const k = n / every;
  Sfx.milestone(k);
  comboPop(scene, `×${n} ${word}!`, { color, stroke });
  if (shakePower > 0 && scene.root && !scene.root.destroyed) shake(scene.root, Math.min(11, shakePower + k), 260);
  return true;
}
