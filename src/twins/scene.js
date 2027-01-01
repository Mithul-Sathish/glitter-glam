import { G } from '../game.js';
import { save } from '../save.js';
import { characterAtHeight } from '../character.js';
import { makeButton, makeBackground, makeIcon, iconButton, textStyle } from '../ui.js';
import { Sfx } from '../sound.js';
import { holdToasts } from '../toast.js';
import { gameplayStart, gameplayStop, inviteLink } from '../portal.js';
import { itemThumb } from '../thumbs.js';
import { cardCanvas, CW, CH } from '../viral/card.js';
import { openShareSheet } from '../viral/sharesheet.js';
import { needsOnboarding } from '../onboarding.js';
import { emit } from '../events.js';
import { deal, encode } from './deck.js';
import { reveal } from './reveal.js';

const rose = 0xe64691, violet = 0x7651e6, gold = 0xffdf85;
const categories = ['Dress', 'Hair', 'Shoes', 'Headwear', 'Final touch'];
const titles = ['Polar opposites', 'Wild cards', 'Remix duo', 'Style sisters', 'Almost twins', 'Style twins!'];

function put(parent, child, x, y) {
  child.position.set(x, y);
  return parent.addChild(child);
}
function label(parent, value, x, y, size, limit, color = 0xffffff) {
  const t = new PIXI.Text(value, textStyle(size, color, 0, 0));
  t.anchor.set(0.5);
  if (t.width > limit) t.scale.set(limit / t.width);
  return put(parent, t, x, y);
}
async function home() {
  if (needsOnboarding()) G.go((await import('../scenes/onboarding.js')).OnboardingScene);
  else G.go((await import('../scenes/menu.js')).MenuScene);
}

// The only round state is the deal and the two sets of picks. Keeping both
// in params preserves a blind handoff across orientation changes.
export class SyncScene {
  constructor(params) {
    this.params = params;
    params.seed ??= Math.floor(Math.random() * 65536);
    params.first ??= [];
    params.second ??= [];
    params.phase ??= 'first';
    this.pairs = deal(params.seed);
  }

  build(W, H) {
    holdToasts(true, 120000);
    this.root.addChild(makeBackground(W, H, 0x26154b, 0x66237c, 0xbd7bed));
    this.wide = W > H;
    const w = this.w = this.wide ? 640 : 360;
    const h = this.wide ? 372 : 600;
    const s = Math.min(W/w, H/h, 1.8);
    this.page = put(this.root, new PIXI.Container(), (W-w*s)/2, (H-h*s)/2);
    this.page.scale.set(s);
    put(this.page, iconButton('close', 44, rose, home), w-28, 29);
    this.draw();
  }

  outfit(picks) {
    const eq = { hair: 'hair_waves_choc', shoes: 'shoes_flat_pink' };
    picks.forEach((choice, i) => {
      const item = this.pairs[i][choice];
      eq[item.cat] = item.id;
    });
    return eq;
  }

  action(title, x, y, width, color, fn) {
    const view = this.view;
    put(view, makeButton(title, { w: width, h: 50, color, fontSize: 19,
      onTap: () => { if (!view.destroyed) fn(); },
    }), x, y);
  }

  draw() {
    this.view?.destroy({ children: true });
    this.tick = null;
    const v = this.view = this.page.addChild(new PIXI.Container());
    const { phase, first, second } = this.params;
    if (phase === 'result' || phase === 'handoff') {
      gameplayStop();
      this.finish(phase === 'result');
      return;
    }
    const picks = phase === 'first' ? first : second;
    const i = picks.length;
    const { w, wide } = this;
    const cx = wide ? 116 : 180;
    label(v, 'Bestie Sync', cx, wide ? 70 : 32, 32, 218);
    label(v, phase === 'first' ? 'Create a secret look' : 'Can you match their look?', cx, wide ? 110 : 70, 17, wide ? 220 : 310, gold);
    label(v, categories[i] + '   ' + (i + 1) + '/5', cx, wide ? 170 : 113, 23, 216);
    this.pips(cx, wide ? 210 : 147, picks);
    label(v, 'Tap your favorite', cx, wide ? 273 : 565, 18, 210);
    if (i) put(v, iconButton('back', 44, violet, () => {
      if (!v.destroyed) { picks.pop(); this.draw(); }
    }), 28, 29);
    const cw = wide ? 184 : 164, ch = wide ? 300 : 364;
    const mid = wide ? 428 : w/2;
    const cy = wide ? 208 : 352;
    this.cards = this.pairs[i].map((item, n) => {
      const card = put(v, new PIXI.Container(), mid + (n-0.5)*(cw+12), cy);
      const color = n ? violet : rose;
      const bg = new PIXI.Graphics().lineStyle(3, 0xffffff)
        .beginFill(n ? 0xe3ddff : 0xffdaeb).drawRoundedRect(-cw/2,-ch/2,cw,ch,24).endFill()
        .lineStyle(0).beginFill(color,0.18).drawEllipse(0,ch/2-61,cw*0.39,11).endFill()
        .beginFill(color).drawRoundedRect(-cw/2+5,ch/2-46,cw-10,40,18).endFill();
      card.addChild(bg);
      const eq = this.outfit([...picks,n]);
      const size = Math.min(ch-85, cw*1.65);
      put(card, characterAtHeight(eq, save.skin, size, { look: { ...save.look, hairDye: 0 }, pose: 'hips' }), 0, ch/2-61);
      label(card, item.name, 0, ch/2-26, 16, cw-24);
      if (item.cat === 'shoes') {
        const zoom = put(card, new PIXI.Container(), -cw/2+35, -ch/2+35);
        zoom.addChild(new PIXI.Graphics().lineStyle(2, color).beginFill(0xffffff).drawCircle(0,0,29).endFill());
        zoom.addChild(itemThumb(item, 48, () => makeIcon('shoe', 30, color)));
      } else {
        put(card, makeIcon('heart', 24, color), -cw/2+23, -ch/2+23);
      }
      card.eventMode = 'static';
      card.cursor = 'pointer';
      card.hitArea = new PIXI.Rectangle(-cw/2,-ch/2,cw,ch);
      card.on('pointertap', () => {
        if (v.destroyed || this.cooldown > 0) return;
        this.cooldown = 180;
        Sfx.equip();
        picks.push(n);
        if (picks.length === 5) {
          this.params.phase = phase === 'first' ? 'handoff' : 'result';
          emit('sync:complete', { player: phase === 'first' ? 1 : 2 });
          Sfx.perfect();
        }
        this.draw();
      });
      return card;
    });
    put(v, new PIXI.Graphics().beginFill(0x391959).drawCircle(0,0,18).endFill(), mid, cy);
    label(v, 'OR', mid, cy, 14, 31);
    // Both players can choose immediately, even before their first tap.
    gameplayStart();
  }

