import { keyboard, editControls } from './control-profile';
import { keyOrder, acceptsBinding, defaultKeyboard, layoutUses, otherMovement, type KeyboardLayouts } from '../../shared/controls';
import { modeNames } from '../../shared/modes';
import './key-settings.css';

const groups: Record<string, string> = {
  move: '指针移动',
  j: '攻击与机动',
  q: '角色技能',
  f: '互动与道具',
  m: modeNames.dispatch,
  w: '方向移动',
  lens: '画面快捷键',
};
const keyActions: Record<string, string> = {
  move: '移动到指针位置',
  j: '普攻',
  pan: '按住拖动视角',
  stop: '停止移动',
  c: '按住显示普攻范围',
  shift: '冲刺',
  ' ': '闪避',
  q: '技能一',
  e: '技能二',
  r: '大招',
  t: '觉醒',
  cancelCast: '打断技能预览',
  f: '互动 / 安放 / 拆除',
  g: '交接 / 揽客 / 丢包',
  b: '装备商店',
  1: '阵营技 / 烟雾弹',
  2: '扫描 / 闪光弹',
  3: '交易 / 燃烧弹',
  arrowright: '按住快进',
  m: '双层地图',
  v: '布置假件',
  x: '传件 / 要件',
  h: '按住拒收',
  w: '向上',
  a: '向左',
  s: '向下',
  d: '向右',
  lens: '线稿 · 观察原画',
  blackout: '黑屏静音（所有画面）',
};
const keySymbols: Record<string, string> = {
  ' ': '空格',
  shift: 'Shift',
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
  arrowright: '→',
  mouse0: '鼠标左键',
  mouse1: '鼠标中键',
  mouse2: '鼠标右键',
  backquote: '`',
  backslash: '\\',
  period: '>',
};
const label = (key: string) => keySymbols[key] || key.toUpperCase().replace('NUMPAD', '小键盘 ');
export function keyLabel(action: string) {
  const first = keyboard.keys[action]?.[0];
  return first ? label(first) : '未绑定';
}
export const keyGroup = (keys: string) => Array.from(keys, keyLabel).join(' ');
export const clickToCast = () => keyboard.castMode === 'click';
export const cancelKey = () => keyboard.keys.cancelCast.length ? keyLabel('cancelCast') : 'Esc';
export function castPrompt(action: string) {
  const confirm = clickToCast() ? keyLabel(action) + ' · ' + keyLabel('j') + '确认' : '松开 ' + keyLabel(action) + ' 施放';
  return confirm + ' · ' + cancelKey() + ' 取消';
}
function owner(profile: KeyboardLayouts, binding: string) {
  return keyOrder.find((k) => profile.keys[k].includes(binding)) ?? '';
}
export const pointMovement = () => keyboard.movement === 'pointer';
export const movementLabel = () => pointMovement() ? keyLabel('move') : keyGroup('wasd');
export function boundAction(binding: string) {
  return owner(keyboard, binding);
}

export function physicalKey(e: KeyboardEvent) {
  if (/^Key[A-Z]$/.test(e.code)) return e.code[3].toLowerCase();
  if (/^Digit[0-9]$/.test(e.code)) return e.code[5];
  if (/^Shift(Left|Right)$/.test(e.code)) return 'shift';
  if (e.code === 'Space') return ' ';
  if (e.code && e.code !== 'Unidentified') return e.code.toLowerCase();
  if (e.key === '.' || e.key === '>') return 'period';
  if (e.key === '`') return 'backquote';
  if (e.key === '\\') return 'backslash';
  return e.key.toLowerCase();
}

export const keySettings = `<div class="controlBar">
  <p role="status" id="keyNote"></p>
  <button data-reassign hidden>确认换绑</button><button data-cancel hidden>取消</button>
  <button id="resetKeys">恢复默认</button><button id="discardKeys">舍弃</button>
  <button id="saveKeys">保存</button>
</div>
<fieldset class="castMode">
  <legend>技能释放 · 两套移动方式共用</legend>
  <label><input type="radio" name="castMode" value="release">松开放技能 <small>默认</small></label>
  <label><input type="radio" name="castMode" value="click">点击放技能</label>
  <p id="castHint"></p>
</fieldset>
<fieldset class="movementMode">
  <legend>移动方式 · 两套键位独立保存</legend>
  <label><input type="radio" name="movement" value="wasd">键盘移动 <small>经典</small></label>
  <label><input type="radio" name="movement" value="pointer">指针移动 <small>新版</small></label>
  <p id="movementHint"></p>
</fieldset>
<div class="bindingGrid" aria-label="键位设置"></div>`;

