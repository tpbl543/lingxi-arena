import type { D1Database } from '@cloudflare/workers-types';
import { storedControls, validControls, type Controls } from '../../../shared/controls';
import { fail, json } from './auth';
import { many, query } from './sql';

export async function saveControls(db: D1Database, player: number, controls: unknown) {
  if (!validControls(controls)) return fail('按键或摇杆配置无效');
  await query(
    db,
    `INSERT INTO player_controls(player,device,settings) VALUES(?,?,?)
    ON CONFLICT(player,device) DO UPDATE SET settings=excluded.settings
    WHERE settings<>excluded.settings`,
    player,
    controls.device,
    JSON.stringify(controls),
  ).run();
  return json({ ok: true });
}
export async function loadControls(db: D1Database, player: number) {
  const rows = await many<{ device: string; settings: string }>(
    db,
    'SELECT device,settings FROM player_controls WHERE player=?',
    player,
  );
  const controls: Controls[] = [];
  for (const row of rows) {
    const profile = storedControls(JSON.parse(row.settings));
    if (profile?.device === row.device) controls.push(profile);
  }
  return controls;
}