  pips(x, y, picks, other) {
    for (let i=0; i<5; i++) {
      const color = other ? (picks[i] === other[i] ? gold : 0x9b79be) : i < picks.length ? 0xff7bbc : 0x9973bd;
      put(this.view, makeIcon('heart', 23, color), x+(i-2)*32, y);
    }
  }

  finish(result) {
    const { first, second } = this.params;
    const { wide, view: v } = this;
    const x = wide ? 495 : 180;
    const matches = first.filter((n,i) => n === second[i]).length;
    label(v, result ? titles[matches] : 'Look locked!', x, wide ? 67 : 34, 30, 242);
    label(v, result ? matches + ' of 5 picks matched' : 'Can a friend pick the same look?', x, wide ? 105 : 72, 17, wide ? 258 : 324, gold);
    if (result) {
      const box = put(v, new PIXI.Container(), 0, wide ? 6 : 92);
      this.tick = reveal(box, 360, wide ? 360 : 300, this.outfit(first), this.outfit(second), matches);
      this.pips(x, wide ? 150 : 415, first, second);
    } else {
      // Hide the outfit before the phone changes hands.
      const cx = 180, cy = wide ? 175 : 254;
      const back = put(v, new PIXI.Container(), cx, cy);
      for (const n of [-1,1]) {
        const card = put(back, new PIXI.Container(), n*58, 0);
        card.rotation = n*0.16;
        card.addChild(new PIXI.Graphics().lineStyle(4,0xffffff).beginFill(n<0 ? rose : violet).drawRoundedRect(-66,-101,132,202,20).endFill());
        put(card, makeIcon('heart', 84, 0xffffff), 0, 0);
        label(card, '?', 0, -2, 43, 60, n<0 ? rose : violet);
      }
      label(v, 'Your picks stay hidden until the reveal', cx, wide ? 327 : 414, 15, 330);
    }
    const y = wide ? 218 : 474;
    this.action(result ? 'Share our reveal' : 'Pass the phone', x, y, 250, rose, () => {
      if (result) this.share(true);
      else { this.params.phase = 'second'; this.draw(); }
    });
    this.action(result ? 'New round' : 'Send a link', x, y+68, 250, violet, () => {
      if (result) G.go(SyncScene);
      else this.share(false);
    });
  }

  portrait() {
    const { first, second } = this.params;
    const matches = first.filter((n,i) => n === second[i]).length;
    const card = new PIXI.Container();
    try {
      card.addChild(makeBackground(CW, CH, 0x26154b, 0x66237c, 0xbd7bed));
      card.addChild(new PIXI.Graphics().lineStyle(3, gold).drawRoundedRect(11,11,CW-22,CH-22,28));
      label(card, 'GLITTER & GLAM', CW/2, 54, 23, 430, gold);
      label(card, 'Bestie Sync', CW/2, 110, 50, 450);
      const stage = put(card, new PIXI.Container(), 18, 150);
      const tick = reveal(stage, CW-36, 402, this.outfit(first), this.outfit(second), matches);
      tick(1600);
      label(card, titles[matches], CW/2, 594, 41, 460);
      label(card, matches + ' of 5 picks matched', CW/2, 652, 28, 460, gold);
      return cardCanvas(card);
    } finally {
      card.destroy({ children: true });
    }
  }

  share(result) {
    const { seed, first, second } = this.params;
    const sync = encode(seed, first, result ? second : null);
    openShareSheet({
      canvas: result ? this.portrait() : null,
      note: 'The game code contains only the item pairs and choices. No names.',
      kind: 'sync', title: result ? 'Our Bestie Sync reveal' : 'Bestie Sync',
      sub: result ? 'This link shows both looks and your match score.' : 'A friend can play the same five choices and send the reveal back.',
      link: () => inviteLink({ sync }),
      shareText: () => result ? 'See our two runway looks!' : 'Can we pick the same outfit in five taps?',
    });
  }

  update(ms) {
    if (this.cooldown > 0) this.cooldown -= ms;
    this.tick?.(ms);
  }
  dispose() { holdToasts(false); }
}
