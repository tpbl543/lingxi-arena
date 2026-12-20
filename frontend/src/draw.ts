import { UDON, copies, exchange, reach, stationPose, tint } from '../../shared/doubles.ts';
import { WORLD, laneY, HALF, gate, arenas, CENTER, layout, spawns } from '../../shared/maps.ts';
import {
  offset,
  lanes,
  laneHeight,
  polar,
  clamp,
  towerPack,
  distance,
  spectatorSpeed,
  minionRules,
  angle,
  closest,
  touchRect,
} from '../../shared/battle.ts';
import { undercover } from '../../shared/undercover.ts';
import { paintPortrait } from './portraits.ts';
import { windupSeconds, equipment } from '../../shared/tactics.ts';
import { keyLabel, $, keyGroup } from './app.ts';
import { POWERS, LEVELS } from '../../shared/powers.ts';
import { paintFreight, freightHud } from './freight-ui.ts';
import { route, marketAt, garageAt } from '../../shared/freight.ts';
import { paintCase, caseHud } from './case-ui.ts';
// 预渲染静态街道。掩体、角色、技能与 HUD 每帧单独绘制。
const LIME = '#dbff46',
  INK = '#0c0f20',
  WHITE = '#f3f6ff';
import type { Battle, Point, Entity, Fighter } from '../../shared/battle.ts';
import type { Mode } from '../../shared/protocol.ts';
const TAU = Math.PI * 2;
function rect(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string | CanvasGradient,
) {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
}
function path(
  c: CanvasRenderingContext2D,
  points: number[],
  color: string | null,
  stroke?: string | null,
  width = 1,
) {
  c.beginPath();
  c.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
  if (color) {
    c.closePath();
    c.fillStyle = color;
    c.fill();
  }
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = width;
    c.stroke();
  }
}
function circle(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color?: string | null,
  stroke?: string | null,
  w = 1,
) {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  if (color) {
    c.fillStyle = color;
    c.fill();
  }
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = w;
    c.stroke();
  }
}
function label(
  c: CanvasRenderingContext2D,
  str: string | number,
  x: number,
  y: number,
  size: number,
  color = WHITE,
  align: CanvasTextAlign = 'center',
  outline = 0,
) {
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.font = 'bold ' + size + 'px Arial,"Microsoft YaHei",sans-serif';
  if (outline) {
    c.lineWidth = outline;
    c.strokeStyle = INK;
    c.strokeText(String(str), x, y);
  }
  c.fillStyle = color;
  c.fillText(String(str), x, y);
}
function panel(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill = '#0b0e20ed',
  edge = '#535979',
) {
  path(c, [x, y, x + w - 9, y, x + w, y + 9, x + w, y + h, x + 8, y + h, x, y + h - 8], fill, edge);
}
function glow(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + '00');
  rect(c, x - r, y - r, r * 2, r * 2, g);
}
function city(c: CanvasRenderingContext2D) {
  rect(c, 0, 0, WORLD, WORLD, '#282e4a');
  for (let i = 0; i <= 9; i++)
    for (let j = 0; j < 9; j++) {
      c.save();
      c.translate(i * 432, j * 432);
      // 车道、斑马线、路面排水槽
      for (let k = 0; k < 4; k++) {
        c.rotate(Math.PI / 2);
        for (let a = 0; a < 3; a++) rect(c, 112 + a * 40, -2, 24, 4, '#8385a366');
        for (let a = 0; a < 7; a++) rect(c, 68, -49 + a * 15, 23, 8, '#9299b577');
        rect(c, 105, -59, 99, 3, '#b8bbd34d');
        rect(c, 118, -66, 36, 5, INK);
        for (let a = 0; a < 7; a++) rect(c, 120 + a * 5, -66, 2, 5, '#505678');
        path(c, [181, -25, 193, -32, 181, -39, 181, -35, 167, -35, 167, -29, 181, -29], '#868eac66');
      }
      c.restore();
    }
  for (let i = 0; i < 9; i++)
    for (let j = 0; j < 9; j++) {
      c.save();
      c.translate(i * 432 + 216, j * 432 + 216);
      panel(c, -148, -143, 296, 297, '#141a32', '#191d35');
      panel(c, -148, -148, 296, 295, '#515977', '#8f9ab4');
      for (let x = -4; x < 4; x++)
        for (let y = -4; y < 4; y++) rect(c, x * 36, y * 36, 35, 35, (x + y) % 2 ? '#424a6a' : '#404866');
      if (i === 4 && j === 4) {
        for (let r of [138, 128, 86, 70]) circle(c, 0, 0, r, null, '#858bb1', 3);
        for (let a = 0; a < 12; a++) {
          c.rotate(TAU / 12);
          rect(c, -4, 95, 8, 26, '#9983dc');
        }
        path(c, [-54, 17, 5, -63, -2, -18, 50, -18, -14, 64, -1, 17], '#7683ab');
      } else {
        for (let n = 0; n < 4; n++) {
          c.rotate(Math.PI / 2);
          rect(c, -84, -148, 168, 4, '#98a5be');
          for (let k = 0; k < 6; k++) rect(c, 80 + k * 10, -148, 6, 5, '#ffd86a');
        }
        // 花坛
        const px = (i + j) % 2 ? 44 : -118,
          py = 123;
        rect(c, px - 3, py - 13, 79, 25, '#212941');
        rect(c, px, py - 16, 73, 23, '#8891b1');
        for (let k = 0; k < 6; k++) {
          circle(c, px + 6 + k * 12, py - 8, 12, '#184455');
          circle(c, px + 6 + k * 12, py - 13, 10, k % 2 ? '#258475' : '#2d756f');
          circle(c, px + 3 + k * 12, py - 17, 5, '#50aa85');
        }
        label(c, '0' + (((i * 5 + j) % 9) + 1), -95, 102, 26, '#b8bfda55');
      }
      c.restore();
    }
}
function routePoints(id: number, lane: number) {
  const y = laneY(id, lane);
  return [145, HALF, gate, y, WORLD - gate, y, WORLD - 145, HALF];
}
const spectrum = ['#ff80a7', '#ffc872', '#fdf19d', '#62e5c1', '#76bcff', '#c19eff'];
function emblem(c: CanvasRenderingContext2D, id: number, x: number, y: number, r: number) {
  c.save();
  c.translate(x, y);
  c.scale(r / 100, r / 100);
  const color = arenas[id].color;
  circle(c, 0, 0, 98, '#0b14277a', color + '80', 3);
  circle(c, 0, 0, 86, null, color + '66', 2);
  const n = [0, 8, 6, 3, 12, 12, 6, 8][id];
  for (let i = 0; i < n; i++) {
    if (id === 1) {
      const d = i % 2 ? 56 : 86;
      path(c, [0, -d, -15, -13, 0, 0], '#ffc875aa');
      path(c, [0, -d, 15, -13, 0, 0], '#ffedc452');
      circle(c, 0, -96, 4, '#f9d487');
    } else if (id === 2) {
      path(c, [0, -82, 38, -47, 18, -16, -29, -28], '#e38f7f88', '#ffc98baa', 2);
      path(c, [0, -82, -29, -28, 8, -44], '#ffdf9566');
    } else if (id === 3) {
      c.beginPath();
      c.arc(0, 0, 52, -2.05, -1.09);
      c.strokeStyle = '#cee85b99';
      c.lineWidth = 54;
      c.stroke();
    } else if (id === 5) {
      rect(c, -3, -84, 6, i % 3 ? 10 : 24, color);
      if (i === 0 || i === 4) path(c, [0, 0, 0, i ? -61 : -45], null, '#fff4a9', 6);
    } else if (id === 6) {
      path(c, [-16, -22, 0, -84, 16, -22, 0, -36], '#df6175', '#ffc983', 3);
    } else if (id === 7) {
      c.beginPath();
      c.ellipse(0, -53, 13, 32, 0.3, 0, TAU);
      c.fillStyle = i % 2 ? '#b2d776a1' : '#50c994bf';
      c.fill();
    } else {
      const tint = spectrum[i % 6];
      path(c, [0, 0, 0, -80], null, tint + '88', 3);
      circle(c, 0, -78, 10, tint + 'cf', '#ffe6cc88', 2);
    }
    c.rotate(TAU / n);
  }
  circle(c, 0, 0, 14, color + 'be', '#121329', 4);
  c.restore();
}
function terrain(c: CanvasRenderingContext2D, id: number) {
  const a = arenas[id];
  rect(c, 0, 0, WORLD, WORLD, a.floor);
  if (id === 1) {
    // 甲板、铆钉和舷侧的浪花。
    for (let y = 0; y < WORLD; y += 36) {
      rect(c, 0, y, WORLD, 34, y % 72 ? '#34505a' : '#304852');
      rect(c, 0, y, WORLD, 2, '#99b7ab38');
      for (let x = (y * 7) % 468; x < WORLD; x += 468) {
        rect(c, x, y, 2, 36, '#142639');
        for (const dx of [-7, 8]) circle(c, x + dx, y + 17, 3, '#173246', '#cbb78d66');
        rect(c, x + 28, y + 9, 200, 2, '#151c323d');
      }
    }
    for (const y of [0, WORLD - 116]) {
      rect(c, 0, y, WORLD, 116, '#124253');
      for (let x = 0; x < WORLD; x += 80) {
        for (let j = 0; j < 3; j++) {
          const px = x + j * 13,
            py = y + 25 + j * 29;
          path(c, [px, py, px + 16, py - 7, px + 34, py, px + 53, py - 7], null, '#43d6dc58', 4);
        }
        circle(c, x, y ? y : 116, 9, '#ffd07b', INK, 3);
      }
      rect(c, 0, y || 116, WORLD, 4, '#e1b87b');
    }
  } else if (id === 2) {
    for (let i = 0; i < WORLD / 48; i++) {
      const line = [];
      for (let x = -10; x < WORLD + 60; x += 42)
        line.push(x, i * 48 + Math.sin(i * 0.44 + x / 161) * 34 + Math.cos(x / 84) * 13);
      path(c, line, null, i % 5 ? '#ffc07816' : '#391e3038', i % 5 ? 4 : 26);
    }
    for (let i = 0; i < 420; i++) {
      const x = (i * 1039) % WORLD,
        y = (i * i * 67) % WORLD;
      path(c, [x, y, x + 9, y - 8, x + 19, y - 3, x + 11, y + 3], '#e59f6966', '#331e3077', 2);
      rect(c, x + 22, y, 6, 4, '#efb47856');
    }
  } else if (id === 3) {
    for (let x = 0; x < WORLD; x += 126)
      for (let y = 0; y < WORLD; y += 126) {
        panel(c, x + 2, y + 2, 122, 122, '#2c3a40', '#455257');
        rect(c, x + 9, y + 9, 5, 5, '#8eada0');
        rect(c, x + 109, y + 109, 5, 5, '#8eada0');
        if ((x + y) % 504 === 0) for (let i = 0; i < 6; i++) rect(c, x + 32, y + 34 + i * 10, 62, 6, '#192832');
      }
    for (const x of [490, HALF, WORLD - 490]) {
      for (let y = 0; y < WORLD; y += 56)
        path(c, [x - 18, y, x + 18, y + 18, x + 18, y + 45, x - 18, y + 27], '#c0de6633');
      for (const y of [620, HALF, WORLD - 620]) glow(c, x, y, 380, '#a7e94744');
    }
  } else if (id === 8) {
    // 椎罗地宫：坍塌的宫殿石砖、断裂地纹、蔓生藤根与残存祭坛。
    for (let y = 0; y < WORLD; y += 108) {
      for (let x = 0; x < WORLD; x += 108) {
        const shade = ((x / 108 + y / 108) % 2) ? '#48584a' : '#394b41';
        rect(c, x + 2, y + 2, 104, 104, shade);
        path(c, [x + 8, y + 17, x + 44, y + 11, x + 90, y + 25], null, '#b7c79a38', 3);
        path(c, [x + 18, y + 92, x + 36, y + 65, x + 54, y + 76, x + 84, y + 42], null, '#92c17a33', 4);
        if ((x * 3 + y) % 432 === 0) {
          circle(c, x + 54, y + 54, 17, '#29392e', '#b4a77a88', 3);
          circle(c, x + 54, y + 54, 5, '#c7b783aa');
        }
      }
    }
    c.save();
    c.translate(HALF, HALF);
    for (const r of [310, 680, 1080, 1510]) {
      circle(c, 0, 0, r, null, '#d0c18b48', 9);
      circle(c, 0, 0, r - 18, null, '#162a2377', 3);
      for (let j = 0; j < 24; j++) {
        const a = (j * TAU) / 24;
        const inner = r - 28, outer = r + 28;
        path(c, [Math.cos(a) * inner, Math.sin(a) * inner, Math.cos(a) * outer, Math.sin(a) * outer], null, '#9bc58a66', 5);
      }
    }
    for (let j = 0; j < 12; j++) {
      const a = (j * TAU) / 12;
      const x = Math.cos(a) * 1740, y = Math.sin(a) * 1740;
      circle(c, x, y, 54, '#28382d', '#c5b98b99', 5);
      circle(c, x, y, 12, '#b7d69a88');
    }
    c.restore();
    for (let y = 420; y < WORLD; y += 390)
      for (let x = 420; x < WORLD; x += 390)
        if ((x + y) % 780 === 0) {
          circle(c, x, y, 26, '#263a2f', '#b7c79a88', 4);
          path(c, [x - 13, y, x, y - 17, x + 13, y, x, y + 17, x - 13, y], null, '#b9d99b99', 3);
        }
  } else if (id >= 5) {
    for (let x = 0; x < WORLD; x += 216)
      for (let y = 0; y < WORLD; y += 216) {
        if (id === 5) {
          panel(c, x + 2, y + 2, 212, 212, '#263e5f', '#385476');
          for (let j = 0; j < 4; j++) rect(c, x + j * 54, y, 2, 216, '#1e304d77');
          if ((x + y) % 864 === 0) label(c, '月 鹿', x + 108, y + 108, 22, '#98d6ed55');
        } else if (id === 6) {
          for (let j = 0; j < 3; j++) panel(c, x + (j % 2) * 108, y + j * 72, 210, 67, '#512739', '#803e4566');
          path(c, [x, y + 108, x + 108, y, x + 216, y + 108, x + 108, y + 216, x, y + 108], null, '#f5ac5844', 3);
        } else {
          for (let j = 0; j < 7; j++) {
            const px = x + ((j * 41 + y / 3) % 216),
              py = y + ((x / 2 + j * 99) % 216);
            circle(c, px, py, 18 + j * 4, j % 2 ? '#85c59117' : '#04192d23');
            path(c, [px, py, px + 22, py - 12, px + 12, py + 2], '#abe87539');
          }
        }
      }
    for (const size of [560, 1230, 1660]) {
      c.strokeStyle = a.color + '42';
      c.lineWidth = 6;
      if (id === 7) circle(c, HALF, HALF, size, null, c.strokeStyle, 6);
      else c.strokeRect(HALF - size, HALF - size, 2 * size, 2 * size);
    }
  } else {
    c.save();
    c.translate(HALF, HALF);
    for (let i = 0; i < 24; i++) {
      c.rotate(TAU / 24);
      path(c, [0, 0, -380, -2860, 380, -2860], spectrum[i % 6] + '18');
      rect(c, -2, 0, 4, 2200, '#ffd7f725');
      for (let r = 270; r < 2780; r += 72) circle(c, 0, r, 5, spectrum[i % 6] + '99');
    }
    for (const r of [360, 740, 1130, 1460, 1800]) {
      circle(c, 0, 0, r, null, '#170f3055', 114);
      for (const d of [-1, 1]) circle(c, 0, 0, r + d * 57, null, '#d19dfb55', 5);
    }
    c.restore();
  }
  emblem(c, id, HALF, HALF, 208);
  for (let i = 0; i < 8; i++) {
    const p = offset(CENTER, (i * Math.PI) / 4, i % 2 ? 1360 : 1110);
    emblem(c, id, p.x, p.y, 102);
  }
}
function paintFloor(c: CanvasRenderingContext2D, id: number, mode: Mode) {
  if (id) terrain(c, id);
  else city(c);
  if (mode === 'tower') {
    c.lineJoin = 'round';
    for (const lane of lanes) {
      const road = routePoints(id, lane);
      const y = laneY(id, lane);
      path(c, road, null, '#c0dffc55', 202);
      path(c, road, null, '#161d37c9', 192);
      for (let x = gate; x <= WORLD - gate; x += 142) {
        const d = x < HALF ? 1 : -1;
        path(c, [x, y - 14, x + d * 14, y, x, y + 14], null, TEAM_COLORS[d === 1 ? 0 : 1] + '88', 5);
      }
      for (const x of [500, WORLD - 500, HALF])
        label(c, ['上路', '中路', '下路'][lane], x, laneHeight(id, lane, x) - 52, 27, '#dbeafd9c');
    }
  }
  c.strokeStyle = arenas[id].color;
  c.lineWidth = 11;
  c.strokeRect(0, 0, WORLD, WORLD);
}
function mapPreview(tile: HTMLCanvasElement, id: number, mode: Mode) {
  const c = tile.getContext('2d')!;
  const unit = tile.width / WORLD;
  const { blocks, sites, camps, brush, stations } = layout(id, mode);
  c.scale(unit, unit);
  paintFloor(c, id, mode);
  for (const b of blocks) rect(c, b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, arenas[id].color);
  for (const g of brush) circle(c, g.x, g.y, 85, '#5fb38f');
  for (const u of camps) circle(c, u.x, u.y, 94, campColor(u), INK, 18);
  if (mode === 'bomb') {
    for (const p of sites) label(c, p.label, p.x, p.y, 440, '#ffe17c', 'center', 98);
  } else if (mode === 'tower') {
    for (const lane of lanes) path(c, routePoints(id, lane), null, WHITE, 38);
    for (const team of [0, 1]) circle(c, team ? WORLD - 160 : 160, HALF, 138, TEAM_COLORS[team]);
  } else if (mode === 'freight') {
    for (const lane of [0, 1]) {
      const { from, to } = route(lane, id);
      path(c, [from.x,from.y,to.x,to.y], null, WHITE, 27);
      circle(c, from.x, from.y, 115, '#ffd878', INK, 20);
      circle(c, to.x, to.y, 115, TEAM_COLORS[0], INK, 20);
    }
    const market = marketAt(id), garage = garageAt(id);
    circle(c, market.x, market.y, 130, TEAM_COLORS[1], INK, 20);
    circle(c, garage.x, garage.y, 130, TEAM_COLORS[2], INK, 20);
  } else if (mode === 'spy') {
    for (const p of undercover.sites(id, stations, CENTER)) circle(c, p.x, p.y, 99, '#ffda74', INK, 28);
    circle(c, HALF, HALF, 155, '#d5aaff', INK, 30);
  } else {
    for (const p of spawns) circle(c, p.x, p.y, 83, WHITE, INK, 34);
  }
}
function themedBlock(c: CanvasRenderingContext2D, b: Entity, id: number) {
  const { w, h, style } = b;
  const tint = id === 4 ? spectrum[style] : arenas[id].color;
  panel(c, 0, -10, w, h - 3, arenas[id].floor, tint + 'bb');
  rect(c, 0, h - 15, w, 15, '#151727');
  if (id === 8) {
    panel(c, 5, -6, w - 10, h - 16, '#7a8062', tint);
    for (let i = 12; i < w - 12; i += 30) {
      rect(c, i, 2, 3, h - 21, '#344d3977');
      rect(c, i + 8, h - 13, 8, 3, '#a5cf85aa');
    }
    for (const x of [14, w - 14]) for (const y of [12, h - 22]) circle(c, x, y, 5, '#c7b783', '#3c4937', 2);
    path(c, [w / 2, 0, w / 2 + 8, h / 2, w / 2, h - 12], null, '#a9c98a99', 3);
  } else if (id >= 5) {
    const roof = ['#426690', '#8f3848', '#36765c'][id - 5];
    panel(c, 5, -6, w - 10, h - 16, roof, tint);
    for (let i = 8; i < w - 11; i += 18) {
      rect(c, i, -3, 5, h - 23, '#14152f45');
      rect(c, i, h - 12, 10, 4, tint);
    }
    if (id === 7) for (let i = 12; i < w; i += 24) circle(c, i, 4, 11, '#83b765', '#185750', 3);
  } else if (id === 1) {
    for (let i = 5; i < w - 14; i += 19) {
      rect(c, i, -6, 17, h - 17, '#477579');
      rect(c, i, -6, 3, h - 17, '#77b1a5');
    }
    for (const y of [4, h - 27]) rect(c, 1, y, w - 2, 6, '#d5b77b');
    for (const x of [13, w - 22]) rect(c, x, -10, 9, h - 4, '#283347');
  } else if (id === 2) {
    path(c, [0, h - 19, 8, 4, w * 0.72, -12, w, 22, w - 8, h - 24], '#ac5941');
    path(c, [8, 4, w * 0.72, -12, w * 0.6, h * 0.6, 0, h - 19], '#cd7952');
    path(c, [8, 4, w * 0.72, -12, w - 15, 23, w * 0.44, h * 0.42], '#ecab72');
    path(c, [w * 0.6, h * 0.6, w - 15, 23, w, h - 12], '#82443b');
  } else if (id === 3) {
    for (let y = 0; y < h - 39; y += 38) {
      rect(c, 7, y, w - 14, 35, '#566460');
      rect(c, 7, y, w - 14, 4, '#89938a');
    }
    for (let x = 10; x < w - 14; x += 22)
      path(c, [x, h - 2, x + 9, h - 14, x + 19, h - 14, x + 10, h - 2], '#e0db78');
  } else {
    const dx = w / 10;
    for (let i = 0; i < 10; i++) {
      const x = i * dx;
      path(
        c,
        [x, -6, x + dx, -6, w / 2, h / 2, x + dx, h - 17, x, h - 17, w / 2, h / 2],
        i % 2 ? tint : '#f3e6cc',
      );
      circle(c, x + dx / 2, h - 8, 4, '#fff3b8');
    }
  }
  if (id !== 2) emblem(c, id, w / 2, h / 2 - 9, Math.min(w, h) * 0.26);
}
function block(c: CanvasRenderingContext2D, b: Entity, id: number) {
  const w = b.w,
    h = b.h;
  c.save();
  c.translate(b.x - w / 2, b.y - h / 2);
  if (!b.hp) {
    for (let i = 0; i < 14; i++)
      rect(
        c,
        (((i * 83) % 107) / 120) * w,
        (((i * 47) % 97) / 115) * h,
        5 + (i % 11),
        5 + (i % 6),
        i % 2 ? '#2a304a' : '#343953',
      );
    c.restore();
    return;
  }
  rect(c, 5, 7, w + 1, h + 3, '#090d245e');
  rect(c, -2, -2, w + 4, h + 4, '#10172d');
  if (b.type === 'ice') {
    rect(c, 0, -6, w, h, '#9aeafe');
    rect(c, 3, -2, w - 6, h - 9, '#4fbedf');
    path(c, [1, h - 7, w * 0.62, 0, w - 3, 0, w * 0.42, h - 7], '#ddfaff');
  } else if (b.type === 'barricade') {
    // 斜纹钢板与会掉落补给的木箱区分开。
    rect(c, 0, 0, w, h, '#272c3c');
    rect(c, 0, -7, w, h - 3, '#8591a4');
    rect(c, 4, -3, w - 8, h - 11, '#475366');
    for (let y = 13; y < h - 25; y += 24) {
      rect(c, 10, y, w - 20, 8, '#303949');
      rect(c, 10, y + 8, w - 20, 2, '#788499');
    }
    for (const y of [-3, h - 25]) {
      rect(c, 4, y, w - 8, 11, INK);
      for (let x = 5; x < w - 20; x += 18) path(c, [x, y + 11, x + 7, y, x + 15, y, x + 8, y + 11], '#ffce53');
    }
    for (const x of [8, w - 8]) for (const y of [13, h - 31]) circle(c, x, y, 3, '#a9bfd4', INK, 1);
  } else if (id && b.type === 'building') {
    themedBlock(c, b, id);
  } else if (b.type === 'building') {
    const tint = ['#74f6fa', '#e795fa', '#a8b2ff', '#ffd567', '#8cffe6'][b.style];
    rect(c, 0, 0, w, h, '#272f50');
    for (let i = 7; i < w - 15; i += 17) {
      rect(c, i, h - 22, 12, 18, '#131c37');
      rect(c, i + 1, h - 20, 10, 4, tint + 'aa');
      rect(c, i + 1, h - 14, 10, 6, tint + '55');
    }
    rect(c, -2, -14, w + 4, h - 11, '#222a45');
    rect(c, 0, -13, w, h - 17, '#7883a5');
    rect(c, 5, -8, w - 10, h - 27, '#3f4769');
    rect(c, 8, -5, w - 16, h - 32, '#586184');
    rect(c, 9, 1, w - 18, 2, '#6d7592');
    rect(c, 0, h - 29, w, 3, tint);
    for (let i = 0; i < 2; i++) {
      const x = 15 + i * 43;
      rect(c, x, 10, 36, 36, '#282f4a');
      rect(c, x, 7, 36, 34, '#929dbe');
      circle(c, x + 18, 24, 14, '#353d5b');
      for (let a = 0; a < 6; a++) {
        let p = polar((a * Math.PI) / 3, 9);
        circle(c, x + 18 + p.x, 24 + p.y, 4, '#687491');
      }
    }
    rect(c, w - 28, -7, 12, h - 29, '#333951');
    rect(c, w - 25, -7, 4, h - 30, tint + '88');
    if (h > 138) {
      rect(c, 18, 68, 74, 52, '#262e4a');
      rect(c, 18, 64, 74, 49, '#40496c');
      for (let i = 0; i < 5; i++) rect(c, 22, 68 + i * 9, 66, 4, '#8894b9');
    }
  } else if (b.type === 'car') {
    c.translate(w / 2, h / 2);
    if (w > h) c.rotate(Math.PI / 2);
    const color = ['#ad89ff', '#e1617c', '#65c4ec', '#fdcc53', '#77afee'][b.style];
    rect(c, -23, -50, 46, 96, color);
    rect(c, -20, -31, 40, 65, '#172342');
    path(c, [-17, -29, 18, -29, 8, -17, -17, -8], '#6d91b6');
    rect(c, -18, -13, 36, 36, color);
    rect(c, -15, -11, 30, 3, '#ffffff77');
    for (let x of [-21, 9]) {
      rect(c, x, -49, 12, 5, WHITE);
      rect(c, x, 40, 12, 5, '#ff4145');
    }
  } else {
    rect(c, 0, 0, w, h, '#804835');
    rect(c, 0, -5, w, h - 3, '#ffc464');
    rect(c, 4, 0, w - 8, h - 12, '#ac653d');
    for (let i = 1; i < 4; i++) rect(c, i * 11, 0, 2, h - 10, '#884a37');
    path(c, [3, 1, w - 4, h - 10], null, '#f19b4f', 6);
    path(c, [3, h - 10, w - 4, 1], null, '#ffd57b', 6);
    rect(c, w / 2 - 7, h / 2 - 10, 14, 14, '#4a3551');
    rect(c, w / 2 - 3, h / 2 - 6, 6, 6, '#fcba59');
  }
  if (b.type === 'car') {
    c.restore();
    c.save();
    c.translate(b.x - w / 2, b.y - h / 2);
  }
  if (b.flash) rect(c, 0, 0, w, h, '#ffffff70');
  if (b.hp < b.max) {
    rect(c, w / 2 - 18, h - 6, 36, 4, INK);
    rect(c, w / 2 - 18, h - 6, (36 * b.hp) / b.max, 3, '#ffb565');
    if (b.hp < b.max * 0.55) path(c, [w * 0.54, 0, w * 0.49, 12, w * 0.6, 21, w * 0.45, 28], null, INK, 3);
  }
  c.restore();
}
function actor(c: CanvasRenderingContext2D, f: Fighter, t: number, b: Battle) {
  const owner = f.owner == null ? null : b.fighters[f.owner];
  const ally = owner && (owner.team === b.me.team || (b.caseFile && undercover.brief(b, b.me.id)?.partners?.includes(owner.id)));
  const mark = owner && (ally || b.me.scan);
  if (owner) {
    // Cosmetic auras also appear on the copies, without providing any buffs.
    f = { ...f, awake: owner.awake, ghost: owner.ghost, red: owner.red, blue: owner.blue };
  }
  const self = f === b.me,
    team = b.teamGame ? TEAM_COLORS[f.team] : f.color;
  const color = f.color,
    fr = self ? LIME : team;
  c.save();
  c.translate(f.x, f.y);
  c.save();
  c.scale(1, 0.45);
  circle(c, 0, 10, 29, '#070d2688');
  c.restore();
  if (self || f.awake) {
    glow(c, 0, 0, 47, (f.awake ? LIME : color) + '77');
    circle(c, 0, 0, 26 + Math.cos(t * 6) * 2, null, fr, 2);
  }
  if (f.regenTime) circle(c, 0, 0, 32, null, '#6fff84', 2);
  if (f.absorb || f.block || f.ghost || f.counter) {
    const hue = f.absorb ? '#ff91fa' : f.block ? '#ffb36e' : WHITE;
    circle(c, 0, 0, f.absorb ? 99 : 31, hue + '25', hue, 2);
  }
  if (f.ghost) c.globalAlpha = 0.66;
  if (f.invis) c.globalAlpha = 0.5;
  const moving = Math.hypot(f.vx, f.vy) > 1,
    wave = Math.sin(t * 16 + f.id) * (moving ? 5 : 0);
  // 衣摆、围巾和手臂随行进方向旋转
  c.save();
  c.rotate(f.angle);
  path(c, [-10, -6, -32, -8 + wave, -44, 1 + wave, -30, 2 + wave, -37, 8 + wave, -10, 6], color, INK, 2);
  for (let j of [-1, 1]) {
    circle(c, wave * j - 5, j * 10, 7, INK);
    circle(c, wave * j - 6, j * 10, 4, '#535777');
    circle(c, 11, j * 12, 8, INK);
    circle(c, 12, j * 12, 5, color);
  }
  path(c, [4, -6, 31, -4, 31, 4, 4, 6], INK, INK, 2);
  rect(c, 18, -3, 12, 6, color);
  rect(c, 26, -2, 5, 4, WHITE);
  if (f.attack > 0.23) circle(c, 34, 0, 6, '#ffe3ab');
  c.restore();
  c.translate(0, -7 + Math.abs(wave * 0.43));
  if (f.profile) {
    circle(c, 0, 0, 22, INK, fr, 2.5);
    c.save();
    circle(c, 0, 0, 20);
    c.clip();
    paintPortrait(c, f.profile, -20, -20, 40, 40, true);
    c.restore();
    if (f.fury) circle(c, 0, 0, 30 + Math.sin(t * 10) * 3, null, color, 3);
  } else {
    circle(c, 0, 0, 18, INK);
    circle(c, 0, -1, 15, color);
    if (Math.cos(f.angle) < 0) c.scale(-1, 1);
    path(
      c,
      [
        -13, 3, -18, -6, -14, -6, -20, -14, -10, -13, -14, -20, -1, -17, 6, -23, 9, -16, 20, -17, 14, -10, 17, -2,
        8, -5, 4, 1, 0, -3, -8, 5,
      ],
      !self ? color : '#edeeff',
      INK,
      2,
    );
    path(c, [-10, -6, -11, -12, -3, -10, 2, -15, 2, -8], '#ffffff88');
    path(c, [-8, 3, 0, -2, 15, 0, 13, 9, 5, 13, -6, 9], INK);
    path(c, [-3, 2, 4, 4, 3, 7, -2, 6], fr);
    path(c, [9, 4, 14, 2, 12, 6, 9, 7], fr);
  }
  if (f.profile) {
    // 头像边缘有不同轮廓的能力徽记，外侧短线显示队色。
    const n = [4, 3, 6, 5, 2, 3, 8, 5][f.profile.index] || 4;
    c.save();
    c.rotate((f.awake ? 2 : 0.25) * t);
    for (let j = 0; j < n; j++) {
      c.rotate(TAU / n);
      path(c, [-4, -22, 0, f.awake ? -34 : -27, 5, -22], f.awake ? LIME : fr, INK, 1);
    }
    c.restore();
  }
  if (f.flash) circle(c, 0, 0, 18, '#ffffffa8');
  c.restore();
  if (f.root || f.stun || f.over || f.awake || f.slow || f.absorb || f.block || f.counter || f.invis || f.scan) {
    label(
      c,
      f.root
        ? '禁锢'
        : f.stun
          ? '麻痹'
          : f.over
            ? '过载'
            : f.awake
              ? '觉醒'
              : f.slow
                ? '减速'
                : f.absorb
                  ? '吸收'
                  : f.invis
                    ? '隐身'
                    : f.scan
                      ? '洞察'
                      : f.counter
                        ? '反射'
                        : '格挡',
      f.x,
      f.y + 33,
      12,
      f.over ? '#ff8584' : WHITE,
      'center',
      3,
    );
  }
  const y = f.y - 39;
  const tag = (self ? '▼ ' : mark ? (ally ? '◇ ' : '识破 · ') : '') + (b.teamGame ? f.level + ' · ' : '') + f.name;
  if (f.windup) {
    circle(c, f.x, f.y, 48, null, '#ffcf59', 4);
    rect(c, f.x - 39, y - 35, 78, 6, INK);
    rect(c, f.x - 38, y - 34, 76 * (1 - f.windup.left / windupSeconds), 4, '#ffce56');
    label(c, '蓄力 · 可打断', f.x, y - 47, 13, '#ffe492', 'center', 4);
  } else if (f.red || f.blue) {
    label(
      c,
      [f.red ? '赤焰 ' + Math.ceil(f.red) : '', f.blue ? '蓝泉 ' + Math.ceil(f.blue) : ''].join(' '),
      f.x,
      y - 31,
      12,
      WHITE,
      'center',
      3,
    );
  }
  // 卧底的站点动作仅是外观提示，真假角色共用，不显示其他人的真实进度。
  const pose = b.caseFile && !moving && !f.stun && !f.windup && stationPose(b, f);
  if (pose) {
    const t0 = (t * 1.25) % 1;
    label(c, pose + '…', f.x, f.y + 35, 13, '#ffe492', 'center', 3);
    circle(c, f.x, f.y, 24 + t0 * 13, null, '#ffdc7899', 2);
  }
  const action = b.mode === 'bomb' && f.action && (f.feint || b.bombAction(f)?.name);
  if (action) {
    label(c, action + '中…', f.x, f.y + 35, 13, '#ffe492', 'center', 3);
    rect(c, f.x - 23, f.y + 45, 46, 4, INK);
    rect(c, f.x - 22, f.y + 46, 44 * Math.min(1, f.action / (f.feint ? 3 : b.bombAction(f)?.duration || 3)), 2, '#ffe492');
  }
  label(c, tag, f.x, y - 12, 13, mark ? (ally ? tint : '#ffe492') : fr, 'center', 3);
  rect(c, f.x - 27, y - 2, 54, 7, INK);
  rect(c, f.x - 26, y - 1, (52 * f.hp) / f.max, 5, self ? LIME : b.teamGame ? team : '#ff6778');
}
function area(c: CanvasRenderingContext2D, z: Entity, t: number) {
  const color = z.color;
  c.save();
  c.translate(z.x, z.y);
  c.globalAlpha = clamp(z.life * 3, 0, 1);
  circle(c, 0, 0, z.r, color + '35', color, 2);
  if (z.type === 'web') {
    c.rotate(t * 0.24);
    for (let j = 0; j < 10; j++) {
      const a = (j * TAU) / 10;
      const v = polar(a, z.r);
      path(c, [0, 0, v.x, v.y], null, color, 1.5);
      for (let r = 1; r <= 4; r++) {
        const p = polar(a, (r * z.r) / 4),
          q = polar(a + TAU / 10, (r * z.r) / 4);
        path(c, [p.x, p.y, q.x, q.y], null, color, 1.5);
      }
    }
  } else if (z.type === 'turret') {
    circle(c, 0, 0, 16, INK, color, 4);
    circle(c, 0, 0, 6, color);
  } else if (z.type === 'wind') {
    for (let i = 0; i < 5; i++) {
      c.rotate(t * 2 + i);
      c.beginPath();
      c.arc(0, 0, 25 + i * 29, 0, 3.9);
      c.lineWidth = 6;
      c.strokeStyle = i % 2 ? color : WHITE;
      c.stroke();
    }
  } else if (z.type === 'gravity' || z.type === 'void') {
    glow(c, 0, 0, z.r, color + 'ee');
    circle(c, 0, 0, 25 + 3 * Math.sin(t * 12), INK, WHITE, 2);
    c.rotate(-t * 3);
    c.scale(1, 0.35);
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.arc(0, 0, 60 + i * 41, i * 2, i * 2 + 3);
      c.strokeStyle = i === 0 ? WHITE : color;
      c.lineWidth = 5;
      c.stroke();
    }
  } else if (z.type === 'fire' || z.type === 'thorn') {
    for (let i = 0; i < Math.floor(z.r / 4); i++) {
      const p = polar(i * 2.4, z.r * Math.sqrt(i / (z.r / 4)) * 0.92),
        h = 15 + 9 * Math.sin(t * 9 + i);
      if (z.type === 'fire') {
        path(c, [p.x - 8, p.y, p.x + 4, p.y - h, p.x + 10, p.y - 6, p.x, p.y + 5], '#ff652ddd');
        path(c, [p.x - 5, p.y, p.x + 2, p.y - h / 2, p.x + 4, p.y + 1], '#fff073');
      } else
        path(
          c,
          [p.x - 6, p.y, p.x - 4, p.y - 13, p.x + 6, p.y - h - 8, p.x + 3, p.y - 12, p.x + 7, p.y],
          color,
          '#113f39',
          2,
        );
    }
  } else {
    for (let i = 0; i < 3; i++) circle(c, 0, 0, (z.r * ((i + t * 2) % 3)) / 3, null, color + 'aa', 2);
  }
  c.restore();
}
function effect(c: CanvasRenderingContext2D, e: Entity) {
  const p = 1 - e.life / e.d;
  c.save();
  c.globalAlpha = 1 - p * p;
  if (['sweep', 'punch', 'shoulder'].includes(e.type)) {
    c.translate(e.x, e.y);
    c.rotate(e.dx);
    const sweep = e.type === 'sweep',
      heavy = e.type === 'shoulder';
    for (let i = 0; i < 3; i++) {
      const start = sweep ? p * 5 + (i * TAU) / 3 : -(heavy ? 1 : 0.45);
      c.beginPath();
      c.arc(0, 0, e.r * (0.42 + 0.58 * Math.sqrt(p)) * (1 - i * 0.09), start, sweep ? start + 1.95 : -start);
      c.strokeStyle = i === 1 ? WHITE : e.color;
      c.lineWidth = (heavy ? 21 : 9) * (1 - p) + 1;
      c.stroke();
    }
  }
  if (e.type === 'ring') circle(c, e.x, e.y, e.r * Math.sqrt(p), null, e.color, 1 + 5 * (1 - p));
  if (e.type === 'text') label(c, e.msg, e.x + e.dx, e.y - 48 - p * 52, 16, e.color, 'center', 4);
  if (e.type === 'shards') {
    for (let i = 0; i < 14; i++) {
      const q = offset(e, i * 2.4, e.r * (0.5 + (i % 4) * 0.2) * Math.sqrt(p));
      c.save();
      c.translate(q.x, q.y + p * p * 28);
      c.rotate(i + p * 5);
      c.scale(1 - p, 1 - p);
      path(c, [-4, 0, 0, -12, 4, 0, 0, 6], i % 3 ? e.color : '#adfff2', INK, 1);
      c.restore();
    }
  }
  if (e.type === 'burst')
    for (let i = 0; i < 12; i++) {
      const q = offset(e, i * 2.4, e.r * (0.5 + (i % 3) * 0.2) * Math.sqrt(p));
      rect(c, q.x, q.y, 7 - 4 * p, 7 - 4 * p, i % 2 ? WHITE : e.color);
    }
  if (e.to) {
    const points = [e.x, e.y];
    if (e.type === 'lightning') {
      for (let j = 1; j < 9; j++)
        points.push(
          e.x + ((e.to.x - e.x) * j) / 9 + Math.sin(j * 15) * 13,
          e.y + ((e.to.y - e.y) * j) / 9 + Math.cos(j * 15) * 13,
        );
    }
    points.push(e.to.x, e.to.y);
    path(c, points, null, e.color, e.r * (1 - p) + 2);
    path(c, points, null, WHITE, 2);
  }
  c.restore();
}
function timeText(n: number) {
  return [Math.floor(n / 60), Math.floor(n % 60)].map((k) => String(k).padStart(2, '0')).join(':');
}
const TEAM_COLORS = ['#57d8ff', '#ff7489', '#cf9bff'];
const campColor = (u: Entity) => (u.buff === 'blue' ? '#5edcfe' : u.buff === 'red' ? '#ff795a' : '#ffd66c');
function drawWilderness(c: CanvasRenderingContext2D, b: Battle, t: number) {
  for (const g of b.brush) {
    c.save();
    c.translate(g.x, g.y);
    circle(c, 0, 0, g.r, '#1c524baf', '#89eab478', 2);
    for (let i = 0; i < 46; i++) {
      const a = i * 2.4,
        r = Math.sqrt(i / 46) * 76;
      const x = Math.cos(a) * r,
        y = Math.sin(a) * r;
      path(
        c,
        [x - 8, y + 6, x - 14, y - 19, x - 3, y - 10, x + 6, y - 26, x + 6, y - 9, x + 16, y - 15, x + 7, y + 5],
        i % 3 ? '#41a98180' : '#7ee4a882',
      );
    }
    label(c, '隐蔽', 0, 63, 13, '#bcffdf', 'center', 3);
    c.restore();
  }
  for (const u of b.camps) {
    const tint = campColor(u);
    c.save();
    c.translate(u.x, u.y);
    circle(c, 0, 0, 56, '#10152dcc', tint + '80', 2);
    for (let i = 0; i < 8; i++) {
      c.rotate(TAU / 8);
      path(c, [-6, -52, 0, -60, 6, -52, 0, -48], tint + 'aa');
    }
    if (u.hp) {
      const y = 4 * Math.sin(2 * t + u.x);
      glow(c, 0, 0, 60, tint + '66');
      c.save();
      c.translate(0, y);
      path(
        c,
        [-29, -6, -43, -37, -14, -21, 0, -34, 14, -21, 43, -37, 29, -6, 34, 9, 16, 27, 0, 36, -16, 27, -34, 9],
        tint,
        INK,
        4,
      );
      path(c, [-27, -12, 0, -3, 27, -12, 21, 15, 0, 30, -21, 15], INK);
      path(c, [-20, -3, -6, 2, -8, 9, -17, 6], WHITE);
      path(c, [20, -3, 6, 2, 8, 9, 17, 6], WHITE);
      path(c, [-5, 15, 0, 11, 5, 15, 0, 25], tint);
      c.restore();
      rect(c, -34, -51, 68, 7, INK);
      rect(c, -33, -50, (66 * u.hp) / u.max, 5, tint);
    } else label(c, Math.ceil(u.respawn) + 's', 0, 0, 18, tint);
    label(
      c,
      u.buff === 'blue' ? '蓝 BUFF · 回能' : u.buff === 'red' ? '红 BUFF · 增伤' : '野怪 · 金币',
      0,
      73,
      14,
      tint,
      'center',
      4,
    );
    c.restore();
  }
}
function drawUtility(c: CanvasRenderingContext2D, b: Battle) {
  for (const z of b.clouds) {
    c.save();
    c.translate(z.x, z.y);
    c.globalAlpha = Math.min(1, z.life);
    circle(c, 0, 0, z.r, '#68798ac9', '#d1dbef99', 2);
    for (let i = 0; i < 18; i++) {
      const d = i * 2.4 + b.time * 0.18;
      circle(
        c,
        Math.cos(d) * z.r * 0.56,
        Math.sin(d) * z.r * 0.56,
        z.r * (0.34 + (i % 4) * 0.05),
        i % 2 ? '#bac9dc55' : '#35466855',
      );
    }
    label(c, '烟幕 ' + Math.ceil(z.life), 0, 0, 16, WHITE, 'center', 3);
    c.restore();
  }
  for (const g of b.grenades) {
    const q = g.life / 0.66,
      x = g.x + (g.ox - g.x) * q,
      y = g.y + (g.oy - g.y) * q - 75 * Math.sin(Math.PI * q);
    circle(c, g.x, g.y, equipment[g.i].r!, null, '#ffda827a', 2);
    circle(c, x, y, 10, INK, '#ffdf82', 3);
  }
}

