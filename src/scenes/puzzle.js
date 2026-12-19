// One portrait per day. Both boards and the free peek share a single texture.
import { G } from '../game.js';
import { save } from '../save.js';
import { issues } from '../covers/issues.js';
import { coverArt } from '../coverart.js';
import { characterAtHeight } from '../character.js';
import { todayStr } from '../daily.js';
import { puzzleFor, puzzleBest, finishPuzzle } from '../puzzle.js';
import { iconButton, makeBackground, makeButton, makeIcon, textStyle } from '../ui.js';
import { gameplayStart, gameplayStop } from '../portal.js';
import { Sfx } from '../sound.js';
import { confetti, sparkleBurst } from '../effects.js';
import { tween, killTweensOf } from '../tween.js';
import { MenuScene } from './menu.js';
import { holdToasts } from '../toast.js';

const purple = 0x7952c5, pink = 0xe94589, plum = 0x592857;
function put(parent, child, x, y) {
  child.position.set(x, y);
  return parent.addChild(child);
}
function text(parent, value, x, y, size, color = plum) {
  const t = new PIXI.Text(value, textStyle(size, color, 0xffffff, 0));
  t.anchor.set(0.5);
  return put(parent, t, x, y);
}

function portrait({ theme, picks }) {
  const issue = issues[theme];
  const eq = { shoes: issue.shoes };
  ['dress', 'hair', 'hat'].forEach((cat, i) => { eq[cat] = issue.rows[i][picks[i]]; });
  const photo = new PIXI.Container();
  photo.addChild(coverArt(theme));
  photo.addChild(new PIXI.Graphics().beginFill(issue.ink, 0.25).drawEllipse(160, 364, 60, 9).endFill());
  put(photo, characterAtHeight(eq, save.skin, 374, {
    look: { ...save.look, hairDye: 0 }, pose: ['wave', 'hips', 'peace'][picks[0]],
  }), 160, 363);
  try {
    // Integer subdivisions for 3×3 and 4×4 at either pixel density.
    return G.app.renderer.generateTexture(photo, {
      region: new PIXI.Rectangle(0, 0, 320, 400), resolution: 1.8,
    });
  } finally {
    photo.destroy({ children: true });
  }
}

export class PuzzleScene {
  constructor(params) {
    this.params = params;
    this.selected = -1;
    params.boards ??= {};
  }

  build(W, H) {
    const { day, n, boards } = this.params;
    const puzzle = puzzleFor(day, n);
    this.game = boards[n] ??= { order: puzzle.order, moves: 0 };
    holdToasts(true, 120000);
    this.root.addChild(makeBackground(W, H, 0xfae4ff, 0xffc2de));
    const wide = W > H;
    const w = wide ? 670 : 364, h = wide ? 452 : 684;
    const scale = Math.min(W/w, H/h, 1.6);
    const page = put(this.root, new PIXI.Container(), (W-w*scale)/2, (H-h*scale)/2);
    page.scale.set(scale);
    const panel = put(page, new PIXI.Container(), wide ? 366 : 2, wide ? 24 : 0);
    const pw = wide ? 294 : 360;
    const cx = pw/2;
    panel.addChild(new PIXI.Graphics().beginFill(0xffffff, 0.93)
      .drawRoundedRect(0, 6, pw, wide ? 390 : 668, 26).endFill());
    text(panel, 'Daily Puzzle', cx-22, 42, 30, purple);
    put(panel, iconButton('close', 46, pink, () => G.go(MenuScene)), pw-32, 39);
    text(panel, issues[puzzle.theme].title, cx, wide ? 95 : 78, 19, issues[puzzle.theme].ink);

    const board = this.board = put(page, new PIXI.Container(), wide ? 15 : 14, wide ? 16 : 103);
    board.addChild(new PIXI.Graphics().beginFill(0xffffff).drawRoundedRect(-6,-6,348,432,17)
      .endFill().beginFill(0xeddcf4).drawRoundedRect(0,0,336,420,12).endFill());
    const tex = portrait(puzzle);
    const tiles = this.tiles = new PIXI.Container();
    board.addChild(tiles);
    this.tw = 336/n;
    this.th = 420/n;
    const frames = [];
    for (let i = 0; i < n*n; i++) {
      const cell = new PIXI.Container();
      const frame = new PIXI.Texture(tex.baseTexture,
        new PIXI.Rectangle(i%n * (320/n), Math.floor(i/n) * (400/n), 320/n, 400/n));
      frames.push(frame);
      const sp = new PIXI.Sprite(frame);
      sp.width = this.tw-3;
      sp.height = this.th-3;
      put(cell, sp, 1.5, 1.5);
      cell.lock = put(cell, makeIcon('check', 22, 0x16916f), this.tw-16, 16);
      tiles.addChild(cell);
    }
    const full = this.full = new PIXI.Sprite(tex);
    full.width = 336;
    full.height = 420;
    board.addChild(full);
    board.once('destroyed', () => {
      for (const frame of frames) frame.destroy(false);
      tex.destroy(true);
    });
    this.outline = board.addChild(new PIXI.Graphics());
    // The drag preview reuses a tile's texture and never changes its slot.
    const ghost = board.addChild(new PIXI.Sprite());
    ghost.anchor.set(0.5);
    ghost.alpha = 0.85;
    ghost.visible = false;
    board.eventMode = 'static';
    board.interactiveChildren = false;
    board.hitArea = new PIXI.Rectangle(0,0,336,420);
    const slot = e => {
      const { x, y } = board.toLocal(e.global);
      return Math.floor(x / this.tw) + n * Math.floor(y / this.th);
    };
    board.on('pointerdown', e => {
      if (this.press || this.game.result || this.peek) return;
      this.press = { id: e.pointerId, index: slot(e), prior: this.selected };
      this.select(this.press.index);
    });
    board.on('pointermove', e => {
      if (this.press?.id !== e.pointerId || this.selected < 0) return;
      const { x, y } = board.toLocal(e.global);
      if (!ghost.visible && this.press.index === slot(e)) return;
      ghost.texture = frames[this.game.order[this.selected]];
      ghost.width = this.tw * 0.86;
      ghost.height = this.th * 0.86;
      ghost.position.set(x, y - 12);
      ghost.visible = true;
    });
    board.on('pointerup', e => {
      ghost.visible = false;
      if (this.press?.id !== e.pointerId) return;
      const { index, prior } = this.press;
      this.press = null;
      const end = slot(e);
      const start = index === end ? prior : index;
      if (start === end) this.select(-1);
      else if (start >= 0) this.swap(start, end);
    });
    const cancel = () => {
      ghost.visible = false;
      this.press = null;
      this.select(-1);
    };
    // Releasing a dragged tile on a control should only cancel the drag.
    this.root.eventMode = 'static';
    this.root.hitArea = new PIXI.Rectangle(0, 0, W, H);
    this.root.on('pointerupcapture', e => {
      if (this.press?.id === e.pointerId && e.target !== board) {
        e.stopPropagation();
        cancel();
      }
    });
    board.on('pointerupoutside', cancel).on('pointercancel', cancel);

    const controls = this.controls = put(panel, new PIXI.Container(), cx, wide ? 174 : 550);
    this.wide = wide;
    this.renderButtons();
    this.refresh();
    if (!this.game.result) gameplayStart();
  }

