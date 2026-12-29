import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validArticle, validPublished } from '../publications.ts';
import { allowsSession } from '../accounts.ts';

const basic = { title: '维护', body: '即将更新', action: 'none' };
const key = { id: 7, revision: 2 };

test('基础通知可携带已读版本，更新日志和管理端正文不能写入标识', () => {
  const release = { title: '更新', body: '修正问题' };
  assert.ok(validPublished('notice', basic));
  assert.ok(validPublished('release', release));
  assert.ok(validPublished('notice', { ...basic, ...key }));
  assert.equal(validArticle('notice', { ...basic, ...key }), false);
  for (const version of [{ id: 1 }, { revision: 1 }, { id: -1, revision: 1 }, { id: 1, revision: 0 }]) {
    assert.equal(validPublished('notice', { ...basic, ...version }), false);
  }
  assert.equal(validPublished('release', { ...release, ...key }), false);
  assert.equal(validArticle('release', { ...release, priority: 'T0' }), false);
  assert.equal(validArticle('notice', { ...basic, priority: 'T0', ...key }), false);
});

test('仅接受 T0、T1 公告，公开版本号必须为正安全整数', () => {
  for (const priority of ['T0', 'T1']) {
    const content = { ...basic, priority };
    assert.ok(validArticle('notice', content));
    assert.ok(validPublished('notice', { ...content, ...key }));
    assert.equal(validPublished('notice', content), false);
    assert.equal(validPublished('notice', { ...content, ...key, visible: true }), false);
    for (const n of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, '1', null, undefined]) {
      assert.equal(validPublished('notice', { ...content, ...key, id: n }), false);
      assert.equal(validPublished('notice', { ...content, ...key, revision: n }), false);
    }
  }
  for (const priority of ['T2', '', 't0', null, 0]) {
    assert.equal(validArticle('notice', { ...basic, priority }), false);
    assert.equal(validPublished('notice', { ...basic, priority, ...key }), false);
  }
  assert.ok(allowsSession('noticeReads'));
  assert.ok(allowsSession('readNotice'));
});
