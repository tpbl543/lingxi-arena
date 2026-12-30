import { capacity, type Mode, type PublicRoom } from '../../shared/protocol';

type Activity = { waiting: number; playing: number; queues: Map<string, number> };

// Only the public directory knows which drafts can still accept a player.
// An RTC-assisted draft and a regular draft are distinct matching pools.
function pool(room: Pick<PublicRoom, 'size' | 'mode' | 'rtc'>) {
  const {mode, size, rtc} = room;
  const number = mode === 'tower' || mode === 'bomb' || mode === 'dispatch' || mode === 'city' ? size + 'v' + size :
    mode === 'spy' ? capacity(room) + ' 人局' : '';
  return [number, rtc ? 'RTC' : ''].filter(Boolean).join(' ');
}

export function matchActivity(rooms: PublicRoom[], casual: boolean) {
  const modes = new Map<Mode, Activity>();
  for (const room of rooms) {
    if (room.kind !== (casual ? 'casual' : 'competitive')) continue;
    const row = modes.get(room.mode) ?? { waiting: 0, playing: 0, queues: new Map<string, number>() };
    if (room.playing) row.playing += room.players;
    else {
      row.waiting += room.players;
      const key = pool(room);
      row.queues.set(key, (row.queues.get(key) ?? 0) + room.players);
    }
    modes.set(room.mode, row);
  }
  return modes;
}

export function queueHint(row?: Activity) {
  if (!row?.waiting) return '';
  return [...row.queues].sort((a,b) => b[1]-a[1]).map(([label,n]) =>
    (label || (row.queues.size > 1 ? '常规' : '')) + ' ' + n + ' 人等候').join(' · ').trim();
}
