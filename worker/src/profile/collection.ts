import type { D1Database } from '@cloudflare/workers-types';
import type { CollectionCommand, CollectionPage, Loadout } from '../../../shared/collection';
import { starXp } from '../../../shared/career';
import { skinFor } from '../../../shared/skins';
import { power } from '../../../shared/validation/config';
import { many, query } from './sql';
import { balance, funds } from './festival';
import { challengeList, claimChallenge, seasonalTasks } from './challenges';
import { unreadNotifications } from './inbox';
import { attendance, checkIn, dayMs, seasonAt } from './attendance';

const ownership = `SELECT power,skin FROM hero_skins WHERE player=?1
  UNION SELECT power,4 FROM legacy_stars WHERE player=?1
  UNION SELECT power,4 FROM profile_totals WHERE player=?1 GROUP BY power HAVING sum(games*10+wins*4+mvp*2)>=${starXp}`;
const trials = `SELECT selected power,skin,max(used+days*${dayMs}) expires FROM skin_tickets
  WHERE player=?1 AND used IS NOT NULL AND used+days*${dayMs}>?2 GROUP BY selected,skin`;

// Resolve entitlements again when locking the roster, including temporary
// ownership. An expired trial retains its free trait on the original look.
export async function loadouts(db: D1Database, id: number, now = Date.now()) {
  const rows = await many<{
    power: number;
    skin: number;
    trait: number;
    permanent: number;
    expires: number | null;
  }>(
    db,
    `WITH owned AS (${ownership}), active AS (${trials})
    SELECT h.power,h.skin,h.trait,o.power IS NOT NULL permanent,a.expires
    FROM hero_loadouts h LEFT JOIN owned o USING(power,skin) LEFT JOIN active a USING(power,skin)
    WHERE h.player=?1`,
    id,
    now,
  );
  const result: Record<number, Loadout> = {};
  for (const { power, skin, trait, permanent, expires } of rows) {
    result[power] = permanent ? { skin, trait } : expires ? { skin, trait, expires } : { skin: 0, trait };
  }
  return result;
}

async function purchase(
  db: D1Database,
  id: number,
  now: number,
  cmd: Extract<CollectionCommand, { op: 'buy' }>,
) {
  const { skin, power, currency } = cmd;
  const product = skinFor(power, skin);
  if (!product || !['coins', 'diamonds'].includes(currency) || !product[currency] || skin < 1 || skin > 3)
    return '这款皮肤不支持该付款方式';
  const coins = currency === 'coins' ? product.coins : 0,
    diamonds = currency === 'diamonds' ? product.diamonds : 0;
  // A successful INSERT triggers the debit in the same statement, and the
  // unique product key ensures a replay or simultaneous gift cannot charge twice.
  const saved = await query(
    db,
    `INSERT OR IGNORE INTO hero_skins(player,power,skin,acquired,coins,diamonds)
    SELECT ?,?,?,?,?,? FROM (${funds}) WHERE coins>=? AND diamonds>=?`,
    id,
    power,
    skin,
    now,
    coins,
    diamonds,
    id,
    id,
    id,
    id,
    coins,
    diamonds,
  ).run();
  if (!saved.meta.changes) return '已拥有该皮肤或余额不足，请刷新后确认';
}

async function activate(
  db: D1Database,
  id: number,
  now: number,
  cmd: Extract<CollectionCommand, { op: 'trial' | 'fragments' }>,
) {
  const { power } = cmd;
  const skin = cmd.op === 'trial' ? cmd.skin : 2;
  if (![1, 2].includes(skin)) return '这款皮肤无法体验';
  const canTry = `NOT EXISTS(SELECT 1 FROM hero_skins WHERE player=?1 AND power=?2 AND skin=?3)
    AND NOT EXISTS(SELECT 1 FROM skin_tickets WHERE player=?1 AND selected=?2 AND skin=?3 AND used IS NOT NULL AND used+days*${dayMs}>?4)`;
  if (cmd.op === 'fragments') {
    if (typeof cmd.request !== 'string' || !/^[0-9a-f-]{36}$/i.test(cmd.request)) return '请重新确认兑换';
    const key = 'shards:' + cmd.request;
    const [saved] = await db.batch([
      query(
        db,
        `INSERT OR IGNORE INTO skin_tickets(player,power,skin,used,selected,days,source)
        SELECT ?1,?2,?3,?4,?2,3,?5 WHERE ${canTry}
        AND (SELECT sum(fragments) FROM collection_ledger WHERE player=?1)>=5`,
        id,
        power,
        skin,
        now,
        key,
      ),
      query(
        db,
        `INSERT OR IGNORE INTO collection_ledger(player,source,created,fragments)
        SELECT player,source,used,-5 FROM skin_tickets WHERE player=? AND source=?`,
        id,
        key,
      ),
    ]);
    if (!saved.meta.changes) return '需 5 个碎片，已拥有或体验中的皮肤不能重复兑换';
  } else {
    if (typeof cmd.ticket !== 'string' || cmd.ticket.length > 256) return '无效体验卡';
    const saved = await query(
      db,
      `UPDATE skin_tickets SET used=?4,selected=?2 WHERE player=?1
      AND source=?5 AND skin=?3 AND (power IS NULL OR power=?2) AND used IS NULL AND ${canTry}`,
      id,
      power,
      skin,
      now,
      cmd.ticket,
    ).run();
    if (!saved.meta.changes) return '体验卡不可用，或已拥有该皮肤';
  }
}

