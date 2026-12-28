import type { Point } from '../../../../shared/city/map';
import {
  carried, hidden, hz, placed, scoreWait, towerRange, waitFor, type Fighter, type Match, type Tower,
} from '../../../../shared/city/match';
import { nameOf, towerStatus } from '../../city/hud';
import { circle, glow, INK, label, LIME, path, rect } from '../brush';
import { healthBar, HealthFeedback, impact } from '../health';
import { captureBody } from '../occlusion';
import { bodyHeight, groundScale, modelHeading, screenOffset, upright, type GroundView } from '../projection';
import { raisedTower } from '../props';
import { gold, team, text } from './islands';
import { model } from './models';

type C = CanvasRenderingContext2D;

export function towerPoint(s: Match, t: Tower): Point {
  if (t.carrier < 0) return t;
  // The tether always starts at the true location used for scoring and the radar.
  return { x: t.x + (s.players[t.carrier].team ? 68 : -68), y: t.y };
}

export function base(c: C, t: Tower, p: Point, wire: boolean) {
  const hue = wire ? '#222' : t.stolen || t.scoreTime ? gold : team[t.team];
  if (t.carrier >= 0) {
    path(c, [t.x, t.y, p.x, p.y], null, wire ? '#fff' : INK, 6);
    c.setLineDash([5, 5]);
    path(c, [t.x, t.y, p.x, p.y], null, hue, 3);
    c.setLineDash([]);
  } else if (t.team && !t.down && !t.stolen && !placed(t)) {
    c.setLineDash([8, 8]);
    circle(c, p.x, p.y, towerRange, wire ? null : hue + '08', wire ? '#777' : hue + '99', 2);
    c.setLineDash([]);
  }
  circle(c, p.x, p.y, 39, wire ? null : '#121930ac', hue, t.scoreTime ? 4 : 2);
}

export function tower(c: C, s: Match, t: Tower, p: Point, wire: boolean) {
  if (wire) {
    const hue = t.team ? '#222' : '#fff';
    rect(c, p.x - 30, p.y - 31, 60, 60, '#111');
    rect(c, p.x - 27, p.y - 28, 54, 54, hue);
    text(c, p.x, p.y, t.down ? '停机' : t.stolen ? '被夺' : t.team ? '敌塔' : '我塔', '#fff', 19);
    return;
  }
  const tint = t.down ? '#9ba6be' : team[t.team];
  glow(c, p.x, p.y, 52, tint + '70');
  raisedTower(c, { ...p, r: 41, core: !!t.scoreTime }, tint, s.tick / hz);
  if (t.down || t.lock || t.stolen) {
    circle(c, p.x, p.y, 34, null, t.down ? '#8794a6' : gold, 2);
    if (t.down) path(c, [p.x - 8, p.y - 8, p.x + 8, p.y + 8], null, '#fff', 4);
  }
}

export function fighter(c: C, s: Match, p: Fighter, wire: boolean, covered: boolean, feedback: HealthFeedback) {
  const color = p.id ? team[p.team] : LIME;
  let live = false;
  c.save();
  c.translate(p.x, p.y);
  if (p.guard || p.hold) circle(c, 0, 0, 37, null, wire ? '#666' : p.hold ? gold : '#a8ffff', 3);
  if (wire) {
    circle(c, 0, 0, 27, p.team ? '#111' : '#fff', p.team ? '#fff' : '#111', 3);
    if (!p.id) circle(c, 0, 0, 32, null, '#111', 3);
    const dx = Math.cos(p.angle), dy = Math.sin(p.angle);
    path(c, [27 * dx, 27 * dy, 45 * dx, 45 * dy], null, '#111', 6);
    text(c, 0, 0, p.id ? (p.team ? '敌' : '友') : '我', '#fff', 22);
  } else {
    const hurt = feedback.intensity(p);
    glow(c, 7, 5, 24, '#01061652');
    circle(c, 0, 0, 25, null, color, 1.6);
    circle(c, 0, 0, 22, null, '#ffdc8988', .7);
    upright(c);
    const body = (target: C) => { live = model(target, p, s.tick, s.level); };
    if (covered || hurt > 0) captureBody(c, covered ? p : undefined, color, body, hurt);
    else body(c);
    c.save();
    c.translate(0, -bodyHeight * .43 / groundScale);
    impact(c, hurt);
    c.restore();
    const heading = modelHeading(p.angle);
    c.rotate(heading);
    const reach = 40 + Math.max(0, -Math.sin(heading)) ** 4 * (bodyHeight / groundScale - 40);
    path(c, [reach - 6, -4, reach + 4, 0, reach - 6, 4, reach - 4, 0], color, INK, 1);
  }
  c.restore();
  return live;
}

