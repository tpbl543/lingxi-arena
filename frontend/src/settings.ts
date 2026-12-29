import { bindDebug } from './debug';
import {touchDevice} from './control-profile';
import { watchEffect } from 'vue';
import { checkServer, directory } from './directory';
import { current, custom, recommended, selectBackend, statusPage } from './config';
import { pref, save } from './preferences';
import './settings.css';

const settings = {settings:'常规',bindings:touchDevice?'摇杆设置':'键位设置',accountSettings:'账号',advanced:'高级设置'};
const help = {help:'基础操作与设定',modeHelp:'模式说明',handbook:'角色图鉴与技能',faq:'常见问题'};
export type SettingsTab=keyof typeof settings|keyof typeof help;
export const isHelp=(tab:SettingsTab)=>Object.hasOwn(help,tab);
export function settingsView(tab: SettingsTab, content: string) {
  const guide=isHelp(tab);
  const tabs=guide?help:settings;
  return `<button class="close" data-action="closeSettings" aria-label="关闭${guide?'帮助':'设置'}">×</button>
    <div id="settingsPanel" class="${guide?'playerHelp':''}">
      <nav>${Object.entries(tabs)
        .map(([id, text]) => `<button data-action="${id}" aria-pressed="${id === tab}">${text}</button>`)
        .join('')}</nav>
      <section tabindex="0" aria-label="${{...settings,...help}[tab]}">${content}</section>
    </div>`;
}
export const serverSettings = `
  <form id="backendForm">
    <div class="serverCheck"><strong id="backendStatus" role="status"></strong><button type="button" id="checkServer">重新检测</button></div>
    <p id="backendCurrent"></p>
    <div class="serverDefault"><p id="backendRecommended"></p>
      <a class="statusLink" href="${statusPage}" target="_blank" rel="noopener noreferrer">默认服务器状态 ↗</a>
    </div>
    <div class="serverRoute">
      <label class="settingRow">优先直连游戏服（WebRTC）<input id="serverRTC" type="checkbox" aria-describedby="serverRTCHint"></label>
      <p id="serverRTCHint">游戏服支持时自动尝试。你和游戏服可能看到彼此的网络地址。连接失败、过慢或不稳定时自动走原线路。此项自动保存，不影响好友直连和服务器辅助直连。</p>
      <p role="alert" id="serverRTCError"></p>
    </div>
    <label for="backendAddress">游戏服务器</label>
    <input id="backendAddress" type="url" inputmode="url" autocomplete="off" placeholder="https://…" required aria-describedby="backendHint">
    <p id="backendHint">仅连接你信任的服务器。自定义地址保存在本机，切换后页面会刷新。恢复默认会清除自定义地址。</p>
    <p role="alert" id="backendError"></p>
    <button class="primary" type="submit">保存并切换</button>
    <button class="secondary" type="button" id="backendReset">恢复默认服务器</button>
    <div class="serverRoute">
      <label class="settingRow">Debug 模式<input id="debugMode" type="checkbox"></label>
      <p>仅在本页暂存近期渲染、画布异常和网络收发统计，不保存截图或消息内容。刷新前请导出。</p>
      <button id="exportDebug" type="button" class="secondary">导出 Debug 日志</button>
    </div>
  </form>`;
export function bindServerSettings(inGame: boolean) {
  const form = document.querySelector<HTMLFormElement>('#backendForm')!;
  bindDebug(form);
  const address = form.querySelector<HTMLInputElement>('#backendAddress')!;
  const reset = form.querySelector<HTMLButtonElement>('#backendReset')!;
  const rtc = form.querySelector<HTMLInputElement>('#serverRTC')!;
  const local = location.protocol === 'file:';
  const rtcEnabled = () => pref('serverRTC', '1') !== '0';
  rtc.checked = rtcEnabled();
  rtc.disabled = inGame || local;
  rtc.onchange = () => {
    const requested = rtc.checked;
    save('serverRTC', Number(requested));
    rtc.checked = rtcEnabled();
    form.querySelector('#serverRTCError')!.textContent = rtc.checked === requested
      ? '' : '浏览器无法保存直连偏好，请允许本站保存数据。';
  };
  form.querySelector('#backendCurrent')!.textContent = '当前 · ' + (current || '单人游戏与好友直连');
  form.querySelector('#backendRecommended')!.textContent = '默认服务器 · ' + (recommended || '暂不可用');
  address.value = current;
  reset.disabled = !custom || inGame || local;
  address.disabled = inGame || local;
  form.querySelector<HTMLButtonElement>('[type=submit]')!.disabled = address.disabled;
  if (address.disabled)
    form.querySelector('#backendHint')!.textContent = local
      ? '使用网页版可选择服务器。'
      : '请先结束对局，再切换服务器。';
  const apply = (value: string | null) => {
    if (address.disabled) return;
    try {
      selectBackend(value);
    } catch (error) {
      form.querySelector('#backendError')!.textContent = error instanceof Error ? error.message : '切换失败';
    }
  };
  form.onsubmit = (event) => {
    event.preventDefault();
    apply(address.value);
  };
  reset.onclick = () => apply(null);
  directory.inspecting = true;
  form.querySelector<HTMLButtonElement>('#checkServer')!.onclick = checkServer;
  const stop = watchEffect(() => {
    form.querySelector('#backendStatus')!.textContent = directory.label;
  });
  return () => {
    stop();
    directory.inspecting = false;
  };
}
