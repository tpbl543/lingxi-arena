import { publicationBody } from '../../shared/publication-markdown';
import { inWindow, validPublished, type PublishedArticle, type PublicationKind } from '../../shared/publications';
import { current, endpoints } from './config';

const fallback: Record<PublicationKind, PublishedArticle[]> = import.meta.env.ARENA_OFFLINE;
const latest: Partial<Record<PublicationKind, PublishedArticle[]>> = {};

let versions: string[] = [];
export function releaseVersions(): readonly string[] { return versions; }

function checked(kind: PublicationKind, raw: unknown): PublishedArticle[] {
  if (!Array.isArray(raw) || !raw.every((a) => validPublished(kind, a))) throw Error('内容不完整');
  return raw;
}

const pending = new Map<PublicationKind, Promise<boolean>>();
export function loadPublications(kind: PublicationKind) {
  const running = pending.get(kind);
  if (running) return running;
  const next = refresh(kind).finally(() => pending.delete(kind));
  pending.set(kind, next);
  return next;
}

async function refresh(kind: PublicationKind) {
  const url = endpoints.profile;
  if (!url) return false;
  const key = 'lx.publications.' + current + '/' + kind;
  const controller = new AbortController();
  // Keep the offline fallback fast but allow large responses to finish downloading.
  let timer = window.setTimeout(() => controller.abort(), 2800);
  try {
    const query = kind === 'notice' ? 'notice&inbox' : 'release';
    const response = await fetch(url + '?publications=' + query, {
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!response.ok) throw Error();
    clearTimeout(timer);
    timer = window.setTimeout(() => controller.abort(), 30000);
    const raw = await response.json();
    const data = checked(kind, kind === 'notice' ? raw.notices : raw);
    if (kind === 'notice') {
      if (!Array.isArray(raw.releases) || !raw.releases.every((id: unknown) =>
        typeof id === 'string' && /^[1-9]\d*:[1-9]\d*$/.test(id))) throw Error('更新日志版本无效');
      versions = raw.releases;
    }
    latest[kind] = data;
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch {
      /* In-memory copy still works. */
    }
    return true;
  } catch {
    if (latest[kind]) return false;
    try {
      // Do not interrupt offline practice with an old, possibly revoked notice.
      latest[kind] = checked(kind, JSON.parse(localStorage.getItem(key) ?? 'null')).filter(a => !a.priority);
    } catch {
      /* Fresh offline install. */
    }
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export function bulletins() {
  const now = Date.now();
  return (latest.notice ?? fallback.notice).filter((a) => inWindow(a, now)).reverse();
}

export function releases() {
  return latest.release ?? fallback.release;
}

export function noticeBody(body: string) {
  return publicationBody('notice', body);
}

export function noticeExcerpt(body: string) {
  const text = document.createElement('div');
  text.innerHTML = noticeBody(body.slice(0, 2048));
  return text.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

// Keep links and Markdown actions in the reader. The whole preview is one tap target.
export function noticeCard(article: PublishedArticle, open: (article: PublishedArticle) => void) {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'noticeCard';
  card.setAttribute('aria-haspopup', 'dialog');
  card.innerHTML = '<strong></strong><span></span><b>查看详情<svg aria-hidden="true"><use href="#arrow"/></svg></b>';
  card.querySelector('strong')!.textContent = article.title;
  card.querySelector('span')!.textContent = noticeExcerpt(article.body);
  card.onclick = () => open(article);
  return card;
}
