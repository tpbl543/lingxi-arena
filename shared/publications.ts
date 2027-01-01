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
// Public notices and Markdown releases share a versioned receipt. The static
// offline copy and original, pre-Markdown release archive have no receipt.
export type NoticeVersion = { id: number; revision: number };
export type ReadBatch = { kind: PublicationKind; versions: string[] };
// Leave space for credentials in the 8 KiB profile envelope even with 16-digit IDs.
export const readBatchSize = 180;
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

export const articleLines = 10_000;
// D1 counts the entire record. Leave space for the other columns in both tables.
export const articleBytes = 1_999_000;
const encoder = new TextEncoder();

export function measureArticle(article: Article) {
  const json = JSON.stringify(article);
  const bytes = encoder.encode(json).byteLength;
  const breaks = /\r\n?|\n/g;
  let lines = 1;
  while (breaks.test(article.body)) lines++;
  return { json, bytes, lines, over: bytes > articleBytes || lines > articleLines };
}

export function validArticle(kind: PublicationKind, input: unknown): input is Article {
  return encodeArticle(kind, input) !== undefined;
}

export function encodeArticle(kind: PublicationKind, input: unknown) {
  if (!validFields(kind, input)) return;
  const { json, over } = measureArticle(input);
  if (!over) return json;
}

function validFields(kind: PublicationKind, input: unknown): input is Article {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
  const a = input as Article;
  const keys = kind === 'notice' ? ['action', 'group', 'from', 'until', 'priority'] : ['format', 'intro', 'closing'];
  if (Object.keys(a).some((k) => k !== 'title' && k !== 'body' && !keys.includes(k))) return false;
  if (
    typeof a.title !== 'string' ||
    !a.title.trim() ||
    a.title.length > 100 ||
    typeof a.body !== 'string' ||
    !a.body.trim()
  )
    return false;
  if (kind === 'release' && a.format !== undefined)
    return a.format === 'markdown' && a.intro === undefined && a.closing === undefined;
  if (kind === 'release')
    return [a.intro, a.closing].every((t) => t === undefined || (typeof t === 'string' && t.length <= 1000));
  return (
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
    (kind === 'notice' || content.format === 'markdown') &&
    typeof id === 'number' && Number.isSafeInteger(id) && id > 0 &&
    typeof revision === 'number' && Number.isSafeInteger(revision) && revision > 0 &&
    validArticle(kind, content)
  );
}

export function inWindow(a: Pick<Article, 'from' | 'until'>, now: number) {
  return (!a.from || now >= a.from) && (!a.until || now < a.until);
}
