// Style Battle plug-in: a one-time "NEW MODE" invite on the home screen for
// players who already know their way around but haven't battled yet.

import { G } from '../game.js';
import { save, persist } from '../save.js';
import { registerMenuPopup } from '../features.js';
import { makeButton, makePanel, makeIcon, textStyle, PALETTE } from '../ui.js';
import { sparkleBurst } from '../effects.js';
import { tween, Ease } from '../tween.js';
import { battleStats } from './stats.js';

registerMenuPopup({
  id: 'battle-intro',
  priority: 30,
  ready: () => {
    const st = battleStats();
    const onboarded = !save.onboard || save.onboard.done;
    return onboarded && !st.played && !st.introSeen && ((save.plays || 0) >= 1 || (save.shows || 0) >= 1);
  },
  open: (scene, done) => {
    const st = battleStats();
    st.introSeen = true;
    persist();
    const W = G.W, H = G.H;
    const ov = new PIXI.Container();
    const dim = new PIXI.Graphics();
    dim.beginFill(0x50104a, 0.6);
    dim.drawRect(0, 0, W, H);
    dim.endFill();
    dim.eventMode = 'static';
    ov.addChild(dim);
    const pw = Math.min(380, W - 24), ph = 330;
    const box = new PIXI.Container();
    box.position.set(W / 2, H / 2);
    const k = Math.min(1, (H - 16) / ph);
    ov.addChild(box);
    box.addChild(makePanel(pw, ph, { border: 0xff3d8a }));
    const badge = new PIXI.Graphics();
    badge.beginFill(0xff3d8a);
    badge.drawCircle(0, 0, 38);
    badge.endFill();
    badge.y = -ph / 2 + 56;
    box.addChild(badge);
    const ic = makeIcon('trophy', 46);
    ic.y = badge.y;
    box.addChild(ic);
    const nw = new PIXI.Text('NEW MODE!', textStyle(14, 0xffffff, 0xc2447c, 3));
    nw.anchor.set(0.5);
    nw.position.set(52, badge.y - 30);
    nw.rotation = 0.15;
    box.addChild(nw);
    const t = new PIXI.Text('Style Battle', textStyle(34, 0xff3d8a, 0xffffff, 0));
    t.anchor.set(0.5);
    t.y = -ph / 2 + 126;
    box.addChild(t);
    const d = new PIXI.Text('A surprise theme, a ticking clock\nand 7 Glam Squad rivals.\nDress to match, rate the runway,\nwin the crown!',
      { ...textStyle(16, PALETTE.text, 0xffffff, 0), fontWeight: '700', lineHeight: 23 });
    d.anchor.set(0.5);
    d.y = 4;
    if (d.width > pw - 30) d.scale.set((pw - 30) / d.width);
    box.addChild(d);
    const close = (go) => tween(ov, { alpha: 0 }, 180, {
      onDone: async () => {
        if (!ov.destroyed) ov.destroy({ children: true });
        if (go) {
          const { StyleBattleScene } = await import('./scene.js');
          G.go(StyleBattleScene);
        }
        done();
      },
    });
    const play = makeButton('Battle now!', { w: pw * 0.52, h: 56, color: PALETTE.gold, fontSize: 21, onTap: () => close(true) });
    play.position.set(-pw * 0.17, ph / 2 - 46);
    box.addChild(play);
    const later = makeButton('Later', { w: pw * 0.3, h: 56, color: 0xb9a8b8, fontSize: 19, onTap: () => close(false) });
    later.position.set(pw * 0.29, ph / 2 - 46);
    box.addChild(later);
    box.scale.set(k * 0.7);
    tween(box.scale, { x: k, y: k }, 380, { ease: Ease.backOut });
    sparkleBurst(W / 2, H / 2 - ph * k * 0.35, { n: 24, power: 1.3 });
    scene.root.addChild(ov);
  },
});
