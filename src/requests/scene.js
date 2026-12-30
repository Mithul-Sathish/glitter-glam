import { G } from '../game.js';
import { byId } from '../items.js';
import { equip, isOwned } from '../save.js';
import { stylistById, stylistLook, stylistSkin } from '../battle/stylists.js';
import { makeButton, iconButton, textStyle, makeIcon, makeBackground } from '../ui.js';
import { tween, Ease } from '../tween.js';
import { Sfx } from '../sound.js';
import { confetti, prizeGlow, reducedMotion } from '../effects.js';
import { drawSparkle, lighten } from '../util.js';
import { gameplayStart, gameplayStop, happytime } from '../portal.js';
import { holdToasts } from '../toast.js';
import { previewLook } from '../lookpreview.js';
import { itemThumb } from '../thumbs.js';
import { clients, symbols, tags, count, nextClient, portrait, deal, matches, hint, deliver, prize } from './orders.js';

const ink = 0x592d69, rose = 0xe04685, violet = 0x8860de, mint = 0x138d7a;
const rowIcons = ['dress', 'bow', 'bag'];
const tagColors = { h: 0xff4782, f: 0x36c484, g: 0x51b8ff, s: 0xffbf32 };

function put(parent, child, x, y) {
  child.position.set(x, y);
  return parent.addChild(child);
}
function label(parent, value, x, y, size, limit, color = ink) {
  const text = new PIXI.Text(value, textStyle(size, color, 0x63317b, color === 0xffffff ? 3 : 0));
  text.resolution = parent.textResolution;
  text.anchor.set(0.5);
  if (text.width > limit) text.scale.set(limit / text.width);
  return put(parent, text, x, y);
}
function tagIcon(tag, size) {
  return makeIcon(symbols[tag], size, tagColors[tag]);
}
function outfit(client, picks) {
  return { hair: client.hair, shoes: client.shoes, dress: picks[0] || 'dress_day_pink', hat: picks[1], bag: picks[2] };
}

// The rack, picks, current album page and any reward live in params. A phone
// rotation rebuilds the presentation without dealing or paying a second time.
export class RequestScene {
  constructor(params) { this.params = params; }

  build(W, H) {
    holdToasts(true, 120000);
    this.root.addChild(makeBackground(W, H, 0x6842a4, 0xce6dac, 0xffb9de));
    this.wide = W > H;
    const w = this.w = this.wide ? 700 : 360;
    const h = this.h = this.wide ? 386 : Math.max(620, Math.min(740, H * w / W));
    const scale = Math.min(W / w, H / h);
    this.page = put(this.root, new PIXI.Container(), (W - w * scale) / 2, (H - h * scale) / 2);
    this.page.scale.set(scale);
    put(this.page, iconButton('close', 42, rose, () => this.leave()), 30, 30);
    this.draw();
  }

  async leave(home = false) {
    const back = this.params.fromShop && !home
      ? (await import('../scenes/boutique.js')).BoutiqueScene
      : (await import('../scenes/menu.js')).MenuScene;
    if (G.scene === this) G.go(back);
  }

  draw() {
    this.view?.destroy({ children: true });
    this.view = this.page.addChild(new PIXI.Container());
    this.view.textResolution = Math.min(4, Math.ceil(this.page.scale.x * G.S * G.app.renderer.resolution));
    this.hintBox = null;
    const { album, index } = this.params;
    this.client = clients[album ?? index];
    this.stylist = stylistById[this.client.id];
    this.subject = { skin: stylistSkin(this.stylist), eq: outfit(this.client, []), look: stylistLook(this.stylist) };
    if (album != null) this.card();
    else this.studio();
  }

  button(text, x, y, w, color, onTap, h = 46) {
    const view = this.view;
    const button = makeButton(text, { w, h, color, fontSize: Math.min(19, h * 0.4),
      onTap: () => { if (!view.destroyed) onTap(); },
    });
    button.label.resolution = view.textResolution;
    return put(view, button, x, y);
  }

