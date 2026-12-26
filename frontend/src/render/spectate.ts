import type { Battle, Fighter } from '../../../shared/battle';
import { finalCamera } from '../../../shared/simulation/pace';

export function spectatorFocus(b: Battle, previous?: Fighter, cycle = false): Fighter {
  const me = b.me;
  if (!me.dead || b.rank || b.pauseRound || b.caseFile?.down[me.id]) return me;
  const allies = b.fighters.filter(f => f.team === me.team && !f.dead && !f.hidden);
  if (!allies.length) {
    const target = finalCamera(b, me.id);
    return target && !target.hidden ? target : me;
  }
  if (previous && allies.includes(previous)) {
    return cycle ? allies[(allies.indexOf(previous) + 1) % allies.length] : previous;
  }
  const distance = (f: Fighter) => Math.hypot(f.x - me.x, f.y - me.y);
  return allies.reduce((best, f) => distance(f) < distance(best) ? f : best);
}
