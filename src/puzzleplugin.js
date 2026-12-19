import { registerDailyAction } from './features.js';
import { registerGoal } from './goals.js';
import { todayStr } from './daily.js';
import { G } from './game.js';
import { puzzleBest } from './puzzle.js';

async function play(scene) {
  const { PuzzleScene } = await import('./scenes/puzzle.js');
  if (G.scene !== scene) return;
  const day = todayStr();
  G.go(PuzzleScene, { day, n: puzzleBest(day, 3) && !puzzleBest(day, 4) ? 4 : 3 });
}

registerDailyAction(() => ({ label: 'Play Daily Puzzle', go: play }));
registerGoal({
  id: 'puzzle',
  check() {
    const day = todayStr();
    const hard = puzzleBest(day, 3);
    if (hard && puzzleBest(day, 4)) return null;
    return {
      score: hard ? 69 : 87, tag: 'DAILY PUZZLE', icon: 'cards', color: 0x7656bd,
      title: hard ? 'Try the 4×4 puzzle' : 'Put your picture together',
      sub: hard ? 'Solve it for 60 coins' : 'Swap tiles to earn 40 coins',
      go: play,
    };
  },
});
