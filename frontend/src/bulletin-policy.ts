import type { NoticePriority, PublishedArticle } from '../../shared/publications';

export type Alert = Extract<PublishedArticle, { priority: NoticePriority }>;

export function noticeKey(a: Alert) {
  return a.id + ':' + a.revision;
}

export function outstanding(notices: PublishedArticle[], read: ReadonlySet<string>) {
  // The publication API returns newest first. Preserve that order within each tier.
  return notices.filter((a): a is Alert => !!a.priority && !read.has(noticeKey(a)))
    .sort((a, b) => a.priority.localeCompare(b.priority));
}

export function localDay(now = new Date()) {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].join('-');
}

export const readingMs = 5000;
export class ReadingTime {
  private previous?: number;
  private total = 0;
  get ready() { return this.total > readingMs; }
  pause() { this.previous = undefined; }
  sample(now: number, visible: boolean) {
    // A suspended tab or a sleeping device can resume without an intervening frame.
    if (visible && this.previous !== undefined) this.total += Math.max(0, Math.min(250, now - this.previous));
    this.previous = visible ? now : undefined;
    return this.total;
  }
}
