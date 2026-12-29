import type { D1Database } from '@cloudflare/workers-types';
import type { Challenge, Prize, Receipt } from '../../../shared/rewards';
import { isMode } from '../../../shared/modes';
import { skinFor } from '../../../shared/skins';
import { query, many } from '../profile/sql';
import { digest, fail, json, within } from '../profile/auth';
const receiptFields = `m.id,m.created,m.reason,m.coins,m.diamonds,m.fragments,m.power,m.skin,
  m.days,m.badge,m.coins_after coinsAfter,m.diamonds_after diamondsAfter`;

type Target = { id: number; name: string };
type Grant = { reason: string; prize: Prize; note: string; correction: number | null };
export type Preview = { recipients: number; fingerprint: string; examples: Target[] };
export type AdminRewardsPage = {
  events: (Challenge & { id: number; paused: number; reserved: number; paid: number; audience: number })[];
  history: (Receipt & {
    player: number; name: string; source: string; note: string | null; operator: string;
    correction: number | null;
  })[];
};
const text = (s: unknown, size: number) => typeof s === 'string' && s.length <= size ? s.trim() : '';
const positive = (n: unknown) => within(n, Number.MAX_SAFE_INTEGER) && !!n;
const requestId = (s: unknown): s is string => typeof s === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(s);

