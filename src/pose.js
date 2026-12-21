// The home model reacts to taps. Keep each pose behind the pet and reuse it
// for the rest of this visit. Only the visible model gets animation ticks.
import { registerFeatureInit } from './features.js';
import { on } from './events.js';
import { save } from './save.js';
import { characterAtHeight, playerOpts } from './character.js';
import { sparkleBurst } from './effects.js';
import { makeIcon } from './ui.js';
import { Sfx } from './sound.js';
import { tween, Ease } from './tween.js';

const poses = [
  { pose: 'peace', expr: 'wink' },
  { pose: 'wave', expr: 'laugh' },
  { pose: 'yay', expr: 'happy' },
];

function enablePoses({ scene }) {
  const idle = scene.char;
  const { charH } = scene.L;
  const cache = [];
  let next = 0, reaction;

  function bind(model) {
    model.eventMode = 'static';
    model.cursor = 'pointer';
    model.on('pointertap', react);
    return model;
  }

  // Hearts follow the sides of the portrait so the expression stays clear.
  const hearts = [-1, 1].map(side => {
    const heart = makeIcon('heart', Math.min(24, charH * 0.075), 0xff488b);
    heart.visible = false;
    heart.x = idle.x + side * charH * 0.18;
    scene.root.addChildAt(heart, scene.root.getChildIndex(idle));
    return heart;
  });

  function react() {
    reaction?.cancel();
    const option = poses[next];
    if (!cache[next]) {
      const model = characterAtHeight(save.eq, save.skin, charH, { ...playerOpts(), ...option });
      scene.root.addChildAt(model, scene.root.getChildIndex(idle));
      cache[next] = bind(model);
    }
    scene.char.visible = false;
    const model = scene.char = cache[next];
    next = (next + 1) % poses.length;
    model.position.copyFrom(idle.position);
    model.visible = true;
    Sfx.sparkle();
    sparkleBurst(idle.x, idle.y - charH * 0.34, { n: 10, power: 0.65 });

    // A quick hop on the cheer. Keep her feet on the pedestal for the wave.
    const height = option.pose === 'yay' ? charH * 0.045 : 0;
    reaction = tween(model, {}, 1050, {
      ease: Ease.linear,
      onUpdate(progress) {
        for (const heart of hearts) {
          heart.visible = true;
          heart.y = idle.y - charH * (0.65 + 0.23 * progress);
          heart.alpha = Math.sin(Math.PI * progress);
        }
        const hop = Math.min(1, progress * 3);
        model.y = idle.y - height * 4 * hop * (1 - hop);
      },
      onDone() {
        for (const heart of hearts) heart.visible = false;
        model.visible = false;
        idle.visible = true;
        scene.char = idle;
      },
    });
  }
  bind(idle);
  scene.root.once('destroyed', () => reaction?.cancel());
}

registerFeatureInit(() => on('menu:built', enablePoses));
