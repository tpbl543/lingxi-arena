import { conditions, describePrize, type MailPage, type Receipt } from '../../shared/rewards';
import './rewards.css';

type MailCall = (action: 'mail' | 'claimChallenge', data: { id?: number; cursor?: number }) => Promise<MailPage>;
const stamp = (n: number) => new Date(n).toLocaleString('zh-CN', { hour12: false });
function append<K extends keyof HTMLElementTagNameMap>(host: HTMLElement, tag: K, text: string) {
  const el = document.createElement(tag);
  el.textContent = text;
  host.append(el);
  return el;
}

export function installRewards(
  account: () => string | undefined,
  call: MailCall,
  playing: () => boolean,
  tryOn: (power: number, skin: number) => void,
  refresh: () => void,
) {
  const inbox = document.querySelector<HTMLButtonElement>('#rewardInbox')!;
  const dialog = document.createElement('dialog');
  dialog.id = 'receiptBook';
  dialog.setAttribute('aria-label','奖励箱');
  dialog.innerHTML = '<header><strong>奖励箱</strong><button type="button">关闭</button></header>' +
    '<output role="status"></output><div class="events"></div><div class="letters"></div>' +
    '<button type="button" class="older" hidden>更早记录</button>';
  const toast = document.createElement('button');
  toast.id = 'grantAlert';
  toast.hidden = true;
  toast.type = 'button';
  toast.setAttribute('aria-live','polite');
  document.body.append(dialog,toast);
  const events = dialog.querySelector<HTMLElement>('.events')!;
  const letters = dialog.querySelector<HTMLElement>('.letters')!;
  const older = dialog.querySelector<HTMLButtonElement>('.older')!;
  const status = dialog.querySelector('output')!;
  const reset = () => { events.replaceChildren(); letters.replaceChildren(); older.hidden = true; };
  let current: string | undefined;
  let last = 0, before = 0, timer = 0, sequence = 0, active = false, afterBattle = false;
  function alertPlayer(message: string) {
    clearTimeout(timer);
    const battle = playing();
    toast.hidden = false;
    toast.textContent = message + (battle ? ' · 战后查看' : ' · 查看');
    toast.classList.toggle('passive', battle);
    toast.disabled = battle;
    timer = window.setTimeout(() => { toast.hidden = true; },5000);
  }
  function renderReceipt(entry: Receipt) {
    const card = append(letters,'article','');
    append(card,'small',stamp(entry.created) + '　#' + entry.id);
    append(card,'h3',entry.reason);
    append(card,'b',describePrize(entry,!!entry.badge) + ' 已到账');
    if (entry.coinsAfter !== null && entry.coins)
      append(card,'p','金币余额　' + (entry.coinsAfter-entry.coins) + ' → ' + entry.coinsAfter);
    if (entry.diamondsAfter !== null && entry.diamonds)
      append(card,'p','钻石余额　' + (entry.diamondsAfter-entry.diamonds) + ' → ' + entry.diamondsAfter);
    if (entry.days) append(card,'p','在图鉴使用后开始计时，有效期 ' + entry.days + ' 天。');
    if (entry.badge) append(card,'p','已拥有该皮肤，保留此纪念徽章。');
    if (entry.power !== null && entry.skin) append(card,'button','去试穿').onclick = () => {
      dialog.close();
      tryOn(entry.power!,entry.skin);
    };
    before = entry.id;
  }
  function renderEvents(page: MailPage) {
    events.replaceChildren();
    for (const event of page.events) {
      const card = append(events,'article','');
      append(card,'h3',event.title + (event.paused ? ' · 暂停累计' : ''));
      append(card,'b',describePrize(event.prize));
      append(card,'p',conditions(event) + '，仅限活动期间开局并完成的有效对局。');
      append(card,'p',[
        event.games && '已完成 ' + event.played + ' 场', event.wins && '胜利 ' + event.won + ' 场',
        event.gifts && '已送回 ' + event.delivered + ' 枚',
        event.claimed ? '已领取' : event.reserved ? '已预留' : '剩余 ' + event.remaining + ' 份',
      ].filter(Boolean).join(' · '));
      append(card,'small',stamp(event.ends) + ' 截止，' + stamp(event.deadline) + ' 前领取，每人限领一次。');
      if (event.prize.skin && !event.prize.days) append(card,'small','已拥有同款时改发纪念徽章。');
      if (event.reserved && !event.claimed) append(card,'button','领取奖励').onclick = () => {
        void sync('claim',event.id);
      };
    }
  }
  function mark(page: MailPage) {
    const pending = page.events.filter(e => e.reserved && !e.claimed).length + page.unread;
    inbox.textContent = '奖励箱' + (pending ? ' · ' + pending : page.events.length ? ' · 活动' : '');
    inbox.classList.toggle('unread',!!pending);
  }
  async function sync(mode: 'poll' | 'open' | 'older' | 'claim', id?: number) {
    const owner = account();
    if (!owner || (mode === 'poll' && (active || dialog.open || document.hidden))) return;
    const request = ++sequence;
    const valid = () => request === sequence && owner === account();
    active = true;
    if (mode !== 'poll') {
      status.textContent = mode === 'claim' ? '正在确认领取结果…' : '正在查收…';
      older.disabled = true;
      events.querySelectorAll('button').forEach(b => b.disabled = true);
    }
    try {
      const page = await call(mode === 'claim' ? 'claimChallenge' : 'mail',
        mode === 'older' ? {cursor:before} : {id});
      if (!valid()) return;
      mark(page);
      const top = page.messages[0];
      if (mode !== 'older' && top && top.id > last) {
        last = top.id;
        refresh();
        if (mode === 'poll' && page.unread) {
          afterBattle = playing();
          alertPlayer(page.unread > 1 ? page.unread + ' 笔奖励已到账' : describePrize(top,!!top.badge) + ' 已到账');
        }
      }
      if (mode === 'poll' || !dialog.open) return;
      if (mode !== 'older') reset();
      renderEvents(page);
      page.messages.forEach(renderReceipt);
      older.hidden = !page.more;
      status.textContent = mode === 'claim' ? '已领取，奖励见下方记录。' :
        letters.children.length ? '奖励已自动入账，关闭消息不会影响余额。' : '暂无到账记录';
      if (mode !== 'older' && page.unread && top) {
        const updated = await call('mail',{id:top.id});
        if (valid()) mark(updated);
      }
    } catch {
      if (valid() && mode !== 'poll') status.textContent = '暂时无法确认，请重新打开奖励箱核对。';
    } finally {
      if (valid()) {
        active = false;
        older.disabled = false;
        events.querySelectorAll('button').forEach(b => b.disabled = false);
      }
    }
  }
  function open() {
    if (playing()) return;
    toast.hidden = true;
    reset();
    dialog.showModal();
    afterBattle = false;
    if (!account()) status.textContent = '请先登录游戏账号，再查看奖励。';
    else void sync('open');
  }
  function update() {
    if (current !== account()) {
      ++sequence;
      active = afterBattle = false;
      last = before = 0;
      current = account();
      dialog.close();
      reset();
      toast.hidden = true;
      inbox.textContent = '奖励箱';
      inbox.classList.remove('unread');
    }
    void sync('poll');
  }
  dialog.querySelector('header button')!.addEventListener('click',()=>dialog.close());
  inbox.addEventListener('click',open);
  toast.onclick = open;
  older.onclick = () => { void sync('older'); };
  window.addEventListener('card-access',update);
  window.addEventListener('online',update);
  document.addEventListener('visibilitychange',update);
  window.setInterval(update,30000);
  window.setInterval(() => {
    if (afterBattle && !playing()) {
      afterBattle = false;
      alertPlayer('有新奖励到账');
    }
  },1500);
  update();
  return {open};
}
