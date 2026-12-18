// Friends & Sharing panel (home screen side button): your stylist name,
// Photo Booth, Challenge a friend, your "Rate My Look" code, adding a friend's
// code, and the wall of friends' looks you collected (heart them once a day,
// battle their look). Everything is local: no server, no accounts.

import { G } from '../game.js';
import { save } from '../save.js';
import { makeButton, makePanel, makeIcon, iconButton, textStyle, PALETTE } from '../ui.js';
import { characterAtHeight } from '../character.js';
import { sparkleBurst, floatHearts, floatText } from '../effects.js';
import { tween, Ease } from '../tween.js';
import { Sfx } from '../sound.js';
import { darken } from '../util.js';
import { decodeCode } from './codec.js';
import {
  social, stylistName, friends, friendAvatar, addFriend, removeFriend, heartFriend, canHeart, lastResult,
} from './social.js';
import { openNamePrompt, openPastePrompt } from './sharesheet.js';
import { openChallengeShare, openLookShare, challengeFriend, bestThemeFor } from './challenge.js';
import { buildCard, cardCanvas } from './card.js';
import { themeById } from '../battle/themes.js';

const PER_PAGE = 6;

function myAvatar() { return { eq: { ...save.eq }, skin: save.skin, look: { ...save.look } }; }

/** Small rounded "card" button with an icon (the hub's action grid). */
function actionButton(label, icon, color, w, h, onTap) {
  const b = makeButton(label, { w, h, color, icon, fontSize: Math.min(17, h * 0.34), onTap });
  if (b.label.width > w - h * 0.9) b.label.scale.set((w - h * 0.9) / b.label.width);
  return b;
}

