import { keyboard, editControls } from './control-profile';
import { keyOrder, allowedBinding, defaultKeyboard, lensKeys } from '../../shared/controls';
const keyActions: Record<string, string> = {
  w: '向上',
  a: '向左',
  s: '向下',
  d: '向右',
  j: '普攻',
  c: '按住显示普攻范围',
  shift: '冲刺',
  ' ': '闪避',
  q: '技能一',
  e: '技能二',
  r: '大招',
  t: '觉醒',
  f: '互动 / 安放 / 拆除',
  g: '交接 / 揽客 / 丢包',
  b: '装备商店',
  1: '阵营技 / 烟雾弹',
  2: '扫描 / 闪光弹',
  3: '交易 / 燃烧弹',
  arrowright: '按住快进（也可按 >）',
};
const keySymbols: Record<string, string> = {
  ' ': '空格',
  shift: 'Shift',
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
  arrowright: '→',
};
const label = (k: string) => keySymbols[k] || k.toUpperCase();
export const keyLabel = (k: string) => label(keyboard.keys[k]);
export const keyGroup = (keys: string) => Array.from(keys, keyLabel).join(' ');
export const physicalKey = (e: KeyboardEvent) =>
  /^Key[A-Z]$/.test(e.code)
    ? e.code[3].toLowerCase()
    : /^Digit[0-9]$/.test(e.code)
      ? e.code[5]
      : e.key.toLowerCase();
export const keySettings =
  '<div class="controlBar"><p role="status" id="keyNote"></p><button id="resetKeys">恢复默认</button><button id="discardKeys">舍弃</button><button id="saveKeys">保存</button></div>' +
  '<div class="settingRow">线稿 · 观察键<button type="button" id="themeKey"></button></div>' +
  '<p>点击动作后按新键。重复的键会交换，鼠标左键始终可以普攻。</p><div class="bindingGrid">' +
  keyOrder.map((k, i) => '<button data-bind="' + i + '">' + keyActions[k] + '<kbd></kbd></button>').join('') +
  '</div>';

export function bindKeyboard(exit: (saved: boolean) => void) {
  const panel = document.querySelector<HTMLElement>('#settingsPanel')!;
  const $ = (id: string) => panel.querySelector<HTMLElement>(id)!;
  let recording: string | null = null;
  let draftKeys = structuredClone(keyboard);
  for (const key of panel.querySelectorAll<HTMLButtonElement>('[data-bind]')) {
    key.onclick = () => {
      recording = keyOrder[Number(key.dataset.bind)];
      renderBindings('按下新的按键，按 Esc 取消');
    };
  }
  const editor = editControls();

  panel.querySelector('button#themeKey')!.addEventListener('click', () => {
    draftKeys.lens = lensKeys[(lensKeys.indexOf(draftKeys.lens) + 1) % lensKeys.length];
    recording = null;
    renderBindings();
  });
  $('#resetKeys').onclick = () => {
    draftKeys = defaultKeyboard();
    recording = null;
    renderBindings('保存后恢复默认');
  };
  $('#discardKeys').onclick = () => exit(false);
  $('#saveKeys').onclick = async () => {
    recording = null;
    panel.inert = true;
    renderBindings('保存中…');
    try {
      await editor.save(draftKeys);

      if (panel.isConnected) exit(true);
    } catch (error) {
      panel.inert = false;
      if (panel.isConnected) renderBindings(error instanceof Error ? error.message : '保存失败');
    }
  };
  renderBindings(editor.target);
  function renderBindings(message = '更改尚未保存') {
    panel.querySelectorAll<HTMLButtonElement>('[data-bind]').forEach((b) => {
      const k = keyOrder[Number(b.dataset.bind)];
      b.setAttribute('aria-pressed', String(recording === k));
      b.querySelector('kbd')!.textContent = recording === k ? '按键…' : label(draftKeys.keys[k]);
    });
    $('#themeKey').textContent = ['反引号 ( ` )', '反斜杠 ( \\ )', 'F2', 'F4'][
      lensKeys.indexOf(draftKeys.lens)
    ];
    $('#keyNote').textContent = message;
  }
  function recordKey(e: KeyboardEvent) {
    if (recording === null) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    if (e.key === 'Escape') {
      recording = null;
      renderBindings();
      return;
    }
    const next = physicalKey(e);
    if (!allowedBinding(next) || e.altKey || e.ctrlKey || e.metaKey)
      return renderBindings('请选择字母、数字、方向键、空格或 Shift');
    const bindings = draftKeys.keys;
    const other = keyOrder.find((k) => bindings[k] === next);
    if (other) bindings[other] = bindings[recording];
    bindings[recording] = next;
    recording = null;
    renderBindings();
  }

  window.addEventListener('keydown', recordKey, true);
  return () => window.removeEventListener('keydown', recordKey, true);
}
