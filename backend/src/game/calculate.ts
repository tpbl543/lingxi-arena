import { rankedRoster } from '../../../shared/career';
import { completedDuel, journeySeconds } from '../../../shared/journey';
import { giftScore } from '../../../shared/gift-score';
import { phase } from '../../../shared/festival';
import { cityScore } from '../../../shared/city-score';
import type { Battle } from '../../../shared/battle';
import type { Score } from '../../../shared/accounts';
import type { Settlement } from '../../../shared/cloud';

export type Detail = Settlement['details'][number][1];

export function calculate(
  game: Battle,
  players: ReadonlyMap<number, number>,
  uuid: string,
  seconds = game.time,
  casual = false,
  takeovers?: ReadonlySet<number>,
  competitive = false,
  aiPlayed?: ReadonlySet<number>,
) {
  if (!game.rank || !players.size) return;
  const played = Date.now();
  const a = players.get(0),
    b = players.get(1);
  const duel =
    game.mode === 'duel' && !casual && !takeovers?.size && a && b && a !== b && game.winner !== null
      ? {
          a: Math.min(a, b),
          b: Math.max(a, b),
          result: game.winner === -1 ? 0 : players.get(game.winner) === Math.min(a, b) ? 1 : -1,
        }
      : undefined;
  const session: Omit<Settlement, 'rows' | 'details' | 'roster'> = {
    duel,
    city: game.city ? { blue: game.score[0], red: game.score[1] } : undefined,
    uuid,
    mode: game.mode,
    played,
    participants: new Set(players.values()).size,
    seconds: Math.round(seconds),
  };
  if (casual && game.mode === 'gift' && game.gifts && seconds >= journeySeconds && phase(played)) {
    session.festivalGifts = [];
    for (const [slot, id] of players) {
      const f = game.fighters[slot];
      if (takeovers?.has(slot) || aiPlayed?.has(slot) || !f.human || !(f.total > 0 || f.delivered)) continue;
      session.festivalGifts.push([id, giftScore(game, f)]);
    }
  }
  if (casual || game.mode === 'spy' || ((game.mode === 'duel' || game.mode === 'city') && game.winner === -1)) {
    return { session, rows: [], details: new Map<number, Detail>() };
  }
  const gold = game.bestPlayer()?.id,
    silver = game.bestPlayer(false, true)?.id;
  const rows: [number, Score][] = [];
  const details = new Map<number, Detail>();
  const rated = competitive && rankedRoster(game.mode, session.participants - (takeovers?.size ?? 0));
  for (const [slot, id] of players) {
    // A takeover stays in the room archive, never in personal results.
    if (takeovers?.has(slot)) continue;
    const f = game.fighters[slot];
    const rank = game.teamGame ? (game.winner === f.team ? 1 : 2) : f.rank;
    const city = game.city ? cityScore(game, f) : undefined;
    const journey =
      f.human && (f.total > 0 || f.delivered || city?.points || city?.recovers)
        ? { ...(f.skin ? { skin: f.skin } : {}), gifts: f.delivered ?? 0, dodges: f.dodges ?? 0, reversals: f.reversals ?? 0 }
        : undefined;
    details.set(id, {
      journey,
      team: f.team,
      feat: !!f.feat,
      rated: rated && f.human && !aiPlayed?.has(slot),
      disconnected: f.human ? undefined : true,
      win: f.human && (game.mode === 'solo' ? rank <= game.fighters.length / 2 : rank === 1),
    });
    rows.push([
      id,
      {
        uuid,
        played,
        mode: game.mode,
        arena: game.map,
        power: f.p,
        online: 1,
        rank,
        won: +(rank === 1),
        mvp: +(slot === gold),
        silver: +(slot === silver),
        kills: f.kills,
        deaths: f.deaths,
        assists: f.assists,
        damage: Math.round(f.total),
        siege: Math.round(f.siegeDamage),
        towers: f.towerTakes,
        gift: game.gifts ? giftScore(game, f) : undefined,
        city,
      },
    ]);
  }
  if (seconds < journeySeconds) {
    const finished = session.seconds > 0 && completedDuel(duel, rows, details);
    for (const [id, row] of rows) {
      if (!finished || !row.damage) delete details.get(id)!.journey;
    }
  }
  return { session, rows, details };
}
