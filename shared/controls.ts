// Input preferences never participate in the simulation or replays.
// The first column is a stable logical action, not a physical key. An omitted
// second column leaves the action available in settings without a shortcut.
const defaults: [string, string?][] = [
  ['move', 'mouse2'], ['j', 'mouse0'], ['pan', 'mouse1'], ['stop'],
  ['shift', 'shift'], [' ', ' '], ['c', 'c'],
  ['q', 'q'], ['e', 'e'], ['r', 'r'], ['t', 't'],
  ['f', 'f'], ['g', 'g'], ['b', 'b'], ['1', '1'], ['2', '2'], ['3', '3'],
  ['arrowright', 'period'],
  ['m', 'm'], ['v', 'v'], ['x', 'x'], ['h', 'h'],
  ['w', 'w'], ['a', 'a'], ['s', 's'], ['d', 'd'],
  ['lens', 'backquote'], ['blackout', 'f8'],
];
export const keyOrder = defaults.map(([action]) => action);
export const allowedBinding = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^(?:[a-z0-9]| |shift|arrow(?:up|down|left|right)|backquote|backslash|period|mouse[012]|f(?:[1-9]|1[012])|numpad[0-9])$/.test(value);

export function acceptsBinding(action: string, key: string) {
  if (!allowedBinding(key)) return false;
  const mouse = key.startsWith('mouse');
  if (action === 'pan') return mouse;
  if (action === 'lens' || action === 'blackout') return !mouse;
  return true;
}

export const pads = ['move', 'attack', 'q', 'e', 'r', 't', 'dodge', 'interact'] as const;
export type Pad = (typeof pads)[number];
// Coordinates are ten-thousandths of the viewport. Without a position the
// control keeps its default anchor, even after changing size or orientation.
export type Placement = { size: number; x?: number; y?: number };
export type TouchControls = { device: 'touch'; layout: Partial<Record<Pad, Placement>> };
export type KeyboardControls = { device: 'keyboard'; movement?: 'wasd' | 'pointer'; keys: Record<string, string[]> };
export type Controls = KeyboardControls | TouchControls;
export const minSize = 75,
  maxSize = 145;
export const defaultKeyboard = (): KeyboardControls => ({
  device: 'keyboard',
  movement: 'wasd',
  keys: Object.fromEntries(defaults.map(([action, key]) => [action, key ? [key] : []])),
});
export const defaultTouch = (): TouchControls => ({ device: 'touch', layout: {} });

const record = (o: unknown): o is Record<string, unknown> =>
  !!o && typeof o === 'object' && !Array.isArray(o);
const between = (v: unknown, min: number, max: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

export function validControls(data: unknown): data is Controls {
  if (!record(data)) return false;
  if (data.device === 'keyboard') {
    const { keys } = data;
    const hasMode = Object.hasOwn(data, 'movement');
    if (hasMode && data.movement !== 'wasd' && data.movement !== 'pointer') return false;
    if (Object.keys(data).length !== (hasMode ? 3 : 2) || !record(keys) || Object.keys(keys).length !== keyOrder.length)
      return false;
    const assigned = new Set<string>();
    for (const action of keyOrder) {
      const bindings = keys[action];
      if (!Array.isArray(bindings)) return false;
      for (const key of bindings) {
        if (!acceptsBinding(action, key) || assigned.has(key)) return false;
        assigned.add(key);
      }
    }
    return true;
  }
  return (
    data.device === 'touch' &&
    Object.keys(data).length === 2 &&
    record(data.layout) &&
    Object.entries(data.layout).every(
      ([key, p]) =>
        pads.some((id) => id === key) &&
        record(p) &&
        between(p.size, minSize, maxSize) &&
        (Object.keys(p).length === 1 ||
          (Object.keys(p).length === 3 && between(p.x, 0, 10000) && between(p.y, 0, 10000))),
    )
  );
}

// Upgrade on read only. Leave explicit rebindings and deliberate unbindings in versioned profiles intact. New saves always pass the stricter validator above.
const previousKeys = [...'wasdj', 'shift', ' ', ...'qertfgb123c', 'arrowright'];
export function storedControls(data: unknown): Controls | undefined {
  if (validControls(data)) {
    if (data.device === 'touch' || data.movement) return data;
    // The previous point-move default had four empty directions. Never steal a custom binding.
    const keys = { ...data.keys };
    const assigned = new Set(Object.values(keys).flat());
    for (const key of 'wasd') if (!keys[key].length && !assigned.has(key)) keys[key] = [key];
    return { device: 'keyboard', movement: 'wasd', keys };
  }
  if (!record(data) || data.device !== 'keyboard' || Object.keys(data).length !== 3) return;
  const { keys, lens } = data;
  if (!record(keys) || Object.keys(keys).length !== previousKeys.length ||
      typeof lens !== 'string' || !['Backquote', 'Backslash', 'F2', 'F4'].includes(lens)) return;
  const next = defaultKeyboard();
  const assigned = new Set<string>();
  for (const action of previousKeys) {
    const physical = keys[action];
    if (typeof physical !== 'string' || !/^(?:[a-z0-9]| |shift|arrowup|arrowdown|arrowleft|arrowright)$/.test(physical) ||
        assigned.has(physical)) return;
    assigned.add(physical);
    if (physical !== action)
      next.keys[action] = action === 'j' ? ['mouse0', physical] : [physical];
  }
  for (const key of 'mvxh') if (assigned.has(key)) next.keys[key] = [];
  next.keys.lens = [lens.toLowerCase()];
  return next;
}
