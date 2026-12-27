// Bake clips with the browser's native image codecs. All requests stay inside Playwright.
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CAST } from '../../shared/powers';
import { grades, skinIndex } from '../../shared/skins';

const [source, output, ...keys] = process.argv.slice(2);
if (!source || !output || resolve(source) === resolve(output))
  throw Error('用法：node --import tsx models/tools/animate.ts 静态GLB目录 新输出目录 [a0-0 a5-4 ...]');
const jobs = CAST.flatMap(({ p }) => {
  const id = skinIndex(p);
  return grades.map((_, tier) => ({ id, tier, key: 'a' + id + '-' + tier }));
}).filter(({ key }) => !keys.length || keys.includes(key));
if (!jobs.length || (keys.length && jobs.length !== keys.length)) throw Error('角色档位无效或重复');
await mkdir(output, { recursive: true });
const bundle = await build({
  entryPoints: [fileURLToPath(new URL('bind-scene.ts', import.meta.url))],
  bundle: true,
  write: false,
  platform: 'browser',
  target: 'es2022',
});
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
try {
  const page = await browser.newPage();
  page.on('console', (m) => {
    if (m.type() === 'warning' || m.type() === 'error') console.warn(m.text());
  });
  let bytes: Buffer | undefined;
  let input: Buffer | undefined;
  await page.route('**/*', async (route) => {
    const req = route.request();
    if (req.url() === 'http://localhost/')
      return route.fulfill({ body: '<!doctype html><title>模型动作导出</title>', contentType: 'text/html' });
    if (req.url() === 'http://localhost/static.glb' && input)
      return route.fulfill({ body: input, contentType: 'model/gltf-binary' });
    if (req.url() === 'http://localhost/animated.glb' && req.method() === 'POST') {
      bytes = req.postDataBuffer() ?? undefined;
      return route.fulfill({ body: 'ok' });
    }
    return route.abort();
  });
  await page.goto('http://localhost/');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  for (const { id, tier, key } of jobs) {
    input = await readFile(resolve(source, key + '.glb'));
    bytes = undefined;
    const size = await page.evaluate(([id, tier]) => window.bakeActor(id, tier), [id, tier]);
    const result: Buffer | undefined = getResult();
    if (!result || result.length !== size) throw Error('写入不完整 ' + key);
    await writeFile(resolve(output, key + '.glb'), result, { flag: 'wx' });
    console.log(key, size);
  }
  function getResult() {
    return bytes;
  }
} finally {
  await browser.close();
}
