import type { D1Database } from '@cloudflare/workers-types';
import type { Score } from '../../../shared/accounts';
import type { Settlement } from '../../../shared/cloud';
import { streakSteps } from '../../../shared/collection';
import { skinFor } from '../../../shared/skins';
import { chinaDay, dayMs, offset } from './attendance';
import { query } from './sql';

const signRate =
  'CASE ' +
  [...streakSteps]
    .reverse()
    .map(([days, rate]) => 'WHEN streak>=' + days + ' THEN ' + rate)
    .join(' ') +
  ' ELSE 0 END';

// The pre-insert balance, first-game flag and previous fraction are computed
// inside the settlement transaction, not from a stale Worker read. The latest
// fraction follows commit order even for a replayed offline outbox.
export function earnings(
  db: D1Database,
  id: number,
  row: Score,
  journey: NonNullable<Settlement['details'][number][1]['journey']>,
) {
  const { played, power, uuid, won, kills, mvp, silver, arena } = row;
  const { gifts, dodges, reversals, skin = 0 } = journey;
  const day = chinaDay(played);
  const details = query(
    db,
    `WITH prior AS (
      SELECT min(100,coalesce(sum(coins),0)) paid, iif(count(*)=0,5,0) first
      FROM journeys WHERE player=?1 AND played>=?3 AND played<?4
    ), rates AS (
      SELECT paid,first,coalesce((SELECT ${signRate} FROM sign_days WHERE player=?1 AND day=?5 AND signed<=?6),0) stamp,
        coalesce((SELECT carryOut FROM journey_details WHERE player=?1 ORDER BY rowid DESC LIMIT 1),0) previous
      FROM prior
    ), amount AS (
      SELECT *,CAST((8+?7+?8+?9+first)*(100+stamp+?10)+previous AS INTEGER) cents FROM rates
    )
    INSERT INTO journey_details(player,uuid,base,win,medal,delivery,first,signPercent,skinPercent,
      carryIn,carryOut,capped,dailyCoins,payout)
    SELECT ?1,?2,8,?7,?8,?9,first,stamp,?10,previous,
      iif(paid+cents/100>=100,0,cents%100),max(0,paid+cents/100-100),
      min(100,paid+cents/100),min(100-paid,cents/100)
    FROM amount`,
    id,
    uuid,
    day * dayMs - offset,
    (day + 1) * dayMs - offset,
    day,
    played,
    4 * won,
    mvp ? 3 : silver ? 1 : 0,
    Math.min(gifts, 5),
    skinFor(power, skin)!.bonus,
  );
  const receipt = query(
    db,
    `INSERT INTO journeys
    SELECT player,uuid,?,?,?,?,?,?,?,?,?,payout,0 FROM journey_details WHERE player=? AND uuid=?`,
    played,
    power,
    won,
    kills,
    mvp,
    +(arena === 9),
    gifts,
    dodges,
    reversals,
    id,
    uuid,
  );
  return [details, receipt];
}
