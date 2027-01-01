import type { D1Database } from '@cloudflare/workers-types';
import type { Settlement } from '../../shared/cloud';
import { allowsQueue, isMode } from '../../shared/modes';
import { supportsMap } from '../../shared/maps';
import { power } from '../../shared/validation/config';
import { skinFor } from '../../shared/skins';
import { validGiftScore } from '../../shared/gift-score';
import { phase } from '../../shared/festival';
import { cityRank, validCityFinal, validCityScore } from '../../shared/city-score';
import { cityColumns, cityBindings } from './profile/city-score';
import { giftColumns, giftBindings } from './profile/gift-score';
import { earnings } from './profile/earnings';
import { completedDuel, journeySeconds } from '../../shared/journey';
import { accountXP, rankedRoster, seasonDelta } from '../../shared/career';
import { seasonAt } from './profile';

const natural = (n: number) => Number.isSafeInteger(n) && n >= 0;
function validCitySettlement(s: Settlement) {
  if (s.mode !== 'city') return s.city === undefined;
  const { roster, city } = s;
  if (roster.capacity !== 6 && roster.capacity !== 10) return false;
  if (roster.source === 'aborted') return city === undefined;
  // 休闲转发房只有完赛确认，家庭服没有复算出的双方比分。
  if (roster.source === 'casual' && city === undefined) return s.rows.length === 0;
  if (!validCityFinal(city) || Object.keys(city).length !== 2) return false;
  if (city.blue === city.red || roster.source === 'casual') return s.rows.length === 0;
  if (s.rows.length !== roster.members.filter(m => !m.takeover).length) return false;
  // Bots can score too. The sum credited to humans cannot exceed the team score.
  const remaining = [city.blue, city.red];
  const details = new Map(s.details);
  return s.rows.every(([id, row]) => {
    const d = details.get(id), c = row.city;
    return !!d && !!c && validCityScore('city', c) &&
      c.blue === city.blue && c.red === city.red && c.team === d.team &&
      row.rank === cityRank(c) && row.won === +(row.rank === 1) &&
      d.win === (!d.disconnected && row.rank === 1) &&
      (remaining[c.team] -= c.points) >= 0;
  });
}
function valid(s: Settlement) {
  const r = s?.roster;
  if (
    !r ||
    !isMode(s.mode) ||
    !supportsMap(s.mode, r.arena) ||
    typeof s.uuid !== 'string' ||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s.uuid) ||
    !natural(s.played) ||
    s.played > Date.now() + 300000 ||
    !natural(s.seconds) ||
    !['quick', 'room', 'casual', 'aborted'].includes(r.source) ||
    !/^[A-Z2-9]{8}$/.test(r.room) ||
    !natural(r.capacity) ||
    r.capacity > 10 ||
    !Array.isArray(r.members) ||
    r.members.length !== s.participants ||
    !s.participants ||
    s.participants > r.capacity ||
    !Array.isArray(s.rows) ||
    !Array.isArray(s.details) ||
    s.details.length !== s.rows.length ||
    !validCitySettlement(s) ||
    (s.rows.length &&
      (s.rows.length !== r.members.filter((m) => !m.takeover).length ||
        s.mode === 'spy' ||
        ['aborted', 'casual'].includes(r.source)))
  )
    return false;
  const members = new Map(r.members.map((m) => [m.player, m]));
  const gifts = s.festivalGifts;
  if (gifts !== undefined && (
    r.source !== 'casual' || s.mode !== 'gift' || r.capacity !== 8 ||
    s.seconds < journeySeconds || !phase(s.played) || !Array.isArray(gifts) ||
    gifts.length > members.size || new Set(gifts.map(([id]) => id)).size !== gifts.length ||
    gifts.some(entry => !Array.isArray(entry) || entry.length !== 2 || members.get(entry[0])?.takeover !== 0 ||
      !entry[1] || !validGiftScore(s.mode, entry[1]))
  )) return false;
  if (
    members.size !== s.participants ||
    new Set(r.members.map((m) => m.slot)).size !== members.size ||
    r.members.some(
      (m) =>
        !natural(m.player) ||
        !m.player ||
        !natural(m.slot) ||
        m.slot >= r.capacity ||
        ![0, 1].includes(m.takeover) ||
        !power(m.power!),
    )
  )
    return false;
  if (
    s.duel &&
    (s.mode !== 'duel' ||
      r.members.some((m) => m.takeover) ||
      !members.has(s.duel.a) ||
      !members.has(s.duel.b) ||
      s.duel.a >= s.duel.b ||
      ![-1, 0, 1].includes(s.duel.result) ||
      ['aborted', 'casual'].includes(r.source))
  )
    return false;
  const details = new Map(s.details);
  const shortDuel = s.seconds > 0 && r.capacity === 2 && completedDuel(s.duel, s.rows, details);
  return (
    new Set(s.rows.map(([id]) => id)).size === s.rows.length &&
    s.rows.every(([id, row]) => {
      const d = details.get(id),
        m = members.get(id);
      return (
        d &&
        m &&
        !m.takeover &&
        row.uuid === s.uuid &&
        row.mode === s.mode &&
        validGiftScore(s.mode, row.gift) &&
        (s.mode === 'city' || row.city === undefined) &&
        (!row.gift || !d.journey || row.gift.delivered === d.journey.gifts) &&
        row.played === s.played &&
        row.arena === r.arena &&
        m.power === row.power &&
        [row.won, row.mvp, row.silver ?? 0].every((v) => v === 0 || v === 1) &&
        [row.rank, row.kills, row.deaths, row.assists, row.damage, row.siege ?? 0, row.towers ?? 0].every(
          natural,
        ) &&
        !(row.mvp && row.silver) &&
        (d.disconnected === undefined || (d.disconnected === true && !d.win)) &&
        Number.isInteger(d.team) &&
        [d.feat, d.rated, d.win].every((v) => typeof v === 'boolean') &&
        (!d.rated ||
          (r.source === 'quick' && rankedRoster(s.mode, s.rows.length))) &&
        (!d.journey ||
          ((s.seconds >= journeySeconds || (shortDuel && row.damage > 0 && d.journey.gifts === 0)) && !d.disconnected &&
            (d.journey.skin === undefined || !!skinFor(row.power,d.journey.skin)) &&
            [d.journey.gifts, d.journey.dodges, d.journey.reversals].every(natural)))
      );
    })
  );
}

