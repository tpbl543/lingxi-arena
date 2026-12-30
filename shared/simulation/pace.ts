import type { Battle } from '../battle.ts';
import type { Input } from '../input.ts';

// Use confirmed command steps, not simulated time, to time a multiplayer hold.
export const onlineLimit = 5;
export const hz = 60;
export const practiceLimit = 10;
export function holdBonus(ms: number, limit: number) {
  return ms < 230 ? 0 : Math.min(limit - 1, 1 + Math.floor((ms - 230) / 450));
}

// A downed courier can still be rescued. AI and read-only viewers have no vote.
export function eligiblePlayers(b: Battle) {
  if (b.screened) return b.speedPlayers ?? 0;
  if (b.rank || b.pauseRound || (b.mode !== 'solo' && b.mode !== 'bomb' && b.mode !== 'dispatch' && b.mode !== 'spy')) return 0;
  let players = 0;
  for (const f of b.fighters) {
    if (!f.human) continue;
    if (!f.dead || b.caseFile?.down[f.id]) return 0;
    players++;
  }
  return players;
}

// The same single AI camera is used by the visibility filter and the renderer.
// Living teammates always take priority. Never open an enemy view while a human can play.
export function finalCamera(b: Battle, slot: number) {
  if (!eligiblePlayers(b) || b.fighters.some(f => f.team === b.fighters[slot].team && !f.dead)) return;
  return b.fighters.find(f => !f.dead && !f.human);
}

export type Holds = { ticks: number[]; players: number; remainder: number };
// Checkpoint data must not be able to supply an unbounded substep count.
export function validPace(b: Battle) {
  const h = b.holds;
  if (h === undefined) return b.speedRate === 1 && b.speedVotes === 0;
  if (!h || !Number.isSafeInteger(h.players) || h.players < 1 || h.players > b.fighters.length ||
      !Number.isSafeInteger(h.remainder) || h.remainder < 0 || h.remainder >= h.players ||
      !Array.isArray(h.ticks) || h.ticks.length !== b.fighters.length ||
      !h.ticks.every(n => Number.isSafeInteger(n) && n >= 0)) return false;
  const bonus = h.ticks.reduce((sum, ticks) => sum + holdBonus(ticks * 1000 / hz, onlineLimit), 0);
  return b.speedVotes > 0 && b.speedVotes <= h.players && b.speedVotes === h.ticks.filter(Boolean).length &&
    b.speedRate === 1 + bonus / h.players;
}

export function resetPace(b: Battle) {
  b.holds = undefined;
  b.speedRate = 1;
  b.speedVotes = 0;
}

// Each participant adds their current bonus divided by the number of humans.
// Keep the fractional part in integer units, so every replica schedules the same substeps.
export function stepsFor(b: Battle, first: Partial<Input>, other: Record<number, Partial<Input>>) {
  if (!b.holds && !first.fast) {
    let held = false;
    for (const slot in other) if (other[slot]?.fast) { held = true; break; }
    if (!held) return 1;
  }
  const players = eligiblePlayers(b);
  if (!players) {
    resetPace(b);
    return 1;
  }
  const holds = b.holds ??= { ticks: b.fighters.map(() => 0), players, remainder: 0 };
  if (holds.players !== players) {
    holds.remainder = 0;
    holds.players = players;
  }
  let votes = 0, bonus = 0;
  for (const f of b.fighters) {
    if (!f.human || !(f.id === 0 ? first : other[f.id])?.fast) {
      holds.ticks[f.id] = 0;
      continue;
    }
    votes++;
    bonus += holdBonus(++holds.ticks[f.id] * 1000 / hz, onlineLimit);
  }
  if (!votes) {
    resetPace(b);
    return 1;
  }
  b.speedVotes = votes;
  b.speedRate = 1 + bonus / players;
  holds.remainder += bonus;
  const extra = Math.floor(holds.remainder / players);
  holds.remainder %= players;
  return 1 + extra;
}