function drawTowerPack(c: CanvasRenderingContext2D, pack: Entity, time: number) {
  const { x, y, cooldown } = pack;
  const mint = '#6affb7';
  if (cooldown > 0) {
    circle(c, x, y, 19, '#0b1623cc', '#42626a', 2);
    c.beginPath();
    c.arc(x, y, 19, -Math.PI / 2, TAU * (1 - cooldown / towerPack.cooldown) - Math.PI / 2);
    c.lineWidth = 3;
    c.strokeStyle = mint;
    c.stroke();
    label(c, Math.ceil(cooldown) + 's', x, y, 13, WHITE);
    return;
  }
  glow(c, x, y, 52, '#33e99a80');
  circle(c, x, y, towerPack.radius, '#1d715435', '#6affb780', 1.5);
  const py = y + 3 * Math.sin(time * 3 + x);
  rect(c, x - 9, py - 22, 18, 9, mint);
  rect(c, x - 6, py - 19, 12, 6, INK);
  panel(c, x - 22, py - 15, 44, 32, '#103b37', INK);
  panel(c, x - 20, py - 14, 40, 28, '#138558', mint);
  rect(c, x - 10, py - 3, 20, 6, WHITE);
  rect(c, x - 3, py - 10, 6, 20, WHITE);
  label(c, '回血 ' + Math.round(towerPack.fraction * 100) + '%', x, y + 30, 13, mint, 'center', 3);
}
function drawObjectives(c: CanvasRenderingContext2D, b: Battle, viewer: Fighter) {
  if (b.mode === 'bomb') {
    for (const p of b.sites) {
      const tint = b.bomb.site >= 0 && b.bomb.label === p.label ? '#ff6767' : '#ffd769';
      circle(c, p.x, p.y, 108, tint + '1a', tint, 3);
      c.setLineDash([6, 9]);
      circle(c, p.x, p.y, 99, null, tint, 2);
      c.setLineDash([]);
      label(c, p.label, p.x, p.y, 63, tint + 'a0');
    }
    const q = b.bomb,
      v = q.owner == null ? q : b.fighters[q.owner];
    if (q.owner != null) for (const d of copies(b, b.fighters[q.owner])) {
      if (!b.visible(d, viewer)) continue;
      rect(c, d.x - 14, d.y - 89, 28, 20, INK);
      rect(c, d.x - 11, d.y - 86, 22, 14, '#ffcf58');
      label(c, '◆', d.x, d.y - 79, 13, INK);
    }
    if (q.owner != null && !b.visible(v, viewer)) return;
    const y = v.y - (q.owner == null ? 0 : 79);
    rect(c, v.x - 14, y - 10, 28, 20, INK);
    rect(c, v.x - 11, y - 7, 22, 14, '#ffcf58');
    label(c, '◆', v.x, y, 13, INK);
    if (q.site >= 0) {
      circle(c, v.x, y, 88, null, '#ff5a69', 3);
      label(c, timeText(Math.ceil(b.timer)), v.x, y + 33, 17, WHITE, 'center', 4);
    } else if (q.owner == null && distance(v, viewer) > 120)
      label(
        c,
        b.me.team === b.attacking ? '靠近拾取炸药包' : '看守炸药包',
        v.x,
        y + 25,
        14,
        '#ffdb75',
        'center',
        3,
      );
  } else {
    for (const u of b.towers) {
      const tint = TEAM_COLORS[u.team],
        { x, y, r } = u;
      if (!u.hp) {
        circle(c, x, y, r, '#12152780', '#636985', 3);
        continue;
      }
      if (u.team === b.me.team && u.pack) drawTowerPack(c, u.pack, b.time);
      const locked = b.locked(u);
      if (u.team !== b.me.team && distance(u, b.me) < 705) {
        c.setLineDash([13, 7]);
        circle(c, x, y, 362, tint + '0a', tint + 'aa', 2);
        c.setLineDash([]);
      }
      glow(c, x, y, 108, tint + '66');
      circle(c, x, y, r, INK, tint, 4);
      circle(c, x, y, r - 8, tint + '40', tint, 2);
      if (u.core) {
        const v = y + Math.sin(b.time * 3) * 4;
        path(c, [x, v - 34, x + 24, v, x, v + 34, x - 24, v, x, v - 34], tint, WHITE, 2);
        path(c, [x, v - 34, x + 24, v, x, v + 7, x - 24, v], '#ffffff66');
        path(c, [x, v + 34, x + 24, v, x, v + 7], '#0e173a77');
      } else {
        path(
          c,
          [
            x - 19,
            y + 18,
            x - 13,
            y - 9,
            x - 24,
            y - 16,
            x - 24,
            y - 31,
            x - 13,
            y - 31,
            x - 13,
            y - 23,
            x - 5,
            y - 23,
            x - 5,
            y - 31,
            x + 5,
            y - 31,
            x + 5,
            y - 23,
            x + 13,
            y - 23,
            x + 13,
            y - 31,
            x + 24,
            y - 31,
            x + 24,
            y - 16,
            x + 13,
            y - 9,
            x + 19,
            y + 18,
          ],
          tint,
        );
        rect(c, x - 6, y, 12, 18, INK);
      }
      label(
        c,
        (u.core ? '水晶' : '防御塔') + (locked ? ' · 护盾' : u.core ? ' · 减伤 ' + (u.guard ?? 0) + '%' : ''),
        x,
        y - r - 28,
        14,
        tint,
        'center',
        4,
      );
      rect(c, x - 46, y - r - 16, 92, 10, INK);
      rect(c, x - 44, y - r - 14, (88 * u.hp) / u.max, 6, tint);
    }
    for (const u of b.minions) {
      const t = TEAM_COLORS[u.team],
        { x, y } = u,
        d = u.team ? -1 : 1;
      circle(c, x, y, 16, INK, t, 2);
      path(c, [x + d * 11, y, x - d * 7, y - 9, x - d * 3, y, x - d * 7, y + 9], t);
      rect(c, x - 13, y - 24, 26, 5, INK);
      rect(c, x - 12, y - 23, (24 * u.hp) / u.max, 3, t);
    }
  }
}
function teamHud(c: CanvasRenderingContext2D, b: Battle, mid: number, compact: boolean) {
  const m = b.me,
    bomb = b.mode === 'bomb',
    d = compact ? 88 : 133,
    tint = TEAM_COLORS[m.team];
  panel(c, mid - d, 16, d * 2, 65);
  const live = (t: number) => b.fighters.filter((f: Fighter) => f.team === t && !f.dead).length;
  const stat = (t: number) => (bomb ? b.score[t] : b.towers.filter((u) => u.team === t && u.hp).length);
  for (const t of [0, 1]) label(c, stat(t), mid + (t ? 1 : -1) * (d - 23), 37, 23, TEAM_COLORS[t]);
  const center = bomb ? timeText(Math.ceil(b.timer)) : timeText(b.time);
  label(c, center, mid, 36, 19, bomb && b.bomb.site >= 0 ? '#ff806c' : WHITE);
  const role = bomb ? (m.team === b.attacking ? '进攻' : '防守') : m.team ? '红方' : '蓝方';
  const status = bomb
    ? b.bomb.site >= 0
      ? (b.overtime ? '加赛 · ' : '') + b.bomb.label + ' 点已安放'
      : b.overtime
        ? '加赛 · 净胜 2 局'
        : '第 ' + b.round + ' 局 · 抢 8'
    : '剩余建筑';
  label(c, role + ' · ' + status + ' · ' + live(0) + 'v' + live(1), mid, 64, compact ? 11 : 13, tint);
}
function teamHints(this: View, c: CanvasRenderingContext2D, b: Battle, w: number, h: number, ratio: number) {
  const m = b.me,
    task = b.bombAction(m);
  const pack = !m.dead && m.hp < 0.4 * m.max ? b.nearbyPack(m, 580) : null;
  let tip = '';
  if (b.pauseRound > 0)
    tip =
      (b.roundWinner === m.team ? '本回合胜利' : '本回合失利') +
      ' · ' +
      b.reason +
      ' · ' +
      Math.ceil(b.pauseRound) +
      ' 秒后换边';
  else if (m.dead)
    tip =
      b.mode === 'tower'
        ? (b.fastForward ? spectatorSpeed + '× · ' : '') + Math.ceil(m.respawn) + ' 秒后复活'
        : b.fastForward
          ? 'AI 观战 · ' + spectatorSpeed + '×'
          : '已阵亡 · 观战中';
  else if (b.mode === 'bomb') {
    const a = b.attacking === m.team,
      q = b.bomb;
    tip = task
      ? (this.touch ? '站定长按' : '站定按住 ' + keyLabel('f') + ' ') +
        task.name +
        ' · ' +
        (task.duration - m.action).toFixed(1) +
        ' 秒'
      : q.site >= 0
        ? a
          ? '守住装置'
          : '前往 ' + q.label + ' 点拆除装置'
        : !a
          ? '守住 A、B 两个据点'
          : q.owner == null
            ? '靠近拾取装置'
            : q.owner === m.id
              ? '携带装置 · 前往 A 或 B 点'
              : '掩护持包人 · ' + b.fighters[q.owner].name;
  } else if (pack) {
    tip = '生命偏低 · 靠近己方塔后血包';
  } else {
    const target = b.guide(m);
    const first = b.time < minionRules.first && !b.minions.length;
    const seconds = Math.max(1, Math.ceil(b.wave - 1e-8));
    tip =
      (first ? '首波出兵 ' : '下波出兵 ') +
      seconds +
      ' 秒 · ' +
      (target?.core ? '摧毁敌方水晶' : first ? '可先打野' : '护送小兵拆塔');
  }
  if (tip) label(c, tip, w / 2, ratio < 1 ? 122 : 112, 15, LIME, 'center', 4);
  if (b.pauseRound && b.roundSilver != null && b.fighters[b.roundSilver])
    label(c, '败方 MVP · ' + b.fighters[b.roundSilver].name, w / 2, 171, 15, '#d5ddea', 'center', 4);
  if (b.pauseRound && b.roundMvp != null && b.fighters[b.roundMvp])
    label(c, '胜方 MVP · ' + b.fighters[b.roundMvp].name, w / 2, 148, 16, '#ffdc72', 'center', 4);
  if (task && m.action) {
    rect(c, w / 2 - 82, 140, 164, 10, INK);
    rect(c, w / 2 - 80, 142, (160 * m.action) / task.duration, 6, LIME);
  }
  if (m.dead || b.pauseRound) return;
  const goal = pack || b.guide(m);
  if (goal && distance(m, goal) > (pack ? 135 : 215)) {
    const a = angle(m, goal),
      p = offset(m, a, 100);
    c.save();
    c.translate(((p.x - this.x) * this.s) / ratio + w / 2, ((p.y - this.y) * this.s) / ratio + h / 2);
    c.rotate(a);
    path(c, [16, 0, -7, -10, -2, 0, -7, 10], b.mode === 'bomb' ? '#ffda64' : pack ? '#6affb7' : LIME, INK, 2);
    c.restore();
  }
}
// 键位对应的作用区。定点、直线、扇形、位移和锁定显示不同的轨迹。
function previewSkill(c: CanvasRenderingContext2D, b: Battle, index: number, aim: Point) {
  const f = b.me;
  if (!aim || f.dead || index < 0) return;
  if (index >= 3) {
    const i = index + 1,
      item = equipment[i];
    const p = offset(f, angle(f, aim), Math.min(520, distance(f, aim)));
    b.free(p);
    const col = f.gear[i] && !f.toss ? '#9df4fa' : '#ff9977';
    path(c, [f.x, f.y, p.x, p.y], null, col, 3);
    circle(c, p.x, p.y, item.r!, col + '28', col, 2);
    label(c, item.name + (f.gear[i] ? '' : ' · 请先购买'), p.x, p.y, 17, col, 'center', 4);
    return;
  }
  const { a, point, target } = b.aimInfo(f, aim);
  const copy = f.p === 7;
  const code = (copy ? (target?.p === 7 ? 0 : (target?.p ?? 7)) : f.p) * 3 + index;
  const radius = {
    0: 126,
    2: 186,
    5: 159,
    8: 150,
    11: 168,
    20: 176,
    26: 164,
    29: 154,
    40: 320,
    47: 164,
    49: 150,
    53: 158,
    56: 148,
    59: 176,
  }[code];
  const self = {
    1: 192,
    10: 52,
    13: 52,
    14: 300,
    16: 129,
    17: 233,
    18: 100,
    25: 52,
    31: 64,
    32: 205,
    34: 320,
    35: 520,
    37: 52,
    38: 165,
    41: 200,
    46: 52,
    54: 225,
    55: 370,
    60: 164,
    61: 52,
    62: 180,
    64: 152,
    71: 130,
  }[code];
  const swap = code === 70 && exchange(b, f, aim);
  const move = { 69: 72, 70: 120, 4: 206, 7: 220, 12: 255, 15: 155, 30: 170, 45: 188, 58: 242, 63: 205 }[code];
  const supply =
    code === 43
      ? closest(
          aim,
          b.items.filter((o) => distance(f, o) < 700),
        )
      : null;
  const locked = [42, 44, 51, 52, 57].includes(code) || copy;
  const unavailable =
    f.over ||
    f.stun ||
    f.cd[index] ||
    f.energy < POWERS[f.p].skills[index][2] * (f.awake ? 0.65 : 1) ||
    (locked && !target) ||
    ([63, 70, 71].includes(code) && f.root) ||
    (code === 69 && copies(b, f).length >= 2) ||
    (code === 70 && !swap && copies(b, f).length > 0) ||
    (code === 43 && !supply);
  const col = unavailable ? '#ff9179' : '#65ffe3';
  c.save();
  const range = (r: number) => {
    c.setLineDash([9, 8]);
    circle(c, f.x, f.y, r, col + '0c', col + 'a8', 2);
    c.setLineDash([]);
  };
  const area = (p: Point, r: number) => {
    circle(c, p.x, p.y, r, col + '2b', col, 2.5);
    circle(c, p.x, p.y, 5, col);
  };
  const line = (p: Point, width = 3) => {
    path(c, [f.x, f.y, p.x, p.y], null, col + '55', width);
    path(c, [f.x, f.y, p.x, p.y], null, col, 2);
  };
  if (locked || code === 43) {
    range(code === 43 ? 700 : 600);
    const v = code === 43 ? supply : target;
    if (v) {
      line(v);
      area(v, code === 44 ? 225 : 36);
    }
  }
  if (radius || code === 44) {
    range(435);
    if (code === 40) b.free(point);
    line(point);
    area(point, radius || 152);
  } else if (code === 70 && copies(b, f).length) {
    range(reach);
    if (swap) {
      line(swap);
      area(swap, 39);
    }
  } else if (move) {
    const length =
      code === 63
        ? clamp(distance(f, aim) - 32, 9, move)
        : [7, 58].includes(code)
          ? Math.min(move, distance(f, aim))
          : move;
    let end: Point = f;
    for (let d = 0; d < length; d += 9) {
      const p = offset(f, a, Math.min(length, d + 9));
      if (b.blocks.some((o) => touchRect(p, o, 16))) break;
      end = p;
    }
    line(end, code === 7 ? 26 : 92);
    area(end, code === 7 ? 107 : code === 15 ? 74 : 38);
  } else if (code === 28) {
    const p = offset(f, a, clamp(distance(f, aim), 102, 284)),
      v = Math.abs(Math.cos(a)) > 0.707;
    range(284);
    line(p);
    rect(c, p.x - (v ? 14 : 79), p.y - (v ? 79 : 14), v ? 28 : 158, v ? 158 : 28, col + '99');
  } else if (code === 48 || code === 50) {
    const p = f.history[0] || f;
    line(p);
    area(p, code === 50 ? 145 : 45);
  } else if (code === 65) {
    c.beginPath();
    c.moveTo(f.x, f.y);
    c.arc(f.x, f.y, 210, a - Math.PI / 3, a + Math.PI / 3);
    c.closePath();
    c.fillStyle = col + '33';
    c.fill();
    c.strokeStyle = col;
    c.lineWidth = 2;
    c.stroke();
  } else if (self) area(f, self);
  if ([3, 6, 9, 19, 24, 27, 33, 36, 39, 41].includes(code)) {
    let dir = a;
    if (code === 33 && target)
      dir = angle(f, {
        x: target.x + (target.vx * distance(f, target)) / 980,
        y: target.y + (target.vy * distance(f, target)) / 980,
      });
    const count = code === 19 ? 3 + f.stock : code === 39 ? 5 : code === 41 ? 24 : 1;
    for (let j = 0; j < count; j++) {
      const r = dir + (code === 41 ? (j * TAU) / 24 : (j - (count - 1) / 2) * (code === 19 ? 0.125 : 0.145));
      const p = offset(f, r, 728);
      line(p, 13);
      if (code === 3) area(p, 86);
    }
    if (code === 6) range(410);
    if (code === 24) area(f, 205);
  }
  label(
    c,
    keyLabel('qer'[index]) + ' · ' + POWERS[f.p].skills[index][0] + (unavailable ? ' · 暂不可用' : ''),
    f.x,
    f.y + 67,
    16,
    col,
    'center',
    4,
  );
  c.restore();
}

