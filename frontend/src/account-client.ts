import { checkFor, type Check } from '../../shared/turnstile';
import type { Career } from '../../shared/career';
import { routes } from '../../shared/routes';
import { allowsSession, validKey, validName, type Action, type HistoryPage, type AdminReply, type InboxItem, type NotificationPage, type SuggestionPage } from '../../shared/accounts.ts';
type Credentials = Pick<Action, 'name' | 'key' | 'trust'>;
type Entry = { name: string; pass: string };
export type Account = Credentials & {
  manager: boolean;
};
export function accountError(error: unknown): Error & { status?: number; temporary?: boolean } {
  return error instanceof Error ? error : Error(String(error));
}
type Replies = {
  collection: import('../../shared/collection').CollectionPage;
  mail: import('../../shared/rewards').MailPage;
  claimChallenge: import('../../shared/rewards').MailPage;
  noticeReads: { read: string[] };
  readNotice: { ok: true };
  festival: import('../../shared/festival.ts').FestivalPage;
  buy: import('../../shared/festival.ts').FestivalPage;
  equip: import('../../shared/festival.ts').FestivalPage;
  career: Career;
  rewards: Pick<Career, 'current' | 'heroes' | 'last' | 'income' | 'experience' | 'receipt'>;
  leaders: Pick<Career, 'leaders' | 'looks'>;
  rivals: Pick<Career, 'rivals' | 'looks'>;
  follow: { ok: boolean };
  unfollow: { ok: boolean };
  direct: { ok: boolean };
  controls: { ok: boolean };
  training: { progress: import('../../shared/training').Checkpoint[] };
  admit: { admission: string };
  publish: { revision: number };
  register: HistoryPage;
  history: HistoryPage;
  manage: AdminReply;
  recovery: { recovery: string };
  reset: HistoryPage & { recovery: string };
  change: HistoryPage & { recovery: string };
  suggestion: { ok: true; id: number };
  suggestions: { suggestions: InboxItem[] };
  mySuggestions: SuggestionPage;
  notifications: NotificationPage;
  readNotification: { ok: true };
};
export function createAccountClient(
  endpoint: string,
  request: typeof fetch = fetch,
  wait = () => new Promise<void>((resolve) => setTimeout(resolve, 800)),
  credentialOrigin?: string,
  human?: (sitekey: string, action: Check) => Promise<string>,
  takeReady?: (action: Check) => string | undefined,
) {
  // The short-lived session is scoped to this endpoint and credential, never persisted.
  let active: (Credentials & { token: string }) | undefined;
  const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));
  const hex = (bytes: Uint8Array) => Array.from(bytes, (n) => n.toString(16).padStart(2, '0')).join('');
  function restoreAccount(saved: unknown): Account | null {
    if (!saved || typeof saved !== 'object') return null;
    const {name,key,trust}=saved as Partial<Account>;
    return validName(name)&&validKey(key)
      ? {name,key,manager:false,trust: typeof trust === 'string' ? trust : undefined} : null;
  }
  async function credential(name: string, pass: string): Promise<Account> {
    const enc = new TextEncoder();
    const k = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(
      await crypto.subtle.deriveBits(
        {
          name: 'PBKDF2',
          salt: enc.encode('lx.game.v2/' + new URL(credentialOrigin || endpoint).origin + '/' + name.toLowerCase()),
          hash: 'SHA-256',
          iterations: 600000,
        },
        k,
        256,
      ),
    );
    return {name,key:hex(bits),manager:false};
  }
  const nickname = (raw: string) =>
    raw.trim().replace(/[Ａ-Ｚａ-ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  async function call<K extends keyof Replies>(
    u: Credentials,
    action: K,
    data: Omit<Action, 'name' | 'key' | 'action' | 'turnstile' | 'trust'> = {},
    interactive: (() => boolean) | undefined = undefined,
  ): Promise<Replies[K]> {
    const target = action === 'publish' ? new URL(routes.cards, endpoint).href : endpoint;
    try {
      const token = !data.login && allowsSession(action) && active?.name === u.name && active.key === u.key
        ? active.token : undefined;
      async function send(proof: { key: string } | { token: string }) {
        const post = (turnstile?: string) => request(target, {
          method: 'POST',
          keepalive: action === 'direct' || action === 'readNotice' || action === 'readNotification',
          redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer',
          body: JSON.stringify({ action, name: u.name, ...data, ...proof,
            trust: 'key' in proof ? u.trust : undefined, turnstile }),
          signal: AbortSignal.timeout(15000),
        });
        const response = await post(interactive?.() ? takeReady?.(checkFor(action)) : undefined);
        if (response.status !== 428 || !human || !interactive?.()) return response;
        // A challenge is a pre-auth rejection. Never replay an ambiguous write.
        const { challenge } = await response.json();
        if (!challenge || challenge.action !== checkFor(action) ||
            typeof challenge.sitekey !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(challenge.sitekey))
          throw Object.assign(Error('验证配置有误，请联系管理员。'), { status: 428 });
        let value: string;
        try {
          value = await human(challenge.sitekey, challenge.action);
          if (!value || !interactive()) throw Error('操作已取消。');
        } catch (err) {
          throw Object.assign(accountError(err), { status: 428 });
        }
        return post(value);
      }
      let res = await send(token ? { token } : { key: u.key });
      // Retry only an explicit pre-auth rejection. A network error may follow a committed write.
      if (token && res.status === 401 && res.headers.get('content-type')?.includes('application/json')) {
        const expired = await res.json();
        if (!expired?.sessionExpired) throw Object.assign(Error(expired.error || '请重新登录'), { status: 401 });
        if (active?.token === token) active = undefined;
        res = await send({ key: u.key });
      }
      if (res.status === 429) throw Object.assign(Error('请求过于频繁，请稍后再试。'), { status: 429 });
      if (res.status >= 500 || res.status === 408) throw Error();
      const result = await res.json();
      if (!res.ok || result.error)
        throw Object.assign(new Error(result.error || '同步失败'), { status: res.status });
      if (
        (action === 'register' || action === 'history') &&
        result.name?.toLowerCase() !== u.name.toLowerCase()
      )
        throw Error();
      if (data.login && typeof result.session === 'string') {
        active = { name: u.name, key: action === 'change' ? data.nextKey! : u.key, token: result.session };
      }
      return result;
    } catch (caught) {
      const e = accountError(caught);
      if (e.status) throw e;
      if (action === 'suggestion') throw Error('未能确认提交结果。内容已保留，请检查网络后再试。');
      throw Object.assign(
        Error(
          navigator.onLine === false
            ? '当前已离线，请联网后再试。'
            : '账号服务连接中断，请检查网络后重试。若刚提交过注册，可用相同昵称和密码登录。',
        ),
        { temporary: true },
      );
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
      return await call(u, action, { login: true }, attached);
    } catch (caught) {
      const error = accountError(caught);
      if (!error.temporary || !attached() || navigator.onLine === false) throw error;
      notify(signup ? '连接中断，正在确认注册结果…' : '连接中断，正在重新登录…');
      await wait();
      if (!attached()) throw error;
      if (!signup) return call(u, action, { login: true }, attached);
      try {
        return await call(u, 'history', { login: true }, attached);
      } catch (caught) {
        const check = accountError(caught);
        if (!attached() || check.status === 429 || check.status === 428 || check.status === 424 || check.status === 422) throw check;
        if (check.temporary) throw error;
      }
      return call(u, action, { login: true }, attached);
    }
  }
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
        await call(player, 'register', {}, active);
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
  return {
    credential,
    restoreAccount,
    nickname,
    call,
    enterAccount,
    registerBatch,
    batchEntries,
    random,
    hex,
  };
}
