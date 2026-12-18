import { G } from '../game.js';
import { save } from '../save.js';
import { byId } from '../items.js';
import { Sfx } from '../sound.js';
import { confetti, sparkleBurst } from '../effects.js';
import { gameplayStart, gameplayStop, happytime } from '../portal.js';
import { itemThumb } from '../thumbs.js';
import { characterAtHeight } from '../character.js';
import { makeBackground, staticBackdrop, textStyle, makeButton, iconButton, makeIcon } from '../ui.js';
import { MenuScene } from '../scenes/menu.js';
import { coverArt } from '../coverart.js';
import { issues, album, categories, saveCover, reward } from './issues.js';

const plum = 0x592754, pink = 0xe64287;
const poses = ['hips', 'wave', 'peace', 'yay'];
function put(parent, node, x, y) {
  node.position.set(x, y);
  return parent.addChild(node);
}
function label(parent, text, x, y, size, color = plum, outline = 0xffffff, stroke = 0) {
  const t = new PIXI.Text(text, textStyle(size, color, outline, stroke));
  t.anchor.set(0.5);
  return put(parent, t, x, y);
}
function tile(parent, x, y, w, h, action) {
  const g = put(parent, new PIXI.Graphics(), x, y);
  g.hitArea = new PIXI.Rectangle(-w/2, -h/2, w, h);
  g.eventMode = 'static';
  g.interactiveChildren = false;
  g.cursor = 'pointer';
  g.on('pointertap', action);
  return g;
}

export class CoverScene {
  constructor(params) {
    this.params = params;
    params.index ??= Math.max(0, issues.findIndex(i => !album()[i.id]));
    params.drafts ??= {};
  }

  build(W, H) {
    this.root.addChild(makeBackground(W, H, 0xffe4ed, 0xd8bbff));
    // Give the controls extra room on short phones. The cover can shrink
    // independently without making the issue buttons hard to tap.
    const wide = W > H;
    const scale = wide ? Math.min(W / 720, H / 432, 1.65)
      : Math.min(W / 364, H / 740, 1.65);
    const artScale = wide ? scale : Math.min(scale, (H - 432*scale) / 420);
    const top = wide ? (H - 432*scale)/2 : (H - 432*scale - 420*artScale)/2;
    const x = W/2 - (wide ? 360 : 180)*scale;
    this.cover = put(this.root, new PIXI.Container(), wide ? x + 12*scale : W/2 - 160*artScale,
      top + (wide ? 16 : 10)*artScale);
    this.cover.scale.set(artScale);
    this.panel = put(this.root, new PIXI.Container(), wide ? x + 354*scale : x,
      wide ? top : top + 420*artScale);
    this.panel.scale.set(scale);
    this.show();
  }

  show(earned = false) {
    for (const parent of [this.cover, this.panel]) {
      for (const child of parent.removeChildren()) child.destroy({ children: true });
    }
    const { index, drafts } = this.params;
    const issue = this.issue = issues[index];
    const saved = album()[issue.id];
    this.editing = !saved || !!drafts[index];
    this.page = this.editing ? drafts[index] ??= {
      picks: [null, null, null], pose: 0,
    } : saved;
    if (this.editing) gameplayStart();
    else gameplayStop();

    const c = this.cover, p = this.panel;
    const frame = new PIXI.Graphics();
    frame.beginFill(plum, 0.19).drawRoundedRect(-4, 2, 330, 410, 23).endFill();
    frame.beginFill(0xffffff).drawRoundedRect(-5, -5, 330, 410, 23).endFill();
    c.addChild(frame, staticBackdrop(coverArt(index), 320, 400));
    label(c, 'Glitter & Glam', 160, 32, 39, 0xffffff, issue.ink, 6);
    label(c, 'C O V E R   S T A R    /    0' + (index+1), 160, 63, 12, 0xffffff, issue.ink, 3);
    this.modelLayer = put(c, new PIXI.Container(), 160, 359);
    this.modelLayer.addChild(new PIXI.Graphics().beginFill(issue.ink, 0.22).drawEllipse(0, 0, 62, 8).endFill());
    this.model = null;
    this.preview();
    label(c, issue.title, 160, 376, 27, 0xffffff, issue.ink, 5);
    c.eventMode = this.editing ? 'static' : 'none';
    c.cursor = 'pointer';
    c.hitArea = new PIXI.Rectangle(0, 0, 320, 400);
    c.removeAllListeners('pointertap');
    c.on('pointertap', () => {
      this.page.pose = (this.page.pose + 1) % poses.length;
      this.preview();
      Sfx.pop();
    });

    p.addChild(new PIXI.Graphics().beginFill(0xffffff, 0.88).drawRoundedRect(6, 8, 348, 414, 28).endFill());
    const count = issues.filter(i => album()[i.id]).length;
    label(p, 'Cover Star', 99, 39, 27, issue.ink);
    label(p, count + '/6 saved', 240, 40, 16);
    put(p, iconButton('close', 46, pink, () => G.go(MenuScene)), 320, 39);
    issues.forEach((it, i) => {
      const button = tile(p, 45 + i*54, 96, 52, 52, () => {
        if (i === index) return;
        this.params.index = i;
        Sfx.tap();
        this.show();
      });
      button.lineStyle(3, i === index ? it.ink : 0xedd9f5)
        .beginFill(i === index ? it.ink : 0xfff6ff).drawRoundedRect(-23,-21,46,42,14).endFill();
      label(button, String(i+1), 0, 0, 20, i === index ? 0xffffff : it.ink);
      if (album()[it.id]) put(button, makeIcon('star', 18, 0xffbc31), 17, -15);
    });
    if (this.editing) this.editor(saved);
    else this.result(count, earned);
  }

