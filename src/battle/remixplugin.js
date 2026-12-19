import { on } from '../events.js';
import { registerFeatureInit } from '../features.js';
import { iconButton, textStyle } from '../ui.js';
import { floatText } from '../effects.js';
import { remix } from './remix.js';

function addTools({ ui }) {
  const history = [];
  const { scene, panel, charArea } = ui;
  const tools = ui.panelC.addChild(new PIXI.Container());
  const top = scene.portrait ? 120 : 98;
  const bottom = scene.portrait ? panel.y - 12 : scene.H - 10;
  const gap = Math.min(86, (bottom - top) / 2);
  const y = (top + bottom - gap) / 2 - 6;
  const button = (icon, name, color, cy, action) => {
    const b = iconButton(icon, 46, color);
    b.position.set(34, cy);
    const label = new PIXI.Text(name, textStyle(12, 0xffffff, 0x441348, 3));
    label.anchor.set(0.5);
    label.y = 35;
    b.addChild(label);
    b.hitArea = new PIXI.Rectangle(-28, -24, 56, 66);
    b.on('pointertap', () => {
      if (!ui.lockedIn && ui.alive && ui.room.phase === 'dress') action();
    });
    tools.addChild(b);
    return b;
  };

  ui.remixBtn = button('dice', 'REMIX', 0x9154cc, y, () => {
    const next = remix(ui.eq, cat => ui.itemsFor(cat), ui.theme);
    if (Object.keys(next).every(cat => next[cat] === ui.eq[cat])) {
      floatText(charArea.x, charArea.feet-60, 'No other pieces', { size: 17 });
      return;
    }
    ui.applyLook(next);
  });
  ui.undoBtn = button('back', 'UNDO', 0x2096af, y + gap, () => {
    if (history.length) ui.applyLook(history.pop(), true);
  });
  const refresh = () => {
    ui.undoBtn.alpha = history.length ? 1 : 0.45;
    ui.undoBtn.eventMode = history.length ? 'static' : 'none';
  };
  refresh();
  const off = on('battle:edit', ({ ui: owner, previous, undo }) => {
    if (ui !== owner) return;
    if (!undo) {
      if (history.length === 20) history.shift();
      history.push(previous);
    }
    refresh();
  });
  tools.once('destroyed', off);
}

registerFeatureInit(() => on('battle:dressing', addTools));
