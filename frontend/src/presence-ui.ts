import { $ } from './app.ts';
import { refreshAlerts } from './bulletin-gate';
import { bulletins, releaseVersions } from './bulletins';
import { joinPresence } from './presence.ts';
import { pref, save } from './preferences';
import { endpoints, configReady } from './config';
let leavePresence: (() => void) | null = null;
function renderPresence(count: number | false | null) {
  const el = $('#presence');
  el.classList.toggle('connected', Number.isInteger(count));
  el.textContent =
    Number.isInteger(count) ? count + ' 人在线' : count === null ? '统计中…' : '暂时离线';
}
let subscribed: boolean | undefined;
let previous: string | undefined;
function publications(active: string) {
  // A fresh socket also sends the current set, closing the gap across reconnects.
  const before = previous;
  previous = active;
  const known = bulletins().sort((a,b) => (a.id ?? 0) - (b.id ?? 0)).flatMap(a => a.priority ? [a.id + ':' + a.revision] : [])
    .concat(releaseVersions()).join(',');
  if (active !== known || (before !== undefined && before !== active)) void refreshAlerts();
}
function disablePresence() {
  leavePresence?.();
  leavePresence = null;
  subscribed = undefined;
  $('#presence').classList.remove('connected');
  $('#presence').textContent = '暂时离线';
}
let suspended = false;
let visible = pref('presence', 'online') !== 'hidden';
export const presenceSettings = `<div class="settingRow">在线状态
  <div id="presenceOptions" role="group" aria-label="在线状态">
    <button data-visibility="online">在线</button><button data-visibility="hidden">隐身</button>
  </div></div><p>隐身后不计入公开在线人数。房间成员仍能看到你，管理员仍可查看已登录账号的在线状态、当前玩法和角色。卧底和旁观时隐藏角色。</p>`;

function refresh() {
  document.querySelectorAll<HTMLButtonElement>('#presenceOptions button').forEach(b =>
    b.setAttribute('aria-pressed', String(visible === (b.dataset.visibility === 'online'))));
  const counted = visible && !suspended;
  if (!endpoints.rooms || subscribed !== counted) {
    disablePresence();
    if (endpoints.rooms) {
      subscribed = counted;
      leavePresence = joinPresence(counted, renderPresence, publications);
    }
  }
  if (!counted) $('#presence').textContent = visible ? '在线人数' : '隐身';
}
export function suspendPresence(value: boolean) {
  suspended = value;
  refresh();
}
export function bindPresence() {
  refresh();
  document.querySelectorAll<HTMLButtonElement>('#presenceOptions button').forEach(b => {
    b.onclick = () => {
      visible = b.dataset.visibility === 'online';
      save('presence', visible ? 'online' : 'hidden');
      refresh();
    };
  });
}
export function initPresence() {
  void configReady.then(refresh);
  window.addEventListener('pagehide', disablePresence);
  window.addEventListener('pageshow', refresh);
  window.addEventListener('storage', e => {
    if (e.key !== 'lx.presence') return;
    visible = e.newValue !== 'hidden';
    refresh();
  });
}
