// An optional timing game during the Fashion Show. The pictures come from the
// current Pixi stage only, stay in this scene and go on the judges' scorecards.
import { registerFeatureInit } from './features.js';
import { on } from './events.js';
import { G } from './game.js';
import { Sfx } from './sound.js';
import { makeButton, makeIcon, PALETTE } from './ui.js';
import { tween, Ease } from './tween.js';
import { reducedMotion } from './effects.js';

const TIP = 5;

// Crop the current pose at the waist. Up to four small render textures, all
// released with their photos. A heart stamp works on renderers without them.
function portrait(layer, ch, color) {
  const card = new PIXI.Graphics();
  card.lineStyle(2, 0xffffff).beginFill(color).drawRoundedRect(-15, -18, 30, 36, 5).endFill();
  // Pixi skips the transform update for attached layers. Their children
  // render in world coordinates, including UI scale and letterboxing.
  const { x, y } = ch.getGlobalPosition();
  const k = ch.worldTransform.a;
  try {
    const texture = G.app.renderer.generateTexture(layer, {
      region: new PIXI.Rectangle(x - 115 * k, y - 480 * k, 230 * k, 276 * k),
      resolution: 96 / (230 * k),
    });
    const photo = new PIXI.Sprite(texture);
    photo.anchor.set(0.5);
    photo.width = 29;
    photo.height = 35;
    card.addChild(photo);
    card.once('destroyed', () => texture.destroy(true));
  } catch {
    card.addChild(makeIcon('heart', 19, PALETTE.pink));
  }
  return card;
}

function attach({ scene }) {
  const { W, H, root, contestants } = scene;
  const photos = new Map();
  const tray = root.addChild(new PIXI.Container());
  const strip = tray.addChild(new PIXI.Container());
  const wide = W > 540;
  const spacing = wide ? 42 : Math.min(38, (W - 195) / 4);
  strip.position.set(wide ? W / 2 - 191 : 70 + spacing / 2, H - 40);
  const slots = contestants.map((_, i) => {
    const frame = strip.addChild(new PIXI.Graphics());
    frame.lineStyle(2, 0xffcaed).beginFill(0x511955, 0.9).drawRoundedRect(-15, -18, 30, 36, 5).endFill();
    frame.addChild(makeIcon('heart', 14, 0xb776ae));
    frame.x = i * spacing;
    return frame;
  });
  const button = makeButton('Snap!', { w: 108, h: 48, color: PALETTE.pink, icon: 'camera', fontSize: 18 });
  const wait = makeButton('Ready…', { w: 108, h: 48, color: PALETTE.purple, icon: 'camera', fontSize: 15 });
  for (const control of [button, wait]) {
    control.position.set(wide ? W / 2 + 135 : W - 65, H - 40);
    tray.addChild(control);
  }
  wait.eventMode = 'none';
  button.visible = false;
  const focus = tray.addChild(new PIXI.Graphics());
  focus.eventMode = 'static';
  focus.cursor = 'pointer';
  focus.visible = false;
  let subject;

  function snap() {
    if (!subject || photos.has(subject) || !scene.alive) return;
    const slot = slots[contestants.indexOf(subject)];
    const card = portrait(scene.walkLayer, scene.curChar, subject.isPlayer ? 0xffc2de : 0xd9cdff);
    photos.set(subject, card);
    slot.addChild(card);
    Sfx.shutter();
    wait.label.text = '+' + TIP + ' coins';
    button.visible = focus.visible = false;
    wait.visible = true;
    if (!reducedMotion()) {
      card.scale.set(1.48);
      card.rotation = -0.22;
      tween(card.scale, { x: 1, y: 1 }, 300, { ease: Ease.backOut });
      tween(card, { rotation: 0 }, 250);
    }
  }
  // Score on press, even if the finger lifts after the model walks off.
  focus.on('pointerdown', snap);
  button.on('pointerdown', snap);

  scene.camera = {
    photos,
    pose(stylist, ch) {
      subject = stylist;
      const h = ch.scale.x * 546, w = Math.max(47, h * 0.32);
      focus.position.set(ch.x, ch.y);
      focus.clear().lineStyle({ width: 4, color: 0xffe08a });
      for (const x of [-w, w]) for (const y of [-h, 1]) {
        focus.moveTo(x - 14 * Math.sign(x), y).lineTo(x, y).lineTo(x, y - Math.sign(y) * 14);
      }
      focus.hitArea = new PIXI.Rectangle(-w, -h, w * 2, h + 8);
      button.visible = focus.visible = true;
      wait.visible = false;
    },
    exit() {
      subject = null;
      wait.label.text = 'Ready…';
      button.visible = focus.visible = false;
      wait.visible = true;
    },
    finish() {
      tray.visible = false;
      return photos.size * TIP;
    },
  };
}

registerFeatureInit(() => on('show:start', attach));
