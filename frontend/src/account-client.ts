import type { Action, Score, HistoryPage, AdminReply } from '../../shared/accounts.ts';
type Credentials = Pick<Action, 'name' | 'key'>;
type Entry = { name: string; pass: string };
export type Account = Credentials & {
  aesKey: string;
  secret: CryptoKey;
  queue: Score[];
  prefix: string;
  sync?: Promise<void> | null;
};
export function accountError(error: unknown): Error & { status?: number; temporary?: boolean } {
  return error instanceof Error ? error : Error(String(error));
}
type Replies = {
  admit: { admission: string };
  publish: { revision: number };
  register: HistoryPage;
  history: HistoryPage;
  manage: AdminReply;
  save: object;
  recovery: { recovery: string };
  reset: { name: string; recovery: string; cardEditor?: boolean };
  change: { name: string; recovery: string; cardEditor?: boolean };
  suggestion: { ok: true; id: number };
  suggestions: { suggestions: { id: number; name: string; category: string; title: string; content: string; mode: string; arena: number; created: number; status: string }[] };
};
export function createAccountClient(
  endpoint: string,
  request: typeof fetch = fetch,
  wait = () => new Promise<void>((resolve) => setTimeout(resolve, 800)),
) {
  const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));
  const hex = (bytes: Uint8Array) => Array.from(bytes, (n) => n.toString(16).padStart(2, '0')).join('');
  async function credential(name: string, pass: string): Promise<Account> {
    const enc = new TextEncoder();
    const k = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(
      await crypto.subtle.deriveBits(
        {
          name: 'PBKDF2',
          salt: enc.encode('lx.game.v1/' + name.toLowerCase()),
          hash: 'SHA-256',
          iterations: 600000,
        },
        k,
        512,
      ),
    );
    const aesKey = hex(bits.slice(32));
    const secret = await crypto.subtle.importKey('raw', bits.slice(32), 'AES-GCM', false, ['encrypt', 'decrypt']);
    return {
      name,
      key: hex(bits.slice(0, 32)),
      aesKey,
      secret,
      queue: [],
      prefix: 'lx.sync.' + endpoint + '.' + name.toLowerCase() + '.',
    };
  }
  const nickname = (raw: string) =>
    raw.trim().replace(/[Ａ-Ｚａ-ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  async function call<K extends keyof Replies>(
    u: Credentials,
    action: K,
    data: Omit<Action, 'name' | 'key' | 'action'> = {},
  ): Promise<Replies[K]> {
    const target = action === 'publish' ? new URL('/cards', endpoint).href : endpoint;
    const controller = new AbortController(),
      timer = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await request(target, {
        method: 'POST',
        redirect: 'error',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        body: JSON.stringify({ action, name: u.name, key: u.key, ...data }),
        signal: controller.signal,
        keepalive: action === 'save',
      });
      if (res.status === 429) throw Object.assign(Error('请求过于频繁，请稍后再试。'), { status: 429 });
      if (res.status >= 500 || res.status === 408) throw Error();
      const result = await res.json();
      if (!res.ok || result.error)
        throw Object.assign(new Error(result.error || '同步失败'), { status: res.status });
      if ((action === 'register' || action === 'history') && result.name?.toLowerCase() !== u.name.toLowerCase())
        throw Error();
      return result;
    } catch (caught) {
      const e = accountError(caught);
      if (e.status) throw e;
      throw Object.assign(
        Error(
          navigator.onLine === false
            ? '当前已离线，请联网后再试。'
            : '账号服务连接中断，请检查网络后重试。若刚提交过注册，可用相同昵称和密码登录。',
        ),
        { temporary: true },
      );
    } finally {
      clearTimeout(timer);
    }
  }
  // 注册回包丢失时，先用刚才输入的凭据确认是否已经创建。避免重试后把成功注册误报成重名。
  async function enterAccount(
    u: Credentials,
    signup: boolean,
    attached: () => boolean,
    notify: (msg: string) => void,
  ) {
    const action = signup ? 'register' : 'history';
    try {
      return await call(u, action);
    } catch (caught) {
      const error = accountError(caught);
      if (!error.temporary || !attached() || navigator.onLine === false) throw error;
      notify(signup ? '连接中断，正在确认注册结果…' : '连接中断，正在重新登录…');
      await wait();
      if (!attached()) throw error;
      if (!signup) return call(u, action);
      try {
        return await call(u, 'history');
      } catch (caught) {
        const check = accountError(caught);
        if (!attached() || check.status === 429) throw check;
        if (check.temporary) throw error;
      }
      return call(u, action);
    }
  }
  const validName = (name: string) => /^[一-鿿a-zA-Z0-9]{2,12}$/.test(name);
  function batchEntries(rows: Entry[]) {
    const seen = new Set();
    return rows.map(({ name: raw, pass }, i) => {
      const name = nickname(raw),
        label = '第 ' + (i + 1) + ' 行';
      if (!validName(name)) throw Error(label + '昵称限 2–12 个汉字、字母或数字。');
      if (seen.has(name.toLowerCase())) throw Error(label + '昵称重复，请检查。');
      if (pass.length < 8 || pass.length > 80) throw Error(label + '密码需要 8–80 位。');
      seen.add(name.toLowerCase());
      return { name, pass };
    });
  }
  async function registerBatch(
    admin: Credentials,
    entries: Entry[],
    active: () => boolean,
    result: (name: string, created: boolean) => void,
  ) {
    const check = await call(admin, 'manage', { cursor: 0 });
    if (!('players' in check) || !Array.isArray(check.players)) throw Error('无法确认管理员身份。');
    for (const { name, pass } of entries) {
      if (!active()) return;
      const player = await credential(name, pass);
      if (!active()) return;
      let created = true;
      try {
        await call(player, 'register');
      } catch (caught) {
        const e = accountError(caught);
        if (e.temporary) throw Error('未能确认「' + name + '」的结果，请先用刚才的账号密码尝试登录。');
        if (e.status !== 409) throw e;
        created = false;
      }
      if (!active()) return;
      result(name, created);
    }
  }
  return { credential, nickname, call, enterAccount, registerBatch, batchEntries, validName, random, hex };
}