  // A lit mirror doubles as the photo on each saved thank-you card.
  mirror(x, y, w, h) {
    const color = this.stylist.color;
    const pane = put(this.view, new PIXI.Graphics(), x, y);
    const feet = h - 18;
    pane.beginFill(0x3f144c, 0.28).drawRoundedRect(-w/2, 6, w, h, 32).endFill()
      .lineStyle(3, 0xfff6ea).beginFill(lighten(color, 0.7)).drawRoundedRect(-w/2, 0, w, h, 32).endFill()
      .lineStyle(0).beginFill(0xffffff, 0.86).drawEllipse(0, feet, w * 0.42, 11).endFill()
      .beginFill(color, 0.32).drawEllipse(0, feet, w * 0.28, 5).endFill();
    for (const side of [-1, 1]) {
      pane.beginFill(0xffffff);
      for (let i = 0; i < 4; i++) drawSparkle(pane, side * w * (i % 2 ? 0.4 : 0.33), h * (0.12 + i * 0.2), i % 2 ? 5 : 8);
      pane.endFill();
    }
    this.modelLayer = this.view.addChild(new PIXI.Container());
    this.feet = new PIXI.Point(x, y + feet);
    this.height = (feet - 10) * 560 / 470;
  }

  model(picks, pose) {
    const { skin, look } = this.subject;
    this.character = previewLook(this.modelLayer, outfit(this.client, picks), skin, this.height, look, pose);
    this.character.position.copyFrom(this.feet);
  }

  studio() {
    const { view, params, wide, h, w, client, stylist } = this;
    params.rows ??= deal(client);
    params.picks ??= [null, null, null];
    if (params.picks.some(Boolean)) gameplayStart();
    label(view, 'Style Requests', w / 2 - (wide ? 0 : 26), 30, 28, w - 186, 0xffffff);
    this.button('Album ' + count() + '/' + clients.length, w - 58, 29, 96, violet, () => {
      const saved = clients.findIndex(portrait);
      params.album = saved < 0 || portrait(client) ? params.index : saved;
      this.draw();
    }, 40);

    const stageH = wide ? 304 : h - 389;
    const cx = wide ? 255 : 254;
    const y = 66;
    this.mirror(81, y, 138, stageH);
    const paper = put(view, new PIXI.Graphics(), cx, y);
    paper.beginFill(0x3f144c, 0.22).drawRoundedRect(-94, 5, 188, stageH, 24).endFill()
      .beginFill(0xfff8ee).drawRoundedRect(-94, 0, 188, stageH, 24)
      .drawPolygon([-94, 58, -105, 71, -94, 76]).endFill();
    paper.beginFill(0xf4dfec).drawRoundedRect(-58, 9, 116, 21, 10).endFill();
    paper.beginFill(0xe2bfdb);
    for (let x = -75; x < 76; x += 10) paper.drawCircle(x, stageH * 0.475, 1.5);
    paper.endFill();
    label(view, 'GLAM SQUAD', cx, y + 19, 12, 105, 0x834971);
    label(view, stylist.name, cx, y + 46, 27, 152, 0xcf3c76);
    label(view, client.ask, cx, y + stageH * 0.36, 17, 170);
    label(view, 'Match these tags', cx, y + stageH * 0.55, 16, 164, 0x7548a7);
    this.wishes = [...client.want].map((tag, i) => {
      const rows = Math.ceil(client.want.length / 3);
      const n = Math.min(client.want.length - 3 * Math.floor(i/3), 3);
      const tx = cx + (i % 3 - (n - 1)/2) * 52;
      const ty = y + stageH * 0.77 + (Math.floor(i/3) - (rows - 1)/2) * 44;
      const slot = put(view, new PIXI.Container(), tx, ty);
      slot.addChild(new PIXI.Graphics().beginFill(0xeedff2).drawCircle(0, 0, 20).endFill());
      const done = slot.addChild(new PIXI.Graphics().lineStyle(2, mint).beginFill(0xd8ffec).drawCircle(0, 0, 20).endFill());
      slot.addChild(tagIcon(tag, 24));
      const check = put(slot, new PIXI.Graphics().beginFill(mint).drawCircle(0, 0, 9).endFill(), 13, 13);
      check.addChild(makeIcon('check', 10, 0xffffff));
      return { slot, done, check };
    });

    const mid = wide ? 524 : 180;
    label(view, 'Choose one piece in each row', mid, h - 298, 18, 326, 0xffffff);
    this.buttons = params.rows.map((row, i) => row.map((id, j) =>
      this.piece(id, i, mid + (j - 1) * 113, h - 245 + i * 69)));
    this.hintButton = this.button('Hint', mid + 112, h - 39, 100, violet, () => this.showHint());
    this.sendButton = this.button('Show ' + stylist.name + '!', mid, h - 39, 254, mint, () => this.submit());
    this.status = label(view, 'Pick 3 pieces', mid - 54, h - 38, 18, 206, 0xffffff);
    this.refresh();
  }

