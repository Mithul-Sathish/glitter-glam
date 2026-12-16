// Minigame hub: pick one of six sparkly games. Cards show NEW / best score /
// mastery stars; today's featured game (x2 coins) wears a gold ribbon; the
// star track at the bottom leads to the star-total rewards (src/mastery.js).

import { G } from '../game.js';
import { save } from '../save.js';
import { makeHUD, makeBackground, makeIcon, iconButton, textStyle, PALETTE } from '../ui.js';
import { tween, Ease } from '../tween.js';
import { Sfx } from '../sound.js';
import { fmt, darken } from '../util.js';
import { gameStars, gamePlays, starTotal, MAX_STARS, featuredGame, gameName, nextReward } from '../mastery.js';
import { makeStarTrack, openStarRewards, collectStarRewards } from '../masteryui.js';

export const GAME_LIST = [
  { id: 'starcatch', name: 'Star Catch', icon: 'star', color: 0xf5a91a, desc: 'Tap falling stars!', mod: () => import('./games/starcatch.js').then((m) => m.StarCatchScene) },
  { id: 'memory', name: 'Memory Match', icon: 'cards', color: 0xff5f9e, desc: 'Find the pairs!', mod: () => import('./games/memory.js').then((m) => m.MemoryScene) },
  { id: 'bubble', name: 'Bubble Pop', icon: 'bubble', color: 0x5ba8ec, desc: 'Pop the sparkles!', mod: () => import('./games/bubblepop.js').then((m) => m.BubblePopScene) },
  { id: 'rhythm', name: 'Runway Rhythm', icon: 'note', color: 0xa66ae0, desc: 'Tap to the beat!', mod: () => import('./games/rhythm.js').then((m) => m.RhythmScene) },
  { id: 'stylematch', name: 'Style Rush', icon: 'eye', color: 0x46c791, desc: 'Spot the style!', mod: () => import('./games/stylematch.js').then((m) => m.StyleMatchScene) },
  { id: 'simon', name: 'Encore', icon: 'simon', color: 0xe0596d, desc: 'Repeat the gems!', mod: () => import('./games/simon.js').then((m) => m.SimonScene) },
];

export class GameHubScene {
  constructor(params) { this.params = params; this.ambient = true; }

