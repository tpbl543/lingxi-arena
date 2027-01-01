import { basicReach } from '../../shared/ballistics';
import type { Mode } from '../../shared/protocol';
import { baseHealth } from '../../shared/battle';
import { UDON } from '../../shared/doubles';
import { CHARLOTTE, packStats, schoolGuide, POWERS, basicInterval, basicDamage, baseMoveSpeed } from '../../shared/powers';
import { players, fillCanvas } from './portraits';
import './handbook.css';

type Hero = (typeof players)[number];
type Stat = [label: string, get: (p: number) => number, unit?: string];
const basicSpeed = (p: number) => Number((1 / basicInterval(p)).toFixed(2));
const attributes: Stat[] = [
  ['普攻伤害', basicDamage],
  ['普攻攻速', basicSpeed, ' 次/秒'],
  ['攻击距离', basicReach],
  ['移动速度', baseMoveSpeed],
];
export const health: Stat[] = [
  ['乱斗', p => baseHealth(p, 'solo')],
  ['卧底 · 单挑', p => baseHealth(p, 'duel')],
  ['爆破', p => baseHealth(p, 'bomb')],
  ['推塔 · 快递 · 金币 · 迁城', p => baseHealth(p, 'tower')],
];

function meter(p: number, [label, get, unit = '']: Stat, compact = false) {
  const max = Math.max(...players.map(hero => get(hero.p)));
  const value = get(p);
  const display = unit ? value.toFixed(2) + unit : String(value);
  return `<span class="heroStat"><span>${label}${compact ? '' : ' · ' + display}</span>
    <span role="meter" aria-label="${label}" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${value}" aria-valuetext="${display}">
      <i style="width:${100 * value / max}%"></i>
    </span>${compact ? `<strong>${display}</strong>` : ''}</span>`;
}

export function rosterStats(p: number, mode: Mode) {
  return meter(p, ['生命', id => baseHealth(id, mode)], true) +
    meter(p, ['普攻', basicDamage], true) +
    meter(p, ['攻速', basicSpeed, ' 次/秒'], true) +
    meter(p, ['射程', basicReach], true) +
    meter(p, ['移速', baseMoveSpeed], true);
}

export function schoolHint(p: number) {
  if (p === UDON) return '★★★★☆　「你怎么确定，刚才打中的那个是我？」青色◇标记友方分身。留在草丛里，让分身先引开追兵，再瞄准它换位。';
  if (p === CHARLOTTE) return `★★★★☆　万兽亲和 · 普通野怪不会攻击你。击败它们有一半机会驯服 ${packStats.tameLife} 秒，最多两只，每只 ${packStats.tame} 生命。增益野怪除外。先标记猎物，再放狼王。`;
  return schoolGuide[POWERS[p].type as keyof typeof schoolGuide];
}

function artwork(hero: Hero, parent: HTMLElement) {
  parent.style.setProperty('--hero', hero.color);
  parent.querySelector('b')!.textContent = 'NO. ' + String(hero.index + 1).padStart(2, '0');
  parent.querySelector('.heroName')!.textContent = hero.alias;
  parent.querySelector('.heroAbility')!.textContent = hero.ability;
  fillCanvas(parent.querySelector('canvas')!, hero);
}

export function showHero(panel: HTMLElement, hero: Hero, skills: string, returnLabel: string, onBack: () => void) {
  const sheet = document.createElement('div');
  sheet.className = 'heroSheet';
  sheet.innerHTML = `<button class="galleryBack">‹　${returnLabel}</button>
    <div class="heroBanner">
      <canvas width="360" height="420" aria-hidden="true"></canvas>
      <div><b></b><h3 class="heroName"></h3><span class="heroAbility"></span> · ${hero.role}
        <p>${POWERS[hero.p].playstyle}</p>
        <div class="heroStats">
          <div><h4>基础属性</h4>${attributes.map(a => meter(hero.p, a)).join('')}</div>
          <div><h4>基础生命</h4>${health.map(a => meter(hero.p, a)).join('')}</div>
        </div>
      </div>
    </div>${skills}`;
  artwork(hero, sheet);
  const back = sheet.querySelector('button')!;
  back.onclick = onBack;
  panel.replaceChildren(sheet);
  panel.scrollTop = 0;
  back.focus({ preventScroll: true });
}
