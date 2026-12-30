import type { AdminChallenges, AdminRewardsPage, Preview } from '../src/admin/rewards';
import { describePrize, conditions, type Challenge } from '../../shared/rewards';
import { CAST } from '../../shared/powers';
import { modeNames } from '../../shared/modes';
import { stamp } from './trend';

export function rewardsPanel(
  request: <T>(route:string, body?:object)=>Promise<T>,
) {
  const form = document.querySelector<HTMLFormElement>('#rewardEditor')!;
  const output = form.querySelector('output')!;
  const submit = form.querySelector<HTMLButtonElement>('[type=submit]')!;
  const retry = form.querySelector<HTMLButtonElement>('#retryReward')!;
  const more = document.querySelector<HTMLButtonElement>('#moreRewards')!;
  const field = (key:string) => form.elements.namedItem(key) as HTMLInputElement | HTMLSelectElement;
  const number = (key:string) => Number(field(key).value);
  const value = (key:string) => field(key).value.trim();
  const write = (key:string,val:string|number) => { field(key).value = String(val); };
  const option = (key:string, id:number|string, name:string) => field(key).append(new Option(name,String(id)));
  const dialog = document.querySelector<HTMLDialogElement>('#rewardDialog')!;
  const tabs = Array.from(dialog.querySelectorAll<HTMLButtonElement>('[data-reward]'));
  const close = dialog.querySelector<HTMLButtonElement>('#closeRewards')!;
  const refresh = dialog.querySelector<HTMLButtonElement>('#refreshRewards')!;
  const globalHistory = dialog.querySelector<HTMLInputElement>('#globalHistory')!;
  const historyScope = document.getElementById('historyScope')!;
  const balance = document.getElementById('balance')!;
  const audience = document.getElementById('rewardAudience')!;
  const names = new Map<number, string>();
  let mode = '', selectedIds = '', busy = false;
  const activity = () => mode === 'event';
  function lock(working:boolean) {
    busy = working;
    close.disabled = working;
    refresh.disabled = working;
    for (const b of tabs) b.disabled = working || !!pending;
    for (const field of form.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input,select'))
      field.disabled = working || !!pending;
    if (!working && !pending) toggle();
    globalHistory.disabled = working;
  }
  async function run(task:()=>Promise<void>) {
    if (busy) return;
    lock(true);
    try { await task(); }
    catch (error) {
      output.textContent = error instanceof Error && !(error instanceof TypeError || error instanceof DOMException)
        ? error.message : '连接失败，请重试。';
    } finally { lock(false); }
  }
  for (const hero of CAST) option('hero',hero.p,hero.alias);
  for (const [mode,name] of Object.entries(modeNames)) if (mode !== 'spy') option('mode',mode,name);
  function template() {
    const choice = (field('template') as HTMLSelectElement).selectedIndex;
    const start = Date.now() + 10 * 60000;
    const end = start + [3,7,10][choice] * 86400000;
    const time = (ms:number) => stamp(ms).slice(0,16).replace(' ','T');
    write('title',value('template'));
    write('starts',time(start));
    write('ends',time(end));
    write('deadline',time(end + 7 * 86400000));
    write('mode',['gift','','solo'][choice]);
    write('hero',choice === 1 ? CAST[0].p : '');
    write('games',choice === 1 ? 8 : 0);
    write('wins',[0,2,12][choice]);
    write('gifts',choice ? 0 : 20);
    write('stock',100);
    write('coins',choice ? 0 : 120);
    write('diamonds',0);
    write('fragments',0);
    write('crystals',0);
  }
  function showAudience() {
    if (value('scope') === 'all') {
      audience.textContent = '发给全部启用账号';
      return;
    }
    try {
      const ids = recipients();
      audience.textContent = ids.length ? '已选 ' + ids.length + ' 人　' +
        ids.map(id => (names.has(id) ? names.get(id) + ' ' : '') + '#' + id).join('、') : '尚未指定账号';
    } catch { audience.textContent = '请核对账号编号'; }
  }
  function toggle() {
    showAudience();
    document.getElementById('challengeRules')!.hidden = !activity();
    document.getElementById('templates')!.hidden = !activity();
    document.getElementById('grantReason')!.hidden = activity();
    field('ids').disabled = value('scope') === 'all';
    for (const name of ['starts','ends','deadline','title']) field(name).required = activity();
    field('reason').required = !activity();
  }
  function resetEditor() {
    form.reset();
    write('ids',selectedIds);
    toggle();
    if (activity()) template();
  }
  field('template').onchange = template;
  field('scope').onchange = toggle;
  toggle();

  const eventRows = document.querySelector<HTMLTableSectionElement>('#rewardEvents')!;
  const grants = document.querySelector<HTMLTableSectionElement>('#rewardLog')!;
  function row(table:HTMLTableSectionElement, fields:string[]) {
    const r = table.insertRow();
    for (const field of fields) r.insertCell().textContent = field;
    return r;
  }
  async function loadEvents() {
    const page = await request<AdminChallenges>('rewards?events=1');
    eventRows.replaceChildren();
    for (const event of page.events) {
      const r = row(eventRows,[
        '#' + event.id + ' ' + event.title + '\n' + (event.audience ? '指定 ' + event.audience + ' 人' : '全部账号'),
        conditions(event),describePrize(event.prize),
        [event.starts,event.ends,event.deadline].map(stamp).join('\n'),
        [event.paid,event.reserved,event.stock].join(' / '),
      ]);
      const btn = document.createElement('button');
      btn.textContent = event.paused ? '恢复' : '暂停';
      btn.disabled = event.ends <= Date.now();
      btn.onclick = () => run(async()=>{
        if (!confirm('确认' + btn.textContent + '「' + event.title + '」？已预留的奖励仍可领取。')) return;
        await request('rewards',{action:'pause',id:event.id,pause:!event.paused});
        await load();
      });
      r.insertCell().append(btn);
    }
    if (!page.events.length) row(eventRows,['暂无活动']).cells[0].colSpan = 6;
  }
  function recipients() {
    if (!value('ids')) return [];
    const parts = value('ids').split(/[，,、\s]+/);
    const ids = parts.map(Number);
    if (new Set(ids).size !== ids.length || ids.length>500 ||
        parts.some((part,i) => !/^[1-9]\d*$/.test(part) || !Number.isSafeInteger(ids[i])))
      throw Error('请填写有效账号编号。');
    return ids;
  }
  let before = 0, historyVersion = 0, timer = 0;
  function clearHistory() {
    clearTimeout(timer);
    historyVersion++;
    before = 0;
    grants.replaceChildren();
    grants.closest('.scroll')!.scrollTop = 0;
    historyScope.textContent = balance.textContent = '';
    more.hidden = true;
  }
  async function loadHistory(older = false) {
    if (!older) clearHistory();
    const version = ++historyVersion;
    const message = (text:string) => { row(grants,[text]).cells[0].colSpan = 7; };
    more.disabled = true;
    more.textContent = '加载更早记录';
    try {
      const global = globalHistory.checked;
      const ids = global ? [] : recipients();
      if (!global && !ids.length) return message('请勾选账号、填写编号或勾选「查看全局历史」。');
      historyScope.textContent = global ? '全部账号' : '所选 ' + ids.length + ' 人';
      const filter = global ? 'global=1' : 'ids=' + ids.join(',');
      const page = await request<AdminRewardsPage>('rewards?' + filter + (older ? '&before=' + before : ''));
      if (version !== historyVersion) return;
      if (page.balance) balance.textContent = '当前余额　' + page.balance.coins + ' 金币　' + page.balance.diamonds +
        ' 钻石　' + page.balance.fragments + ' 灵犀碎片　' + page.balance.crystals + ' 星雪结晶';
      for (const entry of page.history) {
        const source = entry.source.startsWith('event/') ? '挑战 #' + entry.source.slice(6)
          : entry.source.startsWith('wallet/') ? '钱包发放' : '直接发放';
        const record = row(grants,[
          '#' + entry.id + '\n' + stamp(entry.created),entry.name + ' #' + entry.player,
          describePrize(entry,!!entry.badge),
          entry.coinsAfter == null ? '—' : entry.coinsAfter + ' 金币\n' + entry.diamondsAfter + ' 钻石',
          entry.reason,[entry.operator,entry.note,entry.correction && '补发自 #' + entry.correction].filter(Boolean).join('\n'),
          source,
        ]);
        record.cells[6].title = entry.source;
        before = entry.id;
      }
      if (!grants.rows.length) message('暂无发放记录');
      more.hidden = !page.more;
    } catch (error) {
      if (version === historyVersion) {
        if (!older) message(error instanceof Error && !(error instanceof TypeError) ? error.message : '无法读取记录，请刷新重试。');
        else more.textContent = '加载失败，点击重试';
      }
    } finally {
      if (version === historyVersion) more.disabled = false;
    }
  }
  const load = () => activity() ? loadEvents() : loadHistory();
  field('ids').oninput = () => {
    selectedIds = value('ids');
    showAudience();
    if (activity() || globalHistory.checked) return;
    clearHistory();
    timer = window.setTimeout(() => void loadHistory(), 300);
  };
  globalHistory.onchange = () => void loadHistory();
  refresh.onclick = () => run(load);
  more.onclick = () => void loadHistory(true);

  let pending:object | undefined;
  async function commit() {
    if (!pending) return;
    submit.disabled = retry.disabled = true;
    output.textContent = '正在确认…';
    try {
      const reply = await request<{id?:number;recipients?:number}>('rewards',pending);
      pending = undefined;
      output.textContent = reply.id ? '活动已发布，编号 #' + reply.id : '成功发放至 ' + reply.recipients + ' 个账号。';
      resetEditor();
    } catch (error) {
      if (error instanceof Error && 'status' in error && [400,409].includes(Number(error.status))) {
        pending = undefined;
        output.textContent = error.message;
      } else output.textContent = '结果待确认，请核对明细或重试同一笔。';
      return;
    } finally {
      submit.disabled = !!pending;
      retry.disabled = false;
      retry.hidden = !pending;
    }
    await load();
  }
  retry.onclick = () => run(commit);
  form.onsubmit = e => {
    e.preventDefault();
    if (pending || submit.disabled || busy) return;
    run(async()=>{
      const all = value('scope') === 'all';
      const ids = all ? [] : recipients();
      if (!all && !ids.length) throw Error('请填写有效账号编号。');
      const prize = {
        coins:number('coins'),diamonds:number('diamonds'),fragments:number('fragments'),crystals:number('crystals'),
      };
      if (!describePrize(prize)) throw Error('请填写金币、钻石、碎片或星雪结晶数量。');
      const common = { ids,all,request:crypto.randomUUID() };
      const prizeNotice = '\n每人 ' + describePrize(prize);
      if (activity()) {
        const when = (key:string) => Date.parse(value(key)+':00+08:00');
        const event:Challenge = {
          title:value('title'), starts:when('starts'),ends:when('ends'),deadline:when('deadline'),
          mode:value('mode') as Challenge['mode'],hero:value('hero') ? number('hero') : null,
          games:number('games'),wins:number('wins'),gifts:number('gifts'),stock:number('stock'),prize,
        };
        const summary = event.title + ' · ' + conditions(event) + prizeNotice +
          '\n' + stamp(event.starts) + ' 至 ' + stamp(event.ends) + '，领取截止 ' + stamp(event.deadline) +
          '\n' + (all ? '全部账号' : '指定 ' + ids.length + ' 人') + '，限 ' + event.stock + ' 份，最多 ' +
          describePrize(prize,false,event.stock);
        if (!confirm(summary + '\n确认发布？')) return;
        pending = { ...common,action:'publish',event };
      } else {
        const data = { ...common,prize,reason:value('reason'),note:value('note'),correction:number('correction') || null };
        submit.disabled = true;
        let preview:Preview;
        try { preview = await request<Preview>('rewards',{...data,action:'preview'}); }
        finally { submit.disabled = false; }
        const names = preview.examples.map(p => p.name + ' #' + p.id).join('、');
        if (!confirm('确认发放给 ' + preview.recipients + ' 人？\n' + names +
          (preview.recipients>10 ? ' 等' : '') + prizeNotice + '\n总计 ' + describePrize(prize,false,preview.recipients)
          + '\n公开原因　' + data.reason)) return;
        pending = { ...data,action:'send',fingerprint:preview.fingerprint };
      }
      await commit();
    });
  };
  function select(next: string) {
    if (next === mode || pending || busy) return;
    mode = next;
    for (const b of tabs) b.setAttribute('aria-pressed',String(b.dataset.reward === mode));
    document.getElementById('challengeLog')!.hidden = !activity();
    document.getElementById('grantLog')!.hidden = activity();
    clearHistory();
    output.textContent = '';
    resetEditor();
    void run(load);
  }
  for (const b of tabs) b.onclick = () => select(b.dataset.reward!);
  const canClose = () => !busy && (!pending ||
    confirm('有一笔发放尚未确认。关闭后请先查流水，避免重复发放。确定关闭？'));
  close.onclick = () => { if (canClose()) dialog.close(); };
  dialog.oncancel = e => { if (!canClose()) e.preventDefault(); };
  dialog.onclose = () => {
    globalHistory.checked = false;
    names.clear();
    pending = undefined;
    submit.disabled = false;
    retry.hidden = true;
    mode = selectedIds = '';
    clearHistory();
    eventRows.replaceChildren();
  };
  return (players: Preview['examples']) => {
    selectedIds = players.map(p=>p.id).join(' ');
    for (const player of players) names.set(player.id,player.name);
    lock(false);
    select('grant');
    dialog.showModal();
  };
}
