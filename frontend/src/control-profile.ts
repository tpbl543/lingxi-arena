import {
  defaultKeyboard,
  defaultTouch,
  keyboardLayouts,
  storedControls,
  validControls,
  type Controls,
  type TouchControls,
} from '../../shared/controls';
import { pref } from './preferences';

export const touchDevice = matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 0;
export const device = touchDevice ? 'touch' : 'keyboard';
const guestKey = 'lx.controls.' + device;
function guest() {
  try {
    const saved = storedControls(JSON.parse(localStorage.getItem(guestKey) || 'null'));
    if (saved?.device === device) return saved;
    if (!touchDevice) {
      const old = storedControls({
        device, keys: JSON.parse(pref('bindings', 'null')), lens: pref('lensKey', 'Backquote'),
      });
      if (old) return old;
    }
  } catch {}
  return touchDevice ? defaultTouch() : defaultKeyboard();
}
export let keyboard = defaultKeyboard();
export let mobile: TouchControls = defaultTouch();
type Sync = (value: Controls) => Promise<void>;
let upload: Sync | undefined;
let localProfile: string | undefined;
let singleLayout = false;
function apply(value: Controls) {
  if (value.device === 'touch') mobile = value;
  else keyboard = keyboardLayouts(value);
  window.dispatchEvent(new Event('controls-changed'));
}
apply(guest());

// Self-hosted services can accept touch profiles independently of multi-key
// support. Keep device-only overrides isolated by server and player.
export function loadControls(profiles?: Controls[], sync?: Sync, localKey?: string, multiBindings = false) {
  upload = sync;
  localProfile = localKey;
  singleLayout = !!localKey && multiBindings;
  const found = Array.isArray(profiles) && profiles.map(storedControls).find((c) => c?.device === device);
  if (localKey) {
    try {
      const local = storedControls(JSON.parse(localStorage.getItem(localKey) || 'null'));
      // Older services only synchronize the active layout. Keep the other
      // layout local, including when a different computer switches modes.
      if (singleLayout && found && found.device === 'keyboard' && local?.device === 'keyboard') {
        const saved = keyboardLayouts(local);
        const same = found.movement === saved.movement;
        const active = same ? saved.keys : saved.otherKeys;
        const occupied = new Set(Object.values(found.keys).flat());
        const keys = { ...found.keys, cancelCast: active.cancelCast.filter(k => !occupied.has(k)) };
        return apply({ ...found, keys, castMode: saved.castMode, otherKeys: same ? saved.otherKeys : saved.keys });
      }
      if (local?.device === device) return apply(local);
    } catch {}
  }
  apply(found || (sync ? (touchDevice ? defaultTouch() : defaultKeyboard()) : guest()));
}

export function editControls() {
  const account = upload, local = localProfile;
  return {
    target: singleLayout ? '当前方案同步到账号，另一套保存在本机' : account && !local ? '保存到账号' : '保存到本机',
    async save(value: Controls) {
      if (account !== upload || !validControls(value) || value.device !== device)
        throw Error('账号或配置已变化，请重新打开设置。');
      if (account && !local) await account(value);
      else {
        if (account && singleLayout && value.device === 'keyboard') {
          // Single-layout servers predate cast preferences. Keep those on this device.
          const keys = { ...value.keys };
          delete keys.cancelCast;
          await account({ device: 'keyboard', movement: value.movement, keys });
          if (account !== upload) throw Error('账号已变化，请重新打开设置。');
        }
        try {
          localStorage.setItem(local ?? guestKey, JSON.stringify(value));
        } catch {
          throw Error('无法保存，请允许本机存储。');
        }
      }
      if (account !== upload) throw Error('账号已变化，请重新打开设置。');
      apply(value);
    },
  };
}
