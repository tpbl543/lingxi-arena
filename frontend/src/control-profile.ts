import {
  defaultKeyboard,
  defaultTouch,
  storedControls,
  validControls,
  type Controls,
  type KeyboardControls,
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
export let keyboard: KeyboardControls = defaultKeyboard();
export let mobile: TouchControls = defaultTouch();
type Sync = (value: Controls) => Promise<void>;
let upload: Sync | undefined;
let localProfile: string | undefined;
function apply(value: Controls) {
  if (value.device === 'touch') mobile = value;
  else keyboard = value;
  window.dispatchEvent(new Event('controls-changed'));
}
apply(guest());

// Self-hosted services can accept touch profiles independently of multi-key
// support. Keep device-only overrides isolated by server and player.
export function loadControls(profiles?: Controls[], sync?: Sync, localKey?: string) {
  upload = sync;
  localProfile = localKey;
  if (localKey) {
    try {
      const local = storedControls(JSON.parse(localStorage.getItem(localKey) || 'null'));
      if (local?.device === device) return apply(local);
    } catch {}
  }
  const found = Array.isArray(profiles) && profiles.map(storedControls).find((c) => c?.device === device);
  apply(found || (sync ? (touchDevice ? defaultTouch() : defaultKeyboard()) : guest()));
}

export function editControls() {
  const account = upload, local = localProfile;
  return {
    target: account && !local ? '保存到账号' : '保存到本机',
    async save(value: Controls) {
      if (account !== upload || !validControls(value) || value.device !== device)
        throw Error('账号或配置已变化，请重新打开设置。');
      if (account && !local) await account(value);
      else {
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
