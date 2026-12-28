import { radar } from './radar';
import {
  L,
  R,
  H,
  water,
  bushes,
  rail,
  halfDeck,
  mid,
  midX,
  gates,
  prisons,
  dist,
  type Point,
} from '../../../../shared/city/map';
import {
  carried,
  hidden,
  hz,
  scoreWait,
  visible,
  waitFor,
  type Match,
  type Tower,
} from '../../../../shared/city/match';
import { groundScale as g, groundSkew as k, skewGround, upright } from '../projection';
import { finishModels, model } from './models';
import { circle, rect, path, paint, team, deep, gold, ink, text, scenery, bridge } from './islands';
type C = CanvasRenderingContext2D;
function tower(c: C, t: Tower, tick: number, redCarrier: boolean) {
  const color = t.down ? '#979ba9' : team[t.team],
    shade = t.down ? '#5c6a75' : deep[t.team];
  const float = Math.sin(tick * 0.07) * 4;
  c.save();
  c.translate(t.x, t.y);
  if (t.carrier < 0) {
    circle(c, 6, 8, 55, '#12213368');
    circle(c, 0, 0, 48, ink);
    circle(c, 0, 0, 44, gold, 4);
  }
  upright(c);
  if (t.carrier >= 0) {
    c.translate(redCarrier ? 78 : -78, -12);
    c.scale(0.74, 0.74);
  }
  if (t.down) c.scale(1, 0.65);
  for (let i = 0; i < 4; i++) {
    const d = i % 2 ? 1 : -1,
      y = i < 2 ? -30 : 20;
    path(c, [d * 18, -30, d * 44, y - 11, d * 44, y + 5], ink, 15);
    path(c, [d * 18, -30, d * 44, y - 11, d * 44, y + 5], gold, 7);
    rect(c, d * 44 - 9, y, 18, 10, ink, 3);
  }
  for (const [y, r, hue] of [
    [-20, 39, ink],
    [-26, 39, '#cf904a'],
    [-32, 38, gold],
    [-38, 33, shade],
    [-55, 32, shade],
    [-62, 38, ink],
    [-69, 38, gold],
    [-74, 32, ink],
  ] as const)
    circle(c, 0, y, r, hue);
  for (let j = -1; j <= 1; j++) rect(c, j * 23 - 4, -44, 8, 31, j ? ink : color, 4);
  for (const d of [-1, 1]) (path(c, [d * 39, -64, d * 48, -110, d * 22, -85, d * 26, -56], shade), paint(c, gold, 4));
  c.translate(0, float);
  c.shadowColor = color;
  c.shadowBlur = 16;
  path(c, [0, -140, 23, -102, 0, -68, -23, -102], color);
  paint(c, '#fff3c4', 3);
  c.shadowBlur = 0;
  path(c, [0, -140, 0, -102, -23, -102], '#ffffffb3');
  path(c, [23, -102, 0, -68, 0, -102], shade);
  c.restore();
}
function wall(c: C, b: Match['walls'][number]) {
  const { x, y, w, h } = b,
    a = x - w / 2,
    d = y - h / 2,
    crate = b.kind === 'crate',
    z = crate ? 52 : b.kind === 'low' ? 23 : 46;
  rect(c, a + 6, d + 7, w + 8, h + 9, '#18253355', 8);
  for (let i = 0; i <= z; i += 2) rect(c, a - k * i, d - i, w, h, crate ? '#704531' : i < 9 ? '#223346' : '#425871', 6);
  c.save();
  c.translate(a - k * z, d - z);
  rect(c, 0, 0, w, h, crate ? '#f3b968' : '#e2dbb2', 6);
  rect(c, 5, 5, w - 10, h - 10, crate ? '#98512f' : '#647d89', 4);
  if (crate) {
    for (const d of [0, 1]) path(c, [8, 8 + d * (h - 16), w - 8, h - 8 - d * (h - 16)], '#ffc86c', 7);
    if (b.hp < 60) path(c, [18, 0, 29, 35, 12, 49, 26, h], ink, 4);
  } else {
    for (let i = 0; i < Math.floor(w / 43); i++) {
      const width = (w - 12) / Math.floor(w / 43);
      rect(c, 6 + i * width, 7, width - 2, h - 15, '#98a8a4', 4);
    }
    for (const i of [0, w - 16]) (rect(c, i, 0, 16, h, '#c3985f', 4), rect(c, i + 3, 3, 10, h - 8, gold, 2));
  }
  c.restore();
}
function meter(c: C, p: Point, h: number, v: number, color: string, label: string) {
  c.save();
  c.translate(p.x, p.y);
  upright(c);
  c.translate(0, -h);
  rect(c, -36, 0, 72, 11, ink, 4);
  rect(c, -33, 3, 66 * v, 5, color, 2);
  if (label) {
    c.scale(1, 1 / g);
    c.font = '900 18px sans-serif';
    c.textAlign = 'center';
    c.lineWidth = 5;
    c.strokeStyle = ink;
    c.strokeText(label, 0, -6);
    c.fillStyle = color;
    c.fillText(label, 0, -6);
  }
  c.restore();
}
export function createView(canvas: HTMLCanvasElement) {
  const c = canvas.getContext('2d')!;
  let bg: HTMLCanvasElement | undefined,
    mode = -1,
    zoom = 1,
    ox = 0,
    oy = 0;
  function point(x: number, y: number) {
    const dy = (y - oy) / zoom / g;
    return { x: (x - ox) / zoom + k * dy + midX, y: dy + mid };
  }
  function draw(s: Match, follow: boolean, wire = false, lens?: Point) {
    if (wire && lens) {
      draw(s, follow, true);
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      const ratio = canvas.width / innerWidth;
      circle(c, lens.x * ratio, lens.y * ratio, 120 * ratio, 'white', 4 * ratio);
      c.clip();
      draw(s, follow);
      c.restore();
      return;
    }
    const width = innerWidth,
      height = innerHeight,
      dpr = Math.min(2, devicePixelRatio);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    const me = s.players[0],
      t = carried(s, me);
    const base = Math.min(width / 4270, (height - (height < 580 ? 76 : 136)) / 1720);
    zoom = follow ? Math.max(base, Math.max(0.58, Math.min(width / 1450, height / 930))) : base;
    ox = width / 2;
    oy = height / 2;
    if (follow) {
      const offsetX = (me.x - midX - k * (me.y - mid)) * zoom,
        offsetY = (me.y - mid - 42) * zoom * g;
      const edge = (value: number, span: number, screen: number) =>
        Math.sign(value) * Math.min(Math.abs(value), Math.max(0, span * zoom - screen / 2));
      ox -= edge(offsetX, 2310, width);
      oy -= edge(offsetY, 1030, height);
    }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = wire ? '#191919' : '#0a1c32';
    c.fillRect(0, 0, width, height);
    c.translate(ox, oy);
    c.scale(zoom, zoom);
    if (!wire) {
      if (!bg || mode !== s.mode) {
        mode = s.mode;
        bg = scenery(mode);
      }
      c.drawImage(bg, -bg.width / 2, -bg.height / 2);
    }
    c.scale(1, g);
    skewGround(c);
    c.translate(-midX, -mid);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    if (wire) {
      for (const x of [0, R]) rect(c, x, 0, L, H, '#ddd');
      for (const b of water) rect(c, b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, '#191919');
      for (const lane of [0, 1]) {
        const xs = [L, L + (R - L) / 3, R - (R - L) / 3, R];
        path(
          c,
          [
            ...xs.flatMap((x) => [x, rail(s.mode, lane, x) - halfDeck]),
            ...xs.reverse().flatMap((x) => [x, rail(s.mode, lane, x) + halfDeck]),
          ],
          '#ddd',
        );
      }
      for (const b of bushes) {
        rect(c, b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, '#999');
        text(c, b.x, b.y, '草丛');
      }
      for (const a of [...gates, ...prisons]) circle(c, a.x, a.y, 106, '#333', 7);
    }
    if (s.switchAt - s.tick <= 5 * hz) bridge(c, s.next, true);
    for (const p of [...gates, ...prisons]) {
      const prison = prisons.includes(p);
      const active = t && (t.stolen ? prison && !p.team : !prison && p.team);
      if (active) circle(c, p.x, p.y, 116 + Math.sin(s.tick * 0.09) * 5, '#fff278', 7);
      text(
        c,
        p.x,
        p.y + (prison ? 51 : 0),
        prison ? '俘获' : p.team ? '部署' : '守卫',
        active ? '#fff27b' : '#fff6d8',
        21,
      );
    }
    const players = s.players.filter(
      (p) =>
        visible(s, p, 0) &&
        Math.abs(ox + zoom * (p.x - midX - k * (p.y - mid)) - width / 2) < width / 2 + 170 &&
        Math.abs(oy + zoom * g * (p.y - mid) - height / 2) < height / 2 + 200,
    );
    const layers: { y: number; render: () => void }[] = [];
    for (const w of s.walls)
      layers.push({
        y: w.y + w.h / 2,
        render: () => {
          c.save();
          if (
            players.some(
              (p) => p.y < w.y + w.h / 2 && Math.abs(p.y - w.y) < w.h / 2 + 61 && Math.abs(p.x - w.x) < w.w / 2 + 37,
            )
          )
            c.globalAlpha = 0.55;
          if (wire) {
            rect(c, w.x - w.w / 2, w.y - w.h / 2, w.w, w.h, w.kind === 'low' ? '#777' : '#303030', 4);
            if (w.kind === 'crate') text(c, w.x, w.y, '箱');
            c.restore();
            return;
          }
          wall(c, w);
          if (w.kind === 'stone' && w.w > 130 && w.h > 60) {
            const side = Number(w.x > midX);
            c.translate(w.x, w.y - 56);
            upright(c);
            rect(c, -4, -116, 8, 124, ink);
            rect(c, -2, -116, 3, 124, gold);
            path(c, [0, -110, 72, -98, 52, -75, 69, -55, 0, -68], deep[side]);
            paint(c, gold, 3);
            path(c, [13, -88, 26, -102, 39, -86, 26, -73], team[side]);
            circle(c, 0, -119, 7, gold);
          }
          c.restore();
        },
      });
    for (const o of s.towers)
      if (!o.back) {
        layers.push({
          y: o.y - 1,
          render: () => {
            if (wire) {
              const x = o.x + (o.carrier < 0 ? 0 : s.players[o.carrier]?.team ? 78 : -78);
              rect(c, x - 43, o.y - 48, 86, 86, o.team ? '#222' : '#fff', 6);
              text(c, x, o.y - 8, o.team ? '敌塔' : '我塔');
            } else tower(c, o, s.tick, !!s.players[o.carrier]?.team);
          },
        });
        if (o.scoreTime) circle(c, o.x, o.y, 62, gold, 6);
      }
    let live = 0;
    for (const p of players) {
      circle(c, p.x + 3, p.y + 5, 31, '#00122a66');
      circle(c, p.x, p.y, 36, p.id ? team[p.team] : '#fff558', 6);
      if (!p.id) circle(c, p.x, p.y, 43, ink, 2);
      if (p.guard) circle(c, p.x, p.y, 50, '#a8ffff', 4);
      layers.push({
        y: p.y,
        render: () => {
          if (wire) {
            circle(c, p.x, p.y, 35, p.team ? '#222' : 'white');
            circle(c, p.x, p.y, 35, p.team ? 'white' : 'black', 5);
            path(c, [p.x, p.y, p.x + Math.cos(p.angle) * 56, p.y + Math.sin(p.angle) * 56], '#666', 8);
            text(c, p.x, p.y, p.id ? (p.team ? '敌' : '友') : '我');
            return;
          }
          c.save();
          c.translate(p.x, p.y);
          upright(c);
          c.scale(1.24, 1.24);
          if (model(c, p, s.tick, s.level)) live++;
          c.restore();
        },
      });
    }
    layers.sort((a, b) => a.y - b.y).forEach((x) => x.render());
    if (!wire) finishModels();
    canvas.dataset.models = String(live);
    for (const e of s.effects) {
      const len = (e.until - s.tick) / 11;
      const pts = [e.x - 10, e.y - 44, e.to.x - 10, e.to.y - 40];
      path(c, pts, team[e.team], len * 13);
      path(c, pts, 'white', len * 5);
      circle(c, pts[2], pts[3], 18 * len, '#fff6b4', 5);
      text(c, e.to.x, e.to.y - 104 - 45 * (1 - len), '−' + e.amount, '#ffecaf', 22);
    }
    for (const o of s.towers)
      if (!o.back) {
        const p = { x: o.x + (o.carrier < 0 ? 0 : s.players[o.carrier]?.team ? 78 : -78), y: o.y };
        const label = o.down
          ? (o.lock ? '保护' : '停机') + Math.ceil(o.down / hz) + 's'
          : o.scoreTime
            ? (o.stolen ? '俘获' : '部署') + Math.ceil((scoreWait(o) - o.scoreTime) / hz) + 's'
            : o.stolen
              ? '被夺'
              : o.lock
                ? '保护'
                : '';
        meter(
          c,
          p,
          o.down ? 100 : o.carrier >= 0 ? 140 : 155,
          o.scoreTime ? o.scoreTime / scoreWait(o) : o.hp / 100,
          o.down || o.scoreTime ? gold : team[o.team],
          label,
        );
      }
    for (const p of players) {
      const label = p.hold
        ? '夺取 ' + Math.floor((100 * p.hold) / waitFor(p, s.towers[p.focus])) + '%'
        : p.id
          ? ''
          : hidden(p) && !t
            ? '潜伏'
            : '我';
      meter(c, p, 136, p.hp / 120, p.id ? team[p.team] : '#ffff72', label);
      if (p.hold) circle(c, p.x, p.y, 48, gold, 6);
    }
    if (follow) {
      c.save();
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      const small = height < 580 || width < 700;
      c.translate(16, small ? 46 : 78);
      radar(c, s, small ? 125 : 204);
      c.restore();
    }
    if (!s.tick) {
      const a = s.towers[0];
      if (dist(a, me) < 120) text(c, a.x, a.y - 194, '搬我', gold, 22);
    }
  }
  return { draw, point };
}
