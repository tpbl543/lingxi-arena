import { circle, path, rect } from './brush';

type Brush = CanvasRenderingContext2D;

function ramp(c: Brush, w: number, h: number, ...colors: string[]) {
  const g = c.createLinearGradient(0, 0, w, h);
  colors.forEach((color, index) => g.addColorStop(index / (colors.length - 1), color));
  return g;
}

function stud(c: Brush, x: number, y: number, r: number) {
  circle(c, x, y + .7, r + .4, '#101729');
  circle(c, x, y, r, '#758199');
  circle(c, x - r * .25, y - r * .35, .55 * r, '#e4ebef');
}

// The lit lid keeps the crossed braces, even on long postal freight boxes.
export function crateLid(c: Brush, w: number, h: number) {
  if (h > w * 1.5) {
    c.save();
    c.transform(0, 1, -1, 0, w, 0);
    crateLid(c, h, w);
    c.restore();
    return;
  }
  const edge = Math.min(7, h * .21, w * .1);
  rect(c, 0, 0, w, h, ramp(c, w, h, '#f5bd70', '#b0602f', '#753924'));
  const span = w - 2 * edge, length = h - 2 * edge;
  const count = Math.max(2, Math.round(span / 10));
  const plank = span / count;
  rect(c, edge - 1, edge - 1, span + 2, length + 2, '#49242a');
  const varnish = ramp(c, w * .35, h, '#f7ae54', '#ffc575', '#cc7c35');
  for (let i = 0; i < count; i++) {
    const x = edge + plank * i;
    rect(c, x, edge, plank - .8, length, ['#ba6931','#d98c47','#ae5828','#ca7b3c'][i % 4]);
    rect(c, x, edge, 1, length, '#ffc981ad');
    for (let j = 0; j < 3; j++) {
      const dx = x + plank * (.18 + j * .21);
      const y = edge + length * ((i * 13 + j * 43) % 49) / 100;
      path(c, [dx,y, dx+.7,y+length*.29, dx-.6,y+length*.5], j ? '#6c2e2161' : '#ffdea960');
    }
  }
  rect(c, edge, edge, span, 3, '#4420205e');
  rect(c, edge, edge + length, span, 1.2, '#ffcb72');
  const y = edge * .65;
  const tiles = Math.max(1, Math.round(span / h));
  for (let i = 0; i < tiles; i++) {
    const x = edge + i * span / tiles, right = x + span / tiles;
    for (const [a,b] of [[y,h-y],[h-y,y]]) {
      path(c, [x,a+1.8,right,b+1.8], null, '#4c231db5', edge + 1.5);
      path(c, [x,a,right,b], null, '#eaa153', edge);
      path(c, [x,a-edge*.32,right,b-edge*.32], null, '#ffda8d', 1.55);
    }
    const mid = (x + right) / 2;
    rect(c, mid-4, h/2-4, 8, 8, '#443439');
    stud(c, mid, h/2, 2.1);
  }
  rect(c, 0, 0, w, edge - 1, varnish);
  rect(c, 0, 0, w, 1.4, '#ffe4a3');
  rect(c, 0, 0, 1.2, h, '#ffd791');
  rect(c, 0, h-1.4, w, 1.4, '#5b2b23');
  const size = Math.min(10, h * .34);
  for (const x of [0, w - size]) for (const y of [0, h - size]) {
    rect(c, x, y, size, size, '#403236');
    rect(c, x+.75, y+.5, size-1.5, size-1.7, '#5d5b62');
    rect(c, x, y, size, 1.25, '#b6a99b');
    stud(c, x+size/2, y+size/2-.3, size*.16);
  }
}

