// Magazine covers in a 320 x 400 frame. A single static drawing per backdrop.
const skies = [
  [0xd93764, 0xffbe98, 0xffeed4],
  [0x322468, 0x8666cb, 0xffbbdb],
  [0x00599d, 0x21bcb9, 0xbaffda],
  [0x51178e, 0xea438e, 0xffaa5e],
  [0x253d89, 0x90a9e5, 0xffccc9],
  [0x65409f, 0xf690cc, 0xffdc9f],
];

export function coverArt(index) {
  const g = new PIXI.Graphics();
  const white = 0xfff8e4, gold = 0xffda74;
  const [sky, middle, horizon] = skies[index];
  function dot(x, y, r, c, a = 1) {
    g.beginFill(c, a).drawCircle(x, y, r).endFill();
  }
  function oval(x, y, w, h, c, a = 1) {
    g.beginFill(c, a).drawEllipse(x, y, w, h).endFill();
  }
  function box(x, y, w, h, c, r = 0, a = 1) {
    g.beginFill(c, a).drawRoundedRect(x, y, w, h, r).endFill();
  }
  function poly(p, c, a = 1) {
    g.beginFill(c, a).drawPolygon(p).endFill();
  }
  function star(x, y, r, c = white) {
    const k = r * 0.22;
    poly([x, y-r, x+k, y-k, x+r*0.72, y, x+k, y+k, x, y+r, x-k, y+k, x-r*0.72, y, x-k, y-k], c);
  }
  function flower(x, y, r, c) {
    for (let i = 0; i < 5; i++) {
      const t = i * Math.PI * 0.4;
      dot(x + Math.sin(t)*r*0.62, y - Math.cos(t)*r*0.62, r*0.44, c);
    }
    dot(x, y, r*0.4, gold);
  }
  function side(s, p, c, a) {
    poly(p.map((v, i) => s && !(i % 2) ? 320-v : v), c, a);
  }
  box(0, 0, 320, 400, sky, 16);
  // Thin, non-overlapping bands avoid repainting the whole page for each tint.
  const rgb = (a, b, t) => {
    const channel = shift => Math.round(((a >> shift) & 255)*(1-t) + ((b >> shift) & 255)*t);
    return (channel(16) << 16) | (channel(8) << 8) | channel(0);
  };
  for (let i = 0; i < 48; i++) {
    const c = i < 24 ? rgb(sky, middle, i/24) : rgb(middle, horizon, (i-24)/24);
    g.beginFill(c).drawRect(0, 40+i*6, 320, 6).endFill();
  }
  for (let i = 0; i < 20; i++) {
    const x = 12 + i*113 % 297;
    const y = 64 + i*87 % 143;
    if (i % 4) dot(x, y, 1+i%3, white, 0.56);
    else star(x, y, 8);
  }

  if (index === 0) {
    // Picnic hill, scalloped bunting, gingham blanket and fresh berries.
    for (let i = 0; i < 10; i++) {
      const x = i*32, y = 65 + 27*Math.sin(i*Math.PI/9);
      poly([x,y, x+32,y, x+16,y+24], [white,0xff5875,gold][i%3]);
    }
    box(0, 258, 320, 142, 0x71b66b, 16);
    oval(85, 270, 85, 42, 0x71b66b);
    oval(227, 272, 93, 55, 0x9bc955);
    for (let i = 0; i < 11; i++) flower(12+i*29, 271+i*19%46, 5+i%4, white);
    box(0, 313, 320, 87, 0xff8295, 16);
    for (let i = 0; i < 8; i++) box(13+i*39, 313, 19, 87, white, 3, 0.38);
    for (let i = 0; i < 3; i++) box(0, 325+i*25, 320, 11, white, 3, 0.4);
    for (const [x,y] of [[44,337],[76,359],[271,340]]) {
      g.beginFill(0xe72b54).moveTo(x,y+20).bezierCurveTo(x-37,y-12,x-10,y-24,x,y-14)
        .bezierCurveTo(x+10,y-24,x+37,y-12,x,y+20).endFill();
      poly([x-15,y-20,x-4,y-18,x,y-26,x+4,y-18,x+15,y-20,x+6,y-11,x-7,y-11],0x27775b);
      for (let j = -1; j <= 1; j++) oval(x+8*j,y-4+Math.abs(j)*4,1.5,2.5,white);
    }
  } else if (index === 1) {
    dot(205, 113, 53, white, 0.12);
    g.beginFill(white).moveTo(204,75)
      .bezierCurveTo(262,76,249,176,172,133)
      .bezierCurveTo(209,148,240,95,204,75).endFill();
    for (const s of [0,1]) {
      for (let i = 0; i < 4; i++) {
        const x = 2+i*30, y = 174+i*49%65;
        side(s,[x,y,x+14,y-44,x+28,y,x+28,315,x,315],0x514686);
        for (let j = 0; j < 3; j++) box(s ? 302-x : x+10,y+7+j*25,7,14,gold,3);
      }
    }
    box(0, 294, 320, 106, 0x604699, 16);
    for (let i = 0; i < 7; i++) oval(160, 354, 155-i*20, 44-i*5, i%2?0x795ea7:0xb69dda);
    for (const s of [0,1]) {
      side(s,[0,23,80,65,56,130,19,195,43,341,0,341],0x762563);
      side(s,[0,24,49,57,31,132,17,192,0,255],0xb03c80);
      box(s?289:0,188,31,10,gold,4);
      star(s?292:28,202,16);
    }
  } else if (index === 2) {
    for (let i = 0; i < 4; i++) {
      const x = 88+i*67;
      poly([x,60,x+26,60,x-44,267,x-88,267],white,0.12);
    }
    box(0,314,320,86,0xffd291,16);
    for (const s of [0,1]) {
      for (let i = 0; i < 7; i++) {
        const x = 3+i*11, y = 182+i*83%122;
        side(s,[x,346,x+6,y+53,x,y,x+16,y+33,x+19,348],i%2?0x148695:0x056593);
      }
      for (let i = 0; i < 6; i++) {
        const x = s ? 302-i*11 : 18+i*11, y = 275+i*31%55;
        box(x-5,y,10,355-y,0xff7287,5);
        dot(x,y,7,0xff9e94);
      }
      for (let i = 0; i < 7; i++) {
        const x = s ? 300-i*29%66 : 20+i*29%66, y = 99+i*24;
        const r = 6+i*5%10;
        dot(x,y,r,white,0.27);
        dot(x-r*0.3,y-r*0.35,r*0.24,white);
      }
      for (let i = 0; i < 5; i++) dot((s?265:48)+i*8-16,352+Math.abs(i-2)*4,10,0xffb4ce);
      dot(s?265:48,366,9,white);
    }
  } else if (index === 3) {
    for (const s of [0,1]) {
      side(s,[16,65,43,65,237,345,84,345],0x70faff,0.35);
      side(s,[83,65,98,65,276,345,182,345],0xffec90,0.34);
      for (let i = 0; i < 5; i++) dot((s?300:20)+(s?-1:1)*i*20,65,6,i%2?gold:white);
      side(s,[38,130,66,130,42,169,67,169,24,219,36,180,14,180],gold);
    }
    for (let i = 0; i < 20; i++) {
      const y = 235+i*37%72;
      box(2+i*16,y,13,335-y,i%2?0x9b48db:0x732990,5);
    }
    box(0,320,320,80,0x452174,16);
    for (let i = 0; i < 4; i++) box(0,322+16*i,320,4,0xff6ecc,2);
    for (const x of [14,246]) {
      box(x,237,60,111,0x351859,8);
      for (const y of [267,317]) {
        dot(x+30,y,22,0x56f6ff);
        dot(x+30,y,19,0x6935a4);
        dot(x+30,y,10,0xff68dd);
      }
    }
  } else if (index === 4) {
    for (const s of [0,1]) {
      side(s,[0,239,61,113,169,293,0,314],0x7a87be);
      side(s,[24,190,61,113,107,190,78,168,67,180,55,159],white);
    }
    box(0,292,320,108,0xd5ecff,16);
    box(198,244,110,70,0x9c5063,4);
    poly([184,246,253,183,319,246],0x713452);
    poly([184,246,253,183,319,246,309,254,253,201,194,254],white);
    box(239,262,29,52,0x713452,5);
    for (const x of [208,278]) box(x,260,21,26,gold,4);
    for (const [x,y] of [[65,284],[38,335],[288,356]]) {
      for (let i=0;i<3;i++) {
        const top = y-126+i*36, w = 21+5*i;
        poly([x-w,top+58,x,top,x+w,top+58],0x27677c);
        poly([x-w*0.72,top+42,x,top,x+w*0.72,top+42,x,top+33],white);
      }
    }
    for (let i=0;i<44;i++) dot(7+i*97%307,78+i*67%300,1+i%3,white,0.8);
  } else {
    box(0,283,320,117,0x508974,16);
    for (const s of [0,1]) {
      for (let i=0;i<14;i++) {
        const x = 15+i*37%76, y = 169+i*16;
        oval(s?320-x:x,y,10,21,i%2?0x8bbd70:0x438870);
        flower(s?320-x:x,y,8+i%6,[white,0xff8a92,0xffb9ed][i%3]);
      }
      for (let i=0;i<3;i++) {
        const x = s?266-i*23%40:38+i*23%40, y = 93+i*76+s*29;
        for (const k of [-1,1]) {
          oval(x+k*10,y-7,10,12,0x704386);
          oval(x+k*8,y+8,8,8,0x704386);
          oval(x+k*10,y-7,8,9,i%2?gold:0x7ae5ec);
          dot(x+k*8,y+8,6,i%2?0xff957a:0xab95ff);
          dot(x+k*12,y-10,2.5,white);
        }
        oval(x,y,2,10,0x522b67);
      }
    }
  }
  for (let i = 0; i < 10; i++) star(i%2?300-i*7:20+i*7,76+i*67%299,4+i%7);
  return g;
}
