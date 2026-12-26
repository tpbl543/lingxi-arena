// Only the published content is public. IDs, visibility and revisions belong to the admin API.
export type PublicationKind = 'notice' | 'release';
export const noticeActions = {
  none: '无按钮',
  group: '加入 QQ 群',
  presence: '在线人数',
  account: '注册 / 登录',
  changelog: '查看更新日志',
};
export type Article = {
  title: string;
  body: string;
  action?: keyof typeof noticeActions;
  group?: string;
  from?: number;
  until?: number;
  intro?: string;
  closing?: string;
};
export type Edition = {
  id: number;
  kind: PublicationKind;
  revision: number;
  updated: number;
  visible: boolean;
  content: Article;
};
export type IndexEntry = Omit<Edition, 'content'> & Pick<Article, 'title' | 'from' | 'until'>;

export function isKind(value: unknown): value is PublicationKind {
  return value === 'notice' || value === 'release';
}

export function validArticle(kind: PublicationKind, input: unknown): input is Article {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
  const a = input as Article;
  const keys = kind === 'notice' ? ['action', 'group', 'from', 'until'] : ['intro', 'closing'];
  if (Object.keys(a).some((k) => k !== 'title' && k !== 'body' && !keys.includes(k))) return false;
  if (
    typeof a.title !== 'string' ||
    !a.title.trim() ||
    a.title.length > 100 ||
    typeof a.body !== 'string' ||
    !a.body.trim() ||
    a.body.length > 12000 ||
    a.body.split('\n').length > 200
  )
    return false;
  if (kind === 'release')
    return [a.intro, a.closing].every((t) => t === undefined || (typeof t === 'string' && t.length <= 1000));
  return (
    a.body.length <= 3000 &&
    typeof a.action === 'string' &&
    Object.hasOwn(noticeActions, a.action) &&
    (a.action === 'group'
      ? typeof a.group === 'string' && /^\d{5,12}$/.test(a.group)
      : a.group === undefined) &&
    [a.from, a.until].every(
      (t) => t === undefined || (Number.isSafeInteger(t) && t > 0 && t < 8640000000000000),
    ) &&
    (!a.from || !a.until || a.from < a.until)
  );
}

export function inWindow(a: Pick<Article, 'from' | 'until'>, now: number) {
  return (!a.from || now >= a.from) && (!a.until || now < a.until);
}
