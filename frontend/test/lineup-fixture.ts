import '../style.css';
import '../src/career.css';
import '../src/records.css';
import { celebrate } from '../src/render/victory';
import { finishRibbon, rupture } from '../src/render/finisher';
import { configure, standard, wire } from '../src/render/brush';
import { POWERS } from '../../shared/powers';
import { medalCard } from '../src/render/mvp';
import { showStandings } from '../src/render/standings';
import { rankResult, renderRank } from '../src/render/rank-result';
import '../src/render/rank-result.css';
import { crest, mark } from '../src/render/honors';
import { DuelRound } from '../src/duel-series';
import '../src/festival.css';
import '../src/render/theme.css';
import { Battle } from '../../shared/battle';
import { capacity, type Config, type Mode } from '../../shared/protocol';
import { fillCanvas, players } from '../src/portraits';
import { dress } from '../src/render/mastery';
import { resetLineup, updateLineup } from '../src/render/lineup';

export async function intro(mode: Mode, size: number, wire: boolean) {
  document.documentElement.toggleAttribute('data-wire', wire);
  const seats = Array.from({ length: capacity({ mode, size }) }, (_, i) => ({
    p: players[(i + 2) % players.length].p,
    name: i === 0 ? '长名字用于验证没有裁切' : '玩家' + (i + 1),
    points: 25,
    mastery: 4,
    look: { title: i % 2, frame: i % 3, ink: i % 4 },
  }));
  const config: Config = { mode, size, online: true, map: mode === 'city' ? 10 : 0, level: 1, seats, rotation: 1 };
  if (mode === 'duel') config.duelScore = { wins: [1, 2], draws: 0 };
  const battle = new Battle(seats[0].p, 1, undefined, players, { ...config, seed: 42 });
  battle.me = battle.fighters[1];
  dress(battle, config);
  await Promise.all(players.map((p) => p.image.decode()));
  resetLineup();
  updateLineup(battle, config, mode === 'duel' ? new DuelRound(config, battle.me.id) : undefined);
  const cards = [...document.querySelectorAll<HTMLElement>('#matchIntro .playerFace')];
  if (cards.length !== seats.length) throw Error('Missing player cards');
  for (const [i, seat] of seats.entries()) {
    const name = mode === 'spy' ? 'P' + (i + 1) : seat.name;
    const card = cards.find((node) => node.querySelector('span')!.textContent === name);
    const hero = players.find((p) => p.p === seat.p)!;
    if (!card || card.querySelector('.heroName')?.textContent !== hero.alias)
      throw Error('Wrong hero ' + name);
    const canvas = card.querySelector('canvas')!;
    const reference = document.createElement('canvas');
    reference.width = canvas.width;
    reference.height = canvas.height;
    fillCanvas(reference, hero, true);
    if (canvas.toDataURL() !== reference.toDataURL()) throw Error('Wrong avatar ' + name);
    for (const el of [canvas, card.querySelector('span')!, card.querySelector<HTMLElement>('.heroName')!]) {
      const rect = el.getBoundingClientRect();
      if (
        rect.top < 0 ||
        rect.bottom > innerHeight ||
        rect.left < 0 ||
        rect.right > innerWidth ||
        !rect.width ||
        el.scrollWidth > el.clientWidth + 1
      )
        throw Error('Clipped ' + (el.textContent || 'avatar') + ' ' + JSON.stringify(rect));
    }
  }
  if (mode === 'duel') {
    if (cards[0].getBoundingClientRect().right > cards[1].getBoundingClientRect().left)
      throw Error('Misaligned duel');
    for (const root of ['#matchIntro', '#battleLine']) {
      const names = [...document.querySelectorAll(root + ' .duelSeries span')].map((el) => el.textContent);
      const order = [...document.querySelectorAll(root + ' .playerFace span')].map((el) => el.textContent);
      const series = document.querySelector<HTMLElement>(root + ' .duelSeries')!;
      if (series.querySelector('b')?.textContent !== '0 ∶ 0' || !series.querySelector('.duelHistory')?.textContent?.includes('2 ∶ 1'))
        throw Error('Session and historic scores mixed');
      if (series.scrollWidth > series.clientWidth + 1) throw Error('Clipped duel score');
      if (order[0] !== seats[1].name || names.join() !== order.join()) throw Error('Inverted score');
    }
  }
}

export function animatedIntro(elapsed = 0) {
  const config: Config = {
    mode: 'duel', size: 2, online: true, map: 0, level: 1, rotation: 1,
    seats: [
      { p: 0, name: '大师', mastery: 7, crystals: 420, look: { title: 0, frame: 2, ink: 0 } },
      { p: 1, name: '玩家', mastery: 1, crystals: 419 },
    ],
  };
  const battle = new Battle(0, 1, undefined, players, { ...config, seed: 42 });
  battle.time = elapsed;
  dress(battle, config);
  resetLineup();
  updateLineup(battle, config);
  updateLineup(battle, config);
}

export function victory(finisher = false) {
  const seats = ['夏一跳', '卓热', '小满', '白露', '浮光', '阿星', '风铃', '月影'].map((name, p) => ({ name, p }));
  const battle = new Battle(0, 1, undefined, players, {
    mode: 'solo', size: 3, online: true, map: 0, level: 1, rotation: 1, seats, seed: 42,
  });
  battle.fighters.forEach((f, i) => {
    f.rank = i + 1;
    f.kills = [3, 2, 1, 1, 0, 0, 0, 0][i];
    f.deaths = i ? 1 : 0;
    f.total = 721 - i * 89;
  });
  const dialog = document.createElement('dialog');
  dialog.id = 'modal';
  dialog.className = 'records';
  dialog.innerHTML = '<h2 id="menuTitle">对战胜利</h2><div id="medal"></div>' +
    '<div id="earned" role="status">' + crest(40) + '<div><strong></strong><small>初识 Lv.2　熟练度 +16</small></div>' +
    mark(0) + '</div><p><strong>个人乱斗</strong>　03:16</p>' +
    '<div class="resultActions"><button class="primary">再来一局</button></div>';
  document.body.append(dialog);
  dialog.showModal();
  if (finisher) battle.hit(battle.fighters[1], battle.me, 1000, 0, battle.me, false, 2);
  celebrate(dialog, battle);
  celebrate(dialog);
  for (const f of battle.fighters.slice(0, 2)) {
    dialog.querySelector('#medal')!.append(medalCard(battle, f, f.rank === 1, seats[f.id].name));
  }
  renderRank(dialog.querySelector('#earned strong')!, rankResult(40, { rated: 1, delta: 40 }));
  showStandings(dialog, battle, f => seats[f.id].name);
}

export function finishFrame(elapsed: number, basic: boolean, reduced: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext('2d')!;
  configure(ctx, basic ? wire : standard);
  const power = POWERS[4];
  if (!reduced) rupture(ctx, { x: 320, y: 120 }, elapsed / 500, power.color);
  finishRibbon(ctx, canvas.width, canvas.height, elapsed / 1120, power, reduced);
  if (!ctx.getTransform().isIdentity || ctx.globalAlpha !== 1) throw Error('终结动画污染后续绘制');
  return canvas.toDataURL();
}
