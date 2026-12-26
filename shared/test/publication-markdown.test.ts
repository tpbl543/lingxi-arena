import assert from 'node:assert/strict';
import test from 'node:test';
import { articleMarkup, publicationBody } from '../publication-markdown';

test('通知与更新日志使用相同的 Markdown 块和安全链接', () => {
  const body = '## 本周调整\n\n- **增强**\n- *削弱*\n\n> [详情](https://example.org)\n\n```\n<a>\n```';
  const html = publicationBody('notice', body);
  assert.equal(articleMarkup('release', { body }), html);
  assert.match(html, /<h2 data-line="0">本周调整/);
  assert.match(html, /<li data-line="2"><strong>增强/);
  assert.match(html, /<em>削弱/);
  assert.match(html, /rel="noopener noreferrer"/);
  assert.match(html, /&lt;a&gt;/);
});
test('发布内容和开场白、结语不嵌入外链图片、原始标签或非 HTTPS 跳转', () => {
  const text = '<img src=x onerror=alert(1)> ![x](https://example.org/p) [x](javascript:alert(1)) [x](/admin/)';
  const html = articleMarkup('release', { intro:text, body:text, closing:text });
  assert.doesNotMatch(html, /<(?:img|a|script)\b/i);
  assert.match(html, /&lt;img/);
});
test('逐行日志自动编号，手动分段和列表保留排版', () => {
  assert.match(publicationBody('release', '甲\n乙'), /^<ol><li>/);
  assert.doesNotMatch(publicationBody('release', '甲\n\n乙'), /<ol>/);
  assert.match(publicationBody('release', '- 甲\n- 乙'), /^<ul/);
});
