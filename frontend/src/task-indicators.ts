import type { CollectionPage } from '../../shared/collection';
import type { EventProgress } from '../../shared/rewards';

type TaskPage = Pick<CollectionPage, 'signed' | 'events' | 'festivalPending' | 'now' | 'nextEvent'>;
export function canClaim(e: EventProgress, now: number) {
  return !!e.reserved && !e.claimed && now >= e.starts && now < e.deadline;
}

export function taskIndicators(page?: TaskPage) {
  const roles = new Map<number, EventProgress[]>();
  let challenges = false;
  if (page) for (const event of page.events) {
    if (canClaim(event, page.now)) {
      challenges = true;
      const power = event.prize.power;
      if (power !== null && event.prize.skin) {
        const list = roles.get(power) ?? [];
        list.push(event);
        roles.set(power, list);
      }
    } else if (!event.paused && !event.claimed && !event.reserved && event.remaining > 0 &&
      page.now >= event.starts && page.now < event.ends) challenges = true;
  }
  return { roles, challenges, tasks: !!page && (!page.signed || page.festivalPending || challenges) };
}

// Recheck only when the Beijing day changes or an activity window crosses a boundary.
export function nextRefresh(page: TaskPage) {
  const day = 86_400_000, offset = 28_800_000;
  let next = (Math.floor((page.now + offset) / day) + 1) * day - offset;
  if (page.nextEvent && page.nextEvent > page.now) next = Math.min(next, page.nextEvent);
  for (const e of page.events) {
    const end = e.reserved ? e.deadline : e.ends;
    if (end > page.now) next = Math.min(end, next);
  }
  return next;
}
