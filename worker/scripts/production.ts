import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { once } from 'node:events';

export function scope(files: string[]) {
  let control = false, pages = false;
  for (const file of files) {
    if (/^(docs\/|[^/]+\.md$|\.github\/CODEOWNERS$|(?:frontend|backend|worker|shared)\/test\/)/.test(file)) continue;
    if (/^(frontend\/|models\/|worker\/pages\/|worker\/scripts\/pages\.ts$)/.test(file)) pages = true;
    else if (/^(backend\/|worker\/(?!migrations\/))/.test(file)) control = true;
    else control = pages = true;
  }
  return { control, pages };
}

function plan(base?: string) {
  // Compare against the last successful run, including skipped pushes and failed deploys.
  const files = base && /^[0-9a-f]{40}$/.test(base)
    ? execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', base, 'HEAD'], {encoding:'utf8'}).split('\0').filter(Boolean)
    : ['*'];
  const {control, pages} = scope(files);
  console.log({ control, pages });
  appendFileSync(process.env.GITHUB_OUTPUT!, `control=${control}\npages=${pages}\n`);
}

export function checkMigrations(files: string[], applied: string[]) {
  const missing = files.filter(name => !applied.includes(name));
  if (missing.length) throw Error('生产 D1 待迁移，需先授权、备份、验证并人工执行：' + missing.join(', '));
}

async function configure() {
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token, ARENA_D1_ID: db } = process.env;
  if (!account || !token || !db || !/^[a-f0-9-]{36}$/i.test(db)) throw Error('缺少 Cloudflare 生产配置');
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/d1/database/${db}/query`, {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(30000),
    headers: {Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body: JSON.stringify({sql:'SELECT name FROM d1_migrations'}),
  });
  if (!res.ok) throw Error('无法读取生产 D1 迁移记录，请检查 D1 Read 权限 HTTP ' + res.status);
  const data = await res.json();
  if (!data.success || !data.result?.[0]?.success) throw Error('读取迁移记录失败');
  checkMigrations(readdirSync('worker/migrations').filter(f => f.endsWith('.sql')),
    data.result[0].results.map((r:{name:string}) => r.name));
  const config = JSON.parse(readFileSync('worker/wrangler.jsonc','utf8'));
  config.name = 'lingxi';
  config.workers_dev = true;
  config.d1_databases[0].database_name = 'lingxi-prod';
  config.d1_databases[0].database_id = db;
  // Keep production vars and secrets on the existing Worker with --keep-vars.
  writeFileSync('worker/wrangler.ci.jsonc', JSON.stringify(config), {mode:0o600});
}

async function ready() {
  const { default: WebSocket } = await import('ws');
  const url = new URL(process.env.ARENA_GAME_URL ?? '');
  if (url.protocol !== 'wss:') throw Error('请配置 ARENA_GAME_URL');
  const { id } = JSON.parse(readFileSync('worker/dist/target.txt','utf8'));
  const { workerOrigin } = JSON.parse(readFileSync('frontend/public/config.json','utf8'));
  const res = await fetch(workerOrigin+'/healthz', {signal:AbortSignal.timeout(15000)});
  if (!res.ok || !(await res.json()).ok) throw Error('Worker 未就绪');
  for (let i=0; i<24; i++) {
    const ws = new WebSocket(url.href+'?build='+id,
      {origin:'https://tpbl543.github.io',handshakeTimeout:6000});
    try {
      await once(ws,'open');
      ws.close();
      console.log('家庭服已接受版本',id);
      return;
    } catch {
      await new Promise(resolve => setTimeout(resolve,5000));
    }
  }
  throw Error('未确认家庭服已切换到目标构建，暂停网页发布');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  switch(process.argv[2]) {
    case 'plan': plan(process.argv[3]); break;
    case 'configure': await configure(); break;
    case 'ready': await ready(); break;
    default: throw Error('未知发布步骤');
  }
}
