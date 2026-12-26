import { stop, type Input } from '../input.ts';
import { actionCount, actionFor, actionKey } from '../actions.ts';
type Point = NonNullable<Input['aim']>;
// Direction codes occupy [-32768, -18369], disjoint from legal x values [-17600, 17600].
const halfTurn = 7200;
const dueEast = -32768 + halfTurn;
const axis = (v: number) => Math.round(Math.min(1, Math.max(-1, v || 0)) * 127);
function putPoint(view: DataView, offset: number, target: Point) {
  for (const value of [target.x, target.y]) {
    view.setInt16(offset, Math.round(Math.max(-4400, Math.min(4400, value)) * 4));
    offset += 2;
  }
}
function point(view: DataView, offset: number) {
  const x = view.getInt16(offset),
    y = view.getInt16(offset + 2);
  if (Math.abs(x) > 17600 || Math.abs(y) > 17600) throw Error('Invalid point');
  return { x: x / 4, y: y / 4 };
}
// Input encoding. High nibble 0..8 covers the nine
// keyboard vectors (including idle), 9 adds two signed analog axes.
const analog = 9;
// A spectator hold is mutually exclusive with movement, attacks and actions.
const fastHold = 0xa0;
export const speeding = (bytes?: Uint8Array) => bytes?.[0] === fastHold;
const attack = 1,
  sprint = 2,
  interact = 4,
  hasTarget = 8;
const idle = 4 << 4;
const headerSize = (flags: number) => (flags >>> 4 === analog ? 3 : 1);
export const firing = (data: Uint8Array) => !!(data[0] & attack);
export const controlsChanged = (before: Uint8Array, after: Uint8Array) =>
  !!((before[0] ^ after[0]) & ~hasTarget);
export const idlePacket = (before: Uint8Array | undefined, after: Uint8Array) =>
  after.length === 1 && after[0] === idle && (!before || before[0] === idle);
export const cursorOnly = (before: Uint8Array | undefined, after: Uint8Array) =>
  before?.length === after.length && after.subarray(0, after.length - 4).every((v, i) => before[i] === v);

// On valid packets only a bare direction can have a target and two payload bytes.
export function bareHeading(data: Uint8Array | undefined): data is Uint8Array {
  return !!data && !!(data[0] & hasTarget) && data.length === headerSize(data[0]) + 2;
}
export function headingChange(before: Uint8Array | undefined, after: Uint8Array) {
  return (
    bareHeading(after) &&
    before?.length === after.length &&
    after.subarray(0, after.length - 2).every((v, i) => before[i] === v)
  );
}

export function packInput(input: Input) {
  if (input.fast) return Uint8Array.of(fastHold);
  const keys = [...new Set(input.keys)].filter((k) => actionFor(k));
  const x = axis(input.mx),
    y = axis(input.my);
  const dir = x % 127 || y % 127 ? analog : 4 + x / 127 + 3 * (y / 127);
  let offset = headerSize(dir << 4);
  const aimSize = input.heading != null ? 2 : input.aim ? 4 : 0;
  const length = offset + aimSize + keys.reduce((n, k) => n + (input.casts[k] ? 5 : 1), 0);
  const data = new Uint8Array(length),
    v = new DataView(data.buffer);
  data[0] =
    (dir << 4) |
    (input.attack ? attack : 0) |
    (input.sprint ? sprint : 0) |
    (input.interact ? interact : 0) |
    (aimSize ? hasTarget : 0);
  if (dir === analog) {
    v.setInt8(1, x);
    v.setInt8(2, y);
  }
  if (input.heading != null) {
    if (!Number.isFinite(input.heading) || Math.abs(input.heading) > Math.PI) throw Error('Invalid heading');
    const turn = Math.round((input.heading * halfTurn) / Math.PI);
    v.setInt16(offset, dueEast + (turn === halfTurn ? -halfTurn : turn));
    offset += 2;
  } else if (input.aim) {
    putPoint(v, offset, input.aim);
    offset += 4;
  }
  for (const key of keys) {
    const target = input.casts[key];
    data[offset++] = actionFor(key)!.code | (target ? 128 : 0);
    if (target) {
      putPoint(v, offset, target);
      offset += 4;
    }
  }
  return data;
}
export function unpackInput(data: Uint8Array): Input {
  if (data.length === 1 && speeding(data)) return { ...stop, fast: true, keys: [], casts: {} };
  const v = new DataView(data.buffer, data.byteOffset, data.length);
  const flags = data[0],
    dir = flags >>> 4;
  if (!data.length || data.length > 7 + actionCount * 5 || dir > analog) throw Error('Invalid input');
  let offset = headerSize(flags);
  let mx = (dir % 3) - 1,
    my = Math.floor(dir / 3) - 1;
  if (dir === analog) {
    mx = v.getInt8(1) / 127;
    my = v.getInt8(2) / 127;
    if (mx < -1 || my < -1) throw Error('Invalid axis');
  }
  const directional = !!(flags & hasTarget) && v.getInt16(offset) < dueEast + halfTurn;
  const heading = directional ? ((v.getInt16(offset) - dueEast) * Math.PI) / halfTurn : undefined;
  const aim = flags & hasTarget && !directional ? point(v, offset) : null;
  offset += directional ? 2 : aim ? 4 : 0;
  const keys: string[] = [],
    casts: Input['casts'] = {};
  while (offset < data.length) {
    const action = data[offset++],
      key = actionKey(action & 127);
    if (!key || keys.includes(key)) throw Error('Invalid action');
    keys.push(key);
    casts[key] = action & 128 ? point(v, offset) : null;
    if (action & 128) offset += 4;
  }
  return {
    mx,
    my,
    attack: !!(flags & attack),
    sprint: !!(flags & sprint),
    interact: !!(flags & interact),
    aim,
    ...(directional ? { heading } : {}),
    keys,
    casts,
  };
}

// Canonical objects are immutable after recording. Retain their exact encoding
// for the batch, without caching any mutable caller-owned samples.
const canonicalBytes = new WeakMap<Input, Uint8Array>();
export function canonicalInput(sample: Input) {
  const bytes = packInput(sample);
  const input = unpackInput(bytes);
  canonicalBytes.set(input, bytes);
  return input;
}
export function encodedInput(input: Input) {
  return canonicalBytes.get(input) ?? packInput(input);
}
