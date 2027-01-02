import type { NoticePriority, NoticeVersion, PublishedArticle } from '../../shared/publications';

export type Alert = PublishedArticle & NoticeVersion & { priority: NoticePriority };

export function noticeKey(a: NoticeVersion) {
  return a.id + ':' + a.revision;
}

export function hasRead(article: PublishedArticle, read: ReadonlySet<string>) {
  return article.id !== undefined && read.has(noticeKey(article));
}

export function outstanding(notices: PublishedArticle[], read: ReadonlySet<string>, shown?: ReadonlySet<string>) {
  // The publication API returns the configured display order. Preserve that order within each tier.
  return notices.filter((a): a is Alert => !!a.priority && !read.has(noticeKey(a)) &&
    !(a.priority === 'T1' && shown?.has(noticeKey(a))))
    .sort((a, b) => a.priority.localeCompare(b.priority));
}

export function localDay(now = new Date()) {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].join('-');
}

export function popupDue(article: PublishedArticle, read: boolean, lastShown: string, today: string) {
  if (article.priority || !article.id || (read && !article.repeatRead)) return false;
  if (article.popup === 'once') return !lastShown;
  if (article.popup === 'daily') return lastShown !== today;
  return article.popup === 'open';
}

export class ReadingTime {
  readonly duration: number;
  constructor(priority: NoticePriority = 'T0') {
    this.duration = priority === 'T1' ? 1000 : 5000;
  }
  private previous?: number;
  private total = 0;
  get ready() { return this.total > this.duration; }
  pause() { this.previous = undefined; }
  sample(now: number, visible: boolean) {
    // A suspended tab or a sleeping device can resume without an intervening frame.
    if (visible && this.previous !== undefined) this.total += Math.max(0, Math.min(250, now - this.previous));
    this.previous = visible ? now : undefined;
    return this.total;
  }
}
