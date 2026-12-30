// Keep the last few try-ons in their own scene. Going back to a favourite
// reuses its live model, including blink and sway, without redrawing paths.
// Hidden models are skipped by Pixi and destroyed with the parent layer.
import { emit } from './events.js';
import { characterAtHeight } from './character.js';
import { killTweensOf } from './tween.js';

export function previewLook(layer, eq, skin, height, look, pose) {
  const key = JSON.stringify([eq, skin, height, look, pose]);
  const previous = layer.children[layer.children.length - 1];
  for (const item of layer.children) item.visible = false;
  let model = layer.children.find(item => item.previewKey === key);
  if (model) {
    killTweensOf(model.scale);
    model.scale.set(height / 560);
    model.visible = true;
    layer.setChildIndex(model, layer.children.length - 1);
  } else {
    if (layer.children.length >= 4) layer.children[0].destroy({ children: true });
    model = characterAtHeight(eq, skin, height, { look, pose });
    model.previewKey = key;
    model.previewEq = { ...eq };
    layer.addChild(model);
  }
  if (previous && previous !== model) {
    const changed = Object.keys(eq).find(cat => previous.previewEq[cat] !== eq[cat]);
    emit('look:change', { model, height, id: eq[changed] || eq.dress });
  }
  return model;
}