async function mutate(db: D1Database, id: number, now: number, cmd: CollectionCommand) {
  if (!cmd || typeof cmd !== 'object') return '无效操作';
  if (cmd.op === 'claim') return claimChallenge(db, id, now, cmd.event);
  if (cmd.op === 'sign' || cmd.op === 'makeup') return checkIn(db, id, now, cmd.op === 'makeup');
  if (!('power' in cmd) || !power(cmd.power)) return '请选择角色';
  if (cmd.op === 'buy') return purchase(db, id, now, cmd);
  if (cmd.op === 'trial' || cmd.op === 'fragments') return activate(db, id, now, cmd);
  if (cmd.op !== 'equip') return '无效操作';
  const { skin, trait } = cmd;
  if (!skinFor(cmd.power, skin) || ![0, 1, 2].includes(trait) || (skin > 0 && skin < 4 && trait !== skin - 1))
    return '请选择有效的外观和属性';
  const saved = await query(
    db,
    `WITH owned AS (${ownership}),active AS (${trials})
    INSERT INTO hero_loadouts(player,power,skin,trait)
    SELECT ?1,?3,?4,?5 WHERE ?4=0 OR EXISTS(SELECT 1 FROM owned WHERE power=?3 AND skin=?4)
    OR EXISTS(SELECT 1 FROM active WHERE power=?3 AND skin=?4)
    ON CONFLICT(player,power) DO UPDATE SET skin=excluded.skin,trait=excluded.trait`,
    id,
    now,
    cmd.power,
    skin,
    trait,
  ).run();
  if (!saved.meta.changes) return '尚未获得该皮肤，或体验已到期';
}

export async function collection(
  db: D1Database,
  id: number,
  now: number,
  cmd?: CollectionCommand,
): Promise<CollectionPage | string> {
  // Quarter rewards are claimed once on the first subsequent visit. Old
  // seasons are excluded; the current quarter always remains unsettled.
  const current = seasonAt(now);
  if (current > '2026 · S4')
    await query(
      db,
      `INSERT OR IGNORE INTO collection_ledger(player,source,created,diamonds)
    SELECT player,'season:'||season,?,CASE WHEN max(peak)>=600 THEN 15 WHEN max(peak)>=500 THEN 10
    WHEN max(peak)>=400 THEN 6 WHEN max(peak)>=300 THEN 4 ELSE 2 END
    FROM mode_seasons WHERE player=? AND season>='2026 · S4' AND season<? GROUP BY season HAVING sum(games)>=20 AND max(peak)>=200`,
      now,
      id,
      current,
    ).run();
  if (cmd !== undefined) {
    const failure = await mutate(db, id, now, cmd);
    if (failure) return failure;
  }
  const [wallet, days, owned, active, tickets, gear, milestones, fragments, tasks, festivalPending, unread] = await Promise.all([
    balance(db, id),
    attendance(db, id, now),
    many<CollectionPage['owned'][number]>(db, ownership, id),
    many<CollectionPage['trials'][number]>(db, trials, id, now),
    many<CollectionPage['tickets'][number]>(
      db,
      `SELECT source ticket,skin,power,days FROM skin_tickets
      WHERE player=? AND used IS NULL ORDER BY source`,
      id,
    ),
    loadouts(db, id, now),
    many<{ days: number }>(
      db,
      `SELECT CAST(substr(source,11) AS INTEGER) days FROM collection_ledger
      WHERE player=? AND source GLOB 'milestone:*' ORDER BY days`,
      id,
    ),
    query(db, 'SELECT coalesce(sum(fragments),0) n FROM collection_ledger WHERE player=?', id).first<number>(
      'n',
    ),
    challengeList(db, id, now),
    seasonalTasks(db, id, now),
    cmd?.op === 'claim' ? unreadNotifications(db, id) : undefined,
  ]);
  if (!days) return '请重新登录';
  return {
    now,
    ...wallet,
    ...days,
    ...tasks,
    festivalPending,
    unreadNotifications: unread,
    signed: !!days.signed,
    canMakeup: !!days.canMakeup,
    owned,
    trials: active,
    tickets,
    loadouts: gear,
    milestones: milestones.map((m) => m.days),
    fragments: fragments ?? 0,
  };
}
