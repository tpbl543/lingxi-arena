import { rankedMode, type RankedMode } from '../../../shared/modes';
import type { D1Database } from '@cloudflare/workers-types';
import { fail, json } from '../profile/auth';
import { seasonAt } from '../profile/attendance';
import { reader } from './db';

export type RankTarget = { id: number; name: string; points: number };
export type RankAdjustment = {
  mode: RankedMode;
  request: string;
  players: RankTarget[];
  season: string;
  delta: number;
  reason: string;
};
type Receipt = Omit<RankAdjustment, 'request' | 'players'> & {
  id: number; player: number; name: string; previous: number; points: number;
};
export type AdjustmentHistory = {
  history: (Omit<Receipt, 'mode'> & { mode: RankedMode | null } & { created: number; operator: string })[];
  more: boolean;
};

export async function rankHistory(db: D1Database, player: number, before: number) {
  if (!Number.isSafeInteger(player) || !Number.isSafeInteger(before) || before <= 0)
    return fail('无效的账号或记录编号');
  const rows = await reader(db).many<AdjustmentHistory['history'][number]>(
    `SELECT id, player, name, season, mode, created, operator, reason, delta, previous, points
     FROM rank_adjustments WHERE player=? AND id<? ORDER BY id DESC LIMIT 21`,
    player, before,
  );
  return json({ history: rows.slice(0, 20), more: rows.length > 20 });
}

export async function adjustRank(db: D1Database, data: RankAdjustment, operator: string) {
  const { request, season, mode, delta, players } = data;
  const reason = typeof data.reason === 'string' ? data.reason.trim() : '';
  if (
    !rankedMode(mode) || !Number.isSafeInteger(delta) || !delta || !reason || reason.length > 120 ||
    typeof request !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(request) ||
    typeof season !== 'string' || !Array.isArray(players) || !players.length || players.length > 200 ||
    players.some(p => !p || !Number.isSafeInteger(p.id) || p.id < 1 ||
      typeof p.name !== 'string' || !p.name || p.name.length > 32 ||
      !Number.isSafeInteger(p.points) || p.points < 0 || !Number.isSafeInteger(p.points + delta)) ||
    new Set(players.map(p => p.id)).size !== players.length
  ) return fail('请核对账号、整数分值和调整原因');

  const targets = players.map(({ id, name, points }) => ({ id, name, points })).sort((a, b) => a.id - b.id);
  const now = Date.now();
  // Freeze the preview within the write statement. A concurrent match, rename or
  // season change invalidates the entire batch before any trigger can run.
  const [, receipts] = await db.batch<Receipt>([
    db.prepare(`
      WITH targets AS MATERIALIZED (
        SELECT p.id, p.name, coalesce(s.points,0) previous
        FROM json_each(?1) j JOIN players p ON p.id=json_extract(j.value,'$.id')
          AND p.name=json_extract(j.value,'$.name') COLLATE BINARY
        LEFT JOIN mode_seasons s ON s.player=p.id AND s.season=?2 AND s.mode=?10
        WHERE coalesce(s.points,0)=json_extract(j.value,'$.points')
      )
      INSERT INTO rank_adjustments(request,player,name,season,created,operator,reason,delta,previous,points,mode)
      SELECT ?3,id,name,?2,?4,?5,?6,?7,previous,max(0,previous+?7),?10 FROM targets
      WHERE ?2=?8 AND (SELECT count(*) FROM targets)=?9
        AND NOT EXISTS(SELECT 1 FROM rank_adjustments WHERE request=?3)
    `).bind(JSON.stringify(targets), season, request, now, operator, reason, delta, seasonAt(now), targets.length, mode),
    db.prepare(`SELECT id,player,name,season,mode,delta,reason,previous,points
                FROM rank_adjustments WHERE request=? ORDER BY player`).bind(request),
  ]);
  const rows = receipts.results;
  if (rows.length !== targets.length || rows.some((r, i) =>
    r.player !== targets[i].id || r.name !== targets[i].name || r.previous !== targets[i].points ||
    r.season !== season || r.mode !== mode || r.delta !== delta || r.reason !== reason))
    return fail('赛季、账号或分数已变化，或请求编号已使用。请刷新后重新核对。', 409);
  return json({ count: rows.length, changed: rows.filter(r => r.previous !== r.points).length });
}
