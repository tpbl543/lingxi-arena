import { WORLD } from '../../../shared/maps';
import {
  L, R, west, east, north, south, lanes, halfDeck, rail, gates, prisons, water, footways,
} from '../../../shared/city/arena';
import { cityRules, type City } from '../../../shared/city/objectives';
import { basic, circle, INK, label, monoCaption, path, rect, TEAM_COLORS, WHITE } from './brush';
import { groundScale, groundSkew, upright } from './projection';

type Brush = CanvasRenderingContext2D;
const gold = '#ffda7e';
const banks = [[west, L], [R, east]] as const;

function coast(c: Brush, x: number, y: number, w: number, h: number, fill: string) {
  path(c, [x, y, x + w, y, x + w, y + h, x, y + h], basic(c) ? INK : fill, '#6a93a8', 5);
}

// Only the fixed banks belong to the floor cache. The bridge changes under
// players, and its warning uses the very same route on the radar and field.
export function harborFloor(c: Brush, simple: boolean) {
  const detail = !simple && !basic(c);
  rect(c, 0, 0, WORLD, WORLD, basic(c) ? INK : '#103953');
  if (detail) {
    const sea = c.createRadialGradient(WORLD / 2, WORLD / 2, 10, WORLD / 2, WORLD / 2, WORLD / 2);
    sea.addColorStop(0, '#176477');
    sea.addColorStop(0.6, '#103853');
    sea.addColorStop(1, '#0a1a34');
    rect(c, 0, 0, WORLD, WORLD, sea);
    for (let row = 0; row < WORLD / 59; row++) {
      for (let col = 0; col < WORLD / 92; col++) {
        const x = col * 92 + (row * 29 + col * 67) % 91;
        const y = row * 59 + (row * 7 + col * 47) % 53;
        path(c, [x, y, x + 14, y - 3, x + 39, y], null, '#9de4ec23', 3);
      }
    }
  }
  for (const [side, [x, end]] of banks.entries()) {
    const w = end - x, h = south - north, tint = TEAM_COLORS[side];
    if (detail) {
      rect(c, x, south, w, 42, '#132441');
      rect(c, x, south, w, 16, '#50647c');
      for (let i = x; i < end - 36; i += 72) rect(c, i, south, 34, 45, '#2b425d');
    }
    coast(c, x, north, w, h, '#283a59');
    if (!detail) continue;
    for (let u = x + 6; u < end - 6; u += 145) {
      for (let v = north + 6; v < south - 6; v += 145) {
        const dx = Math.min(142, end - u - 5), dy = Math.min(142, south - v - 5);
        rect(c, u, v, dx, dy, '#56769555');
        rect(c, u, v + 2, dx, dy - 2, '#223651');
        circle(c, u + 6, v + 6, 2, '#617f98');
      }
    }
    for (const y of lanes) {
      rect(c, x, y - halfDeck, w, 2 * halfDeck, '#131f35a8');
      for (const d of [-1, 1]) rect(c, x, y + d * halfDeck, w, 3, tint + '70');
      for (let i = 45; i < w; i += 126) {
        const a = side ? end - i : x + i;
        path(c, [a, y - 15, a + (side ? -14 : 14), y, a, y + 15], null, tint + '77', 5);
      }
    }
  }
  for (const o of water) {
    const x = o.x - o.w / 2, y = o.y - o.h / 2;
    coast(c, x, y, o.w, o.h, '#135873');
    if (!detail) continue;
    for (let v = y + 12; v < y + o.h; v += 24) {
      const u = x + 8 + (v * 23) % (o.w - 55);
      path(c, [u, v, u + 13, v - 4, u + 34, v], null, '#91eef666', 2);
    }
  }
  for (const o of footways) {
    const x = o.x - o.w / 2, y = o.y - o.h / 2;
    coast(c, x, y, o.w, o.h, '#513c36');
    if (detail) for (let i = 0; i < o.w; i += 16)
      rect(c, x + i, y, Math.min(14, o.w - i), o.h, '#a87550');
  }
}

