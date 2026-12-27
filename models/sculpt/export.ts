import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { CAST, CHARLOTTE } from '../../shared/powers';
import { grades, skinFor, skinIndex } from '../../shared/skins';
import { gameArt } from '../tools/assets';
import type { SculptJob } from './scene';

function jobs(keys: string[]): SculptJob[] {
  const all = CAST.flatMap(({ alias, p }) => grades.map((_, tier) => {
    const id = skinIndex(p), skin = skinFor(p, tier)!.name;
    return { id, tier, alias, skin, key: 'a' + id + '-' + tier, segmented: p === CHARLOTTE };
  }));
  if (!keys.length) return all;
  return [...new Set(keys)].map(key => {
    const job = all.find(j => j.key === key);
    if (!job) throw Error('未知皮肤 ' + key);
    return job;
  });
}

async function main() {
  const [dir, ...keys] = process.argv.slice(2);
  if (!dir) throw Error('请指定新目录。用法 node --import tsx models/sculpt/export.ts 输出目录 [a0-0 a5-4 ...]');
  const tasks = jobs(keys);
  const output = resolve(dir);
  const files = gameArt();
  const bundle = await build({
    entryPoints: [join(import.meta.dirname, 'scene.ts')],
    write: false, bundle: true, target: 'es2022',
  });
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  try {
    await mkdir(output);
    const page = await browser.newPage();
    let result: Buffer | null = null;
    // Intercept the virtual origin in Playwright. No server, arbitrary file
    // reads, real network requests or writable HTTP endpoints are needed.
    await page.route('**/*', route => {
      const request = route.request();
      const { origin, pathname } = new URL(request.url());
      if (origin !== 'https://sculpt.invalid') return route.abort();
      if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
      if (pathname === '/output' && request.method() === 'POST') {
        result = request.postDataBuffer();
        return route.fulfill({ status: 204 });
      }
      const file = files.get(pathname);
      if (!file || file.slot !== undefined) return route.abort();
      return route.fulfill({ path: file.source, contentType: file.mime });
    });
    await page.goto('https://sculpt.invalid/');
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    const getResult = (): Buffer | null => result;
    for (const job of tasks) {
      result = null;
      const length = await page.evaluate(input => window.makeStatic(input), job);
      const glb = getResult();
      if (!glb || glb.length !== length || glb.toString('ascii', 0, 4) !== 'glTF' || glb.readUInt32LE(8) !== length) {
        throw Error('模型导出不完整 ' + job.key);
      }
      await writeFile(join(output, job.key + '.glb'), glb, { flag: 'wx' });
      console.log(job.key, job.alias, job.skin, length);
    }
  } finally {
    await browser.close();
  }
}

void main();
