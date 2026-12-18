import { registerSideButton } from '../features.js';
import { registerGoal } from '../goals.js';
import { cleared } from './quest.js';
import { G } from '../game.js';
import { album, issues } from './issues.js';

async function open(scene, index) {
  const { CoverScene } = await import('./studio.js');
  if (G.scene === scene) G.go(CoverScene, { index });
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
    const pending = issues.findIndex((i, index) => pages[i.id] && !cleared(index));
    if (pending >= 0) {
      const total = issues.filter((_, i) => cleared(i)).length;
      return {
        score: 72, tag: 'COVER QUEST', icon: 'gift', color: 0x128379,
        title: 'Match 3 looks for a prize',
        sub: total + '/6 quests · Collect Fairy Wings',
        progress: total / issues.length, go: scene => open(scene, pending),
      };
    }
    if (n === issues.length) return null;
    return {
      score: n ? 68 : 86, tag: 'COVER STAR', icon: 'camera', color: 0x9951cf,
      title: n ? 'Style your next cover' : 'Star on a magazine cover!',
      sub: n ? n + ' of 6 saved · borrow any studio look' : 'Borrow a look · earn 35 coins',
      progress: n / issues.length, go: open,
    };
  },
});
