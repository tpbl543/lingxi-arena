import {
  water,
  footways,
  footWidth,
  canal,
  canalWidth,
  H,
  L,
  R,
  mid,
  midX,
  lanes,
  gates,
  prisons,
  bushes,
  face,
  halfDeck,
  rail,
} from '../../../../shared/city/map';
import { circle as discPath, path as shape, TEAM_COLORS } from '../brush';
import { seatRadius } from '../../../../shared/city/match';
import { groundScale as g, groundSkew as k, skewGround, upright } from '../projection';
export const team = TEAM_COLORS,
  deep = ['#1269ac', '#bd3940'],
  gold = '#ffdc8a',
  ink = '#162b43';
type C = CanvasRenderingContext2D;
export function circle(c: C, x: number, y: number, r: number, color: string, w = 0) {
  discPath(c, x, y, r, w ? null : color, w ? color : null, w);
}
export function rect(c: C, x: number, y: number, w: number, h: number, color: string, r = 0) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = color;
  c.fill();
}
export function path(c: C, pts: number[], color: string, w = 0) {
  shape(c, pts, w ? null : color, w ? color : null, w);
}
export function text(c: C, x: number, y: number, msg: string, color = '#fff', size = 19) {
  c.save();
  c.translate(x, y);
  upright(c);
  c.scale(1, 1 / g);
  c.font = '900 ' + size + 'px "Noto Sans CJK SC", sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineWidth = 5;
  c.strokeStyle = '#101010ef';
  c.strokeText(msg, 0, 0);
  c.fillStyle = color;
  c.fillText(msg, 0, 0);
  c.restore();
}
function disc(c: C, x: number, y: number, r: number, color: string) {
  circle(c, x, y, r, '#233950');
  circle(c, x, y, r - 3, gold, 3);
  circle(c, x, y, r - 10, color, 5);
  circle(c, x, y, r - 17, color + '44');
  for (let i = 0; i < 8; i++) {
    c.save();
    c.translate(x, y);
    c.rotate((i * Math.PI) / 4);
    path(c, [-7, r - 5, 0, r - 20, 7, r - 5], gold);
    c.restore();
  }
}
function background(c: C) {
  let seed = 47;
  const rand = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296;
  const sea = c.createRadialGradient(midX, mid, 10, midX, mid, 2400);
  sea.addColorStop(0, '#16697e');
  sea.addColorStop(0.49, '#103853');
  sea.addColorStop(1, '#09182f');
  c.fillStyle = sea;
  c.fillRect(-1800, -1800, 7400, 5700);
  for (let i = 0; i < 9400; i++) {
    const x = rand() * 6000 - 1200,
      y = rand() * 3500 - 800;
    path(c, [x, y, x + rand() * 26, y - 3, x + rand() * 56, y], rand() < 0.75 ? '#83f5ef1d' : '#022f4828', rand() * 4);
  }
  for (const r of [192, 211, 270, 277, 380]) circle(c, midX, mid, r, '#98ffdd40', 2);
  for (let i = 0; i < 48; i++) {
    c.save();
    c.translate(midX, mid);
    c.rotate((i * Math.PI) / 24);
    path(c, [0, 220, 0, i % 3 === 0 ? 265 : 236], '#c5ffe678', 4);
    c.restore();
  }
  for (let j = 0; j < 2; j++) {
    const x = face(j, L / 2) - L / 2;
    rect(c, x - 8, -4, L + 16, H + 108, '#083050aa', 52);
    for (let i = 0; i < 200; i++) {
      const px = x + rand() * L,
        py = H - 20;
      const h = rand() * 60 + 35;
      rect(c, px - 32, py, 46, h, '#123349', 9);
      rect(c, px - 27, py, 31, h, '#356079', 8);
    }
    for (const [dy, color] of [
      [50, '#253b57'],
      [37, '#365b78'],
      [30, '#273e55'],
      [16, '#527088'],
      [7, '#5c89a7'],
      [0, '#243851'],
    ] as const)
      rect(c, x, dy, L, H, color, 38);
    c.save();
    c.clip();
    const tile = 148;
    for (let i = 0; i < Math.ceil(H / tile); i++)
      for (let j = 0; j < Math.ceil(L / tile); j++) {
        const a = x + j * tile, b = i * tile;
        rect(c, a, b, tile, tile, '#182b45', 6);
        rect(c, a + 2, b + 2, tile - 4, tile - 4, '#59789b', 5);
        rect(c, a + 2, b + 3, tile - 4, tile - 5, ['#273d5b', '#253b59', '#2a405e'][Math.floor(rand() * 3)], 5);
        for (const dx of [10, tile - 10])
          for (const dy of [10, tile - 10]) circle(c, a + dx, b + dy, 1.6, '#6c8ca366');
        if ((i + j) % 4 === 1) {
          for (let dy = 0; dy < 4; dy++) rect(c, a + 20, b + 24 + 5 * dy, 32, 2, '#142b4770');
          rect(c, a + 62, b + tile - 12, 24, 3, '#7191ab55');
        }
      }
    for (const px of [180, 470, 890, 1140])
      rect(c, face(j, px) - 68, 0, 136, H, '#141f3480');
    rect(c, x, mid - footWidth / 2, L, footWidth, '#17243ba8');
    for (const y of lanes) {
      const lane = y === lanes[0] ? '上路' : '下路';
      rect(c, x, y - halfDeck, L, halfDeck * 2, '#141f36c2');
      rect(c, x, y - halfDeck + 8, L, 20, '#0d172944');
      text(c, face(j, 710), y - 53, lane, '#aec9e17a', 25);
      for (let a = 310; a < L; a += 126) {
        const px = face(j, a), d = j ? -1 : 1;
        path(c, [px, y - 13, px + d * 13, y, px, y + 13], team[j] + '63', 4);
      }

      for (const sign of [-1, 1]) {
        const b = y + sign * halfDeck;
        path(c, [x, b, x + L, b], '#93b2d655', 6);
        path(c, [x, b, x + L, b], team[j] + '80', 1.5);
      }
      for (let i = 0; i < 3; i++) {
        const a = face(j, 1130 + i * 26),
          dx = j ? -14 : 14;
        path(c, [a, y - 18, a + dx, y, a, y + 18], deep[j] + '99', 8);
      }
    }
    for (let i = 0; i < 22; i++) {
      const a = x + 5 + i * 57;
      for (const b of [1, H - 22]) {
        rect(c, a, b, 54, 21, '#486273', 4);
        rect(c, a, b - 4, 54, 18, '#51728a', 4);
        rect(c, a + 5, b, 44, 4, '#86a8bb');
      }
    }
    c.restore();
    // Vary the height and hue of the foliage on the rim.
    for (let i = 0; i < 46; i++) {
      const a = x + 16 + rand() * (L - 32),
        b = (i % 2 ? H : 0) + rand() * 27 - 14;
      if (Math.abs(a - face(j, canal)) < canalWidth / 2) continue;
      const r = rand() * 24 + 13;
      circle(c, a + 3, b + 4, r + 2, '#163a47');
      circle(c, a, b - 4, r, '#19695f');
      circle(c, a - r * 0.16, b - 10, r * 0.83, i % 4 ? '#389677' : '#4c9270');
      circle(c, a - r * 0.24, b - r * 0.5 - 10, r * 0.5, i % 4 ? '#76bc80' : '#66b78b');
      for (let z = 0; z < 3; z++) circle(c, a + rand() * r, b - r * 0.5, rand() * 4 + 2, i % 5 ? '#dce686' : '#ff9d88');
    }
  }
  for (const o of water) {
    const u = o.x - o.w / 2,
      v = o.y - o.h / 2;
    const w = c.createLinearGradient(u, 0, u + o.w, 0);
    w.addColorStop(0, '#0c3c56');
    w.addColorStop(0.36, '#168899');
    w.addColorStop(0.93, '#2895a8');
    w.addColorStop(1, '#205369');
    c.fillStyle = w;
    c.fillRect(u, v, o.w, o.h);
    for (let i = 0; i < 120; i++) {
      const x = u + 5 + rand() * (o.w - 37),
        y = v + rand() * o.h;
      path(c, [x, y, x + 13, y - 3, x + 30, y], '#c5fff952', 2);
    }
    for (const x of [u - 9, u + o.w - 6]) {
      rect(c, x, v, 16, o.h, ink);
      for (let y = v; y < v + o.h - 10; y += 50) rect(c, x - 3, y, 22, Math.min(47, v + o.h - y), '#476683', 4);
    }
    rect(c, u, v, o.w, 20, ink + 'aa');
  }
  for (const o of footways) {
    for (let x = o.x - o.w / 2; x < o.x + o.w / 2; x += 16) rect(c, x, o.y - o.h / 2, 14, o.h, '#ac754b', 2);
    for (const y of [-1, 1]) rect(c, o.x - o.w / 2, o.y + (y * o.h) / 2 - 5, o.w, 10, gold);
    text(c, o.x, o.y, '步行栈道', '#fff2ca', 21);
  }
  for (let j = 0; j < 2; j++) {
    for (const y of [mid - 276, mid + 276]) {
      const x = face(j, 706);
      // Water lilies and floating brass buoys in the sluices.
      for (let i = 0; i < 14; i++) {
        const px = x + rand() * 84 - 42,
          py = y + rand() * 110 - 55;
        circle(c, px, py, 10, '#165b60');
        circle(c, px, py - 4, 9, '#5dae72');
        if (i % 4 === 0) circle(c, px, py - 6, 5, '#fff3cc');
      }
    }
    for (const y of [mid, 125, 1760]) {
      const x = face(j, y === mid ? 460 : 692 - 340);
      circle(c, x, y, 86, '#eacb834c', 4);
      circle(c, x, y, 74, '#40565a40', 5);
      for (let i = 0; i < 8; i++) {
        c.save();
        c.translate(x, y);
        c.rotate((i * Math.PI) / 4);
        path(c, [0, -70, 11, -12, 0, 0, -11, -12], '#37607266');
        path(c, [0, -70, 11, -12, 0, 0], '#fff8c77a');
        c.restore();
      }
    }
  }
  for (const b of bushes) {
    rect(c, b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, '#255948', 20);
    rect(c, b.x - b.w / 2 + 3, b.y - b.h / 2 + 3, b.w - 6, b.h - 6, '#1c483d', 16);
  }
  for (const gate of gates) disc(c, gate.x, gate.y, seatRadius, team[gate.team]);
  for (const p of prisons) {
    disc(c, p.x, p.y, seatRadius, '#ffc864');
    rect(c, p.x - 19, p.y - 8, 38, 28, gold, 4);
    circle(c, p.x, p.y - 12, 12, gold, 6);
    circle(c, p.x, p.y + 5, 5, ink);
  }
}
export function bridge(c: C, mode: number, preview: boolean, wire = false) {
  c.save();
  for (const lane of [0, 1]) {
    const route = (d: number) => [L, L + (R - L) / 3, R - (R - L) / 3, R].flatMap((x) => [x, rail(mode, lane, x) + d]);
    if (preview) {
      c.setLineDash([15, 15]);
      path(c, route(0), wire ? '#111' : '#ffef82', 7);
      continue;
    }
    const outline = (dy: number) => [
      ...route(dy - halfDeck),
      ...[R, R - (R - L) / 3, L + (R - L) / 3, L].flatMap((x) => [x, rail(mode, lane, x) + dy + halfDeck]),
    ];
    for (const [dy, color] of [
      [63, '#05284188'],
      [39, '#102b44'],
      [31, '#3a5161'],
      [16, '#bf9253'],
      [10, '#293f50'],
      [0, '#3e3541'],
    ] as const) {
      c.save();
      c.translate(dy * k, dy);
      path(c, outline(0), color);
      c.restore();
    }
    for (let i = 0; i < 42; i++) {
      const a = L + (i * (R - L)) / 42,
        b = a + (R - L) / 42 - 2,
        y = rail(mode, lane, a),
        z = rail(mode, lane, b),
        r = halfDeck - 5;
      path(c, [a, y - r, b, z - r, b, z + r, a, y + r], ['#49627e', '#526e86', '#4f6985', '#56738d'][i % 4]);
      path(c, [a, y - r, a, y + r], '#b7d7ed80', 2);
      if (i % 3 === 0) path(c, [a, y, b, z], '#e7c779b8', 3);
      if (i % 5 === 0) {
        for (const j of [-1, 1]) {
          const dx = j * (b - a) * .43;
          const mx = (a + b) / 2 + dx, my = rail(mode, lane, mx);
          path(c, [mx - dx, my - 10, mx, my, mx - dx, my + 10], '#d1eeff77', 3);
        }
      }
      for (const d of [-halfDeck + 14, halfDeck - 14]) circle(c, a + 12, y + d, 3, '#182d46');
    }
    for (const d of [-1, 1]) {
      const edge = route(d * halfDeck);
      path(c, edge, ink, 15);
      path(c, edge, '#84a5be', 8);
      path(c, edge, '#18253d', 5);
      c.setLineDash([12, 12]);
      path(c, edge, '#ffd05b', 5);
      c.setLineDash([]);
      for (const x of [L + 8, R - 8]) {
        const y = rail(mode, lane, x) + d * halfDeck;
        circle(c, x, y, 19, ink);
        circle(c, x - 4, y - 15, 16, '#8e6137');
        circle(c, x - 4, y - 19, 13, gold);
        circle(c, x - 5, y - 23, 8, team[Number(x > midX)]);
      }
    }
  }
  if (mode === 2 && !preview) {
    for (const x of [L + (R - L) / 3, R - (R - L) / 3]) disc(c, x, mid, 48, gold);
  }
  c.restore();
}
function tile(width: number, height: number, paint: (c: C) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d')!;
  c.save();
  c.translate(canvas.width / 2, canvas.height / 2);
  c.scale(1, g);
  skewGround(c);
  c.translate(-midX, -mid);
  paint(c);
  c.restore();
  return canvas;
}

// The current bridge is a small separate layer. Changing course must not
// recreate the two banks or allocate another full map on a phone.
export function scenery() {
  const sea = tile(5020, 2360, background);
  const ctx = sea.getContext('2d')!;
  const edge = '#0a1c32';
  for (const side of [true, false]) {
    const gradient = ctx.createLinearGradient(0, 0, side ? sea.width : 0, side ? 0 : sea.height);
    gradient.addColorStop(0, edge);
    gradient.addColorStop(.13, edge + '00');
    gradient.addColorStop(.87, edge + '00');
    gradient.addColorStop(1, edge);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, sea.width, sea.height);
  }
  let last = -1;
  let deck: HTMLCanvasElement;
  return (c: C, mode: number) => {
    if (mode !== last) {
      deck = tile(1620, 1140, target => bridge(target, mode, false));
      last = mode;
    }
    c.drawImage(sea, -sea.width / 2, -sea.height / 2);
    c.drawImage(deck, -deck.width / 2, -deck.height / 2);
  };
}
