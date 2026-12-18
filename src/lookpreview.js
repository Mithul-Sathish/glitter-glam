// Keep the last few try-ons in their own scene. Going back to a favourite
// reuses its live model, including blink and sway, without redrawing paths.
// Hidden models are skipped by Pixi and destroyed with the parent layer.
import { characterAtHeight } from './character.js';
import { killTweensOf } from './tween.js';

export function previewLook(layer, eq, skin, height, look, pose) {
  const key = JSON.stringify([eq, skin, height, look, pose]);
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
    layer.addChild(model);
  }
  return model;
}
