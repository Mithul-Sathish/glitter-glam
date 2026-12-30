// Settings panel (gear button on the home screen): sound, music, night mode, save
// code and (when online play is set up, never on CrazyGames) the account.
// Keeps the home screen free of small utility buttons.

import { G } from './game.js';
import { save, persist } from './save.js';
import { isPortal } from './portal.js';
import { onlineEnabled, account } from './online.js';
import { openAccount } from './accountpanel.js';
import { openSaveCode } from './savecode.js';
import { isNight, toggleTheme } from './theme.js';
import { makeButton, makePanel, makeIcon, iconButton, textStyle, PALETTE } from './ui.js';
import { Sfx, setSoundEnabled, soundEnabled } from './sound.js';
import { musicEnabled, setMusicEnabled, nextTrack, trackTitle, trackArtist, syncMusic } from './music.js';
import { on as listen } from './events.js';
import { tween, Ease } from './tween.js';
import { darken } from './util.js';

/** Open over a scene. opts.onTheme() rebuilds the scene after night mode changes. */
export function openSettings(scene, { onTheme, onClose } = {}) {
  if (!scene || !scene.root || scene.root.destroyed) return;
  if (scene.settingsOv && !scene.settingsOv.destroyed) return;
  const W = G.W, H = G.H;
  const ov = new PIXI.Container();
  scene.settingsOv = ov;
  const dim = new PIXI.Graphics();
  dim.beginFill(0x50104a, 0.6);
  dim.drawRect(0, 0, W, H);
  dim.endFill();
  dim.eventMode = 'static';
  ov.addChild(dim);

  const showAcct = onlineEnabled() && !isPortal();
  const rows = [
    { id: 'sound', icon: () => 'note', color: PALETTE.purple, label: 'Effects', value: () => (soundEnabled() ? 'ON' : 'OFF'), on: () => soundEnabled() },
    { id: 'music', icon: () => 'heart', color: PALETTE.pink, label: 'Music', value: () => (musicEnabled() ? 'ON' : 'OFF'), on: () => musicEnabled() },
    { id: 'track', icon: () => 'note', color: PALETTE.purple, label: trackTitle, value: () => 'NEXT', on: () => true },
    { id: 'night', icon: () => (isNight() ? 'moon' : 'sun'), color: 0x5e5a9e, label: 'Night mode', value: () => (isNight() ? 'ON' : 'OFF'), on: () => isNight() },
    { id: 'save', icon: () => 'save', color: PALETTE.blue, label: 'Save code', value: () => 'OPEN', on: () => true },
  ];
  if (showAcct) rows.push({ id: 'acct', icon: () => 'face', color: PALETTE.mint, label: () => (account() ? account().name : 'Account'), value: () => (account() ? 'ME' : 'LOG IN'), on: () => true });

  const pw = Math.min(360, W - 24);
  const compact = H < 170 + rows.length * 66;
  const rowH = compact ? 58 : 66;
  const firstRow = compact ? 88 : 112;
  const ph = firstRow + (rows.length - 1) * rowH + 46;
  const k = Math.min(1, (H - 16) / ph);
  const box = new PIXI.Container();
  box.position.set(W / 2, H / 2);
  ov.addChild(box);

  const close = () => {
    if (ov.destroyed) return;
    tween(ov, { alpha: 0 }, 160, {
      onDone: () => {
        if (!ov.destroyed) ov.destroy({ children: true });
        scene.settingsOv = null;
        if (onClose) onClose();
      },
    });
  };
  dim.on('pointertap', close);

  const render = () => {
    box.removeChildren().forEach((c) => c.destroy({ children: true }));
    box.addChild(makePanel(pw, ph, { border: PALETTE.purple }));
    const top = -ph / 2;
    const badge = new PIXI.Graphics();
    badge.beginFill(PALETTE.purple); badge.drawCircle(0, 0, 26); badge.endFill();
    badge.lineStyle({ width: 3, color: 0xffffff }); badge.drawCircle(0, 0, 26);
    badge.position.set(compact ? -pw / 2 + 32 : 0, top + (compact ? 31 : 4));
    if (compact) badge.scale.set(0.78);
    box.addChild(badge);
    const gi = makeIcon('gear', compact ? 24 : 30, 0xffffff);
    gi.position.copyFrom(badge.position);
    box.addChild(gi);
    const t = new PIXI.Text('Settings', textStyle(28, PALETTE.purple, 0xffffff, 0));
    t.anchor.set(0.5);
    t.position.set(0, top + (compact ? 32 : 56));
    box.addChild(t);
    const x = iconButton('close', 44, PALETTE.pink, close);
    x.position.set(pw / 2 - 30, top + 30);
    box.addChild(x);

    rows.forEach((row, i) => {
      const y = top + firstRow + i * rowH;
      const bg = new PIXI.Graphics();
      bg.beginFill(row.color, 0.1);
      bg.drawRoundedRect(-pw / 2 + 16, y - rowH / 2 + 5, pw - 32, rowH - 10, 20);
      bg.endFill();
      box.addChild(bg);
      const ic = new PIXI.Graphics();
      ic.beginFill(row.color); ic.drawCircle(0, 0, 19); ic.endFill();
      ic.position.set(-pw / 2 + 44, y);
      box.addChild(ic);
      const kind = row.icon();
      const mi = kind === 'moon' || kind === 'sun' ? iconGlyph(kind, row.color) : makeIcon(kind, 22, 0xffffff);
      mi.position.set(-pw / 2 + 44, y);
      box.addChild(mi);
      const label = typeof row.label === 'function' ? row.label() : row.label;
      const track = row.id === 'track';
      if (track) {
        const by = new PIXI.Text(trackArtist().toUpperCase(), textStyle(12, PALETTE.purple, 0xffffff, 0));
        by.anchor.set(0, 0.5);
        by.position.set(-pw / 2 + 72, y - 11);
        box.addChild(by);
      }
      const lt = new PIXI.Text(label, { ...textStyle(track ? 16 : 19, darken(row.color, 0.3), 0xffffff, 0) });
      lt.anchor.set(0, 0.5);
      lt.position.set(-pw / 2 + 72, track ? y + 8 : y);
      const maxW = pw - 72 - 118 - 16;
      if (lt.width > maxW) lt.scale.set(maxW / lt.width);
      box.addChild(lt);
      const on = row.on();
      const b = makeButton(row.value(), { w: 96, h: 44, fontSize: 18, color: on ? (row.id === 'sound' || row.id === 'music' || row.id === 'night' ? PALETTE.mint : row.color) : 0xb9a8b8, onTap: () => act(row.id) });
      b.position.set(pw / 2 - 16 - 54, y);
      box.addChild(b);
    });
  };

  const act = (id) => {
    if (id === 'sound') {
      const on = !soundEnabled();
      setSoundEnabled(on);
      save.sound = on;
      persist();
      if (on) Sfx.sparkle();
      render();
    } else if (id === 'music') {
      setMusicEnabled(!musicEnabled());
      render();
    } else if (id === 'track') {
      nextTrack();
    } else if (id === 'night') {
      toggleTheme();
      syncMusic();
      Sfx.sparkle();
      if (onTheme) { if (!ov.destroyed) ov.destroy({ children: true }); scene.settingsOv = null; onTheme(); } else render();
    } else if (id === 'save') {
      openSaveCode();
    } else if (id === 'acct') {
      openAccount(() => { if (!ov.destroyed) render(); });
    }
  };

  const stopListening = listen('music:track', render);
  ov.once('destroyed', stopListening);
  render();
  box.scale.set(k * 0.8);
  tween(box.scale, { x: k, y: k }, 300, { ease: Ease.backOut });
  ov.alpha = 0;
  tween(ov, { alpha: 1 }, 160);
  scene.root.addChild(ov);
}

/** Moon / sun glyphs as iconButton draws them, for the settings rows. */
function iconGlyph(kind, bg) {
  const s = 22 * 0.4;
  const i = new PIXI.Graphics();
  if (kind === 'moon') {
    i.beginFill(0xfff3c0); i.drawCircle(0, 0, s * 1.05); i.endFill();
    i.beginFill(bg); i.drawCircle(s * 0.55, -s * 0.35, s * 0.85); i.endFill();
  } else {
    i.beginFill(0xffe08a); i.drawCircle(0, 0, s * 0.72); i.endFill();
    i.lineStyle({ width: 2.5, color: 0xffe08a, cap: PIXI.LINE_CAP.ROUND });
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      i.moveTo(Math.cos(a) * s * 0.95, Math.sin(a) * s * 0.95);
      i.lineTo(Math.cos(a) * s * 1.35, Math.sin(a) * s * 1.35);
    }
  }
  return i;
}
