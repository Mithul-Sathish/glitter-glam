// Boutique hub: your character under a spotlight on a sparkling pedestal,
// with rich menu cards, live stats, a daily gift and a day/night switch.

import { G } from '../game.js';
import { emit } from '../events.js';
import { sideButtons, runMenuPopups, popupsHeld } from '../features.js';
import { isPortal } from '../portal.js';
import { save, persist, level, rankFor } from '../save.js';
import { dailyState, dailyPending, openDailyPanel, todayStr } from '../daily.js';
import { openRankings } from '../rankings.js';
import { openSaveCode } from '../savecode.js';
import { onlineEnabled, account } from '../online.js';
import { openAccount } from '../accountpanel.js';
import { nextMythicGoal } from '../mythic.js';
import { ITEMS, styleScore } from '../items.js';
import { isNight, toggleTheme, nite, niteSoft } from '../theme.js';
import { makeHUD, makeBackground, makeIcon, iconButton, textStyle, PALETTE } from '../ui.js';
import { characterAtHeight, playerOpts } from '../character.js';
import { sparkleBurst, floatHearts } from '../effects.js';
import { tween, Ease, killTweensOf } from '../tween.js';
import { Sfx, setSoundEnabled, soundEnabled } from '../sound.js';
import { rand, choice, darken, lighten, fmt, mixColor } from '../util.js';
import { battleStats, themeCrowns } from '../battle/stats.js';
import { onlineBattleAvailable } from '../battle/onlineroom.js';

/** Live subtitle for the Style Battle hero card. */
function battleCardSub() {
  const st = battleStats();
  if (!st.played) return 'NEW! Dress for the theme';
  if (st.streak >= 2) return `🔥 ${st.streak} wins in a row!`;
  if (onlineBattleAvailable()) return `LIVE online rooms • ${fmt(st.wins)} win${st.wins === 1 ? '' : 's'}`;
  const cr = themeCrowns();
  return `${fmt(st.wins)} wins • ${cr.won}/${cr.total} crowns`;
}

export class MenuScene {
  constructor(params) { this.params = params; this.ambient = true; this.t = 0; }

