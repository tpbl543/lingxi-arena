import { skinIndex } from '../../../shared/skins';
import { players, skinCard, paintPortrait } from '../portraits';
import { circle, glow, path } from './brush';
import { spell } from './spells';
import { comet, sigil } from './power-effects';
import { castAccent, spriteFor, starPose } from './skins';
import { strike } from './feedback';
import { animal, eagle } from './beasts';

// Fixed screen choreography only. Distances below are composition coordinates,
// independent of targeting, hit tests and world units.
const shots: Partial<Record<number, string>> = {
  3:'nova', 9:'seed', 19:'return', 24:'gust', 27:'frost', 33:'aim', 35:'aim', 36:'leech',
  39:'pellet', 66:'aim', 67:'homing', 68:'pierce',
};
const placed = new Set([0, 2, 5, 8, 11, 20, 26, 28, 29, 40, 44, 47, 49, 53, 56, 59, 72, 73, 74]);
const travel = new Set([4, 7, 12, 15, 17, 30, 42, 43, 45, 48, 50, 52, 58, 63]);
const links = new Set([6, 51, 55, 57]);
const handY = -42;
const clamp = (t: number) => Math.min(1, Math.max(t, 0));
type Brush = CanvasRenderingContext2D;

function volley(c: Brush, code: number, color: string, start: number, phase: number) {
  const count = code === 39 ? 5 : code === 19 || code === 35 ? 3 : 1;
  for (let i = 0; i < count; i++) {
    const t = (phase - (code === 35 ? i * .16 : 0)) * 1.75;
    if (t < 0 || t >= 1) continue;
    const spread = code === 35 ? 0 : (i - (count - 1) / 2) * 27;
    const arc = code === 67 ? -51 : 0;
    const x = start + 185 * t, y = handY + spread * t + arc * Math.sin(Math.PI * t);
    if (t < .82) {
      comet(c, { x, y, vx: 790, vy: 790 * (spread + arc * Math.PI * Math.cos(Math.PI*t)) / 185,
        r: code === 39 ? 4 : 7, type: shots[code], color }, false);
    } else {
      strike(c, { x: start + 154, y: handY + spread * .82 + arc * .54, color }, (t - .82) / .18);
    }
  }
}

export function showcase(power: number, slot: number, tier: number) {
  const hero = players.find(p => p.p === power)!;
  const id = skinIndex(power), code = power * 3 + slot;
  const sheet = spriteFor(id, tier);
  const color = hero.color;
  const dash = travel.has(code);
  const offset = placed.has(code) || links.has(code) || shots[code] || dash;
  const start = offset ? -97 : 0;
  const ground = 36;
  const special = id === 0 && tier === 4;

  function draw(c: Brush, phase: number) {
    const {width, height} = c.canvas;
    const scale = Math.min(width / 390, height / 310);
    c.clearRect(0, 0, width, height);
    c.save();
    c.translate(width / 2, height * .54);
    c.scale(scale, scale);
    c.lineJoin = 'round';
    const p = clamp((phase - .16) / .78);
    const active = phase >= .16 && p < 1;
    const shift = dash ? 160 * (1 - (1 - clamp(p * 2.65)) ** 3) : 0;
    const x = start + shift;
    const opacity = Math.min(1, phase * 12, (1 - phase) * 10);
    const pose = active && p < .55 ? (special ? 7 : 3) : special ? (phase < .16 ? 6 : 5) : 0;
    function actor(left: number, y: number, strength: number) {
      c.save();
      c.translate(left, y);
      c.globalAlpha *= strength;
      if (sheet.naturalWidth) starPose(c, sheet, id, pose, phase * 3, 116, false, 0, tier, false);
      else paintPortrait(c, skinCard(hero, tier), -48, -96, 96, 96, true);
      c.restore();
    }

    c.save();
    c.translate(0, ground);
    c.scale(1, .4);
    glow(c, 0, 0, 218, color + '3a');
    for (const r of [148, 159]) circle(c, 0, 0, r, null, color + '4a', 1.5);
    for (let i = 0; i < 24; i++) {
      c.rotate(Math.PI / 12);
      path(c, [139, 0, i % 3 ? 146 : 160, 0], null, color + '90', 1.8);
    }
    circle(c, x, 0, 43, '#060a1c77', color + 'bb', 2);
    c.restore();
    const center = placed.has(code) ? 68 : x;
    const to = links.has(code) ? { x: 100, y: -8 } : dash ? { x: start, y: ground } : undefined;
    if (active) {
      c.save();
      c.globalAlpha = 1 - p;
      sigil(c, { x, y: ground, msg: code, color: castAccent(id, tier) || color }, p, tier);
      c.restore();
      if (dash) for (let i = 1; i <= 3; i++) actor(x - shift * i / 3, ground, (1 - p) * .36 / i);
      if (power === 23) {
        const spread = Math.min(1, p * 4) * 105;
        actor(spread, ground - 18, .8 * opacity);
        if (slot === 2) actor(-spread, ground - 18, .8 * opacity);
      }
    }
    const fade = code === 46 ? 1 - .76 * Math.sin(p * Math.PI) : dash ? opacity : 1;
    actor(x, ground, fade);
    if (active) {
      const y = links.has(code) || shots[code] ? handY : code === 74 ? -6 : ground - 17;
      const origin = code === 74 ? x : center;
      c.save();
      if (code === 74) c.scale(1, .8);
      spell(c, { x: origin, y, r: code === 74 ? 242 : 109, msg: code, color, d: 1,
        dx: code === 28 ? Math.PI / 2 : 0, to }, p);
      c.restore();
      if (shots[code]) volley(c, code, color, x + 42, p);
      if (code === 72) {
        c.save();
        c.translate(center, -16);
        c.scale(.72, .72);
        eagle(c, {x: 0, y: 0}, p);
        c.restore();
      }
      if (code === 73 || code === 74) {
        const rows = code === 74 ? [-1, 0, 1] : [0];
        for (const row of rows) {
          c.save();
          c.translate(start + 52 + Math.min(1, p * 1.6) * 156 - Math.abs(row) * 30, ground - 26 + row * 64);
          c.scale(1.6, 1.6);
          c.globalAlpha = Math.min(1, 3 * (1 - p));
          animal(c, code === 73, color, Math.sin(p * 32) * 5);
          c.restore();
        }
      }
    }
    c.restore();
  }
  return { sheet, draw };
}
