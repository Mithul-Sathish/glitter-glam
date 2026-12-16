// Minigame mastery on the home screen: the Minigames card wears a gold
// "×2 TODAY: <game>" ribbon for the Daily Featured Game (src/mastery.js), or
// "STAR REWARD!" when a star-total reward is waiting in the game hub.

import { on } from './events.js';
import { registerFeatureInit } from './features.js';
import { featuredGame, gameName, nextReward, starTotal } from './mastery.js';
import { textStyle } from './ui.js';
import { tween, Ease } from './tween.js';
import { darken } from './util.js';

function ribbon(text, color) {
  const c = new PIXI.Container();
  const t = new PIXI.Text(text, textStyle(13, 0xffffff, darken(color, 0.4), 3));
  t.anchor.set(0.5);
  const w = t.width + 20;
  const g = new PIXI.Graphics();
  g.beginFill(darken(color, 0.4), 0.45);
  g.drawRoundedRect(-w / 2 + 1, -11 + 3, w, 22, 11);
  g.endFill();
  g.beginFill(color);
  g.drawRoundedRect(-w / 2, -11, w, 22, 11);
  g.endFill();
  g.lineStyle({ width: 2, color: 0xffffff });
  g.drawRoundedRect(-w / 2, -11, w, 22, 11);
  g.lineStyle(0);
  c.addChild(g, t);
  c.ribbonW = w;
  c.eventMode = 'none';
  return c;
}

registerFeatureInit(() => {
  on('menu:built', ({ scene }) => {
    const card = (scene.cards || []).find((c) => c.cardId === 'Minigames');
    if (!card || card.destroyed) return;
    const nr = nextReward();
    const due = nr && nr.at <= starTotal();
    const b = card.children[0].getLocalBounds();
    // a narrow tile (portrait home screen) gets the short label, centred on its top edge
    const narrow = b.width < 200;
    const rb = due ? ribbon(narrow ? '★ REWARD!' : '★ STAR REWARD!', 0xff3d8a) : ribbon(narrow ? '×2 TODAY' : `×2 TODAY: ${gameName(featuredGame())}`, 0xf5a91a);
    if (narrow) rb.position.set(b.x + b.width / 2, b.y + 1);
    else rb.position.set(b.x + b.width - rb.ribbonW / 2 - 14, b.y + 3);
    rb.rotation = narrow ? -0.04 : 0.06;
    card.addChild(rb);
    tween(rb.scale, { x: 1.08, y: 1.08 }, 600, { ease: Ease.sineInOut, yoyo: true, repeat: -1 });
  });
});
