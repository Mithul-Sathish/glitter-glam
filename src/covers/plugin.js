import { registerSideButton } from '../features.js';
import { registerGoal } from '../goals.js';
import { G } from '../game.js';
import { album, issues } from './issues.js';

async function open(scene) {
  const { CoverScene } = await import('./studio.js');
  if (G.scene === scene) G.go(CoverScene);
}

registerSideButton({
  id: 'covers', icon: 'camera', color: 0x9951cf, order: 100,
  label: () => 'COVERS', onTap: open,
});

registerGoal({
  id: 'covers',
  check() {
    const pages = album();
    const n = issues.filter(i => pages[i.id]).length;
    if (n === issues.length) return null;
    return {
      score: n ? 68 : 86, tag: 'COVER STAR', icon: 'camera', color: 0x9951cf,
      title: n ? 'Style your next cover' : 'Star on a magazine cover!',
      sub: n ? n + ' of 6 saved · borrow any studio look' : 'Borrow a look · earn 35 coins',
      progress: n / issues.length, go: open,
    };
  },
});