type Recording = { action: string; index: number; conflict?: { other: string; binding: string } };
let recording: Recording | undefined;
export const isRecording = () => !!recording;

export function bindKeyboard(exit: (saved: boolean) => void) {
  const panel = document.querySelector<HTMLElement>('#settingsPanel')!;
  const $ = (selector: string) => panel.querySelector<HTMLElement>(selector)!;
  const grid = $('.bindingGrid');
  const editor = editControls();
  const draft = structuredClone(keyboard);
  let dirty = false;

  const casting = panel.querySelectorAll<HTMLInputElement>('input[name=castMode]');
  for (const input of casting) input.onchange = () => {
    if (!input.checked) return;
    draft.castMode = input.value === 'click' ? 'click' : 'release';
    dirty = true;
    render();
  };
  const modes = panel.querySelectorAll<HTMLInputElement>('input[name=movement]');
  for (const input of modes) input.onchange = () => {
    if (!input.checked || input.value === draft.movement) return;
    draft.movement = otherMovement(draft.movement);
    [draft.keys, draft.otherKeys] = [draft.otherKeys, draft.keys];
    dirty = true;
    render();
  };

  function render(message = dirty ? '更改尚未保存' : editor.target + ' · 点击按键修改，点击 + 添加') {
    $('#keyNote').textContent = message;
    for (const input of casting) {
      input.checked = input.value === draft.castMode;
      input.disabled = !!recording;
    }
    for (const input of modes) {
      input.checked = input.value === draft.movement;
      input.disabled = !!recording;
    }
    const keyName = (action: string) => draft.keys[action][0] ? label(draft.keys[action][0]) : '未绑定';
    const cancel = draft.keys.cancelCast.length ? keyName('cancelCast') + ' 或 Esc' : 'Esc';
    $('#castHint').textContent = draft.castMode === 'click'
      ? draft.keys.j.length
        ? '按技能键预览，按' + keyName('j') + '确认。再按同一技能键或按 ' + cancel + ' 取消。'
        : '点击放技能需要绑定普攻键。'
      : '按住技能键预览，松开施放。松开前按 ' + cancel + ' 取消。';
    $('#movementHint').textContent = draft.movement === 'pointer'
      ? draft.keys.move.length
        ? keyName('move') + '单击定点，按住跟随指针转向，长按后松开停步。'
        : '请先为「移动到指针位置」绑定按键。'
      : Array.from('wasd', keyName).join(' / ') + ' 控制上、左、下、右。普攻时侧移减速 40%，后退减速 80%。';
    $('[data-reassign]').hidden = !recording?.conflict;
    $('[data-cancel]').hidden = !recording;
    $('#saveKeys').hidden = $('#resetKeys').hidden = $('#discardKeys').hidden = !!recording;
    const focused = document.activeElement;
    const focusRow = focused?.closest<HTMLElement>('.bindingRow')?.dataset.actionKey;
    const focusIndex = focused?.closest<HTMLElement>('[data-index]')?.dataset.index;
    const movement = draft.movement === 'pointer' ? ['move', 'stop'] : [...'wasd'];
    const common = keyOrder.filter(action => layoutUses('pointer', action) && layoutUses('wasd', action));
    grid.innerHTML = [...movement, ...common].map((action) => {
      const name = keyActions[action];
      const keys = draft.keys[action];
      const index = recording?.action === action ? recording.index : -1;
      const heading = groups[action] ? `<h3>${groups[action]}</h3>` : '';
      const chips = keys.map((key, i) => `<span class="bindingChip">
        <button data-bind="${action}" data-index="${i}" aria-pressed="${index === i}" aria-label="更改${name}的${label(key)}">
          <kbd>${index === i ? '请按键' : label(key)}</kbd>
        </button>
        <button data-unbind="${action}" data-index="${i}" aria-label="移除${name}的${label(key)}">×</button>
      </span>`).join('');
      return `${heading}<div class="bindingRow" data-action-key="${action}">
        <b>${name}</b>
        <div class="bindingSlots">
          ${chips || (index < 0 ? '<span>未绑定</span>' : '')}
          <button data-add="${action}" aria-pressed="${index === keys.length}" aria-label="为${name}添加按键">${index === keys.length ? '请按键' : '+'}</button>
        </div>
      </div>`;
    }).join('');
    if (focusRow) {
      const target = grid.querySelector<HTMLButtonElement>(`[data-bind="${focusRow}"][data-index="${focusIndex}"]`)
        ?? grid.querySelector<HTMLButtonElement>(`[data-add="${focusRow}"]`);
      target?.focus({ preventScroll: true });
    }
  }
  render();

  grid.onclick = (e) => {
    const button = (e.target as Element).closest('button');
    if (!button) return;
    const { bind, add, unbind, index } = button.dataset;
    if (unbind) {
      draft.keys[unbind].splice(Number(index), 1);
      dirty = true;
      render();
    } else if (bind || add) {
      const action = (bind || add)!;
      recording = { action, index: add ? draft.keys[action].length : Number(index) };
      render('按下新键或点击鼠标，Esc 取消');
    }
  };
  $('[data-cancel]').onclick = () => {
    recording = undefined;
    render();
  };
  $('[data-reassign]').onclick = () => {
    if (!recording?.conflict) return;
    const { other, binding } = recording.conflict;
    draft.keys[other] = draft.keys[other].filter((key) => key !== binding);
    assign(binding);
  };
  $('#resetKeys').onclick = () => {
    const defaults = defaultKeyboard(draft.movement);
    draft.keys = defaults.keys;
    draft.castMode = defaults.castMode;
    dirty = true;
    render('将重置当前键位和共用的技能释放方式');
  };
  $('#discardKeys').onclick = () => exit(false);
  $('#saveKeys').onclick = async () => {
    if (draft.castMode === 'click' && !draft.keys.j.length)
      return render('请先为「普攻」绑定确认键。');
    panel.inert = true;
    render('保存中…');
    try {
      await editor.save(draft);
      if (panel.isConnected) exit(true);
    } catch (error) {
      panel.inert = false;
      if (panel.isConnected) render(error instanceof Error ? error.message : '保存失败');
    }
  };

  function assign(binding: string) {
    if (!recording) return;
    const { action, index } = recording;
    recording.conflict = undefined;
    if (!acceptsBinding(action, binding)) {
      if (action === 'pan') return render('拖动视角请使用鼠标按键');
      if (binding.startsWith('mouse')) return render('画面快捷键请使用键盘');
      return render('请选择字母、数字、方向键、功能键或鼠标按键');
    }
    const other = owner(draft, binding);
    if (other && other !== action) {
      recording.conflict = { other, binding };
      return render(`${label(binding)} 已用于「${keyActions[other]}」，改为「${keyActions[action]}」？`);
    }
    recording = undefined;
    if (other) return render(`${label(binding)} 已绑定「${keyActions[action]}」`);
    draft.keys[action][index] = binding;
    dirty = true;
    render();
  }

  const controller = new AbortController();
  const capture = { capture: true, signal: controller.signal };
  window.addEventListener('keydown', (e) => {
    if (!recording) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (e.key === 'Escape') {
      recording = undefined;
      render();
    } else if (!e.altKey && !e.ctrlKey && !e.metaKey) assign(physicalKey(e));
  }, capture);

  // The click that follows a recorded pointerdown must not start another edit.
  let consumeClick = false;
  window.addEventListener('pointerdown', (e) => {
    consumeClick = false;
    if (!recording || e.pointerType !== 'mouse' || !(e.target instanceof Element)) return;
    if (!panel.contains(e.target) || e.target.closest('.controlBar button, nav')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    consumeClick = true;
    assign('mouse' + e.button);
  }, capture);
  for (const type of ['click', 'auxclick', 'contextmenu']) {
    window.addEventListener(type, (e) => {
      if (!consumeClick || (e.type === 'click' && e instanceof MouseEvent && !e.detail)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, capture);
  }
  return () => {
    recording = undefined;
    controller.abort();
  };
}
