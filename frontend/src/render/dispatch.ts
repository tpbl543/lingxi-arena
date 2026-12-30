import { worldSize as W } from '../../../shared/world';
import { floor, local, offices, offset, rules as R, starts } from '../../../shared/dispatch/map';
import { carried, type Dispatch } from '../../../shared/dispatch/match';
import { distance, type Fighter } from '../../../shared/battle';
import { basic, circle, INK, label, LIME, monoCaption, path, rect, TEAM_COLORS } from './brush';
import { raisedMail } from './props';

type Brush = CanvasRenderingContext2D;
const gold = '#ffdb61',
  violet = '#c6a6ff';
const colors = ['#58f9ec', '#ffbf58', '#c5a2ff', '#a6f86d', '#ff86bc', '#8baeff'];

export function postalFloor(c: Brush, l: number) {
  c.save();
  c.translate(l * offset, 0);
  rect(c, 0, 0, W, W, l ? '#172139' : '#31435b');
  if (!basic(c)) {
    c.save();
    const lines = l ? '#22304b' : '#374c64';
    for (let i = 0; i < W; i += 72) {
      rect(c, i, 0, 2, W, lines);
      rect(c, 0, i, W, 2, lines);
    }
    // Postal vehicle lanes above, twin rail beds below.
    for (let axis = 0; axis < 2; axis++) {
      for (const y of l ? [504, 1296, 1944, 2592, 3384] : [600, 1116, 1944, 2772, 3288]) {
        rect(c, 0, y - 92, W, 184, l ? '#11182b' : '#24354b');
        for (const side of [-1, 1]) {
          rect(c, 0, y + side * 86, W, 3, l ? '#4a4574' : '#566579');
          if (l) {
            for (let i = 0; i < W; i += 28) rect(c, i, y + side * 34 - 14, 9, 28, '#293451');
            rect(c, 0, y + side * 34, W, 5, '#67617b');
          } else {
            for (let i = 0; i < W; i += 110) rect(c, i, y + side * 4, 60, 3, '#baa067');
          }
        }
        for (let x = 186; x < W; x += 444) {
          const d = axis ? 1 : Math.sign(W / 2 - x);
          for (let i = 0; i < 2; i++)
            path(
              c,
              [x + i * 16, y - 58, x + i * 16 + d * 10, y - 44, x + i * 16, y - 30],
              null,
              l ? '#736694' : '#627790',
              5,
            );
        }
      }
      c.translate(W, 0);
      c.rotate(Math.PI / 2);
    }
    c.restore();
  }
  for (let i = 0; i < 4; i++) {
    rect(c, 0, 0, W, 12, INK);
    for (let j = 0; j < W; j += 54) rect(c, j, 10, 32, 7, l ? violet : gold);
    c.translate(W, 0);
    c.rotate(Math.PI / 2);
  }
  if (!l)
    starts.forEach((p, i) => {
      circle(c, p.x, p.y, 165, null, TEAM_COLORS[i], 5);
      label(c, '出发区', p.x, p.y + 127, 20, TEAM_COLORS[i], 'center', 4);
    });
  c.restore();
}
function tag(c: Brush, x: number, y: number, r: number, text: string, color: string, round = false) {
  if (round) circle(c, x, y, r, INK, color, 2);
  else path(c, [x - r, y - r, x + r, y - r, x + r, y + r, x - r, y + r], INK, color, 2);
  if (basic(c)) monoCaption(c, text, x, y, r * 1.36, r * 1.8);
  else label(c, text, x, y, r * 1.38, color);
}
export function postSites(c: Brush, b: Dispatch, m: Fighter, depth: boolean) {
  const l = floor(m),
    t = b.time;
  if (!l)
    offices.forEach((p, i) => {
      const { x, y, team } = p,
        armed = b.bomb.site === i,
        fr = armed ? gold : TEAM_COLORS[team];
      circle(c, x, y, R.office, fr + '20', fr, 5);
      circle(c, x, y, R.office - 12, null, INK, 3);
      for (let a = 0; a < 4; a++) {
        c.save();
        c.translate(x, y);
        c.rotate((a * Math.PI) / 2);
        rect(c, -32, R.office - 17, 64, 12, fr);
        c.restore();
      }
      tag(c, x, y - 65, 28, p.label, fr);
      label(
        c,
        armed ? '爆炸 · ' + Math.ceil(b.post.fuse) + 's' : (team === m.team ? '己方' : '敌方') + '快递站',
        x,
        y + 78,
        21,
        fr,
        'center',
        5,
      );
    });
  b.post.pairs.forEach((pair, i) => {
    const { x, y } = pair[l],
      fr = colors[i];
    circle(c, x, y, R.gate, '#100e29ab', fr, 4);
    c.save();
    c.translate(x, y);
    c.rotate(t * 0.8);
    for (let j = 0; j < 8; j++) {
      c.rotate(Math.PI / 4);
      path(c, [-16, -72, 0, -60, 16, -72], null, fr, 6);
    }
    c.restore();
    tag(c, x, y, 25, '' + (i + 1), fr, true);
    label(c, l ? '↑ 地上' : '↓ 地下', x, y + R.gate + 16, 18, fr, 'center', 5);
  });
  for (const q of b.post.parcels) {
    if (q.owner != null || floor(q) !== l) continue;
    const color = q.team === m.team && !q.real ? violet : gold;
    if (depth) raisedMail(c, q.x, q.y, color, t);
    else tag(c, q.x, q.y, 19, '◆', color);
    label(
      c,
      q.site >= 0 ? '已投递' : q.team !== m.team ? '快递' : q.transit ? '退件中' : q.real ? '真件' : '假件',
      q.x,
      q.y - 35,
      16,
      color,
      'center',
      4,
    );
  }
}
export function postMap(c: Brush, b: Dispatch, m: Fighter, l: number, n: number) {
  const s = n / W,
    big = n > 170,
    r = big ? Math.max(9, n * 0.029) : 6;
  const x = (p: { x: number; y: number }) => local(p) * s;
  rect(c, 0, 0, n, n, l ? '#171b34' : '#1b3045');
  if (!basic(c)) {
    for (let i = 1; i < 6; i++) {
      rect(c, (n * i) / 6, 0, 1, n, '#ffffff13');
      rect(c, 0, (n * i) / 6, n, 1, '#ffffff13');
    }
  }
  for (const a of b.blocks)
    if (floor(a) === l && a.hp) {
      c.globalAlpha = basic(c) ? 0.4 : 1;
      rect(
        c,
        x(a) - (a.w * s) / 2,
        (a.y - a.h / 2) * s,
        a.w * s,
        a.h * s,
        basic(c) ? INK : l ? '#494668' : '#43617a',
      );
    }
  c.globalAlpha = 1;
  if (!l) for (const p of offices) tag(c, x(p), p.y * s, r, p.label, TEAM_COLORS[p.team]);
  b.post.pairs.forEach((pair, i) => tag(c, x(pair[l]), pair[l].y * s, r, '' + (i + 1), colors[i], true));
  for (const f of b.fighters) {
    if (
      f.dead ||
      floor(f) !== l ||
      (f.team !== m.team && !(b.visible(f, m) && distance(m, f) < 560 && b.clearLine(m, f)))
    )
      continue;
    circle(c, x(f), f.y * s, f === m ? r * 0.76 : r * 0.5, f === m ? LIME : TEAM_COLORS[f.team], INK, 1.6);
  }
  for (const p of b.post.parcels) {
    const ally = p.team === m.team,
      known = ally || p.site >= 0;
    if (known && floor(p) !== l) continue;
    const a = x(p),
      d = p.y * s,
      t = r * 0.89;
    // Keep the station or gate number legible when a signal is exactly on its marker.
    const blocked =
      (!l && offices.some((o) => Math.hypot(x(o) - a, o.y * s - d) < r * 1.3)) ||
      b.post.pairs.some((pair) => Math.hypot(x(pair[l]) - a, pair[l].y * s - d) < r * 1.3);
    const color = ally && !p.real ? violet : gold;
    if (blocked) circle(c, a, d, r * 1.55, null, basic(c) ? INK : color, 2.2);
    else path(c, [a, d - t, a + t, d, a, d + t, a - t, d], color, INK, 1.6);
    const name = p.site >= 0 ? '爆' : !known ? '?' : !p.real ? '假' : p.transit ? '退' : '真';
    if (big) tag(c, a, d + (d < n * 0.7 ? 2.1 : -2.1) * r, r, name, color, true);
  }
}
export function postTip(b: Dispatch, key?: (action: string) => string) {
  const use = key ? key('f') : '互动';
  const refuse = key ? key('h') : '拒收';
  const m = b.me,
    p = b.post,
    q = b.bomb,
    h = carried(b, m),
    s = p.players[m.id],
    task = b.bombAction(m);
  if (task)
    return task.name === '投递'
      ? '站定长按 ' + use + ' 投递 · ' + (task.duration - m.action).toFixed(1) + ' 秒'
      : m.action
        ? task.name + ' · ' + (task.duration - m.action).toFixed(1) + ' 秒'
        : p.seconds
          ? '长按 ' + refuse + ' ' + R.refuse + ' 秒拒收，或 ' + use + ' 拆除 ' + (m.gear[13] ? 2 : R.defuse) + ' 秒'
          : '最后结算 · 长按 ' + use + ' 拆除';
  if (b.available(m, true).length) return '按 ' + use + ' ' + (q.transit && q.team === m.team ? '接管退件' : '拾取快递');
  const i = b.door(m);
  if (i >= 0)
    return s.gateAt > b.time
      ? '传送冷却 ' + (s.gateAt - b.time).toFixed(1) + ' 秒'
      : use + ' 穿过 ' + (i + 1) + ' 号门 · 前往' + (floor(m) ? '地上' : '地下');
  if (q.site >= 0)
    return (q.team === m.team ? '守住 ' : '赶往 ') + q.label + ' 站 · 回合剩余 ' + Math.ceil(p.seconds) + ' 秒';
  if (h)
    return (
      (h.real ? '真件' : '假件') +
      '在手 · ' +
      (floor(m) ? '找门返回地上' : '前往敌站 ' + (m.team ? 'A / B / C' : 'D / E / F')) +
      (key ? ' · ' + key('g') + ' 丢下' : ' · 点丢件放下')
    );
  if (q.team !== m.team) return '追踪黄色信号 · 敌件不显示真假和楼层';
  return q.transit
    ? '护送退件 · 靠近按 ' + use + ' 接管'
    : q.owner === null
      ? '靠近金色快递自动拾取'
      : '掩护持件人 · ' + b.fighters[q.owner].name;
}
export function postGoal(b: Dispatch) {
  const m = b.me,
    q = b.bomb;
  const nearest = (list: { x: number; y: number }[]) => list.sort((a, d) => distance(m, a) - distance(m, d))[0];
  if (!carried(b, m) && q.site < 0 && q.team !== m.team)
    return nearest(
      b.post.parcels.filter((p) => p.team !== m.team).map((p) => ({ x: local(p) + floor(m) * offset, y: p.y })),
    );
  if (floor(m) && (carried(b, m) || !floor(q))) return nearest(b.post.pairs.map((pair) => pair[1]));
  if (carried(b, m)) return nearest(offices.filter((p) => p.team !== m.team));
  if (floor(m) !== floor(q)) return nearest(b.post.pairs.map((pair) => pair[0]));
  return q;
}
