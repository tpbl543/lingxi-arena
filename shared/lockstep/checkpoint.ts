import { deflateSync, inflateSync } from 'fflate';
import { checkpoint, restore } from '../simulation/state.ts';
import { rules, type Inputs } from '../simulation/kernel.ts';
import type { Battle } from '../battle.ts';
import { packInput, unpackInput } from '../protocol.ts';
import { validPace } from '../simulation/pace.ts';
import { Dispatch } from '../dispatch/match.ts';
import { validDispatch } from '../dispatch/view.ts';
import { validCity } from '../city/objectives.ts';
import { checkpointID } from './batch.ts';

// Hosted checkpoints and local relay resume caches preserve entity identity.
type Token = string | number | boolean | null | [number];
type NodeRow = [number, Token[]];
const max = 2 * 1024 * 1024;
export function save(game: Battle, tick: number, clock: number, control: number, held: Inputs) {
  const ids = new Map<object, number>(),
    rows: NodeRow[] = [];
  function ref(value: unknown): Token {
    if (value === undefined) return [-1];
    if (typeof value === 'number') {
      if (Object.is(value, -0)) return [-2];
      if (!Number.isFinite(value)) return [value === Infinity ? -3 : value === -Infinity ? -4 : -5];
      return value;
    }
    if (value === null || typeof value === 'boolean' || typeof value === 'string') return value;
    if (typeof value !== 'object') throw Error('Invalid state');
    const known = ids.get(value);
    if (known !== undefined) return [known];
    const id = rows.length;
    ids.set(value, id);
    const a: Token[] = [];
    const type = Array.isArray(value)
      ? 1
      : value instanceof Map
        ? 2
        : value instanceof Set
          ? 3
          : value instanceof Uint8Array
            ? 4
            : 0;
    rows.push([type, a]);
    if (value instanceof Map) for (const [key, v] of value) a.push(ref(key), ref(v));
    else if (Array.isArray(value) || value instanceof Set || value instanceof Uint8Array)
      for (const v of value) a.push(ref(v));
    else for (const [k, v] of Object.entries(value)) if (k !== 'healPopup') a.push(k, ref(v));
    return [id];
  }
  ref(checkpoint(game));
  const inputs = Object.entries(held).map(([id, v]) => [+id, ...packInput(v)]);
  const bytes = new TextEncoder().encode(JSON.stringify([tick, clock, control, inputs, rows]));
  if (bytes.length >= max) throw Error('Checkpoint too large');
  const body = deflateSync(bytes, { level: 3 });
  const data = new Uint8Array(body.length + 6);
  data.set([checkpointID, rules]);
  new DataView(data.buffer).setUint32(2, bytes.length);
  data.set(body, 6);
  return data;
}
export function load(data: Uint8Array) {
  const bad = () => {
    throw Error('Invalid checkpoint');
  };
  if (data.length < 7 || data.length > max || data[0] !== checkpointID || data[1] !== rules) bad();
  const size = new DataView(data.buffer, data.byteOffset).getUint32(2);
  if (size >= max) bad();
  const raw = inflateSync(data.subarray(6), { out: new Uint8Array(size + 1) });
  if (raw.length !== size) bad();
  const [tick, clock, control, inputs, rows]: [number, number, number, number[][], NodeRow[]] = JSON.parse(
    new TextDecoder().decode(raw),
  );
  if (
    !Number.isSafeInteger(tick) ||
    tick < 0 ||
    !Number.isFinite(clock) ||
    clock < 0 ||
    clock > 60 ||
    !Number.isInteger(control) ||
    control < 0 ||
    control >= 1024 ||
    rows.length > 30000 ||
    !rows.length ||
    inputs.length > 10
  )
    bad();
  const objects = rows.map(([kind, items]) => {
    if (!Array.isArray(items) || items.length > 100000) bad();
    switch (kind) {
      case 0:
        return {};
      case 1:
        return [];
      case 2:
        return new Map<unknown, unknown>();
      case 3:
        return new Set<unknown>();
      case 4:
        return Uint8Array.from(items as number[]);
      default:
        throw Error('Invalid node');
    }
  });
  function resolve(t: Token): unknown {
    if (!Array.isArray(t)) {
      if (t !== null && typeof t === 'object') bad();
      return t;
    }
    const i = t[0];
    if (t.length !== 1 || !Number.isInteger(i) || i < -5 || i >= rows.length) bad();
    return i < 0 ? [undefined, -0, Infinity, -Infinity, NaN][-i - 1] : objects[i];
  }
  rows.forEach(([kind, a], id) => {
    const obj = objects[id];
    if (kind === 4) return;
    if (Array.isArray(obj)) {
      for (const v of a) obj.push(resolve(v));
      return;
    }
    if (obj instanceof Set) {
      for (const v of a) obj.add(resolve(v));
      return;
    }
    if (a.length % 2) bad();
    for (let j = 0; j < a.length; j += 2) {
      const key = resolve(a[j]),
        value = resolve(a[j + 1]);
      if (obj instanceof Map) obj.set(key, value);
      else if (typeof key === 'string' && !['__proto__', 'constructor', 'prototype'].includes(key))
        Reflect.set(obj, key, value);
      else bad();
    }
  });
  const game = restore(objects[0] as ReturnType<typeof checkpoint>);
  if (
    !!game.caseFile !== (game.mode === 'spy') ||
    !!game.secret !== (game.mode === 'spy') ||
    !Array.isArray(game.fighters) ||
    game.fighters.length > 10 ||
    (game.mode === 'city'
      ? !game.city || game.towers !== game.city.towers || !validCity(game.city, game.fighters.length)
      : game.city !== undefined) ||
    (game instanceof Dispatch && (!validDispatch(game.post,game.fighters.length) ||
      game.bomb !== game.post.parcels[0] || !game.bomb.real ||
      game.post.parcels.slice(1).some(p => p.real))) ||
    !validPace(game) ||
    (game.giftDrops !== undefined && (!Array.isArray(game.giftDrops) || game.giftDrops.length !== game.fighters.length ||
      game.giftDrops.some(n => !Number.isSafeInteger(n) || n < 0))) ||
    game.fighters[0] !== game.me ||
    game.fighters.some((f, i) => f.id !== i || !Number.isFinite(f.x) || !Number.isFinite(f.y))
  )
    bad();
  const held: Inputs = {};
  for (const [id, ...bytes] of inputs) {
    if (!Number.isInteger(id) || id < 0 || id >= game.fighters.length) bad();
    held[id] = unpackInput(Uint8Array.from(bytes));
  }
  return { game, tick, clock, held, control };
}