  select(i) {
    this.outline.clear();
    this.selected = i;
    if (i < 0 || this.game.order[i] === i) {
      this.selected = -1;
      return;
    }
    const n = this.params.n;
    this.outline.lineStyle(5, 0xffda46).drawRoundedRect(i%n*this.tw+3,
      Math.floor(i/n)*this.th+3, this.tw-6, this.th-6, 6);
  }

  swap(a, b) {
    const { order } = this.game;
    this.select(-1);
    if (order[a] === a || order[b] === b) return;
    [order[a], order[b]] = [order[b], order[a]];
    this.game.moves++;
    if (order.every((id, i) => id === i)) {
      const { day, n } = this.params;
      const result = finishPuzzle(day, n, order, this.game.moves);
      this.game.result = result || { coins: 0, best: this.game.moves };
      gameplayStop();
      Sfx.perfect();
      confetti(G.W, 32);
      this.renderButtons();
    } else if (order[a] === a || order[b] === b) {
      Sfx.good();
      const i = order[a] === a ? a : b;
      const pos = G.pt(this.board.toGlobal({ x: (i%this.params.n+0.5)*this.tw,
        y: (Math.floor(i/this.params.n)+0.5)*this.th }));
      sparkleBurst(pos.x, pos.y, { n: 7 });
    } else Sfx.flip();
    this.refresh([a,b]);
  }

  renderButtons() {
    const c = this.controls, { day, n } = this.params;
    for (const child of c.removeChildren()) child.destroy({ children: true });
    const won = this.game.result;
    this.status = text(c, '', 0, 0, 18);
    this.caption = text(c, '', 0, this.wide ? 39 : 27, 16, purple);
    const y = this.wide ? 98 : 76;
    const other = n === 3 ? 4 : 3;
    const first = makeButton(won ? 'Replay' : 'Peek', {
      w: 126, h: 51, fontSize: 19, color: purple, icon: won ? null : 'eye',
      onTap: () => {
        if (won) {
          delete this.params.boards[n];
          this.open(n);
          return;
        }
        this.select(-1);
        this.peek = !this.peek;
        first.label.text = this.peek ? 'Back' : 'Peek';
        this.refresh();
      },
    });
    put(c, first, this.wide ? 0 : -78, y);
    const another = makeButton('Play ' + other + '×' + other, {
      w: 140, h: 51, fontSize: 18, color: pink, onTap: () => this.open(other),
    });
    put(c, another, this.wide ? 0 : 72, this.wide ? y+68 : y);
    this.best = puzzleBest(day, n);
  }

  open(n) {
    const today = todayStr();
    G.go(PuzzleScene, this.params.day === today ? { ...this.params, n } : { day: today, n });
  }

  refresh(moved = []) {
    const { n } = this.params;
    const { order, result, moves } = this.game;
    this.full.visible = !!(this.peek || result);
    this.tiles.visible = !this.full.visible;
    this.board.cursor = this.full.visible ? 'default' : 'pointer';
    this.status.text = result ? 'Picture complete!' : this.peek ? 'Here’s the full picture' : 'Tap two tiles or drag to swap';
    const reward = this.best ? 'Best ' + this.best : '+' + (n === 3 ? 40 : 60) + ' coins';
    this.caption.text = moves + (moves === 1 ? ' move' : ' moves') + '   ·   ' +
      (result ? (result.coins ? '+' + result.coins + ' coins' : 'Best ' + result.best) : reward);
    order.forEach((id, i) => {
      const cell = this.tiles.children[id];
      const x = i%n*this.tw, y = Math.floor(i/n)*this.th;
      cell.lock.visible = i === id;
      if (moved.includes(i)) {
        killTweensOf(cell);
        tween(cell, { x, y }, 125);
      } else if (!moved.length) cell.position.set(x,y);
    });
  }

  dispose() { holdToasts(false); }
}