  preview() {
    const { picks, pose, skin, look } = this.page;
    const eq = { shoes: this.issue.shoes };
    categories.forEach((cat, i) => { eq[cat] = picks[i] || (cat === 'hat' ? null : save.eq[cat]); });
    this.model?.destroy({ children: true });
    this.model = characterAtHeight(eq, skin ?? save.skin, 322, {
      pose: poses[pose], look: { ...(look ?? save.look), hairDye: 0 },
    });
    this.modelLayer.addChild(this.model);
  }

  editor(saved) {
    const p = this.panel, picks = this.page.picks;
    label(p, 'Pick one per row · Tap the cover to pose', 180, 138, 15);
    const rings = [];
    const submit = () => {
      if (!this.editing) return;
      const first = saveCover(this.issue, this.page);
      if (first === null) return;
      delete this.params.drafts[this.params.index];
      this.show(first);
      Sfx.sparkle();
      confetti(G.W, 28);
      if (first && issues.every(i => album()[i.id])) happytime();
    };
    let button;
    const refresh = () => {
      for (const [g, row, id] of rings) {
        const selected = picks[row] === id;
        g.clear().lineStyle(3, selected ? this.issue.ink : 0xeadbf2)
          .beginFill(selected ? 0xffdaec : 0xfffaff).drawRoundedRect(-37,-29,74,58,17).endFill();
      }
      const n = picks.filter(Boolean).length;
      if (button?.count === n) return;
      button?.destroy({ children: true });
      const caption = n < 3 ? 'Style your cover  ' + n + '/3' : saved ? 'Update cover' : 'Save cover  +' + reward + ' coins';
      button = put(p, makeButton(caption, {
        w: saved ? 200 : 294, h: 48, fontSize: 19, color: pink, enabled: n === 3, onTap: submit,
      }), saved ? 233 : 180, 381);
      button.count = n;
    };
    this.issue.rows.forEach((row, r) => {
      const y = 184 + r*67;
      label(p, ['Dress', 'Hair', 'Extra'][r], 52, y, 17, this.issue.ink);
      row.forEach((id, col) => {
        const cell = tile(p, 132 + col*84, y, 80, 64, () => {
          if (picks[r] === id) return;
          picks[r] = id;
          this.preview();
          refresh();
          Sfx.tap();
          const pt = G.pt(cell.getGlobalPosition());
          sparkleBurst(pt.x, pt.y, { n: 5, power: 0.45 });
        });
        rings.push([cell, r, id]);
        cell.addChild(itemThumb(byId[id], 54, () => makeIcon(['dress','hair','bow'][r], 32)));
      });
    });
    if (saved) put(p, makeButton('Cancel', { w: 96, h: 48, fontSize: 16, color: 0x9364c3, onTap: () => {
      delete this.params.drafts[this.params.index];
      this.show();
    }}), 72, 381);
    refresh();
  }

  result(count, earned) {
    const p = this.panel, index = this.params.index;
    put(p, makeIcon('star', 58, 0xffbd32), 180, 169);
    label(p, count === issues.length ? 'Collection complete!' : 'In your album!', 180, 221, 26, this.issue.ink);
    label(p, earned ? '+' + reward + ' coins for this cover' : 'Pick an issue above to view it', 180, 255, 17);
    put(p, makeButton('Restyle', { w: 242, h: 48, fontSize: 20, color: 0x9951cf, onTap: () => {
      this.params.drafts[index] = structuredClone(this.page);
      this.show();
    }}), 180, 311);
    put(p, makeButton(count === issues.length ? 'Next cover' : 'Next shoot', {
      w: 242, h: 50, fontSize: 20, color: pink, onTap: () => {
        const next = issues.findIndex(i => !album()[i.id]);
        this.params.index = next < 0 ? (index+1) % issues.length : next;
        this.show();
      },
    }), 180, 378);
  }

  update(ms) { this.model.charUpdate(ms); }
}