  build(W, H) {
    const r = this.root;
    r.addChild(makeBackground(W, H, 0xffe3f0, 0xd9c4fa, 0xffffff));

    const title = new PIXI.Text('Minigames', {
      ...textStyle(Math.min(44, W * 0.08), 0xffffff, PALETTE.pinkDark, 7),
      fill: ['#ffffff', '#ffd9ec'],
    });
    title.anchor.set(0.5);
    const short = H < 520; // sideways phones: tuck the title beside the HUD
    title.position.set(W / 2, short ? 36 : 88);
    if (short) title.scale.set(0.72);
    r.addChild(title);
    this.featured = featuredGame();
    const sub = new PIXI.Text(`★ Today: ${gameName(this.featured)} pays ×2 coins! ★`, textStyle(17, 0xfff3fa, 0xc77a00, 4));
    sub.anchor.set(0.5);
    sub.position.set(W / 2, 122);
    if (sub.width > W - 24) sub.scale.set((W - 24) / sub.width);
    if (!short) r.addChild(sub);

    if (save.boostLeft > 0 && !short) {
      const boost = new PIXI.Text(`✨ Your next ${save.boostLeft === 1 ? 'game pays' : save.boostLeft + ' games pay'} DOUBLE coins! ✨`, textStyle(16, 0xffe08a, 0xc2447c, 4));
      boost.anchor.set(0.5);
      boost.position.set(W / 2, 148);
      if (boost.width > W - 30) boost.scale.set((W - 30) / boost.width);
      r.addChild(boost);
      tween(boost.scale, { x: boost.scale.x * 1.06, y: boost.scale.y * 1.06 }, 550, { ease: Ease.sineInOut, yoyo: true, repeat: -1 });
    }

    // grid of cards
    const areaTop = short ? 66 : save.boostLeft > 0 ? 160 : 146;
    const areaH = H - areaTop - (short ? 54 : 74);
    const portrait = H > W * 0.9;
    const cols = portrait ? 2 : 3;
    const rows = Math.ceil(GAME_LIST.length / cols);
    const cw = Math.min((W - 24) / cols, 240);
    const chh = Math.min(areaH / rows, 190);
    const gridW = cw * cols;
    const gridH = chh * rows;
    const ox = (W - gridW) / 2;
    const oy = areaTop + Math.max(0, (areaH - gridH) / 2);

    GAME_LIST.forEach((game, i) => {
      const card = this.makeCard(game, cw - 14, chh - 14);
      card.position.set(ox + (i % cols) * cw + cw / 2, oy + Math.floor(i / cols) * chh + chh / 2);
      r.addChild(card);
      card.scale.set(0);
      tween(card.scale, { x: 1, y: 1 }, 400, { delay: 80 + i * 70, ease: Ease.backOut });
    });

    const back = iconButton('back', 52, PALETTE.purple, async () => {
      const { MenuScene } = await import('./menu.js');
      G.go(MenuScene);
    });
    back.position.set(38, H - (short ? 30 : 40));
    r.addChild(back);

    // mastery star track: total stars -> next reward (tap for the full list)
    const tw = Math.min(420, W - 92);
    const track = makeStarTrack(tw, short ? 40 : 46, () => openStarRewards(this));
    track.position.set(Math.max(76 + tw / 2, W / 2), H - (short ? 30 : 40));
    r.addChild(track);
    this.track = track;

    this.hud = makeHUD(W);
    r.addChild(this.hud);

    // star rewards reached but not yet paid (e.g. stars from scores set before this update)
    collectStarRewards(this);
  }

