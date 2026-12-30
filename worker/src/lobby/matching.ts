import { openSlot, towerConflict } from '../../../shared/tower-draft';
import { tierIndex } from '../../../shared/career';
import { rangeStepMs } from '../../../shared/matchmaking';
import { competitiveQueue, lockMs, startMs } from '../../../shared/protocol';
import { fillAt, oldest, removeMember, type Draft, type Member } from './draft';

function waiting(r: Draft, now: number) {
  return (
    competitiveQueue(r.quick, r.config) &&
    (!r.deadline || r.deadline > now) &&
    !r.negotiating &&
    r.members.length > 0 &&
    r.members.length < r.config.seats.length &&
    r.members.every((m) => !m.awayUntil && (r.config.seats[m.slot]?.locked || m.lockUntil > now))
  );
}

// Joining a specific room opts into its current range. Automatic matching below
// checks BOTH players' search times, including people already in a mixed room.
export function accepts(r: Draft, points: number, now: number) {
  const tier = tierIndex(points);
  return (
    !r.deadline &&
    waiting(r, now) &&
    r.members.every((m) => m.queuedAt + Math.abs(tierIndex(m.player.points) - tier) * rangeStepMs <= now)
  );
}

function transfer(source: Draft, target: Draft, m: Member, now: number) {
  const pick = source.config.seats[m.slot]!;
  target.deadline = 0;
  removeMember(source, m);
  m.slot = openSlot(target.config, pick.p);
  const incompatible = towerConflict(target.config, m.slot, pick.p);
  const conflict =
    pick.p === null ? undefined : target.members.find((p) => target.config.seats[p.slot]?.p === pick.p);
  target.members.push(m);
  target.config.seats[m.slot] = pick;
  if (incompatible) {
    target.config.seats[m.slot] = { p: null, name: m.player.name, look: m.player.look };
    m.lockUntil = now + lockMs;
    m.reselect = true;
    return;
  }
  if (!conflict) return;
  const other = target.config.seats[conflict.slot]!;
  // A locked pick beats a preview. Equal states favor the earlier queue entry.
  const loser = (!!pick.locked !== !!other.locked ? pick.locked : m.queuedAt < conflict.queuedAt)
    ? conflict
    : m;
  target.config.seats[loser.slot] = { p: null, name: loser.player.name, look: loser.player.look };
  loser.lockUntil = now + lockMs;
  loser.reselect = true;
}

// Only combine people who were already searching before the countdown. Pack
// earlier rooms first so two half-full drafts can finish without a new arrival.
// Return the earliest time two ranges intersect instead of polling the DO.
export function matchWaiting(drafts: Iterable<Draft>, now: number) {
  const groups = new Map<string, Draft[]>();
  const changed = new Set<Draft>();
  let at = Infinity;
  for (const r of drafts) {
    if (!waiting(r, now)) continue;
    const key = r.config.mode + '/' + r.config.seats.length;
    const group = groups.get(key) ?? [];
    group.push(r);
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    group.sort((a, b) => oldest(a) - oldest(b) || a.code.localeCompare(b.code));
    for (let i = 0; i < group.length; i++) {
      const target = group[i];
      if (!target.members.length) continue;
      // A transfer resets the countdown. Keep its original cutoff for this pass.
      const cutoff = target.deadline ? target.deadline - startMs : Infinity;
      while (target.members.length < target.config.seats.length) {
        let best: { source: Draft; member: Member; gap: number; duplicate: boolean } | undefined;
        let wake = Infinity;
        for (let j = i + 1; j < group.length; j++) {
          const source = group[j];
          for (const member of source.members) {
            // Bronze and king both reach each other at 30s. Let the second
            // timer catch up during the first room's five-second countdown.
            if (member.queuedAt > cutoff) continue;
            const tier = tierIndex(member.player.points);
            let gap = 0,
              eligible = 0;
            for (const peer of target.members) {
              const diff = Math.abs(tier - tierIndex(peer.player.points));
              gap = Math.max(gap, diff);
              eligible = Math.max(eligible, Math.max(peer.queuedAt, member.queuedAt) + diff * rangeStepMs);
            }
            if (eligible > now) {
              if (!target.deadline || eligible < target.deadline) wake = Math.min(wake, eligible);
              continue;
            }
            const pick = source.config.seats[member.slot]!.p;
            const duplicate = pick !== null && (target.config.seats.some((s) => s?.p === pick) ||
              towerConflict(target.config, openSlot(target.config, pick), pick));
            if (
              !best ||
              gap < best.gap ||
              (gap === best.gap &&
                (duplicate !== best.duplicate ? !duplicate : member.queuedAt < best.member.queuedAt))
            )
              best = { source, member, gap, duplicate };
          }
        }
        if (!best) {
          at = Math.min(at, wake);
          break;
        }
        transfer(best.source, target, best.member, now);
        changed.add(target);
        changed.add(best.source);
      }
      if (target.members.length === target.config.seats.length) continue;
      const fill = fillAt(target);
      if (now < fill) at = Math.min(at, fill);
      else if (!target.deadline && target.members.every((m) => target.config.seats[m.slot]?.locked))
        changed.add(target);
    }
  }
  return { changed, at };
}
