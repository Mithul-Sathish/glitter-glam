// Bestie Sync runway. All animation is driven by the owning scene's clock.
import { characterAtHeight } from '../character.js';
import { save } from '../save.js';
import { drawHeart, drawSparkle } from '../util.js';

const unit = t => Math.min(1, Math.max(0, t));
const ease = t => 1 - (1 - unit(t)) ** 3;

export function reveal(parent, w, h, eqA, eqB, matches) {
  const floor = h * 0.89;
  const radius = Math.min(w * 0.228, h * 0.35);
  const center = w / 2;
  const heartY = h * 0.44;
  const gold = 0xffe288;
  const stage = new PIXI.Container();
  parent.addChild(stage);
  const lights = new PIXI.Graphics();
  stage.addChild(lights);

  const pair = [eqA, eqB].map((eq, i) => {
    const x = w * (i ? 0.75 : 0.25);
    const color = i ? 0x74f3ff : 0xff83cf;
    const base = i ? 0x513cb7 : 0xa52a88;
    const dir = i ? 1 : -1;
    const lampX = x + dir * radius * 0.56;
    const top = 0.042 * h;

    // Feathered cones with a pool of light behind each silhouette.
    for (let j = 0; j < 5; j++) {
      const r = radius * (1 - j * 0.14);
      lights.beginFill(color, 0.085).drawPolygon([
        lampX - r * 0.12, top, lampX + r * 0.12, top,
        x + r, floor, x - r, floor,
      ]).endFill();
    }
    for (const k of [1, 0.75, 0.48]) {
      lights.beginFill(color, 0.1).drawEllipse(x, h * 0.5, radius*k, h*0.37*k).endFill();
      lights.beginFill(color, 0.23).drawEllipse(lampX, top, radius*0.21*k, h*0.033*k).endFill();
    }
    lights.beginFill(0xffffff).drawEllipse(lampX, top, radius*0.105, h*0.011).endFill();

    // Layered neon plinth, rim bulbs and soft foot shadow.
    const oval = (dy, rx, ry, tint, alpha = 1) => {
      lights.beginFill(tint, alpha).drawEllipse(x, floor+h*dy, radius*rx, h*ry).endFill();
    };
    oval(0.022, 1, 0.071, color, 0.2);
    oval(0.024, 0.95, 0.065, base);
    oval(0, 0.95, 0.065, color);
    oval(0, 0.92, 0.057, base);
    oval(0, 0.88, 0.053, color, 0.62);
    oval(-0.006, 0.65, 0.033, 0xffffff, 0.28);
    for (let j = -5; j <= 5; j++) {
      const angle = j*0.25;
      lights.beginFill(0xffffff, 0.87).drawCircle(x + radius*0.91*Math.sin(angle),
        floor + h*(0.014 + 0.062*Math.cos(angle)), h*0.005).endFill();
    }
    oval(-0.005, 0.36, 0.016, 0x441352, 0.33);

    // Use the same pose and handedness so identical accessories line up.
    const avatar = characterAtHeight(eq, save.skin, h*0.96, { look: { ...save.look, hairDye: 0 }, pose: 'peace' });
    stage.addChild(avatar);
    return { avatar, scale: avatar.scale.x, dir, x, color };
  });

  const jewel = new PIXI.Graphics();
  jewel.position.set(center, heartY);
  stage.addChild(jewel);
  const size = h*0.064;
  for (const [k, color, alpha] of [[1.47, 0xff73ca, 0.14], [1.12, 0xfff3bb, 1], [1, 0xff388b, 1], [0.76, 0xff75b9, 1]]) {
    jewel.beginFill(color, alpha);
    drawHeart(jewel, 0, 0, size*k);
    jewel.endFill();
  }
  jewel.beginFill(0xffffff);
  drawSparkle(jewel, -size*0.46, -size*0.3, size*0.29);
  jewel.endFill();

  // Twin arcs rise from the heart, with a denser celebration for closer matches.
  const sparks = [];
  for (const { dir, x, color } of pair) {
    for (let i = 0; i < 6 + matches; i++) {
      const spark = new PIXI.Graphics();
      const heart = i % 3 === 1;
      spark.beginFill(heart ? color : i % 2 ? gold : 0xfffafa);
      if (heart) drawHeart(spark, 0, 0, h*0.024);
      else drawSparkle(spark, 0, 0, h*(i % 2 ? 0.018 : 0.028));
      spark.endFill();
      stage.addChild(spark);
      const row = Math.floor(i/2);
      const y = h*(0.13 + row*0.13 + (i % 2)*0.04);
      const dx = radius*(0.65 + (row % 3)*0.09);
      // Leave space for the jewel even on square screens.
      const gap = Math.abs(y - heartY) < 0.12*h ? 0.115*h : 0;
      const offset = i % 2 ? dx : Math.max(-dx, gap - w/4);
      sparks.push({ spark, x: x + dir*offset, y, i, dir, heart });
    }
  }

  let time = 0;
  function tick(dt) {
    if (stage.destroyed) return;
    time += dt;
    lights.alpha = ease(time/300);
    const step = ease((time-70)/450);
    const hop = Math.sin(Math.PI * unit((time-155)/410));
    const land = Math.sin(Math.PI * unit((time-565)/170));
    for (const { avatar, scale, dir, x } of pair) {
      avatar.alpha = step;
      avatar.position.set(x + dir*radius*0.32*(1-step), floor - h*0.047*hop);
      avatar.scale.set(scale*(0.74 + 0.26*step + 0.025*land), scale*(0.74 + 0.26*step - 0.035*land));
      avatar.rotation = -dir*0.053*hop;
      avatar.charUpdate(dt);
    }
    const beat = Math.sin(Math.PI * unit((time-515)/320));
    jewel.scale.set(ease((time-420)/220)*(1 + beat*0.23 + Math.sin(time/350)*0.045));
    for (const { spark, x, y, i, dir, heart } of sparks) {
      const t = unit((time-540-i*28)/560);
      const drift = Math.sin(time/420+i*1.8);
      const u = ease(t);
      spark.position.set(center + (x-center)*u,
        heartY + (y-heartY)*u - 0.084*h*Math.sin(t*Math.PI) + drift*h*0.018*u);
      spark.rotation = dir*(heart ? 0.28*drift : t*1.57 + drift*0.38);
      spark.scale.set(u*(1 + 0.32*drift));
      spark.alpha = u*(0.72 + 0.28*drift);
    }
  }
  tick(0);
  return tick;
}
