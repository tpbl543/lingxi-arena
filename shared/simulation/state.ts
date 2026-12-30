import { Battle } from '../battle.ts';
import { Dispatch } from '../dispatch/match.ts';
import { Streams } from './random.ts';

// Structured clone retains object identity (projectile owners, tower hit maps,
// summoned actors), signed zeros and typed arrays. Never hydrate a remote object.
export function checkpoint(game: Battle) {
  const { play, fx, shake, ...state } = game;
  return structuredClone(state);
}
export function restore(state: ReturnType<typeof checkpoint>): Battle {
  const game = Object.assign(Object.create(state.mode==='dispatch'?Dispatch.prototype:Battle.prototype) as Battle, structuredClone(state), {
    play: () => {},
    fx: [],
    shake: 0,
  });
  Object.setPrototypeOf(game.rng, Streams.prototype);
  return game;
}

// Sort object keys so bundler field initialisation order cannot affect a digest.
// Map and Set iteration order is part of the simulation. Reference ids preserve aliases.
export function canonical(root: unknown) {
  const seen = new Map<object, number>();
  function visit(value: unknown): unknown {
    if (typeof value === 'number' && !Number.isFinite(value)) return String(value);
    if (!value || typeof value !== 'object') return value;
    if ('x' in value && 'y' in value && Object.keys(value).length === 2) return [value.x, value.y];
    const index = seen.get(value);
    if (index !== undefined) return ['ref', index];
    seen.set(value, seen.size);
    if (value instanceof Map) return ['map', ...Array.from(value, ([k, v]) => [visit(k), visit(v)])];
    if (value instanceof Set) return ['set', ...Array.from(value, visit)];
    if (value instanceof Uint8Array) return Array.from(value);
    if (Array.isArray(value)) return value.map(visit);
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .filter(
          (k) =>
            !['healPopup', 'profile', 'name', 'color', 'skin'].includes(k) && Reflect.get(value, k) !== undefined,
        )
        .map((k) => [k, visit(Reflect.get(value, k))]),
    );
  }
  return JSON.stringify(visit(root));
}
export function logicalState(game: Battle) {
  const { play, fx, shake, news, notice, noticeTime, castList, grid, rng, giftDrops, ...world } = game;
  return { ...world, random: [rng.world, rng.bot] };
}
export function checksum(text: string) {
  let sum = 2166136261;
  for (let i = 0; i < text.length; i++) sum = Math.imul(sum ^ text.charCodeAt(i), 16777619);
  return sum >>> 0;
}