// The unique archive insert guards the entire atomic D1 batch, including season and wallet effects.
export async function settle(db: D1Database, s: Settlement, openingPlayers: (id: string) => Promise<number[] | null>) {
  try {
    if (!valid(s)) throw Error();
  } catch {
    return Response.json({ error: '无效结算' }, { status: 400 });
  }
  const r = s.roster,
    t = s.played,
    season = seasonAt(t);
  const eligible = !r.individualRating && (r.source === 'room' || (r.source === 'quick' && rankedRoster(s.mode, s.rows.length)))
    ? await openingPlayers(s.uuid) : null;
  const source = r.source === 'room' && s.mode !== 'duel' && eligible ? 'quick' : r.source;
  const sql = (text: string, ...params: (string | number | null)[]) => db.prepare(text).bind(...params);
  const batch = [
    sql(
      'INSERT INTO game_history(uuid,ended,mode,source,arena,room,seconds,participants,capacity,reason,city_blue,city_red) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
      s.uuid,
      t,
      s.mode,
      source,
      r.arena,
      r.room,
      s.seconds,
      s.participants,
      r.capacity,
      r.reason,
      s.city?.blue ?? null,
      s.city?.red ?? null,
    ),
  ];
  if (r.source !== 'aborted')
    batch.push(
      sql('INSERT INTO mode_sessions VALUES(?,?,?,?,?)', s.uuid, s.mode, t, s.participants, s.seconds),
    );
  for (const m of r.members)
    batch.push(
      sql('INSERT INTO game_members VALUES(?,?,?,?,?)', s.uuid, m.player, m.slot, m.power, m.takeover),
    );
  for (const [id, score] of s.festivalGifts ?? []) {
    batch.push(sql('INSERT INTO festival_deliveries(player,played,gifts,uuid) VALUES(?,?,?,?)',
      id, t, score.delivered, s.uuid));
  }
  if (s.duel)
    batch.push(
      sql(
        'INSERT INTO duels(uuid,played,a,b,result) VALUES(?,?,?,?,?)',
        s.uuid,
        t,
        s.duel.a,
        s.duel.b,
        s.duel.result,
      ),
    );
  const details = new Map(s.details);
  // Credit only authenticated home-server seats. Casual relays have no
  // individual score rows, so award participation only, never client wins.
  const casual = source === 'casual' && isMode(s.mode) && allowsQueue(s.mode, true);
  const ranked = source === 'quick' && rankedRoster(s.mode, r.members.filter(m => !m.takeover).length);
  const draw = s.duel?.result === 0 || (s.city && s.city.blue === s.city.red);
  const starters = r.members.filter(m => {
    if (m.takeover) return false;
    const d = details.get(m.player);
    return casual || (ranked && (draw || (d && !d.disconnected &&
      (eligible ? eligible.includes(m.player) : d.rated))));
  });
  if (starters.length) batch.push(sql(
    'INSERT INTO experience_log(player,uuid,gain) SELECT value,?,? FROM json_each(?)',
    s.uuid, casual ? accountXP.casual : accountXP.competitive, JSON.stringify(starters.map(m => m.player)),
  ));
  // Earlier hosts omit the entire reward detail below 45s (rounded to the
  // nearest second). Credit only proven participation, without unreported bonuses.
  const legacyDuel = s.seconds > 0 && s.seconds <= journeySeconds && r.capacity === 2 &&
    completedDuel(s.duel, s.rows, details);
  for (const [id, row] of s.rows) {
    const d = details.get(id)!,
      j = d.journey ?? (legacyDuel && row.damage > 0 ? { gifts: 0, dodges: 0, reversals: 0 } : undefined);
    // A takeover has no row. Exclude only the affected starter if AI took over.
    const rated = !d.disconnected && source === 'quick' && rankedRoster(s.mode, s.rows.length)
      && (eligible ? eligible.includes(id) : d.rated);
    const delta = seasonDelta({ ...d, rated }, row);
    batch.push(
      sql(
        `INSERT INTO matches(player,uuid,played,mode,arena,power,online,won,mvp,kills,deaths,assists,damage,rank,silver,siege,towers,verified,team,feat,rated,delta,${giftColumns},${cityColumns})
      VALUES(?,?,?,?,?,?,1,?,?,?,?,?,?,?,?,?,?,1,?,?,?,max(?, -coalesce((SELECT points FROM mode_seasons WHERE player=? AND season=? AND mode=?),0)),?,?,?,?,?,?,?,?,?,?)`,
        id,
        s.uuid,
        t,
        s.mode,
        r.arena,
        row.power,
        row.won,
        row.mvp,
        row.kills,
        row.deaths,
        row.assists,
        row.damage,
        row.rank,
        row.silver ?? 0,
        row.siege ?? 0,
        row.towers ?? 0,
        d.team,
        +d.feat,
        +rated,
        delta,
        id,
        season,
        s.mode,
        ...giftBindings(row.gift),
        ...cityBindings(row.city),
      ),
    );
    if (rated)
      batch.push(
        sql(
          `INSERT INTO mode_seasons VALUES(?,?,?,?,?,1)
      ON CONFLICT(player,season,mode) DO UPDATE SET points=max(0,points+?),peak=max(peak,points+?),games=games+1`,
          id,
          season,
          s.mode,
          Math.max(0, delta),
          Math.max(0, delta),
          delta,
          delta,
        ),
      );
    if (j) {
      batch.push(...earnings(db, id, row, j));
      if (d.feat)
        batch.push(sql(
          "INSERT OR IGNORE INTO collection_ledger(player,source,created,diamonds) VALUES(?,?,?,1)",
          id, 'feat:' + row.power, t,
        ));
    }
  }
  try {
    await db.batch(batch);
  } catch (e) {
    if (
      !(await sql(
        'SELECT 1 FROM game_history WHERE uuid=? AND room=? AND ended=? AND mode=?',
        s.uuid,
        r.room,
        t,
        s.mode,
      ).first())
    )
      throw e;
  }
  return Response.json({ ok: true });
}
