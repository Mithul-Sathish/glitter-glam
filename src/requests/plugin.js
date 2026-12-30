import { registerFeatureInit } from '../features.js';
import { on } from '../events.js';
import { registerGoal } from '../goals.js';
import { G } from '../game.js';
import { makeButton } from '../ui.js';
import { isOwned } from '../save.js';
import { clients, count, nextClient, prize } from './orders.js';

const rose = 0xe04685;
let visited = false;

async function open(scene, fromShop) {
  const { RequestScene } = await import('./scene.js');
  if (G.scene !== scene) return;
  visited = true;
  const next = nextClient();
  G.go(RequestScene, { fromShop, index: Math.max(0, next), album: next < 0 ? 0 : null });
}

registerFeatureInit(() => on('boutique:built', ({ scene, width }) => {
  const w = Math.min(252, width - 92);
  const button = makeButton('Style Requests', {
    w, h: 46, icon: w < 168 ? null : 'heart', color: rose, fontSize: Math.min(19, w / 8.5),
    onTap: () => open(scene, true),
  });
  button.position.set(Math.max(width / 2, 76 + w / 2), scene.H - 44);
  scene.root.addChild(button);
}));

// Offer a first visit through the existing goals banner. Claims come first.
registerGoal({
  id: 'requests',
  check() {
    const n = count();
    if (n === clients.length) return null;
    const reward = isOwned(prize) ? '100 bonus coins' : 'Heart Halo';
    return {
      score: !n && !visited ? 88 : 67, tag: 'BOUTIQUE', icon: 'shop', color: rose,
      title: n ? 'Style the Glam Squad' : 'Style Coco for opening day!',
      sub: n ? n + '/' + clients.length + ' cards · collect ' + reward : 'Match the tags · earn 35 coins',
      progress: n / clients.length, go: scene => open(scene, false),
    };
  },
});