// Both upright faces share the corner irons. The receding side projects to
// just a few pixels, so use broad vertical boards and keep the hardware simple.
export function crateWall(c: Brush, w: number, h: number, face: 'front' | 'side') {
  const front = face === 'front';
  const strap = Math.min(8, w * .14);
  rect(c, 0, 0, w, h, '#291a21');
  if (front) {
    // Horizontal boards sit in the shade of the lid. A recessed handhold
    // breaks up the grain on each section of the longer freight crates.
    const row = h / 2;
    for (const y of [0, row]) {
      rect(c, 0, y + 1, w, row - 1, y ? '#7e4025' : '#a2572d');
      rect(c, 0, y + 1, w, 1.3, y ? '#bd7540' : '#f6b961');
      for (let x = 5; x < w - 12; x += 23) {
        const grain = y + row * (.45 + (x % 5) * .06);
        path(c, [x, grain, x + 8, grain - 1, Math.min(w, x + 19), grain], '#4e221c80');
      }
    }
    rect(c, 0, 0, w, h, ramp(c, 0, h, '#2f101bb0', '#4a201500', '#190e1e99'));
    const count = Math.max(1, Math.round(w / 84));
    const slot = Math.min(16, w / count * .28);
    for (let i = 0; i < count; i++) {
      const left = (i + .5) * w / count - slot / 2;
      rect(c, left - 1, row - 2, slot + 2, 6, '#d68948');
      rect(c, left - 1, row - 3, slot + 2, 6, '#4e291f');
      rect(c, left, row - 2, slot, 4, '#1a111b');
    }
  } else {
    const boards = Math.max(2, Math.round(w / 16));
    const span = w / boards;
    for (let i = 0; i < boards; i++) {
      rect(c, i * span, 0, span - 1.5, h, i % 2 ? '#713724' : '#53272a');
      rect(c, i * span, 0, 1, h, '#a45f3d');
    }
    rect(c, 0, 0, w, h, ramp(c, 0, h, '#21101e99', '#40242e18', '#120f1f99'));
  }
  rect(c, 0, 0, w, 2, '#25131c');
  rect(c, 0, h - 3, w, 3, front ? '#432320' : '#211523');
  rect(c, 0, h - 4, w, 1, front ? '#b87239' : '#663830');
  for (const x of [0, w - strap]) {
    rect(c, x, 0, strap, h, front ? '#25202a' : '#141324');
    if (!front) {
      rect(c, x + 1, 2, strap - 2, h - 4, '#383140');
      rect(c, x + 1, 2, strap - 2, 3, '#6f6877');
      continue;
    }
    rect(c, x + 1, 1, strap - 2, h - 2, ramp(c, 0, h, '#373441', '#635864', '#363442'));
    rect(c, x + 1, 1, 1, h - 2, '#bca38a');
    for (const y of [5, h - 5]) stud(c, x + strap / 2, y, 1.4);
  }
}

export function steel(c: Brush, w: number, h: number) {
  rect(c, 0, 0, w, h, ramp(c, w, h, '#cfdeef', '#65788e', '#8699ae', '#404c60'));
  rect(c, 3, 3, w-6, h-6, '#1b2538');
  rect(c, 6, 6, w-12, h-12, ramp(c, w*.3, h, '#687a8f', '#344052', '#526074'));
  const across = w > h;
  const span = across ? w : h;
  const breadth = across ? h : w;
  c.save();
  if (!across) c.transform(0, 1, -1, 0, w, 0);
  const inset = Math.min(15, breadth*.22);
  const count = Math.max(2, Math.floor((span - 18) / 20));
  const step = (span - 18) / count;
  for (let i = 0; i < count; i++) {
    const x = 9 + i * step;
    rect(c, x, inset, step - 3, breadth - inset*2, '#273244');
    rect(c, x+2, inset, step - 5, breadth - inset*2-2, '#415067');
    rect(c, x, inset, 1.3, breadth - inset*2, '#97a8b8');
  }
  for (const y of [3, breadth - 12]) {
    rect(c, 3, y, span-6, 10, '#151c29');
    for (let x = 5; x <= span-17; x += 16)
      path(c, [x,y+8, x+5,y, x+12,y, x+7,y+8], '#edb84a');
    rect(c, 3, y, span-6, 1.2, '#ffffff75');
  }
  for (const x of [7, span - 7]) for (const y of [16, breadth - 16]) stud(c, x, y, 2);
  c.restore();
  path(c, [0,h,0,0,w,0], null, '#ebf7ffb3', 1.4);
}

