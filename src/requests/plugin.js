import { registerFeatureInit, registerDebutAction, registerRequestPhoto } from '../features.js';
import { on } from '../events.js';
import { registerGoal } from '../goals.js';
import { G } from '../game.js';
import { makeButton } from '../ui.js';
import { isOwned } from '../save.js';
import { stylistById, stylistLook, stylistSkin } from '../battle/stylists.js';
import { clients, count, nextClient, portrait, prize } from './orders.js';

const rose = 0xe04685;
let visited = false;

registerRequestPhoto(async (scene, id) => {
  const { DuoScene } = await import('./duo.js');
  const client = clients.find(c => c.id === id);
  if (G.scene === scene && client && portrait(client)) {
    G.go(DuoScene, { client, back: { ...scene.params, reward: null } });
  }
});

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

// A first client to style without spending any of the runway prize.
let invited = false;
registerDebutAction(() => {
  if (nextClient() !== 0) return null;
  invited = true;
  const client = clients[0], stylist = stylistById[client.id];
  return {
    label: 'Style ' + stylist.name, note: 'For her cupcake shop opening',
    portrait: { eq: { hair: client.hair }, skin: stylistSkin(stylist), look: stylistLook(stylist) },
    go: scene => open(scene, false),
  };
});
on('save:restored', () => { invited = visited = false; });

// One trip home can pick up the next story. A resize keeps the same
// menu params, and leaving it restores the normal goal mix.
let followUp = false, home = null;
on('boutique:styled', () => { followUp = true; });
on('menu:built', ({ scene }) => { if (followUp) home = scene.params; });
function resetStory() { followUp = false; home = null; }
on('scene:mounted', ({ scene }) => { if (home && home !== scene.params) resetStory(); });
for (const event of ['game:end', 'show:end', 'cover:saved', 'save:restored']) on(event, resetStory);

// Keep the invitation available on the first trip home, including after
// a wardrobe detour. Once visited, normal goal priorities take over.
registerGoal({
  id: 'requests',
  check() {
    const n = count();
    if (n === clients.length) return null;
    const client = clients[nextClient()];
    const reward = isOwned(prize) ? '100 bonus coins' : 'Heart Halo';
    return {
      score: followUp ? 105 : !n && !visited ? (invited ? 105 : 88) : 67,
      tag: 'BOUTIQUE', icon: 'shop', color: rose,
      title: n ? 'Style ' + stylistById[client.id].name + ' · ' + client.event : 'Style Coco for opening day!',
      sub: n ? n + '/' + clients.length + ' cards · collect ' + reward : 'Match the tags · earn 35 coins',
      progress: n / clients.length, go: scene => open(scene, false),
    };
  },
});
