type Point = { x: number; y: number };
export interface Input {
  mx: number;
  my: number;
  attack: boolean;
  sprint: boolean;
  fast?: true;
  interact: boolean;
  aim: Point | null;
  heading?: number;
  keys: string[];
  casts: Record<string, Point | null>;
}
export const stop: Input = {
  mx: 0,
  my: 0,
  attack: false,
  sprint: false,
  interact: false,
  keys: [],
  casts: {},
  aim: null,
};
export function heldInput(input: Input): Input {
  return input.keys.length ? { ...input, keys: [], casts: {} } : input;
}
export function sameInput(a: Input, b: Input) {
  return (
    a.mx === b.mx &&
    a.my === b.my &&
    a.attack === b.attack &&
    a.interact === b.interact &&
    a.sprint === b.sprint &&
    a.fast === b.fast &&
    a.heading === b.heading &&
    a.aim?.x === b.aim?.x &&
    a.aim?.y === b.aim?.y
  );
}

export const inputTimeoutMs = 350;
export function strikeVector(heading: number) {
  return { x: Math.cos(heading) * 1024, y: Math.sin(heading) * 1024 };
}

// Movement uses the newest sample. Preserve one-shot actions until consumed,
// including a press and release between consecutive simulation steps.
export function mergeInput(previous: Input | undefined, current: Input): Input {
  if (current.fast) return current;
  const strike = current.attack && !previous?.attack ? current.heading : undefined;
  if (!previous?.keys.length && strike == null) return current;
  const keys = [...new Set([...(previous?.keys ?? []), ...current.keys])];
  const casts = { ...previous?.casts, ...current.casts };
  if (strike != null && !keys.includes('strike')) {
    keys.push('strike');
    casts.strike = strikeVector(strike);
  }
  return { ...current, keys, casts };
}
