import { publicationBody } from '../../shared/publication-markdown';
import { inWindow, validPublished, type PublishedArticle, type PublicationKind } from '../../shared/publications';
import { current, endpoints } from './config';

const fallback: Record<PublicationKind, PublishedArticle[]> = import.meta.env.ARENA_OFFLINE;
const latest: Partial<Record<PublicationKind, PublishedArticle[]>> = {};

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
  try {
    const response = await fetch(url + '?publications=' + kind, {
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(2800),
    });
    if (!response.ok) throw Error();
    const data = checked(kind, await response.json());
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
