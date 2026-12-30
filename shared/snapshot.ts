import { Dispatch } from './dispatch/match.ts';
import { dispatchView } from './dispatch/view.ts';
import { refundable } from './shop.ts';
import type { Battle } from './battle.ts';
import type { Frame } from './protocol.ts';
import { beastView, type BeastView, type Hunt } from './beasts.ts';
import { doubleView, type DoubleView } from './doubles.ts';
import { timers } from './battle.ts';
import { undercover } from './undercover.ts';
// 可见状态按固定字段排序，跳过 AI 决策、历史队列和循环引用。
const fighterFields =
  'x y vx vy p hp max charge energy angle kills deaths total assists objectives siegeDamage dead stock level combo respawn action ultTime human gold xp gear windup'
    .split(' ')
    .concat(timers);
const worldFields = [
  'time',
  'radius',
  'score',
  'timer',
  'round',
  'pauseRound',
  'speedRate',
  'speedVotes',
  'speedPlayers',
  'roundWinner',
  'roundMvp',
  'roundSilver',
  'reason',
  'attacking',
  'bomb',
  'winner',
  'delivery',
  'wave',
  'camps',
  'clouds',
  'grenades',
  'towerReward',
  'freight',
  'gifts',
  'city',
] as const satisfies readonly (keyof Battle)[];
export type WorldFrame = Frame &
  Pick<Battle, 'fx' | 'fields' | 'items' | 'news' | 'towers' | 'minions' | 'caseFile' | 'personal'> & {
    state: Pick<Battle, (typeof worldFields)[number] | 'readySeats' | 'refunds'>;
    post?: Dispatch['post'];
    clock: number;
    doubles: DoubleView[];
    beasts: BeastView[];
    hunts: Hunt[];
    stories: Array<{ visited: number; safe: number; actions: number; done: number }>;
    shots: Array<[number, number, number, number, number, string, string]>;
    blocks: Array<[number, number, number, number, string, number, number, number, number]>;
    mvp: number | null;
    silver: number | null;
    towerTakes?: number[];
    giftTotals?: { delivered: number; dropped: number }[];
  };
export function isWorldFrame(frame: Frame): frame is WorldFrame {
  return (
    ['shots', 'blocks', 'fx', 'fields', 'items', 'news', 'people', 'stories', 'doubles', 'beasts', 'hunts'].every((k) =>
      Array.isArray(Reflect.get(frame, k)),
    ) && Number.isFinite(Reflect.get(frame, 'clock'))
  );
}
// Retain the same ordering for server visibility checks and the public effect list.
export const recentEffects = (b: Battle) => b.fx.slice(-46);

function publicCase(c: import('./battle.ts').Battle['caseFile'], slot?: number) {
  if (!c?.pack) return c;
  const hidden = c.pack.owner != null && c.pack.owner !== slot;
  return {
    ...c,
    // 携带时其他席位只收到签收站位置，避免用包裹坐标对照玩家坐标。
    pack: hidden ? { ...c.pack, x: c.to.x, y: c.to.y, owner: -1 } : c.pack,
    progress: c.progress.map((v: number, i: number) => (i === slot ? v : 0)),
  };
}
export function worldView(b: import('./battle.ts').Battle, clock: number, slot?: number) {
  const state: Record<string, unknown> = { readySeats: b.readySeats?.slice() };
  if (b.timedRefund && slot !== undefined && b.fighters[slot]) {
    const last = refundable(b, b.fighters[slot], clock);
    state.refunds = last ? { [slot]: [{ ...last }] } : {};
  }
  const postal = b instanceof Dispatch ? dispatchView(b, slot ?? b.me.id) : undefined;
  for (const k of worldFields) {
    if (k==='bomb' && postal) {state.bomb=postal.bomb; continue;}
    const value = b[k];
    state[k] = value && typeof value === 'object' ? structuredClone(value) : value;
  }
  const people = b.fighters.map((f) => [
    ...fighterFields.map((k) => typeof f[k] === 'object' && f[k] ? structuredClone(f[k]) : f[k]),
    ...f.cd,
    f.history[0]?.x,
    f.history[0]?.y,
  ]);
  const shots = b.shots.map((s) => [s.x, s.y, s.vx, s.vy, s.r, s.color, s.type]);
  const fx = recentEffects(b).map(({ type, x, y, r, color, life, d, msg, dx, to, shotKind, attacker }) => ({
    type,
    x,
    y,
    r,
    color,
    life,
    d,
    msg: type === 'elimination' && attacker !== slot ? undefined : msg,
    dx,
    shotKind,
    to: to && { x: to.x, y: to.y },
  }));
  const fields = b.fields.map(({ f, ...z }) => z);
  const blocks = b.blocks
    .filter((o) => o.hp)
    .map((o) => [o.x, o.y, o.w, o.h, o.type, o.hp, o.max, o.style, o.flash]);
  return {
      type: 'frame',
      ...(postal && {post:postal.post}),
      caseFile: b.caseFile && structuredClone(publicCase(b.caseFile, slot)),
      personal: b.caseFile && slot != null ? structuredClone(undercover.brief(b, slot)) : undefined,
      clock,
      state,
      people,
      doubles: b.doubles.map(doubleView),
      beasts: b.beasts.map(beastView),
      hunts: b.hunts.map(h => ({...h})),
      stories: b.fighters.map((f) => ({...f.story})),
      shots,
      fx,
      blocks,
      fields,
      items: b.items.map(v=>({...v})),
      news: b.news.slice(),
      towers: b.towers?.map(t => ({...t,pack:t.pack && {...t.pack}})),
      minions: b.minions?.map(m=>({...m})),
      mvp: b.rank ? b.bestPlayer()?.id : null,
      silver: b.rank ? b.bestPlayer(false, true)?.id : null,
      giftTotals: b.gifts ? b.fighters.map(f => ({ delivered: f.delivered ?? 0, dropped: b.giftDrops?.[f.id] ?? 0 })) : undefined,
      towerTakes: b.rank && b.mode === 'tower' ? b.fighters.map((f) => f.towerTakes) : undefined,
      result: b.rank ? b.fighters.map((f) => (b.teamGame ? (b.winner === f.team ? 1 : 2) : f.rank)) : null,
  } as unknown as WorldFrame;
}

// Offline diagnostics only. Live frames never go through a JSON round trip.
function encodeWorld(b: Battle, clock: number, slot?: number) {
  return JSON.stringify(worldView(b,clock,slot));
}
export { worldFields, fighterFields, publicCase, encodeWorld };
