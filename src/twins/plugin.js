import { registerInviteRoute, registerSideButton } from '../features.js';
import { getInviteParam } from '../portal.js';
import { G } from '../game.js';
import { decode } from './deck.js';
import { SyncScene } from './scene.js';

registerSideButton({
  id: 'sync', icon: 'heart', color: 0x7751ed, order: 35,
  label: () => 'SYNC', onTap: () => G.go(SyncScene),
});

registerInviteRoute(() => {
  const raw = getInviteParam('sync');
  if (!raw) return;
  const data = decode(raw);
  try {
    const url = new URL(location.href);
    url.searchParams.delete('sync');
    history.replaceState(null, '', url);
  } catch { /* sandboxed portal */ }
  if (data) return {
    scene: SyncScene,
    params: { seed: data.seed, first: data.picks, second: data.reply || [], phase: data.reply ? 'result' : 'second' },
  };
});