  makeCard(game, w, h) {
    const c = new PIXI.Container();
    const featured = game.id === this.featured;
    const fresh = !gamePlays(game.id) && !save.best[game.id];
    const g = new PIXI.Graphics();
    g.beginFill(darken(game.color, 0.4), 0.4);
    g.drawRoundedRect(-w / 2 + 3, -h / 2 + 7, w, h, 22);
    g.endFill();
    g.beginFill(featured ? 0xfffbea : 0xffffff, 0.96);
    g.drawRoundedRect(-w / 2, -h / 2, w, h, 22);
    g.endFill();
    g.beginFill(game.color, 0.16);
    g.drawRoundedRect(-w / 2, -h / 2, w, h * 0.52, 22);
    g.endFill();
    g.lineStyle({ width: featured ? 5 : 3.5, color: featured ? 0xffc21a : game.color, alpha: featured ? 1 : 0.75 });
    g.drawRoundedRect(-w / 2, -h / 2, w, h, 22);
    g.lineStyle(0);
    c.addChild(g);

    const compact = h < 140;
    const badge = new PIXI.Graphics();
    badge.beginFill(game.color);
    badge.drawCircle(0, 0, h * 0.18);
    badge.endFill();
    badge.beginFill(0xffffff, 0.3);
    badge.drawEllipse(0, -h * 0.06, h * 0.12, h * 0.075);
    badge.endFill();
    badge.position.set(0, -h * 0.25);
    c.addChild(badge);
    const ic = makeIcon(game.icon, h * 0.23, game.icon === 'star' ? 0xffffff : undefined);
    ic.position.set(0, -h * 0.25);
    c.addChild(ic);

    const name = new PIXI.Text(game.name, { ...textStyle(19, darken(game.color, 0.3), 0xffffff, 0), fontWeight: '800' });
    name.anchor.set(0.5);
    name.position.set(0, compact ? h * 0.04 : h * 0.03);
    if (name.width > w - 16) name.scale.set((w - 16) / name.width);
    c.addChild(name);

    if (!compact) {
      const desc = new PIXI.Text(game.desc, { ...textStyle(14, 0xa08aa8, 0xffffff, 0), fontWeight: '600' });
      desc.anchor.set(0.5);
      desc.position.set(0, h * 0.165);
      if (desc.width > w - 16) desc.scale.set((w - 16) / desc.width);
      c.addChild(desc);
    }

    // mastery stars
    const nStars = gameStars(game.id);
    const ss = Math.min(22, h * 0.13);
    for (let i = 0; i < 3; i++) {
      const st = makeIcon('star', ss, i < nStars ? 0xffc21a : 0xeadcf0);
      st.position.set((i - 1) * (ss + 4), compact ? h * 0.22 : h * 0.3);
      c.addChild(st);
    }

    const best = save.best[game.id];
    const bt = new PIXI.Text(best ? 'Best ' + fmt(best) : 'Play to earn ★', { ...textStyle(13, best ? 0xc77a00 : 0xa08aa8, 0xffffff, 0), fontWeight: '800' });
    bt.anchor.set(0.5);
    bt.position.set(0, compact ? h * 0.38 : h * 0.41);
    c.addChild(bt);

    if (fresh) {
      const nb = this.ribbon('NEW!', PALETTE.pink, 0xffffff);
      nb.position.set(w / 2 - 26, -h / 2 + 14);
      nb.rotation = 0.18;
      c.addChild(nb);
      tween(nb.scale, { x: 1.15, y: 1.15 }, 500, { ease: Ease.sineInOut, yoyo: true, repeat: -1 });
    }
    if (featured) {
      const fb = this.ribbon('×2 TODAY', 0xffc21a, 0xffffff, 0xb06a00);
      fb.position.set(-w / 2 + 40, -h / 2 + 14);
      fb.rotation = -0.16;
      c.addChild(fb);
      tween(fb.scale, { x: 1.1, y: 1.1 }, 560, { ease: Ease.sineInOut, yoyo: true, repeat: -1 });
      const glint = makeIcon('sparkle', 22, 0xffd35c);
      glint.position.set(w / 2 - 18, h / 2 - 18);
      c.addChild(glint);
      tween(glint, { rotation: Math.PI }, 1400, { ease: Ease.sineInOut, yoyo: true, repeat: -1 });
    }

    c.eventMode = 'static';
    c.cursor = 'pointer';
    c.on('pointerover', () => tween(c.scale, { x: 1.04, y: 1.04 }, 130, { ease: Ease.quadOut }));
    c.on('pointerout', () => tween(c.scale, { x: 1, y: 1 }, 170, { ease: Ease.quadOut }));
    c.on('pointerdown', () => tween(c.scale, { x: 0.93, y: 0.93 }, 80));
    c.on('pointerupoutside', () => tween(c.scale, { x: 1, y: 1 }, 200, { ease: Ease.backOut }));
    c.on('pointerup', async () => {
      tween(c.scale, { x: 1, y: 1 }, 150);
      Sfx.pop();
      const SceneClass = await game.mod();
      G.go(SceneClass);
    });
    return c;
  }

  ribbon(text, color, fill, stroke) {
    const c = new PIXI.Container();
    const t = new PIXI.Text(text, textStyle(13, fill, stroke ?? darken(color, 0.35), 3));
    t.anchor.set(0.5);
    const w = t.width + 18;
    const g = new PIXI.Graphics();
    g.beginFill(darken(color, 0.35), 0.45);
    g.drawRoundedRect(-w / 2 + 1, -11 + 3, w, 22, 11);
    g.endFill();
    g.beginFill(color);
    g.drawRoundedRect(-w / 2, -11, w, 22, 11);
    g.endFill();
    g.lineStyle({ width: 2, color: 0xffffff });
    g.drawRoundedRect(-w / 2, -11, w, 22, 11);
    g.lineStyle(0);
    c.addChild(g);
    c.addChild(t);
    return c;
  }
}