class View {
  canvas: HTMLCanvasElement;
  c: CanvasRenderingContext2D;
  ground: HTMLCanvasElement;
  touch: boolean;
  w!: number;
  h!: number;
  dpr!: number;
  s!: number;
  x!: number;
  y!: number;
  groundKey!: string;
  viewer!: import('../../shared/battle.ts').Battle['me'];
  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.c = canvas.getContext('2d', { alpha: false })!;
    this.ground = document.createElement('canvas');
    this.touch = matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 0;
    document.documentElement.classList.toggle('touchScreen', this.touch);
  }
  camera(b: Battle) {
    const rect = this.canvas.getBoundingClientRect(),
      w = (this.w = Math.max(1, rect.width)),
      h = (this.h = Math.max(1, rect.height)),
      dpr = Math.min(2, devicePixelRatio || 1);
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    this.dpr = dpr;
    this.s = clamp(Math.max(w / 1340, h / 940), 0.64, 2.5);
    const focus =
      b.me.dead && !b.caseFile?.down[b.me.id]
        ? b.fighters.find((f) => !f.dead && f.team === b.me.team) || b.fighters.find((f) => !f.dead) || b.me
        : b.me;
    this.viewer = focus;
    this.x = clamp(focus.x, w / 2 / this.s, WORLD - w / 2 / this.s);
    this.y = clamp(focus.y, h / 2 / this.s, WORLD - h / 2 / this.s);
  }
  position(mx: number, my: number) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: this.x + (mx - rect.left - this.w / 2) / this.s,
      y: this.y + (my - rect.top - this.h / 2) / this.s,
    };
  }
  draw(b: Battle, aim: Point | null, countdown: number, preview = -1) {
    this.camera(b);
    const { c, w, h, s, dpr, x, y } = this,
      t = b.time;
    const shake = matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : b.shake;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.lineJoin = 'round';
    rect(c, 0, 0, w, h, INK);
    c.save();
    c.translate(w / 2 + shake * (Math.random() - 0.5), h / 2 + shake * (Math.random() - 0.5));
    c.scale(s, s);
    c.translate(-x, -y);
    const key = b.map + b.mode;
    if (key !== this.groundKey) {
      const n = this.touch ? 2160 : 3024;
      this.ground.width = this.ground.height = n;
      const floor = this.ground.getContext('2d')!;
      floor.scale(n / WORLD, n / WORLD);
      paintFloor(floor, b.map, b.mode);
      this.groundKey = key;
    }
    c.drawImage(this.ground, 0, 0, WORLD, WORLD);
    drawWilderness(c, b, t);
    const q = b.delivery;
    if (!q.done) {
      const stop = b.stations[q.to];
      for (const p of [stop, q]) {
        const target = p === stop;
        const color = target ? '#a3f9ff' : '#ffdb78';
        if (target && q.owner == null) continue;
        glow(c, p.x, p.y, 74, color + '66');
        circle(c, p.x, p.y, target ? 80 : 32, '#181833aa', color, 3);
        label(c, target ? '签收站' : arenas[b.map].parcel, p.x, p.y - (target ? 0 : 53), 16, color, 'center', 4);
        if (!target && q.owner == null) {
          rect(c, p.x - 17, p.y - 12, 34, 24, color);
          path(c, [p.x - 17, p.y - 12, p.x, p.y + 2, p.x + 17, p.y - 12], null, INK, 3);
        }
      }
    }
    if (b.storyEnabled !== false && !b.me.dead && !(b.me.story.done & 1)) {
      for (const p of b.stations) {
        path(c, [p.x, p.y - 24, p.x + 24, p.y, p.x, p.y + 24, p.x - 24, p.y], '#183b4caa', '#76eaff', 3);
        label(c, '剧情联络站', p.x, p.y + 39, 15, '#a3f9ff', 'center', 4);
      }
    }
    for (const b1 of b.blocks)
      if (Math.abs(b1.x - x) < w / s / 2 + b1.w / 2 + 16 && Math.abs(b1.y - y) < h / s / 2 + b1.h / 2 + 16)
        block(c, b1, b.map);
    if (b.caseFile) paintCase(c, b);
    else if (b.freight) paintFreight(c, b);
    else if (b.teamGame) drawObjectives(c, b, this.viewer);
    else {
      c.beginPath();
      c.rect(0, 0, WORLD, WORLD);
      c.arc(HALF, HALF, b.radius, 0, TAU);
      c.fillStyle = '#c6195a4d';
      c.fill('evenodd');
      circle(c, HALF, HALF, b.radius, null, '#ff7194', 5);
    }
    for (let p of b.items) {
      const col = p.kind === 'hp' ? '#5cffad' : '#70ddff',
        py = p.y + Math.sin(t * 3 + p.x) * 3;
      glow(c, p.x, py, 33, col + '8a');
      circle(c, p.x, py, 14, INK, col, 2);
      if (p.kind === 'hp') {
        rect(c, p.x - 8, py - 3, 16, 6, col);
        rect(c, p.x - 3, py - 8, 6, 16, col);
      } else
        path(
          c,
          [p.x + 4, py - 11, p.x - 7, py + 2, p.x, py + 2, p.x - 3, py + 11, p.x + 7, py - 3, p.x + 1, py - 3],
          col,
        );
    }
    for (let z of b.fields) area(c, z, t);
    drawUtility(c, b);
    for (let f of b.combatants()) if (!f.dead && b.visible(f, this.viewer)) actor(c, f, t, b);
    for (let q of b.shots) {
      const tail = offset(q, Math.atan2(q.vy, q.vx), -20);
      path(c, [q.x, q.y, tail.x, tail.y], null, q.color + 'bb', q.r * 1.4);
      glow(c, q.x, q.y, q.r * 3.1, q.color);
      circle(c, q.x, q.y, q.r, WHITE, q.color, 2);
    }
    for (let e of b.fx) effect(c, e);
    if (preview >= 0 && countdown <= 0 && !b.pauseRound) previewSkill(c, b, preview, aim || b.autoAim(b.me));
    else if (aim && !this.touch && !b.me.dead) {
      const dst = offset(b.me, angle(b.me, aim), Math.min(distance(aim, b.me), 435));
      c.setLineDash([4, 8]);
      path(c, [b.me.x, b.me.y, dst.x, dst.y], null, '#ffffff5e', 2);
      c.setLineDash([]);
      circle(c, dst.x, dst.y, 10, null, '#ffffffad', 2);
    }
    c.restore();
    if (!b.me.dead && (b.me.flash || distance(b.me, CENTER) > b.radius)) {
      const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) / 2);
      g.addColorStop(0, '#ff1e4600');
      g.addColorStop(0.62, '#ff1e4600');
      g.addColorStop(1, '#ff315b77');
      rect(c, 0, 0, w, h, g);
    }
    if (b.caseFile?.black > b.time && !b.me.dead) {
      const px = w / 2 + (b.me.x - x) * s,
        py = h / 2 + (b.me.y - y) * s;
      const dark = c.createRadialGradient(px, py, 110 * s, px, py, 240 * s);
      dark.addColorStop(0, '#03061500');
      dark.addColorStop(1, '#030615f5');
      rect(c, 0, 0, w, h, dark);
    }
    if (b.me.blind) {
      c.save();
      c.globalAlpha = Math.min(0.9, b.me.blind * 0.85);
      rect(c, 0, 0, w, h, '#b1bdce');
      c.restore();
      label(c, '致盲', w / 2, h / 2 + 62, 22, WHITE, 'center', 4);
    }
    this.hud(b);
    if (countdown > 0 && (w >= 1150 || !b.teamGame || $('#store').hidden)) {
      label(c, Math.ceil(countdown), w / 2, h / 2 - 99, 60, LIME, 'center', 7);
      label(c, arenas[b.map].name, w / 2, h / 2 - 48, 21, WHITE, 'center', 5);
      if (w > 660) label(c, arenas[b.map].story, w / 2, h / 2 + 54, 15, '#ffdc80', 'center', 4);
      if (w > 660)
        label(
          c,
          b.mode === 'bomb'
            ? keyLabel('b') +
                ' 购买装备  ·  ' +
                keyGroup('123') +
                ' 投掷  ·  站定长按 ' +
                keyLabel('f') +
                ' 安放或拆除'
            : b.mode === 'tower'
              ? '三路推进  ·  击败野怪获取增益  ·  ' + keyLabel('b') + ' 购买装备'
              : b.freight
                ? '长按 ' + keyLabel('f') + ' 互动 · ' + keyGroup('12') + ' 阵营技能 · 按箭头行动'
              : b.caseFile
                ? '金色取件 · 中央验货 · 青色签收　长按 ' + keyLabel('f') + ' 互动'
                : '生存到最后  ·  ' + keyGroup('wasd') + ' 移动   鼠标左键攻击   ' + keyGroup('qer') + ' 技能',
          w / 2,
          h / 2 + 90,
          17,
          WHITE,
          'center',
          5,
        );
    }
  }
  hud(b: Battle) {
    const { c, w, h, touch } = this,
      m = b.me,
      p = POWERS[m.p],
      small = w < 690,
      short = h < 510;
    const ratio = small ? 0.65 : short ? 0.76 : 1;
    c.save();
    c.scale(ratio, ratio);
    let width = w / ratio,
      height = h / ratio;
    panel(c, 16, 16, 232, 91);
    label(
      c,
      (m.profile?.ability || p.title) + '  Lv.' + (b.teamGame ? m.level : m.level + 1),
      30,
      36,
      m.profile?.ability.length > 5 ? 12 : 16,
      m.color,
      'left',
    );
    label(c, '击败 ' + m.kills, 232, 36, 14, WHITE, 'right');
    const bar = (y: number, v: number, col: string, txt: string) => {
      rect(c, 30, y, 202, 17, '#343952');
      rect(c, 30, y, 202 * clamp(v, 0, 1), 17, col);
      label(c, txt, 131, y + 9, 12, WHITE, 'center', 3);
    };
    bar(51, m.hp / m.max, '#58d89e', 'HP  ' + Math.ceil(m.hp) + ' / ' + m.max);
    bar(
      75,
      m.energy / 100,
      m.over ? '#f36175' : '#5da4fd',
      m.over ? '过载 ' + m.over.toFixed(1) + 's' : '体力  ' + Math.ceil(m.energy),
    );
    if (b.special && b.time - b.special.time < 1.15) {
      const { profile, title } = b.special;
      const age = b.time - b.special.time;
      c.save();
      c.globalAlpha = clamp((1.15 - age) * 4, 0, 1);
      c.translate(16, b.teamGame ? (small ? 287 : short ? 248 : 210) : small ? 165 : 123);
      panel(c, 0, 0, 207, 58, '#10121ff5', profile.color);
      paintPortrait(c, profile, 3, 3, 52, 52, true);
      label(c, profile.alias || profile.role, 65, 16, 12, profile.color, 'left');
      label(c, title, 65, 38, title.length > 6 ? 15 : 19, WHITE, 'left');
      c.restore();
    }
    const live = b.fighters.filter((f) => !f.dead);
    const mid = small ? 332 : width / 2;
    if (b.caseFile) caseHud(c, b, small ? Math.min(mid, width / 2 + 60) : mid);
    else if (b.freight) freightHud(c, b, width);
    else if (b.teamGame) {
      teamHud(c, b, small ? Math.max(345, width * 0.57) : mid, small);
      teamHints.call(this, c, b, width, height, ratio);
    } else {
      if (m.dead)
        label(
          c,
          b.fastForward ? 'AI 观战 · ' + spectatorSpeed + '×' : '已阵亡 · 观战中',
          width / 2,
          119,
          16,
          LIME,
          'center',
          3,
        );
      panel(c, mid - 78, 16, 156, 55);
      label(c, '存活 ' + live.length + '/8    ' + timeText(b.time), mid, 33, 16, WHITE);
      label(
        c,
        LEVELS[b.level].name + '  ·  ' + (b.time < 20 ? Math.ceil(20 - b.time) + ' 秒后缩圈' : '安全区收缩中'),
        mid,
        55,
        12,
        LIME,
      );
    }
    const danger = !m.dead && distance(m, CENTER) > b.radius;
    if (danger) {
      const d = angle(m, CENTER);
      c.save();
      c.translate(((m.x - this.x) * this.s) / ratio + width / 2, ((m.y - this.y) * this.s) / ratio + height / 2);
      c.rotate(d);
      path(c, [76, 0, 54, -12, 59, 0, 54, 12], LIME, INK, 2);
      c.restore();
    }
    const bounty = b.towerNotice();
    if (danger || bounty || b.noticeTime > 0)
      label(
        c,
        danger ? '离开风暴！跟随箭头' : bounty || b.notice,
        width / 2,
        b.teamGame ? 174 : small ? 139 : 96,
        bounty && small ? 14 : 17,
        danger ? '#ff9fbb' : LIME,
        'center',
        5,
      );
    if (!(b.caseFile?.jam > b.time)) this.radar(b, width, small || short);
    if (!small && !short)
      b.news.forEach((n, i) => label(c, n.label, width - 20, 252 + i * 23, 14, n.color, 'right', 4));
    const row = height - (touch && !short ? 198 : 83);
    const skillWidth = small ? 106 : 118;
    const images = copies(b, m);
    const unavailable = (i: number) => m.p === UDON && (
      (i === 0 && images.length === 2) || (i === 1 && images.length && !exchange(b, m, m.aim))
    );
    const kit = [
      ...p.skills.map((s, i) => [keyLabel('qer'[i]), s[0], m.cd[i], s[2], p.color]),
      [keyLabel(' '), '闪避', m.dash, 12, WHITE],
      [keyLabel('t'), m.awake ? '觉醒中' : '觉醒', m.awake, 0, LIME],
    ];
    if (touch) {
      const btns = $('#pad').children as HTMLCollectionOf<HTMLElement>;
      for (let i = 0; i < 5; i++) {
        const j = [0, 1, 2, 4, 3][i],
          v = kit[j];
        const desc = !v[2] && unavailable(j) ? (j === 0 ? '分身已满' : '超距') : v[2] ? v[2].toFixed(1) : j === 4 && m.charge < 100 ? Math.floor(m.charge) + '%' : v[1];
        if (btns[i].textContent !== desc) btns[i].textContent = desc;
        btns[i].style.color = v[2] ? '#c1c1cf' : v[4];
      }
    } else {
      kit.forEach(([key, name, cd, cost, col], i) => {
        const x = width / 2 + skillWidth * (i - 2.5);
        const locked = unavailable(i) || cd > 0 || (i === 4 && m.charge < 100) || (i !== 4 && (m.over || m.energy < cost));
        panel(c, x, row, skillWidth - 8, 62, '#0b0e20ee', locked ? '#606681' : col);
        label(c, key, x + 18, row + 20, key.length > 1 ? 11 : 16, col);
        label(c, name, x + skillWidth * 0.59, row + 20, 14, locked ? '#a1a7bb' : WHITE);
        let line =
          cd > 0
            ? cd.toFixed(1) + ' 秒'
            : i === 4
              ? m.charge >= 100
                ? '就绪'
                : Math.floor(m.charge) + '%'
              : cost + ' 体力';
        if (!cd && unavailable(i)) line = i === 0 ? '分身已满' : '超出距离';
        label(c, line, x + skillWidth / 2 - 4, row + 43, 13, locked ? '#bdc1d8' : col);
        rect(
          c,
          x + 7,
          row + 57,
          (skillWidth - 21) * (i === 4 ? m.charge / 100 : 1 - clamp(cd / (i === 3 ? 2.1 : p.skills[i][3]), 0, 1)),
          3,
          col,
        );
      });
      if (!small && !short)
        label(
          c,
          keyLabel('shift') + ' 冲刺    Esc ' + (b.online ? '菜单' : '暂停'),
          width - 20,
          height - 31,
          13,
          '#e1e6f9',
          'right',
          3,
        );
    }
    if (m.stock)
      label(c, '储能 ×' + m.stock, 105, b.teamGame ? (small ? 268 : 205) : 128, 14, '#ff96df', 'center', 4);
    if (m.p === 7) {
      const v = closest(
        m.aim,
        b.targets(m).filter((f) => distance(m, f) <= 600),
      );
      if (v)
        label(
          c,
          '复制目标 · ' + (v.profile?.ability || POWERS[v.p].name),
          115,
          b.teamGame ? (small ? 268 : 205) : 147,
          15,
          v.color,
          'center',
          4,
        );
    }
    c.restore();
  }
  radar(b: Battle, w: number, tiny: boolean) {
    const c = this.c,
      n = tiny ? 102 : 135,
      x = w - n - 18,
      y = tiny ? (b.online && !b.freight && this.w <= 520 ? 176 : 85) : 69;
    c.save();
    c.translate(x, y);
    panel(c, 0, 0, n, n, '#0b0e20df', '#9197bb');
    c.clip();
    for (let o of b.blocks)
      if (o.hp)
        rect(
          c,
          ((o.x - o.w / 2) * n) / WORLD,
          ((o.y - o.h / 2) * n) / WORLD,
          (o.w * n) / WORLD,
          (o.h * n) / WORLD,
          '#525a7b',
        );
    const unit = n / WORLD;
    if (!b.delivery.done) {
      const p = b.delivery.owner == null ? b.delivery : b.stations[b.delivery.to];
      label(c, '✉', p.x * unit, p.y * unit, 15, '#ffda73', 'center', 2);
    }
    if (b.storyEnabled !== false && !b.me.dead && !(b.me.story.done & 1)) {
      for (const p of b.stations) {
        const px = p.x * unit,
          py = p.y * unit;
        path(c, [px, py - 5, px + 5, py, px, py + 5, px - 5, py], '#19334a', '#76eaff', 1.5);
      }
    }
    for (const g of b.brush) circle(c, g.x * unit, g.y * unit, 3, '#438569');
    for (const u of b.camps)
      circle(c, u.x * unit, u.y * unit, u.buff ? 4 : 3, u.hp ? campColor(u) : '#50566b', INK, 1);
    for (const z of b.clouds) circle(c, z.x * unit, z.y * unit, z.r * unit, '#ddddddaa');
    if (b.mode === 'bomb') {
      for (const site of b.sites) label(c, site.label, site.x * unit, site.y * unit, 14, '#ffd572', 'center', 3);
      const q = b.bomb;
      if (q.owner == null || b.me.team === b.attacking) {
        const p = q.owner == null ? q : b.fighters[q.owner];
        circle(c, p.x * unit, p.y * unit, 7, null, '#ffd572', 2);
      }
    } else if (b.mode === 'tower') {
      for (const lane of lanes)
        path(
          c,
          routePoints(b.map, lane).map((n) => n * unit),
          null,
          '#aab8db88',
          3,
        );
      for (const u of b.towers) {
        if (!u.hp) continue;
        rect(c, u.x * unit - 4, u.y * unit - 4, 8, 8, TEAM_COLORS[u.team]);
        if (u.team !== b.me.team || !u.pack || u.pack.cooldown) continue;
        const px = u.pack.x * unit,
          py = u.pack.y * unit;
        circle(c, px, py, 4, INK);
        rect(c, px - 3, py - 1, 6, 2, '#6affb7');
        rect(c, px - 1, py - 3, 2, 6, '#6affb7');
      }
      for (const m of b.minions) circle(c, m.x * unit, m.y * unit, 1.5, TEAM_COLORS[m.team]);
    } else if (b.freight) paintFreight(c, b, unit);
    else circle(c, n / 2, n / 2, (b.radius * n) / WORLD, null, '#ff859e', 2);
    if (b.caseFile) paintCase(c, b, unit);
    for (let f of b.combatants())
      if (
        !f.dead &&
        b.visible(f, this.viewer) &&
        (!b.caseFile || f === this.viewer || distance(f, this.viewer) < 540) &&
        (!b.freight || f.team === this.viewer.team || this.viewer.scan || distance(f, this.viewer) < 540)
      )
        circle(
          c,
          (f.x * n) / WORLD,
          (f.y * n) / WORLD,
          f === b.me ? 5 : 3,
          f === b.me ? LIME : b.teamGame ? TEAM_COLORS[f.team] : '#ff777d',
          INK,
          1,
        );
    c.restore();
  }
}

export { mapPreview, View, timeText, LIME, TEAM_COLORS, WHITE, circle, label, path, INK, rect, panel };