const stops = [L, L + (R - L) / 3, R - (R - L) / 3, R];
// Sample the shared rail once at its joints. No per-frame geometry allocation.
const routes = [0, 1, 2].map(mode => lanes.map((_, lane) => {
  const line = (xs: number[], offset: number) => xs.flatMap(x => [x, rail(mode, lane, x) + offset]);
  const upper = line(stops, -halfDeck);
  const lower = line([...stops].reverse(), halfDeck);
  return {upper, lower, deck: [...upper, ...lower], center: line(stops, 0)};
}));

function bridges(c: Brush, mode: number, next: number | undefined, depth: boolean, mini: boolean) {
  c.save();
  for (const { upper, lower, deck, center } of routes[mode]) {
    if (depth) {
      c.save();
      c.translate(24 * groundSkew, 24);
      path(c, deck, '#1b2d42', '#0c2841', 10);
      c.restore();
    }
    path(c, deck, basic(c) ? INK : '#455e78');
    for (const edge of [upper, lower]) {
      if (!basic(c) && !mini) {
        path(c, edge, null, INK, 15);
        path(c, edge, null, '#8fabc6', 9);
        c.setLineDash([16, 15]);
      }
      path(c, edge, null, gold, mini ? 18 : 4);
      c.setLineDash([]);
    }
    if (!basic(c) && !mini) {
      c.setLineDash([25, 24]);
      path(c, center, null, '#f8d992a6', 4);
      c.setLineDash([]);
      for (const [x, y] of [[center[0], center[1]], [center[6], center[7]]]) {
        for (const side of [-1, 1]) {
          const v = y + side * halfDeck;
          circle(c, x, v, 15, '#855a36', INK, 4);
          circle(c, x, v - 6, 10, gold, INK, 2);
        }
      }
    }
  }
  if (next !== undefined) {
    c.setLineDash(mini ? [70, 44] : [18, 12]);
    for (const { center } of routes[next]) path(c, center, null, '#ffef82', mini ? 48 : 8);
  }
  c.restore();
}

function caption(c: Brush, x: number, y: number, text: string, color: string, depth: boolean) {
  c.save();
  c.translate(x, y);
  if (depth) {
    upright(c);
    c.scale(1, 1 / groundScale);
  }
  if (basic(c)) monoCaption(c, text, 0, 0, 16, 110);
  else label(c, text, 0, 0, 18, color, 'center', 5);
  c.restore();
}

function targets(c: Brush, team: number, depth: boolean, mini: boolean) {
  for (const group of [gates, prisons]) {
    const capture = group === prisons;
    for (const p of group) {
      const tint = capture ? gold : TEAM_COLORS[1 - p.team];
      const ours = capture ? p.team === team : p.team !== team;
      const r = cityRules.seatRadius;
      if (!ours) c.setLineDash(mini ? [96, 48] : [13, 10]);
      circle(c, p.x, p.y, r, mini ? null : tint + '24', tint, mini ? 34 : 5);
      c.setLineDash([]);
      if (mini) continue;
      if (capture) circle(c, p.x, p.y, r - 14, null, tint, 2);
      if (!basic(c)) {
        for (let i = 0; i < 8; i++) {
          const a = i * Math.PI / 4;
          circle(c, p.x + r * Math.cos(a), p.y + r * Math.sin(a), 5, tint, INK, 1);
        }
      }
      const type = capture ? '俘获' : '部署';
      caption(c, p.x, p.y + r + 25, ours ? type : '敌方' + type, ours ? tint : WHITE, depth);
    }
  }
}

export function harborField(c: Brush, city: City, time: number, team: number, depth: boolean) {
  bridges(c, city.mode, city.switchAt - time <= cityRules.warning ? city.next : undefined, depth, false);
  targets(c, team, depth, false);
  for (const p of footways) caption(c, p.x, p.y, '仅限步行', '#fff2cc', depth);
}

// Map previews have no battle yet. They show the opening parallel bridges.
export function harborMini(c: Brush, unit: number, city?: City, time = 0, team = 0) {
  c.save();
  c.scale(unit, unit);
  if (city) {
    for (const [x, end] of banks) coast(c, x, north, end - x, south - north, '#354962');
    for (const o of water) rect(c, o.x - o.w / 2, o.y - o.h / 2, o.w, o.h, basic(c) ? INK : '#102037');
  }
  bridges(c, city?.mode ?? 0, city && city.switchAt - time <= cityRules.warning ? city.next : undefined, false, true);
  targets(c, team, false, true);
  c.restore();
}
