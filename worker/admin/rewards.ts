import type { AdminMailPage, Preview } from '../src/admin/rewards';
import { describePrize, conditions, type Prize, type Challenge } from '../../shared/rewards';
import { CAST } from '../../shared/powers';
import { grades, skinFor } from '../../shared/skins';
import { modeNames } from '../../shared/modes';
import { stamp } from './trend';

export function rewardsPanel(
  request: <T>(route:string, body?:object)=>Promise<T>,
  run: (task:()=>Promise<void>)=>void,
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
  const activity = () => value('type') === 'event';
  for (const hero of CAST) {
    option('hero',hero.p,hero.alias);
    option('power',hero.p,hero.alias);
  }
  for (const [mode,name] of Object.entries(modeNames)) if (mode !== 'spy') option('mode',mode,name);
  function updateSkins() {
    const old = number('skin');
    field('skin').replaceChildren();
    option('skin',0,'不发皮肤');
    for (let i=1;i<=3;i++) option('skin',i,grades[i] + ' · ' + skinFor(number('power'),i)!.name);
    write('skin',old);
  }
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
    write('hero',choice === 1 ? number('power') : '');
    write('games',choice === 1 ? 8 : 0);
    write('wins',[0,2,12][choice]);
    write('gifts',choice ? 0 : 20);
    write('stock',100);
    write('coins',choice ? 0 : 120);
    write('diamonds',0);
    write('fragments',0);
    write('skin',[0,2,1][choice]);
    write('days',choice === 1 ? 3 : 0);
  }
  function toggle() {
    document.getElementById('challengeRules')!.hidden = !activity();
    document.getElementById('templates')!.hidden = !activity();
    document.getElementById('grantReason')!.hidden = activity();
    field('ids').disabled = value('scope') === 'all';
    for (const name of ['starts','ends','deadline','title']) field(name).required = activity();
    field('reason').required = !activity();
  }
  field('type').onchange = () => {
    toggle();
    if (activity()) template();
    else for (const key of ['coins','diamonds','fragments','days','skin']) write(key,0);
  };
  field('power').onchange = updateSkins;
  field('template').onchange = template;
  field('scope').onchange = toggle;
  updateSkins();
  toggle();

  const eventRows = document.querySelector<HTMLTableSectionElement>('#rewardEvents')!;
  const grants = document.querySelector<HTMLTableSectionElement>('#rewardLog')!;
  function row(table:HTMLTableSectionElement, fields:string[]) {
    const r = table.insertRow();
    for (const field of fields) r.insertCell().textContent = field;
    return r;
  }
  let before = 0;
  async function load(older = false) {
    const page = await request<AdminMailPage>('rewards' + (older ? '?before=' + before : ''));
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
    if (!older) grants.replaceChildren();
    for (const entry of page.history) {
      row(grants,[
        '#' + entry.id + '\n' + stamp(entry.created),entry.name + ' #' + entry.player,
        describePrize(entry,!!entry.badge),entry.reason,
        [entry.operator,entry.note,entry.correction && '补发自 #' + entry.correction].filter(Boolean).join('\n'),
        entry.source,
      ]);
      before = entry.id;
    }
    if (!grants.rows.length) row(grants,['暂无记录']).cells[0].colSpan = 6;
    more.hidden = page.history.length !== 30;
  }
  document.getElementById('refreshRewards')!.onclick = () => run(load);
  more.onclick = () => run(() => load(true));

  let pending:object | undefined;
  async function commit() {
    if (!pending) return;
    submit.disabled = retry.disabled = true;
    output.textContent = '正在确认…';
    try {
      const reply = await request<{id?:number;recipients?:number}>('rewards',pending);
      pending = undefined;
      output.textContent = reply.id ? '活动已发布，编号 #' + reply.id : '成功发放至 ' + reply.recipients + ' 个账号。';
      form.reset();
      toggle();
      updateSkins();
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
    if (pending || submit.disabled) return;
    run(async()=>{
      const all = value('scope') === 'all';
      const ids = all ? [] : value('ids').split(/[，,、\s]+/).map(Number);
      if (!all && (ids.length>500 || ids.some(id => !Number.isSafeInteger(id) || id<=0))) throw Error('请填写有效账号编号。');
      const prize:Prize = {
        coins:number('coins'),diamonds:number('diamonds'),fragments:number('fragments'),
        skin:number('skin'),power:number('skin') ? number('power') : null,days:number('days'),
      };
      if (!describePrize(prize) || (prize.days && (!prize.skin || prize.skin===3)))
        throw Error('请输入奖励，体验期限仅适用于勇者和史诗。');
      const common = { ids,all,request:crypto.randomUUID() };
      const permanent = !!prize.skin && !prize.days;
      const prizeNotice = '\n每人 ' + describePrize(prize) + (permanent ? '\n重复持有改发纪念徽章。' : '');
      const confirmSkin = () => !permanent || confirm('再次确认发放永久皮肤「' + describePrize(prize) + '」？');
      if (activity()) {
        const when = (key:string) => Date.parse(value(key)+':00+08:00');
        const event:Challenge = {
          title:value('title'), starts:when('starts'),ends:when('ends'),deadline:when('deadline'),
          mode:value('mode') as Challenge['mode'],hero:value('hero') ? number('hero') : null,
          games:number('games'),wins:number('wins'),gifts:number('gifts'),stock:number('stock'),prize,
        };
        if (permanent && prize.skin !== 1) throw Error('限时挑战仅可发放勇者永久皮肤。');
        const summary = event.title + ' · ' + conditions(event) + prizeNotice +
          '\n' + stamp(event.starts) + ' 至 ' + stamp(event.ends) + '，领取截止 ' + stamp(event.deadline) +
          '\n' + (all ? '全部账号' : '指定 ' + ids.length + ' 人') + '，限 ' + event.stock + ' 份，最多 ' +
          describePrize(prize,false,event.stock);
        if (!confirm(summary + '\n确认发布？') || !confirmSkin()) return;
        pending = { ...common,action:'publish',event,confirmSkin:true };
      } else {
        const data = { ...common,prize,reason:value('reason'),note:value('note'),correction:number('correction') || null };
        submit.disabled = true;
        let preview:Preview;
        try { preview = await request<Preview>('rewards',{...data,action:'preview'}); }
        finally { submit.disabled = false; }
        const names = preview.examples.map(p => p.name + ' #' + p.id).join('、');
        if (!confirm('确认发放给 ' + preview.recipients + ' 人？\n' + names +
          (preview.recipients>10 ? ' 等' : '') + prizeNotice + '\n总计 ' + describePrize(prize,false,preview.recipients)
          + '\n公开原因　' + data.reason) || !confirmSkin()) return;
        pending = { ...data,action:'send',fingerprint:preview.fingerprint,confirmSkin:true };
      }
      await commit();
    });
  };
  return () => load();
}