// City roofs use the available space instead of hanging the same two vents
// over the ends of narrow walls. Their cast shadows stay on the roof.
export function rooftop(c: Brush, w: number, h: number, style: number) {
  const tint = ['#74f6fa', '#e795fa', '#a8b2ff', '#ffd567', '#8cffe6'][style];
  rect(c, 0, 0, w, h, ramp(c, w, h, '#c1ccdf', '#7788a6', '#40516d'));
  rect(c, 4, 4, w-8, h-8, '#222f46');
  rect(c, 6, 6, w-12, h-12, ramp(c, w, h, '#475578', '#74829e', '#414c69'));
  for (let x = 37; x < w-24; x += 38) rect(c, x, 6, 1, h-12, '#1c2b453b');
  for (let y = 38; y < h-18; y += 38) rect(c, 6, y, w-12, 1, '#1c2b453b');
  rect(c, 6, 6, w-12, 5, '#0e192b42');
  rect(c, 6, 6, 4, h-12, '#16203650');
  rect(c, 5, h-6, w-10, 1.8, tint);
  const skylight = style % 2 && w >= 120;
  const count = Math.min(skylight ? 1 : 3, Math.floor((w - 24) / 37));
  for (let i = 0; i < count && h >= 55; i++) {
    const x = 12 + i*37;
    rect(c, x+4, 16, 34, 34, '#0a112f78');
    rect(c, x, 12, 32, 35, '#233047');
    rect(c, x, 12, 32, 31, '#8291ae');
    rect(c, x, 12, 32, 2, '#bbc9dd');
    const cx = x + 16, cy = 27;
    circle(c, cx, cy, 13, '#1a283e', '#becae1', 1);
    for (let j = 0; j < 8; j++) {
      const a = j * Math.PI / 4;
      path(c, [cx,cy, cx+Math.cos(a)*12,cy+Math.sin(a)*12,
        cx+Math.cos(a+.53)*10,cy+Math.sin(a+.53)*10], '#546580');
    }
    circle(c, cx, cy, 3, '#9daec0', '#172033', 1);
    circle(c, cx, cy, 8, null, '#0a142ca6', 1);
  }
  if (skylight && h >= 55) {
    const right = w - 30;
    rect(c, 61, 17, right - 57, 32, '#10172d80');
    rect(c, 57, 12, right - 57, 34, '#1b293b');
    const glass = c.createLinearGradient(59, 14, right, 40);
    glass.addColorStop(0, '#7ea2bd');
    glass.addColorStop(1, '#263d5a');
    rect(c, 59, 14, right - 61, 26, glass);
    path(c, [60, 14, right - 5, 14, right - 24, 28, 60, 28], '#cbe3f530');
    for (let x = 71; x < right - 4; x += 15) rect(c, x, 14, 2, 26, '#162338');
    rect(c, 57, 12, right - 57, 2, '#b7cadd');
    rect(c, 58, 40, right - 59, 2, '#778eaa');
  }
  if (w >= 82) {
    rect(c, w-18, 6, 9, h-12, '#26344b');
    rect(c, w-18, 6, 2.5, h-12, '#a7bed4');
    for (let i = 10; i < h-8; i += 26) rect(c, w-20, i, 12, 2, '#425574');
  }
  if (h > 104) {
    const span = Math.min(w - 38, 80);
    rect(c, 16, 66, span, 36, '#1c263fa6');
    rect(c, 12, 61, span, 36, '#172239');
    for (let i = 0; i < 6; i++) {
      rect(c, 13, 62+i*5, span-2, 4, '#495878');
      rect(c, 13, 62+i*5, span-2, 1.6, '#95a6c2');
    }
  }
}

