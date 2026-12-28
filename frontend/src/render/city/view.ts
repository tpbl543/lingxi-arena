import { L, R, H, water, bushes, rail, halfDeck, mid, midX, gates, prisons, type Point } from '../../../../shared/city/map';
import { carried, hitTicks, hz, seatRadius, seats, visible, type Match } from '../../../../shared/city/match';
import { HealthFeedback } from '../health';
import {
  groundPosition, groundScale as g, groundSkew as k, screenOffset, skewGround,
} from '../projection';
import { base, fighter, nameplates, tower, towerPoint } from './actors';
import { cityCamera } from './camera';
import { coverLayers, type Layer } from './cover';
import { circle, rect, path, team, text, scenery, bridge } from './islands';
import { finishModels } from './models';
import { radar } from './radar';

type C = CanvasRenderingContext2D;

function lineMap(c: C, s: Match) {
  for (const x of [0, R]) rect(c, x, 0, L, H, '#ddd');
  for (const b of water) rect(c, b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, '#191919');
  for (const lane of [0, 1]) {
    const xs = [L, L + (R - L) / 3, R - (R - L) / 3, R];
    path(c, [
      ...xs.flatMap(x => [x, rail(s.mode, lane, x) - halfDeck]),
      ...xs.reverse().flatMap(x => [x, rail(s.mode, lane, x) + halfDeck]),
    ], '#ddd');
  }
  for (const b of bushes) {
    rect(c, b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, '#999');
    text(c, b.x, b.y, '草丛');
  }
  for (const w of s.walls) {
    rect(c, w.x - w.w / 2, w.y - w.h / 2, w.w, w.h, w.kind === 'low' ? '#777' : '#303030', 4);
    if (w.kind === 'crate') text(c, w.x, w.y, '箱');
  }
  for (const a of [...gates, ...prisons]) circle(c, a.x, a.y, seatRadius, '#333', 7);
}

function objectives(c: C, s: Match, wire: boolean) {
  if (s.switchAt - s.tick <= 5 * hz) bridge(c, s.next, true, wire);
  const t = carried(s, s.players[0]);
  const targets = t ? seats(t) : [];
  for (const p of [...gates, ...prisons]) {
    const prison = prisons.includes(p);
    const active = targets.includes(p);
    if (active) circle(c, p.x, p.y, seatRadius + 10 + Math.sin(s.tick * .09) * 5, wire ? '#111' : '#fff278', 7);
    text(c, p.x, p.y + (prison ? 51 : 0), prison ? '俘获' : p.team ? '部署' : '守卫',
      wire ? '#fff' : active ? '#fff27b' : '#fff6d8', 21);
  }
}

function shots(c: C, s: Match, wire: boolean) {
  for (const e of s.effects) {
    const len = (e.until - s.tick) / hitTicks;
    const pts = [e.x - k * 39, e.y - 39, e.to.x - k * 35, e.to.y - 35];
    path(c, pts, wire ? '#222' : team[e.team], len * 9);
    path(c, pts, '#fff', len * 3);
    circle(c, pts[2], pts[3], 18 * len, wire ? '#222' : '#fff6b4', 4);
    const lift = 110 + 45 * (1 - len);
    text(c, e.to.x - k * lift, e.to.y - lift, '−' + e.amount, wire ? '#fff' : '#ffecaf', 22);
  }
}

export function createView(canvas: HTMLCanvasElement) {
  const c = canvas.getContext('2d')!;
  const feedback = new HealthFeedback();
  let bg: ReturnType<typeof scenery> | undefined;
  let camera = cityCamera(innerWidth, innerHeight, { x: midX, y: mid }, false);
  function point(x: number, y: number) {
    return groundPosition(camera, x - innerWidth / 2, y - innerHeight / 2);
  }
  function draw(s: Match, follow: boolean, wire = false, lens?: Point, pan?: Point) {
    const width = innerWidth, height = innerHeight;
    const dpr = Math.min(2, devicePixelRatio);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    camera = cityCamera(width, height, s.players[0], follow, pan);
    const zoom = camera.s;
    const center = screenOffset(camera, { x: midX, y: mid });
    const onScreen = (p: Point, margin: number) => {
      const offset = screenOffset(camera, p);
      return Math.abs(offset.x) < width / 2 + margin * zoom && Math.abs(offset.y) < height / 2 + margin * zoom;
    };
    // Decide visibility before scheduling any model, outline, tag or lens draw.
    const players = s.players.filter(p => visible(s, p, 0) && onScreen(p, 160));
    const towers = s.towers.filter(t => !t.back && onScreen(t, 320));
    feedback.begin(s.tick * 1000 / hz);
    for (const p of players) feedback.track(p);
    for (const t of towers) feedback.track(t);

    let live = 0;
    function scene(basic: boolean) {
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.fillStyle = basic ? '#191919' : '#0a1c32';
      c.fillRect(0, 0, width, height);
      c.translate(width / 2 + center.x, height / 2 + center.y);
      c.scale(zoom, zoom);
      if (!basic) {
        bg ??= scenery();
        bg(c, s.mode);
      }
      c.scale(1, g);
      skewGround(c);
      c.translate(-midX, -mid);
      c.lineJoin = 'round';
      c.lineCap = 'round';
      if (basic) lineMap(c, s);
      objectives(c, s, basic);
      const layers: Layer[] = [];
      const covered = basic ? undefined : coverLayers(c, s, players, onScreen, layers);
      for (const t of towers) {
        const p = towerPoint(s, t);
        base(c, t, p, basic);
        layers.push({ y: t.y - 1, render: () => tower(c, s, t, p, basic) });
      }
      for (const p of players) {
        layers.push({ y: p.y, render: () => {
          if (fighter(c, s, p, basic, !!covered?.has(p), feedback)) live++;
        } });
      }
      layers.sort((a, b) => a.y - b.y);
      for (const layer of layers) layer.render();
      if (!basic) finishModels();
      shots(c, s, basic);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      nameplates(c, s, players, towers, feedback, camera, width, height, follow, basic);
      if (follow) radar(c, s, camera, width, height, basic);
    }
    scene(wire);
    if (wire && lens) {
      c.save();
      circle(c, lens.x, lens.y, 120, '#fff', 4);
      c.clip();
      scene(false);
      c.restore();
    }
    if (canvas.dataset.models !== String(live)) canvas.dataset.models = String(live);
  }
  return { draw, point };
}
