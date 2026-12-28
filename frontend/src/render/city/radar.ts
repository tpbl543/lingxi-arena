import { W, H, L, R, halfDeck, water, gates, prisons, rail, midX, bushes } from '../../../../shared/city/map';
import { hz, seatRadius, visible, type Match } from '../../../../shared/city/match';
import { groundPosition, type GroundView } from '../projection';
import { LIME, TEAM_COLORS, INK } from '../brush';
import { circle, rect, path } from './islands';

// The radar stays north-up. Project the four corners back onto the map; a
// rectangle would hide the viewing offset from the tilted ground plane.
export function radar(c: CanvasRenderingContext2D, s: Match, view: GroundView,
  width: number, height: number, wire: boolean) {
  const narrow = width < 500;
  const compact = height <= 590 || width <= 1080;
  const size = narrow ? 91 : compact ? 106 : 164;
  const gap = width <= 740 ? 7 : compact ? 10 : 16;
  const r = size / W;
  const palette = wire ? ['#fff', '#999'] : TEAM_COLORS;
  const gold = wire ? '#fff' : '#ffda70';
  const edge = wire ? '#111' : INK;
  c.save();
  c.translate(width - gap - size - 5, narrow ? 198 : compact ? 53 : 75);
  rect(c, -5, -5, size + 10, r * H + 10, wire ? '#aaa' : '#cedaea88', 6);
  rect(c, -4, -4, size + 8, r * H + 8, wire ? '#000' : '#101930f5', 5);
  c.scale(r, r);
  for (const x of [0, R]) rect(c, x, 0, L, H, wire ? '#3c3c3c' : '#354c67', 24);
  for (const b of water) rect(c, b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, wire ? '#000' : '#16213c');
  for (const b of bushes) rect(c, b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, wire ? '#666' : '#3b8c70');
  for (const b of s.walls) rect(c, b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, wire ? '#141414' : '#1d263e');
  for (const lane of [0, 1]) {
    const route = (m: number) => [L, (L + midX * 2) / 3, (R + midX * 2) / 3, R].flatMap((x) => [x, rail(m, lane, x)]);
    path(c, route(s.mode), wire ? '#777' : '#647b94', halfDeck * 1.65);
    path(c, route(s.mode), wire ? '#aaa' : '#c5d8f688', 1 / r);
    if (s.switchAt - s.tick <= 5 * hz) {
      c.setLineDash([70, 45]);
      path(c, route(s.next), gold, 1.5 / r);
      c.setLineDash([]);
    }
  }
  c.save();
  c.beginPath();
  c.rect(0, 0, W, H);
  c.clip();
  const corners = [-1, -1, 1, -1, 1, 1, -1, 1, -1, -1];
  const outline: number[] = [];
  for (let i = 0; i < corners.length; i += 2) {
    const p = groundPosition(view, corners[i] * width / 2, corners[i + 1] * height / 2);
    outline.push(p.x, p.y);
  }
  path(c, outline, '#ffffff10');
  path(c, outline, '#ffffffa6', 1 / r);
  c.restore();
  for (const g of gates) circle(c, g.x, g.y, seatRadius, palette[g.team], 1.2 / r);
  for (const g of prisons) circle(c, g.x, g.y, seatRadius, gold, 1.2 / r);
  const d = 4.1 / r;
  for (const t of s.towers) {
    if (t.back) continue;
    const { x, y } = t;
    const hue = t.down || t.stolen ? gold : palette[t.team];
    const diamond = [x - d, y, x, y - d, x + d, y, x, y + d, x - d, y];
    path(c, diamond, edge, 3 / r);
    path(c, diamond, hue);
    if (t.scoreTime || t.carrier >= 0) circle(c, x, y, d * 1.65, hue, 1.3 / r);
  }
  for (const p of s.players) {
    if (!visible(s, p, 0)) continue;
    const radius = (p.id ? 2.4 : 3.4) / r;
    circle(c, p.x, p.y, radius + 1 / r, edge);
    circle(c, p.x, p.y, radius, p.id ? palette[p.team] : wire ? '#fff' : LIME);
  }
  c.restore();
}