const cracks = [
  [-4, -13, 2, -7, -3, 1, 3, 4, 0, 10, 7, 17],
  [-3, 1, -9, 4, -12, 2, -18, 7],
  [3, 4, 8, -1, 13, 0],
];

// Fine branches with a lit edge, kept inside the cover or the windshield.
export function fracture(c: Brush, w: number, h: number, car: boolean) {
  c.save();
  if (car) {
    const across = w > h;
    c.translate(w * (across ? .69 : .5), h * (across ? .34 : .69));
    if (!across) c.rotate(Math.PI / 2);
  } else c.translate(w * .5, h * .25);
  const size = Math.min(1, Math.min(w, h) / 58);
  c.scale(size * (car ? .58 : 1), size);
  for (const [i, points] of cracks.entries()) path(c, points, null, '#0a1226ea', i ? 1.3 : 2.4);
  c.translate(0, 1.1);
  for (const points of cracks) path(c, points, null, car ? '#dcf5ffcb' : '#fff5cb99', .8);
  c.restore();
}

// Flat fragments are deliberately dim. Destroyed cover no longer blocks movement.
export function rubble(c: Brush, x: number, y: number, w: number, h: number, wood: boolean) {
  c.save();
  c.translate(x, y);
  const radius = Math.min(w, h) * .64;
  const dust = c.createRadialGradient(0, 0, 0, 0, 0, radius);
  dust.addColorStop(0, '#080d21c0');
  dust.addColorStop(1, '#0b142200');
  rect(c, -radius, -radius, 2 * radius, 2 * radius, dust);
  const seed = Math.floor(x + y);
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4 + seed;
    const distance = Math.sqrt((i + 1) / 11) * .41;
    c.save();
    c.translate(w * Math.sin(a) * distance, h * Math.cos(a) * distance);
    c.rotate(a * 2);
    const length = 3 + (i * 5 % 9);
    path(c, [-length, -2, length, -1, length - 2, 4, -length, 3], '#0a1025a8');
    path(c, [-length, -3, length, -2, length - 5, 0, length - 2, 2, -length, 1],
      wood ? '#80533b' : '#455269');
    path(c, [-length, 1, -length, -3, length, -2], null, wood ? '#db985e' : '#8799aa', 1);
    c.restore();
  }
  c.restore();
}

// Baked into the 3D floor once per map. Use a small tile for the fine grain,
// with broader, non-repeating light and shade anchored to the world.
export function daylight(c: Brush, span: number) {
  const tile = c.canvas.ownerDocument.createElement('canvas');
  tile.width = tile.height = 151;
  const noise = tile.getContext('2d');
  if (noise && !noise.isContextLost?.()) {
    const grain = noise.createImageData(tile.width, tile.height);
    let seed = 917;
    for (let i = 0; i < grain.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const value = seed >>> 24;
      const bright = value > 163;
      grain.data[i] = grain.data[i + 1] = grain.data[i + 2] = bright ? 207 : 12;
      grain.data[i + 3] = Math.abs(value - 163) * (bright ? .1 : .18);
    }
    noise.putImageData(grain, 0, 0);
    const pattern = c.createPattern(tile, 'repeat');
    if (pattern) {
      c.fillStyle = pattern;
      c.fillRect(0, 0, span, span);
    }
  }
  for (let i = 0; i < 48; i++) {
    const x = span * ((i * 73) % 97) / 97, y = span * ((i * 31) % 89) / 89;
    const size = 394 + i % 5 * 70;
    const sky = c.createRadialGradient(x, y, 0, x, y, size);
    const tint = i % 3 ? '#0b1636' : '#ffdfac';
    sky.addColorStop(0, tint + (i % 3 ? '35' : '16'));
    sky.addColorStop(1, tint + '00');
    rect(c, x - size, y - size, size * 2, size * 2, sky);
  }
}
