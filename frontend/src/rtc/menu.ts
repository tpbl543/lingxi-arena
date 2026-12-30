import { bindIceSettings, iceSettings } from './ice-settings';
import type { DirectSession } from './session';
import './menu.css';

export const directHelp = (hosting: boolean) => `<p>${hosting ? '请给每位好友单独发送邀请，收到回执后粘贴确认。' : '粘贴好友的邀请，生成回执后发回给对方。'}</p>
<p>仅与信任的好友连接。直连可能向对方透露网络地址，发起直连的一方退出会结束对局。双方请保持页面在前台。登录后直连战绩自动同步，不计正式统计。</p>
${iceSettings}
${hosting ? '' : '<textarea class="rtcText" id="rtcOffer" placeholder="粘贴好友的邀请链接或文本" aria-label="好友邀请"></textarea>'}`;
export function settings(offer: string) {
  bindIceSettings();
  const field = document.querySelector<HTMLTextAreaElement>('#rtcOffer');
  if (field) field.value = offer;
}
export function exchange(session: DirectSession, offer?: string) {
  const host = session.host;
  const dialog = document.createElement('dialog');
  dialog.id = 'exchange';
  dialog.innerHTML = `<h2>${host ? '邀请好友' : '发送回执'}</h2>
  <p>${host ? '把下方邀请私发给一名好友，再粘贴对方的回执。5 分钟内有效。' : '把回执私发给邀请你的好友，保持此页面打开，等待对方确认。'}</p>
  ${host?.game ? '<label>恢复席位 <select id="rtcSlot"></select></label>' : ''}
  <textarea class="rtcText" aria-label="连接文本" id="rtcOut" readonly></textarea>
  <button id="rtcCopy" disabled>复制${host ? '邀请' : '回执'}</button>
  ${host ? '<textarea class="rtcText" id="rtcAnswer" aria-label="好友回执" placeholder="粘贴好友回执"></textarea><button id="rtcAccept" disabled>确认连接</button>' : ''}
  <p id="rtcStatus" role="status">正在生成连接信息…</p>
  <button id="rtcCancel" class="secondary">取消</button>`;
  document.body.append(dialog);
  dialog.showModal();
  dialog.addEventListener('keydown', (e) => e.stopPropagation());
  const out = dialog.querySelector<HTMLTextAreaElement>('#rtcOut')!;
  const status = dialog.querySelector('#rtcStatus')!;
  const copy = dialog.querySelector<HTMLButtonElement>('#rtcCopy')!;
  const accept = dialog.querySelector<HTMLButtonElement>('#rtcAccept');
  const slot = dialog.querySelector<HTMLSelectElement>('#rtcSlot');
  if (slot && host)
    for (const s of host.members.values()) if (!s.ws) slot.add(new Option('P' + (s.slot + 1), String(s.slot)));
  let complete = false,
    attempt = 0,
    wait = 0;
  const finish = () => {
    complete = true;
    clearTimeout(wait);
    dialog.close();
    dialog.remove();
  };
  session.dismiss = finish;
  session.progress = (text) => {
    if (text === '好友已连接') finish();
    else status.textContent = text;
  };
  function connecting() {
    if (!dialog.isConnected) return;
    status.textContent = '等待连接…';
    wait = window.setTimeout(() => {
      status.textContent = '仍未连通，请确认对方已接受回执。可返回检测节点、配置 TURN 中继或改用服务器房间。';
    }, 20000);
  }
  dialog.oncancel = (e) => {
    e.preventDefault();
    cancel();
  };
  function cancel() {
    if (complete) return;
    finish();
    if (host) session.cancelPending();
    else session.leaveGuest();
  }
  dialog.querySelector<HTMLButtonElement>('#rtcCancel')!.onclick = cancel;
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(out.value);
      copy.textContent = '已复制';
    } catch {
      out.focus();
      out.select();
      copy.textContent = '请手动复制';
    }
  };
  async function generate() {
    const id = ++attempt;
    copy.disabled = true;
    out.value = '';
    if (accept) accept.disabled = true;
    try {
      const raw = host
        ? await session.invite(slot?.value ? Number(slot.value) : undefined)
        : await session.join(offer!);
      if (id !== attempt || !dialog.isConnected) return;
      out.value = raw;
      copy.disabled = false;
      if (accept) accept.disabled = false;
      status.textContent = host ? '每份邀请只能用一次。' : '等待对方确认…';
      if (!host) connecting();
    } catch (e) {
      if (id === attempt)
        status.textContent =
          e instanceof Error && !(e instanceof DOMException)
            ? e.message
            : '无法生成连接信息，请取消并重新邀请。';
    }
  }
  if (slot) slot.onchange = generate;
  if (accept)
    accept.onclick = async () => {
      accept.disabled = true;
      try {
        await session.accept(dialog.querySelector<HTMLTextAreaElement>('#rtcAnswer')!.value);
        if (slot) slot.disabled = true;
        connecting();
      } catch (e) {
        accept.disabled = false;
        status.textContent =
          e instanceof Error && !(e instanceof DOMException) ? e.message : '回执无效，请核对后重试。';
      }
    };
  void generate();
}
