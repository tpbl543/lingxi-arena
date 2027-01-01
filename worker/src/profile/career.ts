import { rankedMode } from '../../../shared/modes';
import type { Mode } from '../../../shared/protocol';
import { seasonAt } from './attendance';
import { loadouts } from './collection';
import type { EarningDetail } from '../../../shared/collection';
import { crystals } from '../../../shared/festival';
import { progress, costume } from './festival';
import type { Career, Mastery, Rival, Season } from '../../../shared/career.ts';
import type { D1Database } from '@cloudflare/workers-types';
import { many, query } from './sql';
import type { CloudPlayer } from '../../../shared/cloud';
import type { DuelScore } from '../../../shared/protocol.ts';

export async function duelScore(db: D1Database, first: number, second: number): Promise<DuelScore> {
  const r = (await query(
    db,
    `SELECT count(*) FILTER (WHERE result=1) won,
    count(*) FILTER (WHERE result=-1) lost,count(*) FILTER (WHERE result=0) draws
    FROM duels WHERE a=? AND b=?`,
    Math.min(first, second),
    Math.max(first, second),
  ).first<{ won: number; lost: number; draws: number }>())!;
  return { wins: first < second ? [r.won, r.lost] : [r.lost, r.won], draws: r.draws };
}

export { seasonAt } from './attendance';

const xp = '(10 + 4*m.won + 2*m.mvp)';
export const masteryTotals =
  'm.power, sum(m.games) games, sum(m.wins) wins, sum(10*m.games+4*m.wins+2*m.mvp) xp, max(m.feat) feat';
export async function mastery(db: D1Database, id: number) {
  return many<Mastery>(
    db,
    `SELECT ${masteryTotals} FROM profile_totals m WHERE m.player=? GROUP BY m.power`,
    id,
  );
}