export function openFriends(scene, onClose) {
  const W = G.W, H = G.H;
  const ov = new PIXI.Container();
  const dim = new PIXI.Graphics();
  dim.beginFill(0x50104a, 0.6);
  dim.drawRect(0, 0, W, H);
  dim.endFill();
  dim.eventMode = 'static';
  ov.addChild(dim);
  // phones held sideways get a two-column layout instead of a tiny tall panel
  const wide = W > H * 1.25;
  const pw = wide ? Math.min(800, W - 20) : Math.min(440, W - 20);
  const ph = wide ? 384 : 640;
  const lw = wide ? Math.min(380, pw * 0.5) : pw; // left column (you + actions)
  const L0 = -pw / 2;
  const cxL = L0 + lw / 2;
  const box = new PIXI.Container();
  box.position.set(W / 2, H / 2);
  const fit = Math.min(1, (H - 16) / ph);
  box.scale.set(fit);
  ov.addChild(box);
  scene.root.addChild(ov);
  const chars = [];
  let page = 0;
  let closed = false;

  const close = () => {
    if (closed) return;
    closed = true;
    G.app.ticker.remove(tick);
    tween(ov, { alpha: 0 }, 180, { onDone: () => { if (!ov.destroyed) ov.destroy({ children: true }); if (onClose) onClose(); } });
  };
  const tick = () => { if (ov.destroyed) { G.app.ticker.remove(tick); return; } const ms = G.app.ticker.deltaMS; for (const c of chars) if (!c.destroyed) c.charUpdate(ms); };
  G.app.ticker.add(tick);

  const clear = () => {
    chars.length = 0;
    box.removeChildren().forEach((c) => c.destroy({ children: true }));
  };

  // ------------------------------------------------------------ hub
  const renderHub = () => {
    clear();
    box.addChild(makePanel(pw, ph, { border: PALETTE.pink }));
    const top = -ph / 2;
    const title = new PIXI.Text('Friends & Sharing', textStyle(26, PALETTE.pink, 0xffffff, 0));
    title.anchor.set(0.5);
    title.position.set(wide ? cxL : -14, top + 34);
    if (title.width > lw - (wide ? 40 : 110)) title.scale.set((lw - (wide ? 40 : 110)) / title.width);
    box.addChild(title);
    const x = iconButton('close', 40, 0xb9a8b8, close);
    x.position.set(pw / 2 - 30, top + 30);
    box.addChild(x);

    // ---- me ----
    const meBg = new PIXI.Graphics();
    meBg.beginFill(0xffe0f0);
    meBg.drawRoundedRect(L0 + 16, top + 60, lw - 32, 104, 20);
    meBg.endFill();
    box.addChild(meBg);
    const mask = new PIXI.Graphics();
    mask.beginFill(0xffffff);
    mask.drawRoundedRect(L0 + 24, top + 66, 84, 92, 16);
    mask.endFill();
    box.addChild(mask);
    const frameBg = new PIXI.Graphics();
    frameBg.beginFill(0xffc7e4);
    frameBg.drawRoundedRect(L0 + 24, top + 66, 84, 92, 16);
    frameBg.endFill();
    box.addChildAt(frameBg, box.children.indexOf(mask));
    const me = characterAtHeight(save.eq, save.skin, 210, { look: save.look, pose: 'wave' });
    me.position.set(L0 + 66, top + 248); // crown / bun top (-470) stays inside the frame
    me.mask = mask;
    box.addChild(me);
    chars.push(me);
    const nm = stylistName();
    const nmT = new PIXI.Text(nm || 'Pick a stylist name!', textStyle(nm ? 22 : 18, nm ? PALETTE.pinkDark : PALETTE.purple, 0xffffff, 0));
    nmT.anchor.set(0, 0.5);
    nmT.position.set(L0 + 122, top + 88);
    if (nmT.width > lw - 200) nmT.scale.set((lw - 200) / nmT.width);
    box.addChild(nmT);
    const edit = iconButton(nm ? 'wand' : 'sparkle', 36, PALETTE.purple, () => openNamePrompt({ onDone: () => !closed && renderHub() }));
    edit.position.set(L0 + lw - 40, top + 88);
    box.addChild(edit);
    nmT.eventMode = 'static';
    nmT.cursor = 'pointer';
    nmT.on('pointertap', () => openNamePrompt({ onDone: () => !closed && renderHub() }));
    const s = social();
    const stats = new PIXI.Text(`Challenges won ${s.beaten}/${s.taken}   ·   Friends ${friends().length}   ·   Shares ${s.sent}`,
      { ...textStyle(12, 0xa87aa0, 0xffffff, 0), fontWeight: '700' });
    stats.anchor.set(0, 0.5);
    stats.position.set(L0 + 122, top + 118);
    if (stats.width > lw - 150) stats.scale.set((lw - 150) / stats.width);
    box.addChild(stats);
    const hint = new PIXI.Text('Friends see this name on your links. Never use your real name.', { ...textStyle(11, 0xb07aa0, 0xffffff, 0), fontWeight: '700' });
    hint.anchor.set(0, 0.5);
    hint.position.set(L0 + 122, top + 142);
    if (hint.width > lw - 150) hint.scale.set((lw - 150) / hint.width);
    box.addChild(hint);

    // ---- actions ----
    const bw = (lw - 44) / 2, bh = 54;
    const row1 = top + 202, row2 = row1 + 64;
    const booth = actionButton('Photo Booth', 'camera', PALETTE.purple, bw, bh, async () => {
      close();
      const { PhotoBoothScene } = await import('./photobooth.js');
      G.go(PhotoBoothScene, {});
    });
    booth.position.set(cxL - bw / 2 - 6, row1);
    box.addChild(booth);
    const last = lastResult();
    const chal = actionButton('Challenge', 'heart', PALETTE.gold, bw, bh, () => {
      if (last) openChallengeShare({ avatar: last.avatar, theme: last.theme, rating: last.rating, mode: last.mode });
      else { const a = myAvatar(); openChallengeShare({ avatar: a, theme: bestThemeFor(a).id, rating: 0, mode: 'booth' }); }
    });
    chal.position.set(cxL + bw / 2 + 6, row1);
    box.addChild(chal);
    const code = actionButton('My look code', 'gem', PALETTE.pink, bw, bh, () => {
      const a = myAvatar();
      const card = buildCard({ avatar: a, poseId: 'wave', backdrop: 'hearts', frame: 'polaroid', line1: stylistName() || 'My look', line2: 'Rate my look! ♥' });
      const cv = cardCanvas(card);
      card.destroy({ children: true });
      openLookShare(a, cv);
    });
    code.position.set(cxL - bw / 2 - 6, row2);
    box.addChild(code);
    const add = actionButton('Add a friend', 'sparkle', PALETTE.blue, bw, bh, () => openPastePrompt({
      onCode: (raw) => {
        const d = decodeCode(raw);
        if (!d) return "That code didn't work. Check you copied all of it.";
        const f = addFriend(d, 'code');
        if (!closed) renderViewer(f, true);
        return null;
      },
    }));
    add.position.set(cxL + bw / 2 + 6, row2);
    box.addChild(add);
    const sub = last
      ? `Challenge sends your last score: ${last.rating ? last.rating.toFixed(1) + ' ★ in ' : ''}${(themeById[last.theme] || {}).name || 'a Style Battle'}`
      : 'Challenge sends your outfit: play a Style Battle to add your score!';
    const subT = new PIXI.Text(sub, { ...textStyle(12, 0xa87aa0, 0xffffff, 0), fontWeight: '700' });
    subT.anchor.set(0.5);
    subT.position.set(cxL, row2 + 40);
    if (subT.width > lw - 30) subT.scale.set((lw - 30) / subT.width);
    box.addChild(subT);

    // ---- friend wall ----
    const list = friends();
    const wallTop = wide ? top + 34 : row2 + 64;
    const WX0 = wide ? L0 + lw : -pw / 2, WW = wide ? pw - lw : pw, WCX = WX0 + WW / 2;
    if (wide) {
      const sep = new PIXI.Graphics();
      sep.beginFill(PALETTE.pink, 0.25);
      sep.drawRoundedRect(WX0 - 1, top + 20, 3, ph - 40, 2);
      sep.endFill();
      box.addChild(sep);
    }
    const head = new PIXI.Text(list.length ? `Friends' looks  (${list.length})` : "Friends' looks", textStyle(18, PALETTE.purple, 0xffffff, 0));
    head.anchor.set(0, 0.5);
    head.position.set(WX0 + 22, wallTop);
    box.addChild(head);
    if (!list.length) {
      const e = new PIXI.Text('No friends here yet!\nSend your look code or a challenge link.\nWhen a friend sends you theirs, her look\nappears here and you can heart it every day.',
        { ...textStyle(15, PALETTE.text, 0xffffff, 0), fontWeight: '700', lineHeight: 22 });
      e.anchor.set(0.5);
      e.position.set(WCX, wallTop + 120);
      if (e.width > WW - 30) e.scale.set((WW - 30) / e.width);
      box.addChild(e);
      const hearts = makeIcon('heart', 40);
      hearts.position.set(WCX, wallTop + 210);
      box.addChild(hearts);
      tween(hearts.scale, { x: 1.15, y: 1.15 }, 500, { yoyo: true, repeat: -1, ease: Ease.sineInOut });
      return;
    }
    const pages = Math.ceil(list.length / PER_PAGE);
    page = Math.min(page, pages - 1);
    const cols = 3;
    const cw = (WW - (wide ? 56 : 40)) / cols, chh = wide ? 132 : 118;
    list.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE).forEach((f, i) => {
      const cx = WX0 + (wide ? 16 : 20) + cw * (i % cols) + cw / 2;
      const cy = wallTop + 24 + Math.floor(i / cols) * (chh + 8) + chh / 2;
      const c = new PIXI.Container();
      c.position.set(cx, cy);
      const g = new PIXI.Graphics();
      g.beginFill(0xffffff);
      g.drawRoundedRect(-cw / 2 + 4, -chh / 2, cw - 8, chh, 16);
      g.endFill();
      g.beginFill(f.from === 'challenge' ? 0xfff0dc : 0xf6ecff);
      g.drawRoundedRect(-cw / 2 + 8, -chh / 2 + 4, cw - 16, chh - 34, 12);
      g.endFill();
      g.lineStyle({ width: 2.5, color: f.from === 'challenge' ? 0xf0a040 : 0xc9a8f5 });
      g.drawRoundedRect(-cw / 2 + 4, -chh / 2, cw - 8, chh, 16);
      g.lineStyle(0);
      c.addChild(g);
      const m = new PIXI.Graphics();
      m.beginFill(0xffffff);
      m.drawRoundedRect(-cw / 2 + 8, -chh / 2 + 4, cw - 16, chh - 34, 12);
      m.endFill();
      c.addChild(m);
      const av = friendAvatar(f);
      const ch = characterAtHeight(av.eq, av.skin, 190, { look: av.look });
      ch.position.set(0, -chh / 2 + 4 + (wide ? 168 : 164)); // hair top (y -450, crown -470) just inside the window: head-to-waist bust
      ch.mask = m;
      c.addChild(ch);
      chars.push(ch);
      const n = new PIXI.Text(f.name, textStyle(14, PALETTE.text, 0xffffff, 0));
      n.anchor.set(0.5);
      n.position.set(0, chh / 2 - 18);
      if (n.width > cw - 46) n.scale.set((cw - 46) / n.width);
      c.addChild(n);
      const hz = new PIXI.Text(`♥${f.hearts || 0}`, textStyle(12, PALETTE.pink, 0xffffff, 3));
      hz.anchor.set(1, 0.5);
      hz.position.set(cw / 2 - 10, -chh / 2 + 16);
      c.addChild(hz);
      let tag = null, tagCol = 0;
      if (f.ch && f.ch.result === 'won') { tag = 'WON'; tagCol = PALETTE.mint; }
      else if (f.ch && f.ch.result === 'lost') { tag = 'REMATCH'; tagCol = 0xe07a10; }
      else if (canHeart(f) && !f.hearts) { tag = 'NEW'; tagCol = PALETTE.pink; }
      if (tag) {
        const tt = new PIXI.Text(tag, { ...textStyle(10, 0xffffff, 0x000000, 0), fontWeight: '900' });
        tt.anchor.set(0.5);
        const tw = tt.width + 12;
        const tg = new PIXI.Graphics();
        tg.beginFill(tagCol);
        tg.drawRoundedRect(-tw / 2, -9, tw, 18, 9);
        tg.endFill();
        const tc = new PIXI.Container();
        tc.addChild(tg, tt);
        tc.position.set(-cw / 2 + 10 + tw / 2, -chh / 2 + 16);
        c.addChild(tc);
      }
      c.eventMode = 'static';
      c.cursor = 'pointer';
      c.on('pointertap', () => { Sfx.tap(); renderViewer(f); });
      box.addChild(c);
    });
    if (pages > 1) {
      const py = wallTop + 24 + 2 * (chh + 8) + 8;
      const pt = new PIXI.Text(`${page + 1} / ${pages}`, textStyle(14, PALETTE.purple, 0xffffff, 0));
      pt.anchor.set(0.5);
      pt.position.set(WCX, py);
      box.addChild(pt);
      const prev = iconButton('back', 34, PALETTE.purple, () => { page = (page + pages - 1) % pages; renderHub(); });
      prev.position.set(WCX - 60, py);
      const next = iconButton('back', 34, PALETTE.purple, () => { page = (page + 1) % pages; renderHub(); });
      next.position.set(WCX + 60, py);
      next.scale.x = -1;
      box.addChild(prev, next);
    }
  };

  // ------------------------------------------------------------ one friend's look
  const renderViewer = (f, fresh = false) => {
    clear();
    box.addChild(makePanel(pw, ph, { border: f.from === 'challenge' ? 0xf0a040 : PALETTE.purple }));
    const top = -ph / 2;
    const back = iconButton('back', 40, PALETTE.purple, () => renderHub());
    back.position.set(-pw / 2 + 30, top + 30);
    box.addChild(back);
    const x = iconButton('close', 40, 0xb9a8b8, close);
    x.position.set(pw / 2 - 30, top + 30);
    box.addChild(x);
    // layout: tall (stage in the middle) or wide (stage left, info right)
    const sw = wide ? pw * 0.46 : pw - 40;
    const sc = wide ? -pw / 2 + 20 + sw / 2 : 0;
    const rc = wide ? (-pw / 2 + 20 + sw + pw / 2) / 2 : 0;
    const bwV = wide ? Math.min(300, pw * 0.42) : pw * 0.44;
    const Y = wide
      ? { t: 80, sub: 116, stage: 20, stageH: ph - 40, foot: ph - 48, hz: 170, btn: 226, btn2: 292, rm: 350 }
      : { t: 32, sub: 62, stage: 80, stageH: 360, foot: 414, hz: 462, btn: 516, btn2: 516, rm: 584 };
    const t = new PIXI.Text(fresh ? `${f.name}'s look!` : f.name, textStyle(28, PALETTE.pink, 0xffffff, 0));
    t.anchor.set(0.5);
    t.position.set(rc, top + Y.t);
    const tMax = wide ? pw / 2 - 30 : pw - 120;
    if (t.width > tMax) t.scale.set(tMax / t.width);
    box.addChild(t);
    const sub = f.ch && f.ch.theme
      ? `Challenged you in ${(themeById[f.ch.theme] || {}).name || 'a Style Battle'}${f.ch.rating ? ` · ${f.ch.rating.toFixed(1)} ★` : ''}${f.ch.result === 'won' ? ' · you won!' : f.ch.result === 'lost' ? ' · rematch?' : ''}`
      : 'Shared her look with you';
    const st = new PIXI.Text(sub, { ...textStyle(14, PALETTE.purple, 0xffffff, 0), fontWeight: '800' });
    st.anchor.set(0.5);
    st.position.set(rc, top + Y.sub);
    if (st.width > tMax + 40) st.scale.set((tMax + 40) / st.width);
    box.addChild(st);
    // stage
    const stage = new PIXI.Graphics();
    stage.beginFill(0xffe8f4);
    stage.drawRoundedRect(sc - sw / 2, top + Y.stage, sw, Y.stageH, 24);
    stage.endFill();
    stage.beginFill(0xffffff, 0.8);
    stage.drawEllipse(sc, top + Y.foot - 2, 110, 18);
    stage.endFill();
    box.addChild(stage);
    const av = friendAvatar(f);
    const ch = characterAtHeight(av.eq, av.skin, wide ? 300 : 330, { look: av.look, pose: 'hips' });
    ch.position.set(sc, top + Y.foot);
    box.addChild(ch);
    chars.push(ch);
    const hz = new PIXI.Text(`♥ ${f.hearts || 0} heart${f.hearts === 1 ? '' : 's'} from you`, textStyle(17, PALETTE.pink, 0xffffff, 0));
    hz.anchor.set(0.5);
    hz.position.set(rc, top + Y.hz);
    box.addChild(hz);
    const can = canHeart(f);
    const heart = makeButton(can ? 'Send a heart ♥' : 'Hearted today ♥', {
      w: bwV, h: 56, color: PALETTE.pink, fontSize: 19, enabled: can,
      onTap: () => {
        const res = heartFriend(f.key);
        if (!res.ok) return;
        Sfx.perfect();
        const gp = G.pt(ch.getGlobalPosition());
        floatHearts(gp.x, gp.y - 150 * fit, 8);
        sparkleBurst(gp.x, gp.y - 160 * fit, { n: 22, power: 1.3 });
        if (res.coins) floatText(gp.x, gp.y - 240 * fit, `+${res.coins} coins`, { size: 24, fill: 0xffe08a });
        renderViewer(f);
      },
    });
    heart.position.set(wide ? rc : -pw * 0.245, top + Y.btn);
    box.addChild(heart);
    const battle = makeButton(f.ch && f.ch.result === 'lost' ? 'Rematch!' : 'Battle her look!', {
      w: bwV, h: 56, color: PALETTE.gold, fontSize: 18,
      onTap: () => { close(); challengeFriend(f); },
    });
    battle.position.set(wide ? rc : pw * 0.245, top + Y.btn2);
    if (battle.label.width > bwV - 30) battle.label.scale.set((bwV - 30) / battle.label.width);
    box.addChild(battle);
    const rm = new PIXI.Text('Remove from my friends', { ...textStyle(13, 0xb9a8b8, 0xffffff, 0), fontWeight: '800' });
    rm.anchor.set(0.5);
    rm.position.set(rc, top + Y.rm);
    rm.eventMode = 'static';
    rm.cursor = 'pointer';
    rm.hitArea = new PIXI.Rectangle(-rm.width / 2 - 10, -14, rm.width + 20, 28);
    let armed = false;
    rm.on('pointertap', () => {
      if (!armed) { armed = true; rm.text = 'Tap again to remove'; rm.style.fill = 0xd1274b; return; }
      removeFriend(f.key);
      renderHub();
    });
    box.addChild(rm);
    box.addChild(back, x); // above the stage
    if (fresh) { Sfx.sparkle(); sparkleBurst(W / 2, H / 2 - 60, { n: 26, power: 1.4 }); }
  };

  renderHub();
  box.scale.set(fit * 0.8);
  tween(box.scale, { x: fit, y: fit }, 320, { ease: Ease.backOut });
  return { close };
}
