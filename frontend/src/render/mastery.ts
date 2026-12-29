import { shallowRef } from 'vue';
import type { Battle, Fighter } from '../../../shared/battle';
import { levelOf, type Mastery } from '../../../shared/career';
import type {Look} from '../../../shared/festival';
import type { Config } from '../../../shared/protocol';
import { basic } from './brush';
import { sigil } from './power-effects';
import { mark } from './honors';
import { players, skinCard, fillCanvas } from '../portraits';

// 无需把生涯状态写入模拟、装备、快照或校验和。
let own:{look?:Look;name?:string;crystals?:number}={};
const outfits=new WeakMap<Battle,typeof own[]>();
export function cacheOutfit(name?:string,look?:Look,crystals?:number) { own={name,look,crystals}; }
export function outfit(b:Battle,i:number) {return outfits.get(b)?.[i]}
const levels = new WeakMap<Battle, number[]>();
const owned = shallowRef<Mastery[]>([]);
export function cacheHeroes(rows: Mastery[] = []) { owned.value = rows; }
export function localHero(p: number) { return owned.value.find(row => row.power === p); }
export function dress(b: Battle, config?: Config) {
  outfits.set(b,b.fighters.map(f=>config?.seats[f.id]??(f===b.me?own:{})));
  levels.set(b, b.fighters.map(f => config?.seats[f.id]?.mastery ??
    (f === b.me ? levelOf(localHero(f.p)?.xp ?? 0) : 1)));
}
export function stage(b: Battle, f: Fighter) {
  return levels.get(b)?.[f.owner ?? f.id] ?? 1;
}
export function trim(face: HTMLElement, level: number, p: number, color: string, tier=level>=100 ? 4 : 0) {
  face.classList.toggle('framed', level >= 3);
  face.classList.toggle('debut', level >= 7);
  face.classList.toggle('legend', level >= 10);
  face.classList.toggle('edged', level >= 20);
  face.classList.toggle('animatedCard', level >= 80);
  face.classList.toggle('starEntry', level >= 90 && tier === 4);
  face.style.setProperty('--aura', color);
  const base = players.find(c => c.p === p);
  const artCanvas = face.querySelector('canvas');
  if (base && artCanvas) {
    fillCanvas(artCanvas,skinCard(base,tier),true);
    artCanvas.dataset.skin=tier===4?'star':tier?'outfit':'base';
  }
  face.style.setProperty('--tilt', (p % 2 ? 1 : -1) * (9 + p % 7) + 'deg');
  face.querySelector('.frameArt')?.remove();
  if (level >= 3) {
    const art = document.createElement('div');
    art.className = 'frameArt';
    art.setAttribute('aria-hidden','true');
    art.innerHTML = '<div>' + mark(p) + '</div>';
    if (level >= 40 && face.classList.contains('passArt')) {
      const emote = document.createElement('i');
      emote.className = 'heroEmote';
      const eyes = ['•','✧','◕','⌐','˃','◉'];
      const eye = eyes[p % eyes.length];
      emote.textContent = '(' + eye + ['ᴗ','ω','▽','‿','ᗜ'][Math.floor(p / eyes.length) % 5] + eye + ')';
      art.append(emote);
    }
    if (level >= 60) art.insertAdjacentHTML('beforeend','<i class="starTrace">✧ ✦ ✧</i>');
    if (level >= 100) art.insertAdjacentHTML('beforeend','<i class="masterBadge">100</i>');
    face.append(art);
  }
}

// 每个角色的星轨来自独立的点位和主色，中心留给击败反馈。
export function finishStars(c: CanvasRenderingContext2D, b: Battle, x: number, y: number, progress: number) {
  if (progress >= 1 || basic(c) || stage(b, b.me) < 5) return;
  const {p, color} = b.me;
  drawStars(c,p,color,x,y,progress);
}
export function drawStars(c: CanvasRenderingContext2D, p: number, color: string, x: number, y: number, progress: number) {
  c.save();
  c.globalAlpha *= 1 - progress ** 2;
  sigil(c, {x,y,color,msg:p*3+2}, progress);
  c.translate(x,y);
  const n = 5 + p % 5, radius = 24 + 54 * Math.sqrt(progress);
  c.rotate(p * 0.63 + progress * (p % 2 ? 1 : -1));
  c.strokeStyle = color;
  c.lineWidth = 2;
  c.beginPath();
  for (let i = 0; i <= n; i++) {
    const angle = i * Math.PI * 2 / n;
    c.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
  }
  c.stroke();
  for (let i = 0; i < n; i++) {
    c.rotate(2 * Math.PI / n);
    c.fillStyle = i % 2 ? color : '#fff4bf';
    c.beginPath();
    c.moveTo(radius - 9, 0);
    c.lineTo(radius, 4);
    c.lineTo(radius + 16, 0);
    c.lineTo(radius, -4);
    c.fill();
  }
  c.restore();
}

export function previewStars(canvas: HTMLCanvasElement, power: number, color: string) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const start = performance.now(), reduced = matchMedia('(prefers-reduced-motion:reduce)').matches;
  let frame = 0;
  function paint(now: number) {
    if (!canvas.isConnected || !ctx) return;
    const t = reduced ? .45 : Math.min(1, Math.max(0, (now - start) / 900));
    ctx.clearRect(0, 0, 240, 240);
    drawStars(ctx, power, color, 120, 120, t);
    if (!reduced && t < 1) frame = requestAnimationFrame(paint);
  }
  frame = requestAnimationFrame(paint);
  return () => cancelAnimationFrame(frame);
}