// 队友不计交手。乱斗看相对名次，多阵营同名次不判胜负。缺少历史阵营的队伍局不猜测。
async function rivals(db: D1Database, id: number) {
  // Return one row per opponent. The sign records whether we won or lost,
  // the magnitude is the winning character + 1 (character 0 is valid).
  const rows = await many<{ name: string; outcomes: string }>(
    db,
    `
    WITH opponents AS (
      SELECT n.player rival, max(m.played) recent, max(m.id) latest,
        json_group_array(iif(m.rank<n.rank,m.power+1,-1-n.power) ORDER BY m.played DESC,m.id DESC) outcomes
      FROM matches m JOIN matches n INDEXED BY matches_opponents ON m.uuid=n.uuid AND n.verified=1 AND m.player<>n.player
      WHERE m.verified=1 AND m.player=? AND m.rank<>n.rank
        AND (m.team<>n.team OR m.mode IN ('solo','duel'))
      GROUP BY n.player
    )
    SELECT p.name,g.outcomes FROM opponents g JOIN players p ON p.id=g.rival
    WHERE p.disabled=0 ORDER BY g.recent DESC,g.latest DESC`,
    id,
  );
  const pairs = new Map<string, Rival>();
  const best = (counts: Map<number, number>) => [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  for (const { name, outcomes } of rows) {
    const results: number[] = JSON.parse(outcomes);
    const mine = new Map<number, number>(),
      theirs = new Map<number, number>();
    let wins = 0,
      streak = 0;
    for (let i = 0; i < results.length; i++) {
      const win = results[i] > 0;
      const power = Math.abs(results[i]) - 1;
      const counts = win ? mine : theirs;
      counts.set(power, (counts.get(power) ?? 0) + 1);
      if (win) wins++;
      if (streak === (win ? i : -i)) streak += win ? 1 : -1;
    }
    pairs.set(name, {
      name,
      wins,
      losses: results.length - wins,
      streak,
      mine: best(mine),
      theirs: best(theirs),
    });
  }
  const duels = await many<{ name: string; wins: number; losses: number; draws: number }>(
    db,
    `
    SELECT p.name, sum(outcome=1) wins, sum(outcome=-1) losses, sum(outcome=0) draws
    FROM (SELECT b rival,result outcome FROM duels WHERE a=? UNION ALL
          SELECT a rival,-result outcome FROM duels WHERE b=?) d
    JOIN players p ON p.id=d.rival AND p.disabled=0 GROUP BY p.id`,
    id,
    id,
  );
  for (const { name, wins, losses, draws } of duels) {
    const row = pairs.get(name) ?? { name, wins: 0, losses: 0, streak: 0 };
    row.duel = { wins: [wins, losses], draws };
    pairs.set(name, row);
  }
  return [...pairs.values()];
}

async function costumes(db: D1Database, members: { name: string }[]) {
  if (!members.length) return;
  const names = Array.from(new Set(members.map((v) => v.name)));
  const looks: NonNullable<Career['looks']> = Object.create(null);

  const rows = await many<{ name: string; ink: number; title: number; frame: number }>(
    db,
    'SELECT p.name,c.frame,c.ink,c.title FROM costumes c JOIN players p ON p.id=c.player WHERE p.name IN (SELECT value FROM json_each(?))',
    JSON.stringify(names),
  );
  for (const { name, ...look } of rows) looks[name] = look;

  return rows.length ? looks : undefined;
}

export async function leadersPage(db: D1Database, power: number) {
  const leaders = await many<Career['leaders'][number]>(
    db,
    `SELECT p.name, ${masteryTotals} FROM profile_totals m
    JOIN players p ON p.id=m.player AND p.disabled=0 WHERE m.power=?
    GROUP BY m.player ORDER BY xp DESC,wins DESC,p.name LIMIT 50`,
    power,
  );

  return { leaders, looks: await costumes(db, leaders) };
}
export async function rivalsPage(db: D1Database, id: number) {
  const opponents = await rivals(db, id);
  return { rivals: opponents, looks: await costumes(db, opponents) };
}

async function experience(db: D1Database, id: number) {
  return (await query(db, 'SELECT experience FROM players WHERE id=?', id).first<number>('experience')) ?? 0;
}

export async function rewards(db: D1Database, id: number, now: number, resultId?: string) {
  const receipt = resultId ? await query(db,
    `SELECT gm.uuid,h.mode,coalesce(e.gain,0) gain,h.ended,f.gifts AS festivalGifts FROM game_members gm
     JOIN game_history h USING(uuid) LEFT JOIN experience_log e USING(uuid,player)
     LEFT JOIN festival_deliveries f ON f.player=gm.player AND f.uuid=gm.uuid
     WHERE gm.player=? AND gm.uuid=?`, id, resultId).first<NonNullable<Career['receipt']> & {ended:number}>() : null;
  const last = !resultId || receipt ? (await query(db,
    `SELECT uuid,mode,power,rated,delta,played,${xp} xp,feat FROM matches m
     WHERE player=? AND verified=1 ${resultId ? 'AND uuid=?' : ''} ORDER BY id DESC LIMIT 1`,
    id, ...(resultId ? [resultId] : [])).first<NonNullable<Career['last']> & { mode: Mode }>()) ?? undefined : undefined;
  const season = seasonAt(receipt?.ended ?? last?.played ?? now);
  const mode = receipt?.mode ?? last?.mode;
  const current = (await query(db,
    'SELECT season,mode,points,peak,games FROM mode_seasons WHERE player=? AND season=? AND mode=?',
    id, season, mode ?? '').first<Season>()) ?? { season, points: 0, peak: 0, games: 0 };
  const earned =
    last &&
    (await query(db, 'SELECT coins,diamonds FROM journeys WHERE player=? AND uuid=?', id, last.uuid).first<{
      coins: number;
      diamonds: number;
    }>());
  const details = last && earned && await query(db,
    'SELECT base,win,medal,delivery,first,signPercent,skinPercent,carryIn,carryOut,capped,dailyCoins FROM journey_details WHERE player=? AND uuid=?',
    id, last.uuid).first<EarningDetail>();
  const income = earned ? { ...earned, points: crystals(await progress(db, id)), details: details ?? undefined } : undefined;

  return { current, experience: await experience(db, id), receipt: receipt ?? undefined, heroes: await mastery(db, id), last, income };
}

export async function career(db: D1Database, id: number, now: number): Promise<Career> {
  const season = seasonAt(now);
  const seasons = await many<Season>(
    db,
    'SELECT season,mode,points,peak,games FROM mode_seasons WHERE player=? ORDER BY season DESC, points DESC,peak DESC,mode',
    id,
  );
  const current = seasons.find((s) => s.season === season) ?? { season, points: 0, peak: 0, games: 0 };
  const rows = await many<{name:string; ratings:string}>(db,
    `SELECT p.name, json_group_object(s.mode,s.points) FILTER (WHERE s.mode IS NOT NULL) ratings
    FROM players p LEFT JOIN mode_seasons s ON s.player=p.id AND s.season=?
    WHERE p.disabled=0 AND (p.id=? OR p.id IN (SELECT player FROM friends WHERE owner=?))
    GROUP BY p.id ORDER BY max(coalesce(s.points,0)) DESC,p.name`, season,id,id);
  const friends = rows.map(({name,ratings}) => {
    const scores = JSON.parse(ratings) as Career['friends'][number]['ratings'];
    return { name, season, ratings:scores, points:Math.max(0,...Object.values(scores)) };
  });

  return {
    current, experience: await experience(db,id),
    seasons,
    friends,
    looks: await costumes(db, friends),
    heroes: await mastery(db, id),
    leaders: [],
    rivals: [],
  };
}

export async function playerInfo(db: D1Database, id: number, mode?: Mode): Promise<CloudPlayer | undefined> {
  const now = Date.now();
  const row = await query(
    db,
    `SELECT p.name,coalesce(s.points,0) points FROM players p
      LEFT JOIN mode_seasons s ON s.player=p.id AND s.season=? AND s.mode=? WHERE p.id=? AND p.disabled=0 AND p.banned_until<=?`,
    seasonAt(now),
    rankedMode(mode) ? mode : '',
    id,
    now,
  ).first<{ name: string; points: number }>();
  if (!row) return;
  const [look, stats, heroes, gear] = await Promise.all([costume(db, id), progress(db, id), mastery(db, id), loadouts(db, id, now)]);
  return { id, ...row, look, loadouts: gear, crystals: crystals(stats), mastery: heroes };
}
