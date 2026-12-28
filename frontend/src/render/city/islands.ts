import {
  water,
  footways,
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
import { seatRadius } from '../../../../shared/city/match';
import { groundScale as g, groundSkew as k, skewGround, upright } from '../projection';
export const team = ['#44dbff', '#ff7564'],
  deep = ['#1269ac', '#bd3940'],
  gold = '#ffdc8a',
  ink = '#162b43';
type C = CanvasRenderingContext2D;
export function paint(c: C, color: string, width = 0) {
  if (width) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  } else {
    c.fillStyle = color;
    c.fill();
  }
}
export function circle(c: C, x: number, y: number, r: number, color: string, w = 0) {
  c.beginPath();
  c.arc(x, y, r, 0, 2 * Math.PI);
  paint(c, color, w);
}
export function rect(c: C, x: number, y: number, w: number, h: number, color: string, r = 0) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  paint(c, color);
}
export function path(c: C, pts: number[], color: string, w = 0) {
  c.beginPath();
  for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  paint(c, color, w);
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
  c.strokeStyle = '#12233cef';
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
function background(c: C, mode: number) {
  let seed = 47;
  const rand = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296;
  const sea = c.createRadialGradient(midX, mid, 10, midX, mid, 2400);
  sea.addColorStop(0, '#238f9b');
  sea.addColorStop(0.49, '#145273');
  sea.addColorStop(1, '#0b1a37');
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
      [37, '#b18754'],
      [30, '#273e55'],
      [16, '#527088'],
      [7, '#dfb875'],
      [0, '#709481'],
    ] as const)
      rect(c, x, dy, L, H, color, 38);
    c.save();
    c.clip();
    for (let i = 0; i < 7800; i++) {
      const a = x + rand() * L,
        b = rand() * H;
      circle(c, a, b, rand() * 10, rand() < 0.5 ? '#c8d78d33' : '#12484921');
    }
    for (let i = 0; i < 26; i++)
      for (let h = 0; h < 17; h++) {
        const a = x + h * 73,
          b = i * 74;
        const road =
          lanes.some((y) => Math.abs(y - b - 37) < 146) ||
          [180, 458, 882, 1140].some((px) => Math.abs(face(j, px) - a - 37) < 63) ||
          Math.abs(b + 37 - mid) < 70;
        if (road) {
          rect(c, a, b, 73, 74, '#62777a', 6);
          rect(c, a + 1, b, 71, 71, '#fcf3ce', 6);
          rect(c, a + 1, b + 3, 71, 68, ['#c5c7ad', '#d4ccb0', '#c5c8b6', '#d9d4b9'][Math.floor(rand() * 4)], 6);
          for (let n = 0; n < 4; n++) circle(c, a + rand() * 66, b + rand() * 65, rand() * 3, '#91795223');
        }
      }
    for (const y of lanes) {
      for (const sign of [-1, 1]) {
        const b = y + sign * halfDeck;
        path(c, [x, b, x + L, b], ink + '66', 10);
        path(c, [x, b, x + L, b], gold, 3);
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
        rect(c, a, b - 4, 54, 18, '#94a6a1', 4);
        rect(c, a + 5, b, 44, 4, '#cbd9bd');
      }
    }
    c.restore();
    // Vary the height and hue of the foliage on the rim.
    for (let i = 0; i < 105; i++) {
      const a = x + 16 + rand() * (L - 32),
        b = (i % 2 ? H : 0) + rand() * 27 - 14;
      if (Math.abs(a - face(j, canal)) < canalWidth / 2) continue;
      const r = rand() * 24 + 13;
      circle(c, a + 3, b + 4, r + 2, '#163a47');
      circle(c, a, b - 4, r, '#19695f');
      circle(c, a - r * 0.16, b - 10, r * 0.83, i % 4 ? '#389677' : '#77a958');
      circle(c, a - r * 0.24, b - r * 0.5 - 10, r * 0.5, i % 4 ? '#76bc80' : '#bed477');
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
      for (let y = v; y < v + o.h - 10; y += 50) rect(c, x - 3, y, 22, Math.min(47, v + o.h - y), '#a9b5ab', 4);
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
    for (let i = 0; i < 155; i++) {
      const x = b.x + (rand() - 0.5) * b.w,
        y = b.y + (rand() - 0.5) * b.h;
      path(
        c,
        [x - 7, y, x - 10 + rand() * 24, y - rand() * 30 - 6, x + 7, y],
        ['#398864', '#75bd60', '#a5d46a', '#4ca967'][i % 4],
      );
    }
  }
  for (const gate of gates) disc(c, gate.x, gate.y, seatRadius, team[gate.team]);
  for (const p of prisons) {
    disc(c, p.x, p.y, seatRadius, '#ffc864');
    rect(c, p.x - 19, p.y - 8, 38, 28, gold, 4);
    circle(c, p.x, p.y - 12, 12, gold, 6);
    circle(c, p.x, p.y + 5, 5, ink);
  }
  bridge(c, mode, false);
}
export function bridge(c: C, mode: number, preview: boolean) {
  c.save();
  for (const lane of [0, 1]) {
    const route = (d: number) => [L, L + (R - L) / 3, R - (R - L) / 3, R].flatMap((x) => [x, rail(mode, lane, x) + d]);
    if (preview) {
      c.setLineDash([15, 15]);
      path(c, route(0), '#ffef82', 7);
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
      c.translate(-dy * k, dy);
      path(c, outline(0), color);
      c.restore();
    }
    for (let i = 0; i < 42; i++) {
      const a = L + (i * (R - L)) / 42,
        b = a + (R - L) / 42 - 2,
        y = rail(mode, lane, a),
        z = rail(mode, lane, b),
        r = halfDeck - 5;
      path(c, [a, y - r, b, z - r, b, z + r, a, y + r], ['#b5865b', '#c79766', '#dbad78', '#ce9965'][i % 4]);
      path(c, [a, y - r, a, y + r], '#f2d198', 2);
      for (const d of [-halfDeck + 14, halfDeck - 14]) circle(c, a + 12, y + d, 3, '#483c3a');
    }
    for (const d of [-1, 1]) {
      const edge = route(d * halfDeck);
      path(c, edge, ink, 15);
      path(c, edge, '#d39853', 8);
      path(c, edge, '#ffeb9a', 3);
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
export function scenery(mode: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 5020;
  canvas.height = 2360;
  const c = canvas.getContext('2d')!;
  c.translate(canvas.width / 2, canvas.height / 2);
  c.scale(1, g);
  skewGround(c);
  c.translate(-midX, -mid);
  background(c, mode);
  return canvas;
}
