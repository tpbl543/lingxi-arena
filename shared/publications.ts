export type PublicationKind = 'notice' | 'release';
export const noticeActions = {
  none: '无按钮',
  group: '加入 QQ 群',
  presence: '在线人数',
  account: '注册 / 登录',
  changelog: '查看更新日志',
};
export type NoticePriority = 'T0' | 'T1';
export type Article = {
  priority?: NoticePriority;
  title: string;
  body: string;
  action?: keyof typeof noticeActions;
  group?: string;
  from?: number;
  until?: number;
  format?: 'markdown';
  // Earlier release revisions are immutable. Read their original fields when opening them.
  intro?: string;
  closing?: string;
};
// Public notices carry the exact version acknowledged by a player. Static
// offline content and release notes have no server-side read marker.
export type NoticeVersion = { id: number; revision: number };
export type PublishedArticle = Article & (
  | NoticeVersion
  | { priority?: undefined; id?: never; revision?: never }
);
export type Edition = {
  id: number;
  kind: PublicationKind;
  revision: number;
  updated: number;
  visible: boolean;
  content: Article;
};
export type IndexEntry = Omit<Edition, 'content'> & Pick<Article, 'title' | 'from' | 'until' | 'priority'>;

export function isKind(value: unknown): value is PublicationKind {
  return value === 'notice' || value === 'release';
}

export function validArticle(kind: PublicationKind, input: unknown): input is Article {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
  const a = input as Article;
  const keys = kind === 'notice' ? ['action', 'group', 'from', 'until', 'priority'] : ['format', 'intro', 'closing'];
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
  if (kind === 'release' && a.format !== undefined)
    return a.format === 'markdown' && a.intro === undefined && a.closing === undefined;
  if (kind === 'release')
    return [a.intro, a.closing].every((t) => t === undefined || (typeof t === 'string' && t.length <= 1000));
  return (
    a.body.length <= 3000 &&
    (a.priority === undefined || a.priority === 'T0' || a.priority === 'T1') &&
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

export function validPublished(kind: PublicationKind, input: unknown): input is PublishedArticle {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
  const article = input as PublishedArticle;
  if (!('id' in article) && !('revision' in article)) return article.priority === undefined && validArticle(kind, input);
  const { id, revision, ...content } = article;
  return (
    kind === 'notice' &&
    typeof id === 'number' && Number.isSafeInteger(id) && id > 0 &&
    typeof revision === 'number' && Number.isSafeInteger(revision) && revision > 0 &&
    validArticle(kind, content)
  );
}

export function inWindow(a: Pick<Article, 'from' | 'until'>, now: number) {
  return (!a.from || now >= a.from) && (!a.until || now < a.until);
}