// Lay out names in screen pixels. The carrier and its tower can have the same
// simulation coordinates, and a second fighter can be standing on a dropped tower.
export function nameplates(c: C, s: Match, players: Fighter[], towers: Tower[], feedback: HealthFeedback,
  view: GroundView, w: number, h: number, follow: boolean, wire: boolean) {
  const z = view.s;
  const scale = Math.min(1.4, Math.max(.74, z));
  const used: { x: number; y: number; radius: number }[] = [];
  function title(value: string, x: number, y: number, size: number, color: string) {
    if (!wire) return label(c, value, x, y, size, color, 'center', 3 * scale);
    c.strokeStyle = '#111';
    c.lineWidth = 3 * scale;
    c.font = 'bold ' + size + 'px Arial,"Microsoft YaHei",sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.strokeText(value, x, y);
    c.fillStyle = '#fff';
    c.fillText(value, x, y);
  }
  function plate(p: Point, unit: Fighter | Tower, color: string, name: string, progress: number, lift: number) {
    const pos = screenOffset(view, p);
    const anchor = w / 2 + pos.x;
    let x = anchor;
    let y = h / 2 + pos.y - lift * z;
    const width = follow ? ('dead' in unit ? 68 : 84) * scale : Math.max(9, z * 63);
    const height = follow ? 7 * scale : Math.max(2, z * 9);
    const radius = width / 2 + 3;
    if (anchor < -radius || anchor > w + radius || y < -height || y > h + 30) return;
    if (follow) {
      const line = 27 * scale;
      const top = w < 500 ? 120 : w < 610 ? 112 : h <= 590 || w <= 1080 ? 130 : 192;
      const source = y;
      // Prefer the short gap beside an adjacent label. Stacking all of them
      // vertically would push the topmost name behind the clock on phones.
      for (let row = 0; row <= used.length; row++) {
        y = source + (source - row * line >= top ? -row : row) * line;
        const near = used.filter(other => Math.abs(y - other.y) < line - .01);
        const choices = [anchor, ...near.flatMap(o => [o.x - o.radius - radius, o.x + o.radius + radius])];
        choices.sort((a, b) => Math.abs(a - anchor) - Math.abs(b - anchor));
        const slot = choices.find(at => Math.abs(at - anchor) <= width * 1.25 &&
          at >= radius && at <= w - radius && near.every(o => Math.abs(at - o.x) >= radius + o.radius - .01));
        if (slot != null) { x = slot; break; }
      }
      if (Math.abs(x - anchor) > 10 || Math.abs(y - source) > line) {
        path(c, [x, y + height, anchor, source + 17 * scale], null, wire ? '#555' : color + 'ac', 1.4);
      }
      used.push({ x, y, radius });
      const tint = 'dead' in unit && !unit.id ? LIME : color;
      title(name, x, y - 10 * scale, 13 * scale, tint);
    }
    const left = x - width / 2;
    if (wire) {
      rect(c, left - 1, y - 1, width + 2, height + 2, '#111');
      rect(c, left, y, width * unit.hp / unit.max, height, '#fff');
    } else healthBar(c, left, y, width, height, unit, feedback, color);
    if (progress > 0) {
      rect(c, left - 1, y + height + 1, width + 2, 5, wire ? '#000' : INK);
      rect(c, left, y + height + 2, width * progress, 3, wire ? '#fff' : gold);
    }
  }
  for (const p of players) {
    const focus = p.hold ? s.towers[p.focus] : undefined;
    const wait = focus ? waitFor(p, focus) : 0;
    const progress = wait ? p.hold / wait : 0;
    const tag = focus ? (focus.team === p.team ? '抢回' : '夺塔') + Math.floor(100 * progress) + '%'
      : !p.team && hidden(p) && !carried(s, p) ? '隐蔽' : '';
    const color = p.id ? p.team ? '#ff667b' : team[0] : '#6aff86';
    const name = (p.id ? '' : '▼ ') + (tag || nameOf(p));
    plate(p, p, color, name, progress, wire ? 43 : bodyHeight + 14);
    if (!follow && !p.id) {
      const pos = screenOffset(view, p);
      title('▼', w / 2 + pos.x, h / 2 + pos.y - (bodyHeight + 14) * z - 8, 14, LIME);
    }
  }
  for (const t of towers) {
    const tag = (t.id % 2 ? '下塔 · ' : '上塔 · ') + towerStatus(t);
    const tint = t.down || t.stolen || t.scoreTime ? gold : team[t.team];
    plate(towerPoint(s, t), t, tint, tag, t.scoreTime / scoreWait(t), t.scoreTime ? 68 : 54);
  }
}
