import { basicReach } from '../../shared/ballistics';
import type { Mode } from '../../shared/protocol';
import { baseHealth } from '../../shared/battle';
import { POWERS, basicInterval, basicDamage, baseMoveSpeed } from '../../shared/powers';
import { players, fillCanvas } from './portraits';
import './handbook.css';

type Hero = (typeof players)[number];
const attributes: [string, (p: number) => number][] = [
  ['普攻伤害', basicDamage],
  ['攻击距离', basicReach],
  ['移动速度', baseMoveSpeed],
  ['乱斗', p => baseHealth(p, 'solo')],
  ['卧底 · 单挑', p => baseHealth(p, 'duel')],
  ['爆破', p => baseHealth(p, 'bomb')],
  ['推塔 · 快递 · 金币 · 迁城', p => baseHealth(p, 'tower')],
];

function meter(p: number, [label, get]: typeof attributes[number], compact = false) {
  const max = Math.max(...players.map(hero => get(hero.p)));
  const value = get(p);
  return `<span class="heroStat"><span>${label}${compact ? '' : ' · ' + value}</span>
    <span role="meter" aria-label="${label}" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${value}">
      <i style="width:${100 * value / max}%"></i>
    </span>${compact ? `<strong>${value}</strong>` : ''}</span>`;
}

export function rosterStats(p: number, mode: Mode) {
  return meter(p, ['生命', id => baseHealth(id, mode)], true) +
    meter(p, ['普攻', basicDamage], true) +
    meter(p, ['射程', basicReach], true) +
    meter(p, ['移速', baseMoveSpeed], true);
}

function artwork(hero: Hero, parent: HTMLElement) {
  parent.style.setProperty('--hero', hero.color);
  parent.querySelector('b')!.textContent = 'NO. ' + String(hero.index + 1).padStart(2, '0');
  parent.querySelector('.heroName')!.textContent = hero.alias;
  parent.querySelector('.heroAbility')!.textContent = hero.ability;
  fillCanvas(parent.querySelector('canvas')!, hero);
}

export function bindHandbook(panel: HTMLElement, moves: (p: number) => string, initialPower?: number) {
  const initial = players.find(hero => hero.p === initialPower);
  if (initial) {
    showHero(panel, initial, moves(initial.p), '返回选角', () => {
      panel.closest('dialog')?.querySelector<HTMLButtonElement>('[data-action=closeSettings]')?.click();
    });
    return;
  }

  const gallery = document.createElement('div');
  gallery.className = 'heroGallery';
  for (const hero of players) {
    const button = document.createElement('button');
    button.dataset.hero = String(hero.p);
    button.innerHTML = `<canvas width="300" height="360" aria-hidden="true"></canvas><b></b>
      <span class="heroName"></span><span class="heroAbility"></span>`;
    artwork(hero, button);
    button.onclick = () => {
      const scroll = panel.scrollTop;
      showHero(panel, hero, moves(hero.p), '返回图鉴', () => {
        panel.replaceChildren(gallery);
        panel.scrollTop = scroll;
        button.focus({ preventScroll: true });
      });
    };
    gallery.append(button);
  }
  panel.replaceChildren(gallery);
}

export function showHero(panel: HTMLElement, hero: Hero, skills: string, returnLabel: string, onBack: () => void, quick = false) {
  const sheet = document.createElement('div');
  sheet.className = 'heroSheet';
  sheet.innerHTML = `<button class="galleryBack">‹　${returnLabel}</button>
    <div class="heroBanner">
      <canvas width="360" height="420" aria-hidden="true"></canvas>
      <div><b></b><h3 class="heroName"></h3><span class="heroAbility"></span> · ${hero.role}
        <p>${POWERS[hero.p].playstyle}</p>
        <div>普攻每 ${basicInterval(hero.p)} 秒一次</div>
        <div class="heroStats">
          <div><h4>基础属性</h4>${attributes.slice(0, 3).map(a => meter(hero.p, a)).join('')}</div>
          <div><h4>基础生命</h4>${attributes.slice(3).map(a => meter(hero.p, a)).join('')}</div>
        </div>
      </div>
    </div>${skills}`;
  artwork(hero, sheet);
  const back = sheet.querySelector('button')!;
  if (!quick) back.id = 'galleryBack';
  back.onclick = onBack;
  panel.replaceChildren(sheet);
  panel.scrollTop = 0;
  back.focus({ preventScroll: true });
}