  build(W, H) {
    const r = this.root;
    const portrait = H > W * 0.95;
    const night = isNight();
    // short landscape screens: when the side rail needs extra columns (same rows/columns maths as
    // buildSideButtons), the title + character move left and the cards fit between them and the rail
    const railN = 2 + sideButtons.length, railSpan = H - 200;
    const railCols = portrait || (railN - 1) * 60 <= railSpan ? 1 : Math.ceil(railN / (Math.floor(railSpan / 78) + 1));
    const leftX = portrait ? W / 2 : W * (railCols > 2 ? 0.22 : 0.31);
    this.portrait = portrait;
    r.addChild(makeBackground(W, H, 0xffd9ec, 0xffabd3));

    // ---------- night sky extras ----------
    if (night) {
      const sky = new PIXI.Graphics();
      // crescent moon
      const mx = portrait ? W * 0.1 : W * 0.08;
      const my = portrait ? H * 0.33 : H * 0.2;
      sky.beginFill(0xfff3c0, 0.95);
      sky.drawCircle(mx, my, 26);
      sky.endFill();
      sky.beginFill(nite(0xffd9ec));
      sky.drawCircle(mx + 11, my - 7, 21);
      sky.endFill();
      // a few bigger twinkle stars
      sky.beginFill(0xfff3c0, 0.9);
      for (let i = 0; i < 8; i++) {
        const sx = rand(0, W), sy = rand(0, H * 0.5);
        sky.drawPolygon([sx, sy - 5, sx + 1.6, sy - 1.6, sx + 5, sy, sx + 1.6, sy + 1.6, sx, sy + 5, sx - 1.6, sy + 1.6, sx - 5, sy, sx - 1.6, sy - 1.6]);
      }
      sky.endFill();
      r.addChild(sky);
    }

    // ---------- drifting bokeh ----------
    this.bokeh = new PIXI.Container();
    this.bokehDots = [];
    for (let i = 0; i < 14; i++) {
      const g = new PIXI.Graphics();
      const col = choice(night ? [0xffffff, 0xb8a8e8, 0x8a7ab8] : [0xffffff, 0xffc7e4, 0xf3d9ff]);
      g.beginFill(col, rand(0.08, night ? 0.12 : 0.18));
      g.drawCircle(0, 0, rand(26, 100));
      g.endFill();
      g.x = rand(0, W); g.y = rand(0, H);
      g.meta = { vy: rand(0.08, 0.35), sway: rand(0.1, 0.5), ph: rand(0, 9) };
      this.bokeh.addChild(g);
      this.bokehDots.push(g);
    }
    r.addChild(this.bokeh);

    // ---------- boutique floor ----------
    const floorY = portrait ? H - 3 * 92 - 92 - 34 : H * 0.84; // room for 4 cards (Style Battle hero + 3)
    this.floorY = floorY;
    const floor = new PIXI.Graphics();
    if (!portrait) {
      floor.beginFill(niteSoft(0xf7b7d9));
      floor.drawRect(0, floorY, W, H - floorY);
      floor.endFill();
      // perspective planks
      for (let i = 0; i < 9; i++) {
        floor.beginFill(niteSoft(i % 2 ? 0xf9c3e0 : 0xf3abd2), 0.8);
        const t0 = i / 9, t1 = (i + 1) / 9;
        floor.drawPolygon([
          W * (0.5 - 0.75 * t0), floorY + (H - floorY) * t0,
          W * (0.5 + 0.75 * t0), floorY + (H - floorY) * t0,
          W * (0.5 + 0.75 * t1), floorY + (H - floorY) * t1,
          W * (0.5 - 0.75 * t1), floorY + (H - floorY) * t1,
        ]);
        floor.endFill();
      }
      floor.beginFill(0xffffff, night ? 0.18 : 0.35);
      floor.drawRect(0, floorY, W, 4);
      floor.endFill();
      r.addChild(floor);
    }

    // ---------- title ----------
    const titleX = leftX;
    const titleY = Math.max(portrait ? 92 : 76, H * 0.1);
    const title = new PIXI.Container();
    const glow = new PIXI.Graphics();
    glow.beginFill(night ? 0xb89ae0 : 0xffffff, 0.28);
    glow.drawEllipse(0, 6, Math.min(W * 0.34, 250), 46);
    glow.endFill();
    title.addChild(glow);
    this.titleGlow = glow;
    const t1 = new PIXI.Text('Glitter & Glam', {
      ...textStyle(portrait ? Math.min(52, W * 0.105) : Math.min(58, W * (railCols > 2 ? 0.045 : 0.055)), 0xffffff, 0xc2447c, 8),
      fill: ['#ffffff', '#ffe3f2', '#ffc7e4'],
      fillGradientType: 0,
    });
    t1.anchor.set(0.5);
    title.addChild(t1);
    const t2 = new PIXI.Text(night ? '🌙 dress up & shine 🌙' : '✨ dress up & shine ✨', textStyle(portrait ? 19 : 21, 0xfff3fa, 0xd66d9e, 4));
    t2.anchor.set(0.5);
    t2.y = t1.height * 0.68;
    title.addChild(t2);
    // orbiting stars
    this.orbitStars = [];
    for (const s of [-1, 1]) {
      const st = makeIcon('star', 22);
      st.meta = { ph: s > 0 ? 0 : Math.PI, rx: t1.width * 0.62, ry: 26 };
      title.addChild(st);
      this.orbitStars.push(st);
    }
    title.position.set(titleX, titleY);
    r.addChild(title);
    this.title = title;

    // ---------- character on pedestal ----------
    const charX = leftX;
    const charH = portrait
      ? Math.min((floorY - titleY - 128) * 0.96, 470)
      : Math.min((floorY - titleY - 60) * 0.98, 560);
    // spotlight cone
    if (!portrait) {
      const cone = new PIXI.Graphics();
      cone.beginFill(0xfff6d8, night ? 0.22 : 0.16);
      cone.drawPolygon([charX - 30, 0, charX + 30, 0, charX + charH * 0.42, floorY + 12, charX - charH * 0.42, floorY + 12]);
      cone.endFill();
      r.addChild(cone);
    }
    // pedestal
    const ped = new PIXI.Graphics();
    ped.beginFill(niteSoft(0xdf7fb2), 0.55);
    ped.drawEllipse(charX, floorY + 8, charH * 0.30, charH * 0.062);
    ped.endFill();
    ped.beginFill(0xffffff, night ? 0.3 : 0.5);
    ped.drawEllipse(charX, floorY + 4, charH * 0.26, charH * 0.05);
    ped.endFill();
    r.addChild(ped);
    // rotating sparkle ring
    this.ring = [];
    this.ringC = { x: charX, y: floorY + 6, rx: charH * 0.30, ry: charH * 0.06 };
    for (let i = 0; i < 10; i++) {
      const s = new PIXI.Graphics();
      s.beginFill(choice([0xffffff, 0xffe08a, 0xffc7e4]));
      s.drawPolygon([0, -5, 1.6, -1.6, 5, 0, 1.6, 1.6, 0, 5, -1.6, 1.6, -5, 0, -1.6, -1.6]);
      s.endFill();
      s.meta = { ph: (i / 10) * Math.PI * 2 };
      r.addChild(s);
      this.ring.push(s);
    }

    const ch = characterAtHeight(save.eq, save.skin, charH, playerOpts());
    ch.position.set(charX, floorY + 4);
    r.addChild(ch);
    this.char = ch;
    this.charBaseY = ch.y;
    this.charScale = charH / 560;
    ch.eventMode = 'static';
    ch.cursor = 'pointer';
    ch.on('pointertap', (e) => {
      Sfx.sparkle();
      const lp = G.ev(e);
      sparkleBurst(lp.x, lp.y, { n: 14 });
      floatHearts(charX, ch.y - charH * 0.7, 4);
      killTweensOf(ch.scale);
      tween(ch.scale, { x: this.charScale * 1.06, y: this.charScale * 1.06 }, 120, {
        ease: Ease.quadOut,
        onDone: () => tween(ch.scale, { x: this.charScale, y: this.charScale }, 300, { ease: Ease.elasticOut }),
      });
    });

    // ---------- menu cards ----------
    const owned = save.owned.length;
    const total = ITEMS.length;
    const cardDefs = [
      {
        label: 'Style Battle', sub: battleCardSub(), icon: 'trophy', color: 0xff3d8a, hero: true,
        go: async () => (await import('../battle/scene.js')).StyleBattleScene,
      },
      {
        label: 'Minigames', sub: '6 sparkly games • earn coins', icon: 'star', color: PALETTE.pink,
        go: async () => (await import('./gamehub.js')).GameHubScene,
      },
      {
        label: 'Wardrobe', sub: `${owned}/${total} styles collected`, icon: 'dress', color: PALETTE.purple,
        go: async () => (await import('./wardrobe.js')).WardrobeScene,
      },
      {
        label: 'Fashion Show', sub: save.wins > 0 ? `${save.wins}× Best Dressed 🏆` : 'strut the red carpet!', icon: 'crown', color: PALETTE.gold,
        go: async () => (await import('./fashionshow.js')).FashionShowScene,
      },
    ];
    const bandL = leftX + W * (railCols > 2 ? 0.165 : 0.2) + 6, bandR = W - 78 - (railCols - 1) * 62;
    const cw = portrait ? Math.min(352, W * 0.9) : railCols > 1 ? Math.min(400, bandR - bandL) : Math.min(400, W * 0.36);
    // the Style Battle hero card is taller; the rest share the remaining room
    const cardHs = cardDefs.map((d) => (d.hero ? (portrait ? 90 : 108) : (portrait ? 62 : 80)));
    const gap = portrait ? 7 : 14;
    const stack = cardHs.reduce((a, b) => a + b, 0) + gap * (cardDefs.length - 1);
    const fitK = portrait ? 1 : Math.min(1, (H - 84) / stack);
    const cardsX = portrait ? W / 2 : railCols > 1 ? (bandL + bandR) / 2 : W * 0.71;
    const cardsTop = portrait ? floorY + 25 : Math.max(66, H / 2 - (stack * fitK) / 2 + 12);
    let cardY = cardsTop;
    cardDefs.forEach((def, i) => {
      const chh = cardHs[i] * fitK;
      const card = this.makeCard(def, cw, chh);
      card.position.set(cardsX, cardY + chh / 2);
      cardY += chh + gap * fitK;
      r.addChild(card);
      card.cardId = def.label; // lets plug-ins point at a card (e.g. the onboarding guide)
      (this.cards || (this.cards = [])).push(card);
      card.scale.set(0);
      tween(card.scale, { x: 1, y: 1 }, 420, { delay: 120 + i * 100, ease: Ease.backOut });
    });

    // ---------- stats chips ----------
    const chips = new PIXI.Container();
    const chipDefs = [
      { icon: 'gem', label: 'style ' + fmt(styleScore(save.eq)), color: 0x5ba8ec },
      { icon: 'trophy', label: fmt(save.wins) + ' wins', color: 0xf5a91a },
      { icon: 'heart', label: fmt(save.plays) + ' plays', color: 0xff5f9e },
    ];
    let cx2 = 0;
    chipDefs.forEach((cd) => {
      const chip = this.makeChip(cd);
      chip.x = cx2 + chip.chipW / 2;
      cx2 += chip.chipW + 8;
      chips.addChild(chip);
    });
    chips.pivot.x = cx2 / 2 - 4;
    if (portrait) chips.position.set(W / 2, titleY + 92);
    else chips.position.set(charX, H - 26);
    r.addChild(chips);

    // ---------- daily rewards + rankings + save ----------
    // (bottom = lowest button centre that keeps its label clear of the cards / sound row;
    //  extra plug-in buttons grow the rail upward in landscape, then into a 2nd column)
    this.sidePos = portrait
      ? { x: W - 42, y: titleY + 150, top: titleY + 150, bottom: floorY - 41 }
      : { x: W - 48, y: H - 272, top: 84, bottom: H - 116 };
    this.buildSideButtons();

    // ---------- sound + theme toggles ----------
    this.soundPos = { x: W - 44, y: H - 44 };
    this.themePos = { x: W - 44 - 58, y: H - 44 };
    this.buildSound();
    this.buildThemeToggle();
    const sv = iconButton('save', 48, PALETTE.blue, () => openSaveCode());
    sv.position.set(W - 44 - 116, H - 44);
    r.addChild(sv);
    // account button, only when online play is set up (see src/config.js)
    // (hidden on CrazyGames: the portal has its own accounts and wants no third-party logins)
    if (onlineEnabled() && !isPortal()) {
      const drawAcct = () => {
        if (this.acct && !this.acct.destroyed) this.acct.destroy({ children: true });
        if (!this.root || this.root.destroyed) return;
        const me = account();
        const c = new PIXI.Container();
        c.addChild(iconButton('face', 48, me ? PALETTE.mint : PALETTE.pink, () => openAccount(drawAcct)));
        const lb = new PIXI.Text(me ? me.name : 'LOG IN', textStyle(11, 0xffffff, 0x8a3060, 3));
        lb.anchor.set(0.5);
        lb.position.set(0, -34);
        c.addChild(lb);
        c.position.set(W - 44 - 174, H - 44);
        r.addChild(c);
        this.acct = c;
      };
      drawAcct();
    }

    // subtle nudge
    const hint = new PIXI.Text(this.hintText(), textStyle(15, 0xffffff, 0xd66d9e, 3));
    hint.anchor.set(0.5);
    hint.position.set(portrait ? W / 2 : cardsX, portrait ? H - 12 : Math.min(H - 12, cardY + 18));
    if (hint.width > W - 110) hint.scale.set((W - 110) / hint.width);
    hint.alpha = 0.9;
    r.addChild(hint);

    this.hud = makeHUD(W);
    r.addChild(this.hud);

    // Once a day, greet the player with their attendance reward.
    if (popupsHeld()) {
      // first session: nothing pops over the guided onboarding
    } else if (dailyState().claimable && MenuScene.greeted !== todayStr()) {
      MenuScene.greeted = todayStr();
      openDailyPanel(this, () => { this.buildSideButtons(); runMenuPopups(this); });
    } else {
      runMenuPopups(this);
    }
    emit('menu:built', { scene: this });
  }

