import { competitiveModes, modeNames, rankedMode, type RankedMode } from '../../shared/modes';
import { revealRows } from './render/victory';
import { heroPicker } from './hero-picker';
import {tint} from './render/regalia';
import { growth, accountXP, rankPoints, feats, levelOf, tier, tiers, titleOf, type Career } from '../../shared/career';
import { players } from './portraits';
import { openLook } from './loadout';
import { crest, mark } from './render/honors';
import { rankProgress, rankProgressMarkup } from './render/rank-result';
import './career.css';

export type Challenge = (opponent?: string, code?: string) => void;
type Load = (power: number, action?: 'follow'|'unfollow', name?: string) => Promise<Career>;
type LoadBoard = (kind: 'leaders' | 'rivals', power: number) =>
  Promise<Pick<Career,'leaders'|'looks'> | Pick<Career,'rivals'|'looks'>>;
const hero = (p?: number) => players.find(c => c.p === p)?.alias || '暂无';
const tabs = [
  [5, '战绩总览'], [0, '角色成长 ↗'], [1, '好友排行'],
  [2, '角色排行'], [3, '宿敌'], [4, '赛季'],
] as const;
const overviewTab = tabs[0][0];
function escape(text: string) {
  const el = document.createElement('span');
  el.textContent = text;
  return el.innerHTML;
}
function gauge(value: number, max: number) {
  return '<div class="gauge"><i style="width:' + Math.min(100,value / max * 100) + '%"></i></div>';
}
export function openCareer(box: HTMLElement, me: string, initial: number, load: Load, loadBoard: LoadBoard, challenge: Challenge, overview: HTMLElement) {
  let p = initial, tab: number = overviewTab, loaded = -1, sequence = 0;
  let ladder: RankedMode | undefined;
  const strip = document.createElement('div');
  strip.className = 'ladderStrip';
  overview.prepend(strip);
  let page: Career, loadedRivals = false;
  box.innerHTML = '<header></header><div class="duelInvites"></div><nav aria-label="个人战绩"></nav><div class="careerDeck"><aside hidden><div class="careerHeading"><strong>角色阵容</strong><small></small></div><div class="heroPicker"></div></aside><div class="careerBody"></div></div><small role="status"></small>';
  const content = box.querySelector<HTMLElement>('.careerBody')!, message = box.querySelector<HTMLElement>('[role=status]')!;
  const aside = box.querySelector('aside')!;
  const deck = box.querySelector<HTMLElement>('.careerDeck')!;
  deck.hidden = true;
  deck.before(overview);
  box.querySelector('header')!.textContent = me;
  const nav = box.querySelector('nav')!;
  nav.innerHTML = tabs.map(([i, label]) =>
    `<button data-tab="${i}" aria-pressed="${i === tab}">${label}</button>`).join('');
  let picker: ReturnType<typeof heroPicker> | undefined;
  function chooseHero(power: number) {
    if (tab === 2) { sequence++; message.textContent = ''; }
    p = power;
    content.scrollTop = 0;
    render();
  }
  async function refresh(action?: 'follow'|'unfollow', name?: string) {
    const request = ++sequence, which = p;
    message.textContent = '正在同步…';
    try {
      // Changing the selected leaderboard does not re-read the full career or rivalry history.
      if (page && (tab === 2 || tab === 3)) {
        const result = await loadBoard(tab === 2 ? 'leaders' : 'rivals',which);
        if (request !== sequence || !box.isConnected) return;
        if ('leaders' in result) loaded = which;
        else loadedRivals = true;
        page = { ...page, ...result, looks: { ...page.looks, ...result.looks } };
      } else {
        const result = await load(which,action,name);
        if (request !== sequence || !box.isConnected) return;
        page = result;
        ladder ??= page.current.mode ?? competitiveModes[0];
        loaded = -1;
        loadedRivals = false;
      }
      aside.querySelector('small')!.textContent = '已获成就　' + page.heroes.filter(m => m.feat).length + ' / ' + players.length;
      message.textContent = '';
      render();
    } catch (e) {
      if (request === sequence) message.textContent = e instanceof Error ? e.message : '请稍后重试';
    }
  }
  function standing(mode: RankedMode) {
    return page.seasons.find(s => s.season === page.current.season && s.mode === mode) ??
      { season: page.current.season, mode, points: 0, peak: 0, games: 0 };
  }
  function ladders() {
    const { level, progress } = growth(page.experience);
    return `<div class="accountGrowth"><strong>账号等级　Lv.${level}</strong>
      ${gauge(progress, accountXP.step)}<span>${progress} / ${accountXP.step}　·　累计 ${page.experience} 经验</span></div>
      <div class="ladderPicks">${competitiveModes.map(mode => {
        const s = standing(mode);
        return `<button data-ladder="${mode}" aria-pressed="${mode === ladder}"><b>${modeNames[mode]}</b>
          <span>${tier(s.points)} · ${s.points} 分</span></button>`;
      }).join('')}</div>`;
  }
  const friends = () => page.friends.map((q,index) => ({ ...q, index, points:q.ratings[ladder!] ?? 0 }))
    .sort((a,b) => b.points - a.points || a.name.localeCompare(b.name));
  function board() {
    if (tab === 1) return ladders() + `<form><input name="friend" aria-label="好友昵称" required maxlength="12" placeholder="输入好友昵称"><button>添加好友</button></form>
      <p>单向关注后即可比较本赛季的分模式积分。</p>` + friends().map((q,i) =>
      `<div class="standing" data-place="${i+1}"><i>${i+1}</i>${crest(q.points)}<b>${escape(q.name)}</b><span>${tier(q.points)} · ${q.points} 分</span>
      ${q.name === me ? '<strong>我</strong>' : '<button data-remove="'+q.index+'">移除</button>'}</div>`).join('');
    if (tab === 2) return `<div class="careerHeading"><strong>${escape(hero(p))}</strong><small>累计熟练度 · 前 50 名</small></div>` +
      (page.leaders.map((q,i) => `<div class="standing" data-place="${i+1}"><i>${i+1}</i>${mark(p)}<b>${escape(q.name)}<small>${q.feat ? feats[p][0] : titleOf(levelOf(q.xp))}</small></b>
        <span>${q.wins} 胜 / ${q.games} 场</span><strong>Lv.${levelOf(q.xp)} · ${q.xp}</strong></div>`).join('') ||
        '<p>还没有人用这个角色完成正式对局。</p>');
    if (tab === 3) return '<p>按最近交手排序，优势角色取双方各自赢得最多的角色。</p>' +
      (page.rivals.map((q,i) => `<article class="rival"><div><b>${escape(q.name)}</b>　${q.wins} 胜 ${q.losses} 负
      <strong>${q.streak ? Math.abs(q.streak) + ' 连' + (q.streak > 0 ? '胜' : '败') : ''}</strong>
      <small>我的优势角色　${escape(hero(q.mine))}　·　对方　${escape(hero(q.theirs))}</small>
      ${q.duel ? '<small>历次单挑　' + q.duel.wins.join(' ∶ ') + '　' + q.duel.draws + ' 平</small>' : ''}</div>
      <button data-versus="${i}">发起单挑</button></article>`).join('') || '<p>与其他真人完成服务器正式对局，即可在这里查看交手记录。</p>');
    return ladders() + `<div class="rankRoad">${tiers.map((t,i) => '<div class="' + (tier(standing(ladder!).points) === t ? 'current' : '') + '">' +
      crest(i*100) + '<b>' + t + '</b><small>' + (i*100) + ' 分</small></div>').join('')}</div>
      <p>北京时间每季度开启新赛季。各竞技模式独立计分，开局补 AI 不影响真人，胜 +${rankPoints.win}，负 ${rankPoints.loss}，最低 0 分。金牌 MVP 额外 +${rankPoints.gold}，银牌 MVP 额外 +${rankPoints.silver}。掉线后由 AI 接手，即使重连，本局个人也不加分、不扣分。中途接管 AI 和原房再战不计排位。</p><p>官方竞技每局 +${accountXP.competitive} 经验，官方休闲 +${accountXP.casual}。对局失利不扣账号经验，每 ${accountXP.step} 点升一级，跨赛季保留。练习、自建房和玩家主持的直连不加。</p>
      <h3>历季最高段位</h3>` + (page.seasons.filter(s => s.mode === ladder).map(s => `<div class="standing"><b>${s.season}</b>
        <span>${s.games} 场</span><strong>${tier(s.peak)} · ${s.peak} 分</strong></div>`).join('') || '<p>完成第一场排位后会记录赛季最高段位。</p>');
  }
  function render() {
    const s = standing(ladder!);
    strip.innerHTML = ladders();
    const progress = rankProgress(s.points);
    box.querySelector('header')!.innerHTML = `${crest(s.points)}<div><small>${modeNames[ladder!]}　·　${escape(me)}</small>
      <h3>${tier(s.points)}　${s.points} 分</h3></div><div class="careerRankSummary">赛季最高<span>　${tier(s.peak)} · ${s.peak} 分</span>
      ${rankProgressMarkup(progress)}</div>`;
    box.querySelector('.duelInvites')!.innerHTML = (page.invites ?? []).map((v,i) =>
      `<button data-accept="${i}">${escape(v.name)} 向你发起单挑　·　应战</button>`).join('');
    overview.hidden = tab !== overviewTab;
    deck.hidden = !overview.hidden;
    if (deck.hidden) return;
    const reveal = aside.hidden;
    aside.hidden = tab !== 2;
    if (!aside.hidden) {
      picker ??= heroPicker(aside.querySelector('.heroPicker')!, p, chooseHero);
      picker.levels(power => levelOf(page.heroes.find(m => m.power === power)?.xp ?? 0));
      if (reveal) picker.reveal();
    }
    if ((tab === 2 && loaded !== p) || (tab === 3 && !loadedRivals)) {
      content.replaceChildren();
      void refresh();
      return;
    }
    content.innerHTML = board();
    revealRows(content.querySelectorAll<HTMLElement>('.standing[data-place]'));
    const rows=tab===1?friends():tab===2?page.leaders:tab===3?page.rivals:[];
    content.querySelectorAll<HTMLElement>('.standing b,.rival b').forEach((el,i)=>{
      if (rows[i]) tint(el,page.looks?.[rows[i].name]);
    });
    const form = content.querySelector('form');
    if (form) form.onsubmit = e => {
      e.preventDefault();
      void refresh('follow',form.querySelector('input')!.value.trim());
    };
  }
  box.onclick = e => {
    const el = (e.target as Element).closest('button');
    if (!el) return;
    if (el.dataset.tab != null) {
      const next = Number(el.dataset.tab);
      if (next === 0) { openLook.value?.(p, undefined, 'mastery'); return; }
      if (next === tab && page) {
        void refresh();
        return;
      }
      if (tab === 2 || tab === 3) { sequence++; message.textContent = ''; }
      tab = next;
      nav.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === el)));
      content.scrollTop = 0;
      if (page) render();
      else void refresh();
      return;
    }
    if (!page) return;
    const d = el.dataset;
    if (rankedMode(d.ladder)) {
      ladder = d.ladder;
      render();
      return;
    }
    if (d.remove != null) void refresh('unfollow',page.friends[+d.remove].name);
    if (d.versus != null) challenge(page.rivals[+d.versus].name);
    if (d.accept != null) challenge(undefined,page.invites![+d.accept].code);
  };
  void refresh();
}
