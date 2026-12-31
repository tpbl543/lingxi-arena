import { competitiveModes, modeNames, rankedMode, type RankedMode } from '../../shared/modes';
import { revealRows } from './render/victory';
import { heroPicker } from './hero-picker';
import { tint } from './render/regalia';
import { growth, accountXP, rankPoints, feats, levelOf, tier, tiers, tierStep, titleOf, type Career } from '../../shared/career';
import { players } from './portraits';
import { crest, mark } from './render/honors';
import { rankProgress, rankProgressMarkup } from './render/rank-result';
import './career.css';

export type Challenge = (opponent?: string, code?: string) => void;
type Load = (power: number, action?: 'follow'|'unfollow', name?: string) => Promise<Career>;
type LoadBoard = (kind: 'leaders' | 'rivals', power: number) =>
  Promise<Pick<Career,'leaders'|'looks'> | Pick<Career,'rivals'|'looks'>>;
const seasonTab = 4, overviewTab = 5, friendsTab = 1, leadersTab = 2;
const tabs = [
  [seasonTab, '赛季战绩'], [overviewTab, '战绩总览'], [friendsTab, '好友排行'], [leadersTab, '角色排行'],
] as const;

function escape(text: string) {
  const el = document.createElement('span');
  el.textContent = text;
  return el.innerHTML;
}

function accountGrowth(experience: number) {
  const { level, progress } = growth(experience);
  const next = '距下一级还差 ' + (accountXP.step - progress) + ' 经验';
  return `<div class="accountGrowth">
    <strong aria-label="账号等级 ${level}">Lv.${level}</strong>
    <span>${next}</span><span>${progress} / ${accountXP.step}</span>
    <div class="gauge" role="progressbar" aria-label="账号经验" aria-valuemin="0" aria-valuemax="${accountXP.step}"
      aria-valuenow="${progress}" aria-valuetext="${next}"><i style="width:${progress / accountXP.step * 100}%"></i></div>
  </div>`;
}

function standing(page: Career, mode: RankedMode) {
  return page.seasons.find(s => s.season === page.current.season && s.mode === mode) ??
    { season: page.current.season, mode, points: 0, peak: 0, games: 0 };
}

function seasonBoard(page: Career, mode: RankedMode) {
  const s = standing(page, mode);
  const previous = page.seasons.filter(row => row.mode === mode && row.season !== s.season);
  return `<section class="seasonSummary" aria-label="本赛季战绩">
    <div class="seasonHeading"><h3>${modeNames[mode]}</h3><span>${escape(s.season)}</span></div>
    <div class="seasonStats">
      <div class="seasonRank">${crest(s.points)}<div>当前段位<b>${tier(s.points)}</b><strong>${s.points} 分</strong></div></div>
      <div>赛季最高<b>${tier(s.peak)}</b><strong>${s.peak} 分</strong></div>
      <div>排位场次<b>${s.games} 场</b></div>
    </div>
    ${rankProgressMarkup(rankProgress(s.points))}
  </section>
  ${mode === 'duel' ? '<section class="duelRivals"><div class="careerHeading"><strong>宿敌</strong><small>历次单挑 · 全部赛季</small></div><div class="rivalList"></div></section>' : ''}
  <div class="careerHeading"><strong>段位之路</strong></div>
  <div class="rankRoad">${tiers.map((label, index) => `<div class="${tier(s.points) === label ? 'current' : ''}">
    ${crest(index * tierStep)}<b>${label}</b><small>${index * tierStep} 分</small></div>`).join('')}</div>
  <div class="careerHeading"><strong>往季战绩</strong><small>排位场次 · 最高段位</small></div>
  ${previous.map(row => `<div class="standing"><b>${escape(row.season)}</b>
    <span>${row.games} 场</span><strong>${tier(row.peak)} · ${row.peak} 分</strong></div>`).join('') || '<p>这个模式暂无往季战绩。</p>'}
  <details><summary>赛季与计分规则</summary>
    <p>北京时间每季度开启新赛季。各竞技模式独立计分，开局补 AI 不影响真人。胜 +${rankPoints.win}，负 ${rankPoints.loss}，最低 0 分。金牌 MVP 额外 +${rankPoints.gold}，银牌 MVP 额外 +${rankPoints.silver}。掉线后由 AI 接手，即使重连，本局个人也不加分、不扣分。中途接管 AI 不计排位。竞技点「再来一局」会重新匹配。</p>
    <p>官方竞技每局 +${accountXP.competitive} 经验，官方休闲 +${accountXP.casual}。失利不扣账号经验，每 ${accountXP.step} 点升一级，跨赛季保留。练习、自建房和玩家主持的直连不加。</p>
  </details>`;
}

