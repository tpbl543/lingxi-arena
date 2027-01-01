import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CAST } from '../../shared/powers.ts';
import { grades } from '../../shared/skins.ts';
import { gameArt } from '../../models/tools/assets.ts';
import { siteDir, siteEntry } from '../scripts/site.ts';
import ts from 'typescript';

// A clean checkout has no built site. If there is already a release candidate,
// compare it to the in-memory build without overwriting it.
const { build } = await import('vite');
const result = await build({
  root: fileURLToPath(new URL('../', import.meta.url)),
  logLevel: 'silent',
  build: { write: !fs.existsSync(siteEntry) },
});

// markdown-it uses a .md property. Ignore only parsed JS member names, so paths
// in strings, HTML, attributes and comments still go through the same check.
function withoutMarkdownMembers(html: string) {
  return html.replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi, (_, start, script: string, end) => {
    if (!/\.md\b/i.test(script)) return start + script + end;
    const file = ts.createSourceFile('bundle.js', script, ts.ScriptTarget.Latest);
    const members = new Set<number>();
    function visit(node: ts.Node) {
      if (ts.isPropertyAccessExpression(node) && node.name.text === 'md') members.add(node.name.getStart(file));
      ts.forEachChild(node, visit);
    }
    visit(file);
    return start + script.replace(/\.md\b/g, (text, i) => members.has(i + 1) ? '.parser' : text) + end;
  });
}

// 压缩后的对象展开可能形如 {...Md(x)}，省略号不是文件扩展名。
const projectDocs = /weread\.qq\.com|tieba\.baidu\.com|search\.dangdang\.com|\bdocs\/|(?<!\.)\.md\b/i;
test('发布包检查区分文档路径和压缩后的展开运算符', () => {
  assert.doesNotMatch('garage:{...Md(t.map)}', projectDocs);
  assert.doesNotMatch(withoutMarkdownMembers('<script>e.md=t; parse(e.md,e.md.inline)</script>'), projectDocs);
  assert.match(withoutMarkdownMembers('<script>e.md="README.md"</script>'), projectDocs);
  for (const path of ['README.md', './玩法.MD#技能', 'docs/play.md', '/docs/']) assert.match(path, projectDocs);
});
test('离线包只包含游戏和必要的字体许可，项目文档留在 docs 目录', () => {
  const html = release();
  assert.match(html, /id="font-license"/);
  assert.match(html, /id="settingsPanel"/);
  assert.match(html, /基础操作/);
  assert.match(html, /界面与设定/);
  assert.match(html, /data-guide=/);
  assert.match(html, /常见问题/);
  assert.match(html, /键位设置/);
  assert.match(html, /高级设置/);
  assert.doesNotMatch(html, /原著对照|readingNotes|sourceList|data-action=["']source["']|读者讨论|持有者待核实/);
  assert.doesNotMatch(withoutMarkdownMembers(html), projectDocs);
  for (const card of CAST) {
    assert.ok(!('note' in card || 'book' in card), card.ability);
  }
});

test('全站角色资料不读取浏览器里的旧自定义头像', () => {
  assert.doesNotMatch(release(), /arena-portraits/);
});

function release() {
  return fs.readFileSync(siteEntry, 'utf8');
}
test('Vite 单文件包含完整入口和离线资源', () => {
  const html = release();
  assert.ok(html.includes('id="bootStatus"'));
  assert.ok(!html.includes('/src/main.ts'));
  assert.doesNotMatch(html, /href="\.\/dist\//);
  assert.doesNotMatch(html, /<script\b[^>]*\bsrc=|<link\b[^>]*rel=["']stylesheet|url\(display\.ttf\)/i);
  assert.match(html, /data:font\/ttf;base64,/);
});

test('Pages 静态目录与当前构建一致，排除预览、私有文件和旧资源', () => {
  assert.ok('output' in result);
  const page = result.output.find((asset) => asset.fileName === 'index.html');
  assert.ok(page && page.type === 'asset' && page.source === release(), '请运行 npm run build 更新发布页');

  const art = gameArt();
  const hashes: string[] = [];
  const published = new Map(result.output.map((asset) => ['/' + asset.fileName, asset]));
  for (const [path, { source, slot }] of art) {
    const asset = published.get(path);
    assert.ok(asset?.type === 'asset' && typeof asset.source !== 'string', path);
    assert.ok(fs.readFileSync(source).equals(asset.source), source);
    assert.ok(fs.readFileSync(new URL(path.slice(1), siteDir)).equals(asset.source), path);
    if (slot !== undefined) hashes[slot] = createHash('sha256').update(asset.source).digest('hex').slice(0, 16);
  }
  assert.equal(hashes.length, CAST.length * grades.length);
  for (const hash of hashes) assert.ok(hash && page.source.includes(hash), '模型版本应随内容更新');
  const { id } = JSON.parse(fs.readFileSync(new URL("version.json", siteDir), "utf8"));
  assert.match(id, /^[a-f0-9]{24}$/);
  assert.ok(release().includes('name="arena-release" content="' + id + '"'));
  const copies = ['config.json'];
  assert.deepEqual(fs.readdirSync(siteDir).sort(), ['index.html', 'looks', 'models', 'version.json', ...copies].sort());
  for (const dir of ['looks/', 'models/']) {
    for (const name of fs.readdirSync(new URL(dir, siteDir))) {
      assert.ok(art.has('/' + dir + name), '发布目录包含模型制作文件或未登记资源 ' + name);
    }
  }
  for (const name of copies) {
    assert.deepEqual(fs.readFileSync(new URL(name, siteDir)), fs.readFileSync(new URL('../public/' + name, import.meta.url)));
  }
});