function readPrize(input: Prize | undefined): Prize | undefined {
  if (!input) return;
  const { coins, diamonds, fragments, power, skin, days } = input;
  if (!within(coins, 100000000) || !within(diamonds, 100000000) || !within(fragments, 1000000) ||
    !within(skin, 3) || !within(days, 30) || !(coins || diamonds || fragments || skin)) return;
  if (skin ? !within(power, 24) || !skinFor(power, skin) || (days && skin > 2) : power !== null || days) return;
  return { coins, diamonds, fragments, power, skin, days };
}
function readEvent(input: Challenge | undefined, now: number): Challenge | undefined {
  if (!input) return;
  const { starts, ends, deadline, mode, hero, games, wins, gifts, stock } = input;
  const title = text(input.title, 60), prize = readPrize(input.prize);
  if (!title || !prize || !positive(starts) || !positive(ends) || !positive(deadline) ||
      starts < now - 60000 || ends <= now || ends <= starts || deadline <= ends ||
      deadline > ends + 31 * 86400000 || ends > now + 730 * 86400000 ||
      (mode !== '' && (!isMode(mode) || mode === 'spy')) || (hero !== null && !within(hero,24)) ||
      !within(games, 10000) || !within(wins, 10000) || !within(gifts, 100000) || !(games || wins || gifts) ||
      (gifts && mode !== 'gift') || !within(stock, 1000000) || stock < 1 ||
      (prize.skin && !prize.days && prize.skin !== 1)) return;
  return { title, starts, ends, deadline, mode, hero, games, wins, gifts, stock, prize };
}
async function targets(db: D1Database, ids: unknown, all: boolean) {
  if (all) return many<Target>(db, 'SELECT id,name FROM players WHERE disabled=0 ORDER BY id');
  if (!Array.isArray(ids) || !ids.length || ids.length > 500 || !ids.every(positive) ||
      ids.length !== new Set(ids).size) return [];
  const rows = await many<Target>(db,
    'SELECT id,name FROM players WHERE disabled=0 AND id IN (SELECT value FROM json_each(?)) ORDER BY id',
    JSON.stringify(ids));
  return ids.length === rows.length ? rows : [];
}
async function sendBatch(db: D1Database, operator: string, now: number, body: {
  action: string; ids?: number[]; all?: boolean; request?: string; fingerprint?: string; confirmSkin?: boolean;
} & Grant) {
  const prize = readPrize(body.prize), reason = text(body.reason,120), note = text(body.note,240);
  const correction = body.correction ?? null;
  if (!prize || !reason || (correction !== null && !positive(correction))) return fail('请核对奖励和公开原因');
  const grant = { reason, prize, note, correction };
  const payload = JSON.stringify(grant);
  if (body.action === 'send') {
    if (!requestId(body.request) || !body.fingerprint || (prize.skin && !prize.days && body.confirmSkin !== true))
      return fail('请先预览并确认发放');
    const existing = await query(db, 'SELECT fingerprint,recipients,payload FROM reward_batches WHERE source=?',
      body.request).first<{ fingerprint:string; recipients:number; payload:string }>();
    if (existing) return existing.fingerprint === body.fingerprint && existing.payload === payload
      ? json({ recipients: existing.recipients }) : fail('同一发放编号的内容已变更',409);
  }
  const players = await targets(db, body.ids, body.all === true);
  if (!players.length) return fail('请输入有效账号编号。账号已停用或名单重复时请重新核对。');
  if (correction && (players.length !== 1 || !await query(db,
    'SELECT id FROM reward_receipts WHERE id=? AND player=?', correction, players[0].id).first()))
    return fail('关联补发只能选择原收件人');
  const audience = JSON.stringify(players);
  const fingerprint = await digest(payload + audience);
  if (body.action === 'preview') return json({
    recipients:players.length, fingerprint, examples:players.slice(0,10),
  } satisfies Preview);
  if (fingerprint !== body.fingerprint) return fail('奖励或名单已变化，请重新预览',409);
  const source = body.request!;
  try {
    await query(db, `INSERT INTO reward_batches(source,created,operator,note,correction,
      fingerprint,recipients,targets,payload) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(source) DO NOTHING`,
      source, now, operator, note, correction, fingerprint, players.length, audience, payload).run();
  } catch (error) {
    if (String(error).includes('reward audience changed') || String(error).includes('reward overflow'))
      return fail('名单变化或余额超限，本批未发放',409);
    throw error;
  }
  const stored = await query(db,'SELECT fingerprint FROM reward_batches WHERE source=?',source).first('fingerprint');
  return stored === fingerprint ? json({ recipients:players.length }) : fail('发放编号冲突',409);
}
export async function adminRewards(req: Request, db: D1Database, operator: string) {
  if (req.method === 'GET') {
    const before = Number(new URL(req.url).searchParams.get('before') ?? Number.MAX_SAFE_INTEGER);
    if (!positive(before)) return fail('无效页码');
    const events = await many<{ config:string; id:number; paused:number; reserved:number; paid:number; audience:number }>(
      db, `SELECT e.id,e.config,e.paused,json_array_length(e.audience) audience,
        count(p.player) reserved,count(p.claimed) paid FROM reward_events e LEFT JOIN reward_progress p
        ON p.event=e.id AND p.reserved=1 GROUP BY e.id ORDER BY e.id DESC LIMIT 100`);
    const history = await many<AdminRewardsPage['history'][number]>(db,
      `SELECT ${receiptFields},m.player,p.name,m.source,b.note,b.correction,
        coalesce(b.operator,e.operator,'管理台') operator FROM reward_receipts m JOIN players p ON p.id=m.player
        LEFT JOIN reward_batches b ON b.source=m.source
        LEFT JOIN reward_events e ON m.source='event/'||e.id WHERE m.id<? ORDER BY m.id DESC LIMIT 30`,before);
    return json({ history, events: events.map(({ config,...rest }) =>
      ({ ...(JSON.parse(config) as Challenge),...rest })) } satisfies AdminRewardsPage);
  }
  if (req.method !== 'POST') return fail('无效请求',405);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return fail('无效请求');
  const now = Date.now();
  if (body.action === 'preview' || body.action === 'send') return sendBatch(db, operator, now, body);
  if (body.action === 'pause' && positive(body.id) && typeof body.pause === 'boolean') {
    const saved = await query(db, 'UPDATE reward_events SET paused=? WHERE id=? RETURNING id',
      +body.pause, body.id).first();
    return saved ? json(saved) : fail('找不到活动',404);
  }
  if (body.action !== 'publish' || !requestId(body.request)) return fail('请检查操作');
  const event = readEvent(body.event,now);
  if (!event || (event.prize.skin && !event.prize.days && body.confirmSkin !== true))
    return fail('请检查活动时间、名额、奖励与达成条件。永久奖励仅允许勇者。');
  const players = body.all === true ? [] : await targets(db,body.ids,false);
  if (body.all !== true && !players.length) return fail('请核对活动名单');
  const audience = JSON.stringify(players.map(p=>p.id));
  const config = JSON.stringify(event);
  await query(db, `INSERT INTO reward_events(request,created,operator,config,audience,starts,ends,deadline,stock)
    VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(request) DO NOTHING`, body.request, now, operator, config,
    audience,event.starts,event.ends,event.deadline,event.stock).run();
  const saved = await query(db,'SELECT id FROM reward_events WHERE request=? AND config=? AND audience=?',
    body.request,config,audience).first();
  return saved ? json(saved) : fail('活动编号冲突',409);
}
