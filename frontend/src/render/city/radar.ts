import { W, H, L, R, halfDeck, water, gates, prisons, rail, midX, mid, bushes } from '../../../../shared/city/map';
import { visible, type Match } from '../../../../shared/city/match';
import { circle, rect, path, team, gold, ink } from './islands';
export function radar(c: CanvasRenderingContext2D, s: Match, size: number) {
  const r = size / W;
  c.save();
  c.scale(r, r);
  rect(c, -55, -55, W + 110, H + 110, '#061d32eb', 70);
  for (const x of [0, R]) rect(c, x, 0, L, H, '#668580', 24);
  for (const b of water) rect(c, b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, ink);
  for (const b of bushes) rect(c, b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, '#38734d');
  for (const b of s.walls) rect(c, b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, '#293547');
  for (const lane of [0, 1]) {
    const route = (m: number) => [L, (L + midX * 2) / 3, (R + midX * 2) / 3, R].flatMap((x) => [x, rail(m, lane, x)]);
    path(c, route(s.mode), '#bca786', halfDeck * 1.7);
    if (s.switchAt - s.tick <= 300) {
      c.setLineDash([70, 45]);
      path(c, route(s.next), gold, 34);
      c.setLineDash([]);
    }
  }
  for (const g of gates) circle(c, g.x, g.y, 107, team[g.team], 33);
  for (const g of prisons) circle(c, g.x, mid, 90, gold, 32);
  for (const t of s.towers)
    if (!t.back) {
      const { x, y } = t;
      path(c, [x - 95, y, x, y - 120, x + 95, y, x, y + 120, x - 95, y], ink, 55);
      path(c, [x - 95, y, x, y - 120, x + 95, y, x, y + 120], t.down ? gold : team[t.team]);
    }
  for (const p of s.players)
    if (visible(s, p, 0)) {
      circle(c, p.x, p.y, p.id ? 55 : 94, ink);
      circle(c, p.x, p.y, p.id ? 37 : 65, p.id ? team[p.team] : '#fff864');
    }
  c.restore();
}
