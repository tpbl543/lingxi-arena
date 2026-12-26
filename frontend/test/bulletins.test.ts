import assert from 'node:assert/strict';
import { test } from 'node:test';
import { offlinePublications } from '../scripts/offline-publications';
import { inWindow } from '../../shared/publications';

test('周末约战及双旦活动按北京时间结束，保留常驻模式与更新日志入口', () => {
  const seed = offlinePublications();
  const latest = (date: string) => seed.notice.find(a => inWindow(a,Date.parse(date + '+08:00')))!;
  assert.match(latest('2026-12-27T21:59:59').body, /周末约战/);
  assert.doesNotMatch(latest('2026-12-27T22:00:00').body, /周末约战/);
  assert.match(latest('2027-01-03T23:59:59').body, /星雪结晶/);
  const after = latest('2027-01-04T00:00:00');
  assert.doesNotMatch(after.title + after.body, /双旦|零点列车|星雪结晶|周末约战/);
  assert.match(after.body, /金币争夺战/);
  assert.equal(after.action, 'changelog');
});
