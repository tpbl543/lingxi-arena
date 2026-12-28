import { giftBindings, giftColumns, selectGift, withGift, type GiftColumns } from './gift-score';
import { cityBindings, cityColumns, selectCity, withCity, type CityColumns } from './city-score';
import { unreadNotifications } from './inbox';
import type { D1Database } from '@cloudflare/workers-types';
import { validDirect, type DirectScore } from '../../../shared/direct-score';
import type { Checkpoint, Chapter } from '../../../shared/training';
import type { HistoryPage } from '../../../shared/accounts';
import { crystals } from '../../../shared/festival';
import { masteryTotals } from './career';
import type { Mastery } from '../../../shared/career';
import { costume, progress } from './festival';
import { query, many } from './sql';

export async function saveDirect(db: D1Database, player: number, r?: DirectScore) {
  if (!validDirect(r)) return false;
  const uuid = (r.auto ? 'auto:' : 'rtc:') + r.uuid;
  if (
    r.auto &&
    !(await query(
      db,
      `SELECT 1 FROM direct_seats
    WHERE uuid=? AND player=? AND slot=? AND mode=? AND arena=? AND power=?`,
      uuid,
      player,
      r.slot,
      r.mode,
      r.arena,
      r.power,
    ).first())
  )
    return false;
  // Neither direct path may set verified=1. A retried report cannot change its seat or outcome.
  await db.batch([
    query(
      db,
      `INSERT INTO matches(player,uuid,played,mode,arena,power,online,won,mvp,kills,deaths,assists,damage,rank,silver,siege,towers,verified,${giftColumns},team,${cityColumns})
      VALUES(?,?,?,?,?,?,1,?,?,?,?,?,?,?,?,?,?,0,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(player,uuid) DO NOTHING`,
      player,
      uuid,
      r.played,
      r.mode,
      r.arena,
      r.power,
      +(r.rank === 1),
      r.mvp,
      r.kills,
      r.deaths,
      r.assists,
      r.damage,
      r.rank,
      r.silver ?? 0,
      r.siege ?? 0,
      r.towers ?? 0,
      ...giftBindings(r.gift),
      r.city?.team ?? null,
      ...cityBindings(r.city),
    ),
    query(
      db,
      'UPDATE game_members SET slot=? WHERE uuid=? AND player=? AND slot IS NULL',
      r.slot,
      uuid,
      player,
    ),
    ...(r.auto
      ? [
          query(
            db,
            'UPDATE direct_seats SET outcome=? WHERE uuid=? AND player=? AND outcome IS NULL',
            JSON.stringify(r.ranks),
            uuid,
            player,
          ),
        ]
      : []),
  ]);
  return true;
}

export async function syncTraining(db: D1Database, id: number, updates: Checkpoint[]) {
  const batch = await db.batch<{ chapter: Chapter; step: number; skipped: number; played: number }>([
    ...updates.map(({ chapter, step, skipped, played }) =>
      query(
        db,
        `INSERT INTO training_progress(player,chapter,step,skipped,played)
      VALUES(?,?,?,?,?) ON CONFLICT(player,chapter) DO UPDATE SET
      step=max(step,excluded.step),skipped=max(skipped,excluded.skipped),played=max(played,excluded.played)
      WHERE step<excluded.step OR skipped<excluded.skipped OR played<excluded.played`,
        id,
        chapter,
        step,
        +skipped,
        +played,
      ),
    ),
    query(db, 'SELECT chapter,step,skipped,played FROM training_progress WHERE player=?', id),
  ]);
  return batch.at(-1)!.results.map((row) => ({ ...row, skipped: !!row.skipped, played: !!row.played }));
}

type Totals = Pick<HistoryPage, 'games' | 'wins' | 'mvp' | 'silver'>;
type Group = NonNullable<HistoryPage['breakdown']>[number] & Mastery & Totals;
async function summary(db: D1Database, id: number, cursor: number) {
  if (cursor)
    return (await query(
      db,
      `SELECT total(games) games,total(wins) wins,total(gold) mvp,total(silver) silver FROM profile_totals WHERE player=?`,
      id,
    ).first<Totals>())!;

  // The first history page used to read every verified match three times.
  // Aggregate at the finest displayed granularity, then fold the bounded
  // set of mode × character rows into account and mastery totals.
  const groups = await many<Group>(
    db,
    `SELECT m.mode,${masteryTotals},
      sum(m.gold) mvp,sum(m.silver) silver,
      sum(m.kills) kills,sum(m.deaths) deaths,sum(m.assists) assists,sum(m.damage) damage
      FROM profile_totals m WHERE m.player=? GROUP BY m.mode,m.power`,
    id,
  );
  const totals: Totals = { games: 0, wins: 0, mvp: 0, silver: 0 };
  const heroes = new Map<number, Mastery>();
  const breakdown = groups.map(({ xp, feat, mvp, silver, ...row }) => {
    const { power, games, wins } = row;
    totals.games += games;
    totals.wins += wins;
    totals.mvp += mvp;
    totals.silver += silver;
    const hero = heroes.get(power) ?? { power, games: 0, wins: 0, xp: 0, feat: 0 };
    hero.games += games;
    hero.wins += wins;
    hero.xp += xp;
    hero.feat = Math.max(hero.feat, feat);
    heroes.set(power, hero);
    return row;
  });
  const giftTotals = groups.some(g => g.mode === 'gift')
    ? await query(db, 'SELECT games,delivered,dropped,carried,points FROM gift_totals WHERE player=?', id)
        .first<NonNullable<HistoryPage['giftTotals']>>() ?? undefined
    : undefined;
  const cityTotals = groups.some(g => g.mode === 'city')
    ? await query(db, 'SELECT games,deployments,captures,recovers,points FROM city_totals WHERE player=?', id)
        .first<NonNullable<HistoryPage['cityTotals']>>() ?? undefined
    : undefined;
  return { ...totals, breakdown, giftTotals, cityTotals, heroes: [...heroes.values()].sort((a, b) => a.power - b.power) };
}

export async function history(db: D1Database, id: number, cursor: number) {
  const [stats, results, look, statsPage, unread] = await Promise.all([
    summary(db, id, cursor),
    many<HistoryPage['history'][number] & GiftColumns & CityColumns>(
      db,
      `SELECT id,verified,(uuid LIKE 'rtc:%' OR uuid LIKE 'auto:%') AS direct,
      CASE WHEN uuid LIKE 'auto:%' THEN
        (SELECT CASE WHEN count(DISTINCT outcome)>1 THEN -1 WHEN count(outcome)=count(*) AND count(*)>0 THEN 1 ELSE 0 END
         FROM direct_seats WHERE uuid=m.uuid) ELSE 0 END AS agreement,
       played,mode,arena,power,online,won,(won AND mvp) AS mvp,
       (NOT won AND (mvp OR silver)) AS silver,siege,towers,kills,deaths,assists,damage,rank,
       ${selectGift},${selectCity}
       FROM matches m WHERE player=? ${cursor ? 'AND id<?' : ''} ORDER BY id DESC LIMIT 21`,
      id,
      ...(cursor ? [cursor] : []),
    ),
    costume(db, id),
    cursor ? undefined : progress(db, id),
    cursor ? undefined : unreadNotifications(db, id),
  ]);
  return {
    ...stats,
    unreadNotifications: unread,
    look,
    crystals: statsPage ? crystals(statsPage) : undefined,
    more: results.length > 20,
    history: results.slice(0, 20).map(row => withCity(withGift(row))),
  };
}
