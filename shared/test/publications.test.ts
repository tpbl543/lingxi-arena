import { test } from 'node:test';
import assert from 'node:assert/strict';
import { articleBytes, measureArticle, validArticle, validPublished } from '../publications.ts';
import { allowsSession } from '../accounts.ts';

const basic = { title: '维护', body: '即将更新', action: 'none' } as const;
const key = { id: 7, revision: 2 };

test('全服通知和 Markdown 日志可携带已读版本，历史存档和管理端正文不写入标识', () => {
  const release = { title: '更新', body: '修正问题' };
  assert.ok(validPublished('notice', basic));
  assert.ok(validPublished('release', release));
  assert.ok(validPublished('notice', { ...basic, ...key }));
  assert.equal(validArticle('notice', { ...basic, ...key }), false);
  for (const version of [{ id: 1 }, { revision: 1 }, { id: -1, revision: 1 }, { id: 1, revision: 0 }]) {
    assert.equal(validPublished('notice', { ...basic, ...version }), false);
  }
  assert.equal(validPublished('release', { ...release, ...key }), false);
  assert.ok(validPublished('release', { ...release, format: 'markdown', ...key }));
  assert.equal(validArticle('release', { ...release, format: 'markdown', ...key }), false);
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

test('正文计入空行，换行符 LF、CRLF 和 CR 均只算一行', () => {
  const body = '说明\r\n' + '\r'.repeat(4998) + '段落' + '\n'.repeat(5000);
  for (const kind of ['notice', 'release'] as const) {
    const article = { title: '标题', body, ...(kind === 'notice' ? { action: 'none' } : { format: 'markdown' }) };
    assert.ok(validArticle(kind, article));
    assert.equal(validArticle(kind, { ...article, body: body + '\n' }), false);
  }
});

test('容量按完整 JSON 的 UTF-8 字节计算，包含转义、标题和通知字段，不计公开版本标识', () => {
  const article = { ...basic, body: '汉字🌱"\\\n'.repeat(9999), priority: 'T1' } as const;
  const bytes = Buffer.byteLength(JSON.stringify(article));
  assert.equal(measureArticle(article).bytes, bytes);
  const full = { ...article, body: article.body + 'a'.repeat(articleBytes - bytes) };
  assert.ok(validPublished('notice', { ...full, ...key }));
  assert.equal(validArticle('notice', { ...full, title: full.title + 'a' }), false);
});

test('投票选项、自动弹窗和文本复制的字段只在对应类型生效', () => {
  const poll = { ...basic, action:'poll', options:['一','二'], popup:'once', repeatRead:true };
  assert.ok(validArticle('notice', poll));
  for (const options of [[], ['一'], ['一','一'], ['一',' '], ['一','二\n三'], ['一','四'.repeat(61)]])
    assert.ok(!validArticle('notice', { ...poll, options }));
  for (const invalid of [{ action:'none' }, { priority:'T1' }, { popup:'off' }, { popup:'toString' }])
    assert.ok(!validArticle('notice', { ...poll, ...invalid }));
  assert.ok(validArticle('notice',{ ...basic, action:'copy', copy:'链接' }));
  assert.ok(!validArticle('notice',{ ...basic, copy:'链接' }));
});
