import { G } from '../game.js';
import { coverArt } from '../coverart.js';
import { characterAtHeight } from '../character.js';
import { makeButton, iconButton, makeBackground, staticBackdrop, textStyle, makeIcon } from '../ui.js';
import { gameplayStart, gameplayStop } from '../portal.js';
import { Sfx } from '../sound.js';
import { holdToasts } from '../toast.js';
import { confetti, reducedMotion } from '../effects.js';
import { stylistById, stylistLook, stylistSkin } from '../battle/stylists.js';
import { RequestScene } from './scene.js';
import { newPhoto, savedPhoto, poses, scenes, outfits, snap } from './photos.js';

const rose = 0xe04685, violet = 0x8860de, mint = 0x138d7a;
const faces = ['wink', 'open', 'smile', 'happy'];

function put(parent, child, x, y) {
  child.position.set(x, y);
  return parent.addChild(child);
}

export class DuoScene {
  constructor(params) {
    this.params = params;
    this.client = params.client;
    this.friend = stylistById[this.client.id];
    this.original = savedPhoto(this.client);
    this.editing = !this.original;
    this.photo = this.original || newPhoto(this.client);
  }

  build(W, H) {
    holdToasts(true, 120000);
    this.relayout(W, H);
    if (this.editing) gameplayStart();
  }

  leave() {
    G.go(RequestScene, this.params.back);
  }

  relayout(W, H) {
    for (const child of this.root.removeChildren()) child.destroy({ children: true });
    this.root.addChild(makeBackground(W, H, 0x583496, 0xd65998, 0xffb9de));
    const wide = W > H;
    const w = wide ? 700 : 360;
    const h = wide ? 392 : Math.min(730, Math.max(584, H * w / W));
    const scale = Math.min(W / w, H / h);
    const page = put(this.root, new PIXI.Container(), (W - w * scale) / 2, (H - h * scale) / 2);
    page.scale.set(scale);
    this.res = Math.min(4, Math.ceil(scale * G.S * G.app.renderer.resolution));
    put(page, iconButton('close', 46, rose, () => this.leave()), 30, 30);

    const frameScale = Math.min(1, (wide ? h - 20 : h - 255) / 420);
    const cx = wide ? 206 : w / 2, cy = wide ? h / 2 : (h - 139) / 2;
    this.frame = put(page, new PIXI.Container(), cx - 160 * frameScale, cy - 200 * frameScale);
    this.frame.scale.set(frameScale);
    const edge = new PIXI.Graphics();
    edge.beginFill(0x471459, 0.32).drawRoundedRect(-9, -2, 338, 418, 12).endFill()
      .beginFill(0xfffbf4).drawRoundedRect(-9, -9, 338, 418, 12).endFill();
    this.frame.addChild(edge);
    this.sky = this.frame.addChild(new PIXI.Container());
    this.paintSky();
    const footing = new PIXI.Graphics();
    footing.beginFill(0x4a205c, 0.28);
    for (const x of [86, 234]) footing.drawEllipse(x, 337, 61, 9);
    footing.endFill().beginFill(0xfffbf4).drawRect(0, 361, 320, 39).endFill();
    this.frame.addChild(footing);
    this.label(this.frame, this.client.event, 160, 383, 23, 0x713973);
    for (const x of [27, 293]) put(this.frame, makeIcon('heart', 22, rose), x, 383);
    this.actors = {};
    this.pose('left');
    this.pose('right');

    const x = wide ? 527 : cx;
    this.label(page, 'You & ' + this.friend.name, x, wide ? 87 : 30, 29);
    this.controls = put(page, new PIXI.Container(), x, wide ? 163 : h - 150);
    this.buttons();
    return true;
  }

  label(parent, value, x, y, size, color = 0xffffff) {
    const t = new PIXI.Text(value, textStyle(size, color, 0x602570, color === 0xffffff ? 4 : 0));
    t.resolution = this.res;
    t.anchor.set(0.5);
    put(parent, t, x, y);
  }

  paintSky() {
    this.sky.children[0]?.destroy({ children: true });
    this.sky.addChild(staticBackdrop(coverArt(this.photo.backdrop), 320, 400));
  }

  pose(side) {
    const mine = side === 'left';
    const p = this.photo, i = p[side];
    this.actors[side]?.destroy({ children: true });
    const model = characterAtHeight(outfits(this.client, p)[mine ? 0 : 1],
      mine ? p.skin : stylistSkin(this.friend), 302, {
        pose: poses[i], expr: faces[i], look: mine ? p.look : stylistLook(this.friend),
      });
    this.actors[side] = put(this.frame, model, mine ? 86 : 234, 337);
    if (!this.editing) return;
    model.eventMode = 'static';
    model.cursor = 'pointer';
    model.hitArea = new PIXI.Rectangle(-128, -476, 256, 490);
    model.on('pointertap', () => this.changePose(side));
  }

  changePose(side) {
    if (!this.editing) return;
    this.photo[side] = (this.photo[side] + 1) % poses.length;
    this.pose(side);
    Sfx.flip();
  }

  buttons() {
    const c = this.controls;
    for (const child of c.removeChildren()) child.destroy({ children: true });
    const button = (text, x, y, color, onTap, icon = null) => {
      const b = makeButton(text, { w: x ? 158 : 326, h: x ? 47 : 52, color, fontSize: x ? 18 : 21, icon, onTap });
      b.label.resolution = this.res;
      put(c, b, x, y);
    };
    if (!this.editing) {
      this.label(c, 'Photo saved!', 0, 0, 21);
      button('Retake', 0, 54, violet, () => {
        // Back without snapping preserves the previous picture.
        this.photo = newPhoto(this.client);
        this.editing = true;
        this.relayout(G.W, G.H);
        gameplayStart();
      });
      button('Back to cards', 0, 116, rose, () => this.leave());
      return;
    }
    button('My pose', -84, 0, violet, () => this.changePose('left'));
    button(this.friend.name + '’s pose', 84, 0, violet, () => this.changePose('right'));
    button(this.photo.twin ? 'My outfit' : 'Twin outfits', -84, 55, mint, () => {
      this.photo.twin = !this.photo.twin;
      this.pose('left');
      this.buttons();
      Sfx.equip();
    });
    button('Backdrop', 84, 55, mint, () => {
      this.photo.backdrop = (this.photo.backdrop + 1) % scenes;
      this.paintSky();
    });
    button(this.original ? 'Replace photo' : 'Snap photo', 0, 116, rose, () => {
      if (!this.editing || !snap(this.client, this.photo)) return;
      this.original = this.photo;
      this.editing = false;
      gameplayStop();
      // Freeze in the same open-eyed pose as a reopened photo.
      this.pose('left');
      this.pose('right');
      this.buttons();
      Sfx.sparkle();
      confetti(G.W, 32);
    }, 'camera');
  }

  update(ms) {
    if (this.editing && !reducedMotion()) {
      this.actors.left.charUpdate(ms);
      this.actors.right.charUpdate(ms);
    }
  }

  dispose() { holdToasts(false); }
}