  buildSideButtons() {
    if (!this.root || this.root.destroyed) return;
    // a rebuild keeps the rail's place in the scene, so it never pops over an open popup
    const prevAt = this.sideBox && !this.sideBox.destroyed && this.sideBox.parent === this.root ? this.root.getChildIndex(this.sideBox) : -1;
    if (this.sideBox && !this.sideBox.destroyed) this.sideBox.destroy({ children: true });
    const box = new PIXI.Container();
    const { top = this.sidePos.y, bottom = this.sidePos.y + 3 * 78 } = this.sidePos;
    const count = 2 + sideButtons.length;
    let step = 78, size = 50, y = this.sidePos.y;
    if (!this.portrait) {
      // landscape: keep the usual spot, grow upward, then squeeze a little
      const span = Math.max(0, bottom - top);
      if ((count - 1) * step > span && span / (count - 1) >= 60) { step = span / (count - 1); size = 46; }
      y = Math.max(top, Math.min(this.sidePos.y, bottom - (count - 1) * step));
    }
    // whatever still doesn't fit goes into a second column
    const rows = Math.max(1, Math.floor((Math.max(bottom, y) - y) / step + 0.001) + 1);
    let slot = 0;
    const add = (kind, color, label, _dy, badge, fn) => {
      const x = this.sidePos.x - Math.floor(slot / rows) * 62;
      const dy = (slot % rows) * step;
      slot++;
      const b = iconButton(kind, size, color, fn);
      b.position.set(x, y + dy);
      box.addChild(b);
      const t = new PIXI.Text(label, textStyle(11, 0xffffff, darken(color, 0.35), 3));
      t.anchor.set(0.5);
      t.position.set(x, y + dy + size * 0.7);
      box.addChild(t);
      if (badge > 0) {
        const bg = new PIXI.Graphics();
        bg.beginFill(0xe8263f); bg.drawCircle(0, 0, 11); bg.endFill();
        bg.lineStyle({ width: 2, color: 0xffffff }); bg.drawCircle(0, 0, 11); bg.lineStyle(0);
        bg.position.set(x + size * 0.38, y + dy - size * 0.38);
        box.addChild(bg);
        const bt = new PIXI.Text(String(badge), textStyle(13, 0xffffff, 0xe8263f, 0));
        bt.anchor.set(0.5);
        bt.position.set(x + size * 0.38, y + dy - size * 0.38);
        box.addChild(bt);
        tween(b.scale, { x: 1.1, y: 1.1 }, 600, { ease: Ease.sineInOut, yoyo: true, repeat: -1 });
      }
    };
    const streak = dailyState().streak;
    add('calendar', 0xe0596d, streak >= 2 ? `DAY ${streak}` : 'DAILY', 0, dailyPending(), () => openDailyPanel(this, () => this.buildSideButtons()));
    add('medal', PALETTE.purple, 'RANKS', 78, 0, () => openRankings(this));
    // plug-in features (src/features.js)
    sideButtons.forEach((b, i) => {
      let label = '', badge = 0;
      try { label = b.label(); badge = b.badge(); } catch (e) { /* ignore */ }
      add(b.icon, b.color, label, 156 + i * 78, badge, () => b.onTap(this));
    });
    if (prevAt >= 0) this.root.addChildAt(box, Math.min(prevAt, this.root.children.length));
    else this.root.addChild(box);
    this.sideBox = box;
    if (this.hud && prevAt < 0) this.root.addChild(this.hud);
  }