  piece(id, row, x, y) {
    const tile = put(this.view, new PIXI.Container(), x, y);
    const base = tile.addChild(new PIXI.Graphics());
    base.beginFill(0x481451, 0.25).drawRoundedRect(-52, -26, 104, 60, 15).endFill()
      .beginFill(0xfff9ff).drawRoundedRect(-52, -30, 104, 60, 15).endFill()
      .beginFill(0xefe5ff).drawCircle(-17, 0, 27).endFill();
    const selected = tile.addChild(new PIXI.Graphics().lineStyle(3, 0x50ebbd).beginFill(0xc4ffed, 0.5)
      .drawRoundedRect(-52, -30, 104, 60, 15).endFill());
    selected.lineStyle(0).beginFill(mint).drawCircle(-42, -20, 11).endFill();
    put(selected, makeIcon('check', 14, 0xffffff), -42, -20);
    put(tile, itemThumb(byId[id], 54, () => makeIcon(rowIcons[row], 32), this.subject), -17, 0);
    [...tags[id]].forEach((tag, i) => put(tile, tagIcon(tag, 21), 31, i ? 12 : -12));
    tile.eventMode = 'static';
    tile.cursor = 'pointer';
    tile.hitArea = new PIXI.Rectangle(-54, -32, 108, 64);
    tile.on('pointertap', () => {
      if (tile.destroyed || this.params.picks[row] === id) return;
      gameplayStart();
      this.params.picks[row] = id;
      this.refresh(true);
    });
    return { id, tile, selected };
  }

  refresh(changed = false) {
    this.hintBox?.destroy({ children: true });
    this.hintBox = null;
    const { picks } = this.params;
    const have = matches(this.client, picks);
    const left = have.filter(ok => !ok).length;
    const selected = picks.filter(Boolean).length;
    const ready = !left && selected === 3;
    this.wishes.forEach(({ slot, check, done }, i) => {
      if (changed && !done.visible && have[i] && !reducedMotion()) {
        slot.scale.set(0.65);
        tween(slot.scale, { x: 1, y: 1 }, 260, { ease: Ease.backOut });
      }
      check.visible = done.visible = have[i];
    });
    this.buttons.forEach((row, i) => row.forEach(b => { b.selected.visible = b.id === picks[i]; }));
    this.status.visible = this.hintButton.visible = !ready;
    const prompts = ['Choose a dress', 'Pick a hair piece', 'Pick a bag'];
    this.status.text = selected < 3 ? prompts[picks.indexOf(null)] : left + (left === 1 ? ' tag left' : ' tags left');
    this.sendButton.visible = ready;
    this.model(picks, ready ? 'peace' : selected ? 'hips' : 'wave');
    if (changed) {
      if (ready) Sfx.perfect();
      else Sfx.equip();
    }
  }

  showHint() {
    if (this.hintBox) return;
    const { rows, picks } = this.params;
    const suggested = hint(this.client, rows, picks);
    const { tile } = this.buttons.flat().find(b => b.id === suggested);
    this.hintBox = tile.addChild(new PIXI.Graphics().lineStyle(4, 0xffd347).drawRoundedRect(-52, -30, 104, 60, 15));
    put(this.hintBox, makeIcon('wand', 28), -39, -14);
    this.status.text = 'Try the gold one!';
  }

