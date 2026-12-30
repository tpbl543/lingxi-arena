import { capacity, type Config, type Input, type Mode } from '../protocol.ts';

export const modes = ['duel', 'tower', 'bomb', 'solo', 'freight', 'spy', 'gift', 'city', 'dispatch'] as const;
export const workloads = ['idle', 'move', 'fire'] as const;
export type Load = (typeof workloads)[number];
export function setup(mode: Mode, full: boolean, offset = 0): Config {
  const size = mode==='gift'?4:mode === 'duel' ? 2 : mode === 'spy' ? 10 : 5;
  const seats = Array.from({ length: capacity({ mode, size }) }, (_, i) =>
    full || i < (mode === 'duel' ? 1 : 2) ? { p: (i + offset) % 25 } : null,
  );
  const map = mode === 'dispatch' ? 11 : mode === 'city' ? 10 : mode === 'gift' ? 9 : mode === 'freight' ? 8 : 1;
  return { mode, size, map, level: 1, online: true, seats };
}
export function sample(load: Load, frame: number, slot: number): Input {
  const t = frame + slot * 23;
  const fire = load === 'fire';
  const moving = load !== 'idle';
  const key = ['q', 'e', 'r', ' '][Math.floor(t / 30) % 4];
  return {
    mx: moving ? (t % 120 < 60 ? 1 : -1) : 0,
    my: moving ? (t % 60 < 30 ? -1 : 1) : 0,
    attack: fire,
    heading: fire ? (((t % 90) - 45) * Math.PI) / 45 : undefined,
    aim: null,
    sprint: false,
    interact: false,
    keys: fire && t % 30 === 0 ? [key] : [],
    casts: {},
  };
}