function colorNames(root: HTMLElement, rows: { name: string }[], looks: Career['looks']) {
  root.querySelectorAll<HTMLElement>('.standing b,.rival b').forEach((el, i) => tint(el, looks?.[rows[i].name]));
  revealRows(root.querySelectorAll<HTMLElement>('.standing[data-place]'));
}

export function openCareer(box: HTMLElement, me: string, initial: number, load: Load, loadBoard: LoadBoard,
  challenge: Challenge, overview: HTMLElement, loadOverview: () => void) {
  let p = initial, tab = seasonTab, sequence = 0;
  let ladder: RankedMode;
  let page: Career;
  let rivals: ReturnType<LoadBoard> | undefined;
  let picker: ReturnType<typeof heroPicker> | undefined;
  box.innerHTML = `<header><h3>${escape(me)}</h3></header><div class="duelInvites"></div>
    <nav aria-label="个人战绩">${tabs.map(([id, label]) =>
      `<button data-tab="${id}" aria-pressed="${id === tab}">${label}</button>`).join('')}</nav>
    <div class="careerDeck" hidden>
      <aside class="ladderPicks" aria-label="竞技模式"></aside>
      <aside class="careerRoster" hidden><div class="careerHeading"><strong>选择角色</strong></div><div class="heroPicker"></div></aside>
      <div class="careerBody"></div>
    </div><small role="status"></small>`;
  const content = box.querySelector<HTMLElement>('.careerBody')!;
  const message = box.querySelector<HTMLElement>('[role=status]')!;
  const modes = box.querySelector<HTMLElement>('.ladderPicks')!;
  const roster = box.querySelector<HTMLElement>('.careerRoster')!;
  const deck = box.querySelector<HTMLElement>('.careerDeck')!;
  const nav = box.querySelector('nav')!;
  overview.insertAdjacentHTML('afterbegin', '<div class="careerHeading"><strong>生涯累计</strong><small>全部赛季</small></div>');
  overview.hidden = true;
  deck.before(overview);

  async function refresh(action?: 'follow'|'unfollow', name?: string) {
    const request = ++sequence;
    message.textContent = '正在同步…';
    try {
      const result = await load(p, action, name);
      if (request !== sequence || !box.isConnected) return;
      page = result;
      ladder ??= page.current.mode ?? competitiveModes[0];
      rivals = undefined;
      message.textContent = '';
      box.querySelector('header')!.innerHTML = `<h3>${escape(me)}</h3>${accountGrowth(page.experience)}`;
      box.querySelector('.duelInvites')!.innerHTML = (page.invites ?? []).map((v,i) =>
        `<button data-accept="${i}">${escape(v.name)} 向你发起单挑　·　应战</button>`).join('');
      modes.innerHTML = competitiveModes.map(mode => {
        const s = standing(page, mode);
        return `<button data-ladder="${mode}"><b>${modeNames[mode]}</b><span>${tier(s.points)} · ${s.points} 分</span></button>`;
      }).join('');
      render();
    } catch (e) {
      if (request === sequence) message.textContent = e instanceof Error ? e.message : '请稍后重试';
    }
  }

  // Each request owns its target node. Leaving a mode detaches that target,
  // so a late leaderboard response cannot replace the new mode's contents.
  async function board(root: HTMLElement, kind: 'rivals' | 'leaders') {
    const power = p;
    root.textContent = '正在读取…';
    try {
      const result = await (kind === 'rivals' ? rivals ??= loadBoard(kind, power) : loadBoard(kind, power));
      if (!root.isConnected) return;
      if ('rivals' in result) {
        // The top-level wins and streak include other modes. Only duel is a head-to-head score.
        const rows = result.rivals.flatMap(({name, duel}) => duel ? [{name, ...duel}] : []);
        root.innerHTML = rows.map((q,i) => `<article class="rival"><b>${escape(q.name)}</b>
          <span>${q.wins[0]} 胜　${q.wins[1]} 负　${q.draws} 平</span>
          <button data-versus="${i}">发起单挑</button></article>`).join('') || '<p>完成单挑后，可以在这里查看交手记录和邀请对手。</p>';
        root.querySelectorAll<HTMLButtonElement>('[data-versus]').forEach((button, i) => {
          button.onclick = () => challenge(rows[i].name);
        });
        colorNames(root, rows, result.looks);
      } else {
        root.innerHTML = result.leaders.map((q,i) => `<div class="standing" data-place="${i+1}"><i>${i+1}</i>${mark(power)}
          <b>${escape(q.name)}<small>${q.feat ? feats[power][0] : titleOf(levelOf(q.xp))}</small></b>
          <span>${q.wins} 胜 / ${q.games} 场</span><strong>Lv.${levelOf(q.xp)} · ${q.xp}</strong></div>`).join('') ||
          '<p>还没有人用这个角色完成正式对局。</p>';
        colorNames(root, result.leaders, result.looks);
      }
    } catch {
      if (!root.isConnected) return;
      if (kind === 'rivals') rivals = undefined;
      root.innerHTML = '<button>重新读取</button>';
      root.querySelector('button')!.onclick = () => void board(root, kind);
    }
  }

  function friends() {
    const rows = page.friends.map((q,index) => ({ ...q, index, points:q.ratings[ladder] ?? 0 }))
      .sort((a,b) => b.points - a.points || a.name.localeCompare(b.name));
    content.innerHTML = `<div class="careerHeading"><strong>${modeNames[ladder]}</strong><small>${escape(page.current.season)}</small></div>
      <form><input name="friend" aria-label="好友昵称" required maxlength="12" placeholder="输入好友昵称"><button>添加好友</button></form>
      <p>单向关注后即可比较本赛季的分模式积分。</p>` + rows.map((q,i) =>
      `<div class="standing" data-place="${i+1}"><i>${i+1}</i>${crest(q.points)}<b>${escape(q.name)}</b><span>${tier(q.points)} · ${q.points} 分</span>
      ${q.name === me ? '<strong>我</strong>' : '<button data-remove="'+q.index+'">移除</button>'}</div>`).join('');
    colorNames(content, rows, page.looks);
    const form = content.querySelector('form')!;
    form.onsubmit = e => {
      e.preventDefault();
      void refresh('follow', form.querySelector('input')!.value.trim());
    };
  }

  function render() {
    overview.hidden = tab !== overviewTab;
    if (!overview.hidden) loadOverview();
    deck.hidden = !page || !overview.hidden;
    if (deck.hidden) return;
    content.scrollTop = 0;
    modes.hidden = tab === leadersTab;
    roster.hidden = !modes.hidden;
    if (tab === leadersTab) {
      picker ??= heroPicker(roster.querySelector('.heroPicker')!, p, power => {
        p = power;
        render();
      });
      picker.levels(power => levelOf(page.heroes.find(m => m.power === power)?.xp ?? 0));
      picker.reveal();
      const hero = players.find(card => card.p === p)?.alias ?? '';
      content.innerHTML = `<div class="careerHeading"><strong>${escape(hero)}</strong><small>累计熟练度 · 前 50 名</small></div><div class="leaderList"></div>`;
      void board(content.querySelector('.leaderList')!, 'leaders');
      return;
    }
    modes.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.ladder === ladder)));
    modes.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
    if (tab === friendsTab) return friends();
    content.innerHTML = seasonBoard(page, ladder);
    if (ladder === 'duel') void board(content.querySelector('.rivalList')!, 'rivals');
  }

  box.onclick = e => {
    const el = (e.target as Element).closest('button');
    if (!el) return;
    const d = el.dataset;
    if (d.tab != null) {
      const next = Number(d.tab);
      if (next === tab) {
        void refresh();
        return;
      }
      tab = next;
      nav.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === el)));
      render();
      return;
    }
    if (!page) return;
    if (rankedMode(d.ladder) && d.ladder !== ladder) {
      ladder = d.ladder;
      render();
    }
    if (d.remove != null) void refresh('unfollow',page.friends[+d.remove].name);
    if (d.accept != null) challenge(undefined,page.invites![+d.accept].code);
  };
  void refresh();
}
