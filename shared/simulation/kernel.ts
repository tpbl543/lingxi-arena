import { Battle, shoppingSeconds } from '../battle.ts';
import { Dispatch } from '../dispatch/match.ts';
import { roundMode, hasShop } from '../modes.ts';
import { CAST } from '../powers.ts';
import type { Config, Input } from '../protocol.ts';
import { hz } from './pace.ts';

export { rules } from './version.ts';
export { hz };
export type Inputs = Record<number, Input>;

export function createGame(config: Config, seed: number) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw Error('Invalid seed');
  return new (config.mode==='dispatch'?Dispatch:Battle)(config.seats[0]!.p!, config.level, undefined, CAST, { ...config, seed });
}

// The simulation always uses canonical seat zero. Perspective belongs to the view.
export function stepGame(game: Battle, clock: number, inputs: Inputs) {
  if (clock > 0) {
    if (!hasShop(game.mode)) return Math.max(0, Math.round(clock * hz) - 1) / hz;
    return Math.round(game.shoppingStep(clock, 1 / hz, inputs[0] ?? {}, inputs) * hz) / hz;
  }
  const round = game.round;
  game.step(1 / hz, inputs[0] ?? {}, inputs);
  return roundMode(game.mode) && round !== game.round ? shoppingSeconds : 0;
}