  submit() {
    const { index, picks } = this.params;
    const reward = deliver(this.client, picks);
    if (!reward) return;
    Object.assign(this.params, { album: index, reward, picks: null, rows: null });
    this.draw();
    confetti(G.W, reward.item ? 56 : 22);
    if (reward.first) happytime();
    Sfx.fanfare();
  }

  card() {
    gameplayStop();
    const { view, params, h, w, wide, client, stylist } = this;
    const { album, reward } = params;
    const picks = portrait(client);
    const x = wide ? 182 : 180;
    const mid = wide ? 518 : x;
    const photoH = wide ? 300 : h - 311;
    label(view, 'Thank-you cards', w/2, 29, 26, w - 116, 0xffffff);
    this.mirror(x, 66, 212, photoH);
    this.model(picks || [], picks ? 'yay' : 'wave');
    if (picks) {
      const stamp = put(view, new PIXI.Graphics(), x + 86, 86);
      stamp.rotation = 0.18;
      stamp.lineStyle(3, 0xffffff).beginFill(0xffedaa).drawRoundedRect(-23, -24, 46, 48, 6).endFill()
        .lineStyle(1.5, 0xf8ab57).drawRoundedRect(-19, -20, 38, 40, 4);
      stamp.addChild(tagIcon(client.want[0], 27));
      if (reward && !reducedMotion()) {
        stamp.scale.set(1.55);
        tween(stamp.scale, { x: 1, y: 1 }, 300, { ease: Ease.backOut });
        prizeGlow(stamp, 74);
      }
    }
    for (const side of [-1, 1]) {
      const arrow = iconButton('back', 44, violet, () => {
        params.album = (album + side + clients.length) % clients.length;
        params.reward = null;
        this.draw();
      });
      const wrap = put(view, new PIXI.Container(), x + side * 140, 66 + photoH / 2);
      wrap.scale.x = -side;
      wrap.addChild(arrow);
    }
    const top = wide ? 88 : h - 232;
    view.addChild(new PIXI.Graphics().beginFill(0x3f144c, 0.22).drawRoundedRect(mid - 161, top + 5, 322, 156, 20).endFill()
      .beginFill(0xfff8ee).drawRoundedRect(mid - 161, top, 322, 156, 20).endFill());
    label(view, 'GLAM SQUAD   ·   ' + (album + 1) + '/' + clients.length, mid, top + 18, 13, 270, 0x7548a7);
    label(view, stylist.name, mid, top + 44, 25, 250, rose);
    label(view, picks ? client.thanks : client.ask, mid, top + 84, 18, 292);
    const n = count();
    const bonus = isOwned(prize) ? '100 bonus coins' : byId[prize].name;
    let caption = n === clients.length ? 'Album complete!' : n + '/' + clients.length + ' cards for ' + bonus;
    if (reward?.item) caption = byId[reward.item].name + ' unlocked!';
    if (reward?.coins) caption = '+' + reward.coins + ' coins · ' + caption;
    else if (reward) caption = 'New portrait saved!';
    label(view, caption, mid, top + 130, 17, 292, mint);
    const y = wide ? 310 : h - 40;
    const start = index => {
      Object.assign(params, { index, album: null, reward: null, picks: null, rows: null });
      this.draw();
    };
    if (params.rows) {
      this.button('Resume', mid - 101, y, 118, violet, () => {
        params.album = null;
        this.draw();
      });
      const title = album === params.index ? 'New rack' : (picks ? 'Restyle ' : 'Style ') + stylist.name;
      this.button(title, mid + 65, y, 190, rose, () => start(album));
    } else {
      this.button(picks ? 'Restyle' : 'Style', mid - 101, y, 118, violet, () => start(album));
      if (n < clients.length) this.button('Next request', mid + 65, y, 190, rose, () => start(nextClient()));
      else if (reward?.item) this.button('Wear my halo', mid + 65, y, 190, rose, () => {
        equip('special', reward.item);
        this.leave(true);
      });
      else this.button('Done', mid + 65, y, 190, rose, () => this.leave());
    }
  }

  update(ms) { this.character.charUpdate(ms); }
  dispose() { holdToasts(false); }
}