  makeCard(def, w, h) {
    const c = new PIXI.Container();
    const g = new PIXI.Graphics();
    g.beginFill(darken(def.color, 0.45), 0.4);
    g.drawRoundedRect(-w / 2 + 3, -h / 2 + 7, w, h, h / 2.6);
    g.endFill();
    g.beginFill(0xffffff, 0.97);
    g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2.6);
    g.endFill();
    g.beginFill(def.color, 0.13);
    g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2.6);
    g.endFill();
    g.lineStyle({ width: 3, color: def.color, alpha: 0.8 });
    g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2.6);
    g.lineStyle(0);
    c.addChild(g);

    // icon badge
    const br = h * 0.34;
    const badge = new PIXI.Graphics();
    badge.beginFill(def.color);
    badge.drawCircle(0, 0, br);
    badge.endFill();
    badge.beginFill(0xffffff, 0.32);
    badge.drawEllipse(0, -br * 0.32, br * 0.66, br * 0.4);
    badge.endFill();
    badge.position.set(-w / 2 + h * 0.5, 0);
    c.addChild(badge);
    const ic = makeIcon(def.icon, br * 1.15, def.icon === 'star' ? 0xffffff : undefined);
    ic.position.set(-w / 2 + h * 0.5, 0);
    c.addChild(ic);

    const name = new PIXI.Text(def.label, { ...textStyle(h * 0.3, darken(def.color, 0.35), 0xffffff, 0), fontWeight: '900' });
    name.anchor.set(0, 0.5);
    name.position.set(-w / 2 + h * 0.95, -h * 0.17);
    c.addChild(name);
    const sub = new PIXI.Text(def.sub, { ...textStyle(h * 0.18, 0xa87aa0, 0xffffff, 0), fontWeight: '700' });
    sub.anchor.set(0, 0.5);
    sub.position.set(-w / 2 + h * 0.95, h * 0.19);
    c.addChild(sub);

    // chevron
    const chev = new PIXI.Graphics();
    chev.lineStyle({ width: 4, color: def.color, cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND });
    chev.moveTo(-6, -10); chev.lineTo(5, 0); chev.lineTo(-6, 10);
    chev.position.set(w / 2 - h * 0.34, 0);
    c.addChild(chev);

    let textMaxW = w / 2 - h * 0.6 - (-w / 2 + h * 0.95);
    if (def.hero) {
      // the headline mode: glowing halo + a bouncing PLAY pill instead of the chevron
      chev.visible = false;
      const halo = new PIXI.Graphics();
      halo.beginFill(def.color, 0.45);
      halo.drawRoundedRect(-w / 2 - 7, -h / 2 - 7, w + 14, h + 14, h / 2.6 + 7);
      halo.endFill();
      c.addChildAt(halo, 0);
      tween(halo, { alpha: 0.25 }, 800, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
      const pw = h * 0.8, ph = h * 0.38;
      const play = new PIXI.Container();
      const pg = new PIXI.Graphics();
      pg.beginFill(darken(PALETTE.gold, 0.35), 0.6);
      pg.drawRoundedRect(-pw / 2, -ph / 2 + 3, pw, ph, ph / 2);
      pg.endFill();
      pg.beginFill(PALETTE.gold);
      pg.drawRoundedRect(-pw / 2, -ph / 2, pw, ph, ph / 2);
      pg.endFill();
      pg.beginFill(0xffffff, 0.35);
      pg.drawRoundedRect(-pw / 2 + 5, -ph / 2 + 3, pw - 10, ph * 0.4, ph * 0.2);
      pg.endFill();
      play.addChild(pg);
      const pt = new PIXI.Text('PLAY', textStyle(ph * 0.55, 0xffffff, darken(PALETTE.gold, 0.4), 3));
      pt.anchor.set(0.5);
      play.addChild(pt);
      play.position.set(w / 2 - pw / 2 - h * 0.16, 0);
      tween(play.scale, { x: 1.1, y: 1.1 }, 600, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
      c.addChild(play);
      const heroMaxW = w / 2 - pw - h * 0.22 - (-w / 2 + h * 0.95);
      // a narrow card (crowded landscape phones) keeps its title readable: chevron instead of the pill
      if (heroMaxW < name.width * 0.7) { play.visible = false; chev.visible = true; } else textMaxW = heroMaxW;
    }
    if (name.width > textMaxW) name.scale.set(textMaxW / name.width);
    if (sub.width > textMaxW) sub.scale.set(textMaxW / sub.width);

    c.eventMode = 'static';
    c.cursor = 'pointer';
    c.on('pointerover', () => { killTweensOf(c.scale); tween(c.scale, { x: 1.035, y: 1.035 }, 140, { ease: Ease.quadOut }); });
    c.on('pointerout', () => { killTweensOf(c.scale); tween(c.scale, { x: 1, y: 1 }, 180, { ease: Ease.quadOut }); });
    c.on('pointerdown', () => { Sfx.tap(); killTweensOf(c.scale); tween(c.scale, { x: 0.95, y: 0.95 }, 70); });
    c.on('pointerupoutside', () => tween(c.scale, { x: 1, y: 1 }, 180));
    c.on('pointerup', async (e) => {
      tween(c.scale, { x: 1, y: 1 }, 160);
      const lp = G.ev(e);
      sparkleBurst(lp.x, lp.y, { n: 8, power: 0.8 });
      const SceneClass = await def.go();
      G.go(SceneClass);
    });
    return c;
  }

  makeChip(cd) {
    const c = new PIXI.Container();
    const label = new PIXI.Text(cd.label, textStyle(14, 0xffffff, 0x9a4a78, 3));
    label.anchor.set(0, 0.5);
    const w = label.width + 44;
    const g = new PIXI.Graphics();
    g.beginFill(0x8a3060, 0.55);
    g.drawRoundedRect(-w / 2, -16, w, 32, 16);
    g.endFill();
    c.addChild(g);
    const ic = makeIcon(cd.icon, 18, cd.color);
    ic.position.set(-w / 2 + 16, 0);
    c.addChild(ic);
    label.position.set(-w / 2 + 30, 0);
    c.addChild(label);
    c.chipW = w;
    return c;
  }

  buildSound() {
    if (this.soundBtn && !this.soundBtn.destroyed) this.soundBtn.destroy({ children: true });
    const sb = iconButton(soundEnabled() ? 'sound' : 'mute', 48, PALETTE.purple, () => {
      const on = !soundEnabled();
      setSoundEnabled(on);
      save.sound = on;
      persist();
      this.buildSound();
    });
    sb.position.set(this.soundPos.x, this.soundPos.y);
    this.root.addChild(sb);
    this.soundBtn = sb;
  }

  buildThemeToggle() {
    if (this.themeBtn && !this.themeBtn.destroyed) this.themeBtn.destroy({ children: true });
    const tb = iconButton(isNight() ? 'sun' : 'moon', 48, isNight() ? 0xe0995c : 0x5e5a9e, () => {
      toggleTheme();
      Sfx.sparkle();
      G.go(MenuScene); // rebuild everything in the new theme
    });
    tb.position.set(this.themePos.x, this.themePos.y);
    this.root.addChild(tb);
    this.themeBtn = tb;
  }

  hintText() {
    if (save.plays === 0) return 'Play minigames to earn coins for fabulous outfits!';
    if (dailyPending() > 0) return 'A daily reward is ready to claim!';
    if (save.owned.length < 6) return 'Visit the Wardrobe — new styles are waiting!';
    if (save.shows === 0) return 'Try Style Battle — dress for the theme and win!';
    const goal = nextMythicGoal();
    if (goal && level() >= 6) return `Next Mythic: ${goal.item.name} — trials ${goal.rep.done}/${goal.rep.total}`;
    return `Level ${level()} ${rankFor().name} — keep sparkling!`;
  }

  update(ms) {
    this.t += ms;
    const t = this.t;
    if (this.title && !this.title.destroyed) {
      this.title.scale.set(1 + Math.sin(t / 650) * 0.018);
      this.title.rotation = Math.sin(t / 1600) * 0.01;
      this.titleGlow.alpha = 0.7 + Math.sin(t / 500) * 0.3;
      for (const st of this.orbitStars) {
        const a = t / 1400 + st.meta.ph;
        st.x = Math.cos(a) * st.meta.rx;
        st.y = 4 + Math.sin(a) * st.meta.ry;
        st.scale.set(0.7 + 0.3 * Math.sin(a * 2));
        st.alpha = 0.55 + 0.45 * Math.sin(a * 2);
      }
    }
    if (this.char && !this.char.destroyed) {
      this.char.y = this.charBaseY + Math.sin(t / 800) * 5;
      this.char.charUpdate(ms);
    }
    for (const s of this.ring) {
      if (s.destroyed) continue;
      const a = t / 1900 + s.meta.ph;
      s.x = this.ringC.x + Math.cos(a) * this.ringC.rx;
      s.y = this.ringC.y + Math.sin(a) * this.ringC.ry;
      s.alpha = 0.35 + 0.65 * (0.5 + Math.sin(a * 3 + t / 300) / 2);
    }
    for (const b of this.bokehDots) {
      if (b.destroyed) continue;
      b.y -= b.meta.vy * (ms / 16.7);
      b.x += Math.sin(t / 1200 + b.meta.ph) * b.meta.sway * (ms / 16.7) * 0.3;
      if (b.y < -110) b.y = G.H + 110;
    }
  }
}
