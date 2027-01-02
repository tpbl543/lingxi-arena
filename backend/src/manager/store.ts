import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync, readdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { type HomeStatus, validBuild } from '../../../shared/releases';
import { programID } from './release';

type Journal = {
  active: string;
  history: HomeStatus['history'];
};

function replace(path: string, bytes: string | Uint8Array) {
  writeFileSync(path + '.new', bytes, { mode: 0o600, flush: true });
  renameSync(path + '.new', path);
}

export function releaseStore(dir: string, initial: string) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const bootstrap = readFileSync(initial);
  const original = programID(bootstrap);
  const path = join(dir, 'state.json');
  const saved: Journal = existsSync(path)
    ? JSON.parse(readFileSync(path, 'utf8'))
    : { active: original, history: [] };
  const journal: Journal = { active: saved.active, history: saved.history };
  function location(id: string) {
    if (!validBuild(id)) throw Error('无效版本');
    return join(dir, id);
  }
  function install(id: string, source: Uint8Array) {
    if (programID(source) !== id) throw Error('本机构建与发布版本不一致');
    replace(location(id) + '.mjs', source);
  }
  function prepare(id: string) {
    const path = location(id) + '.mjs';
    if (id === original) replace(path, bootstrap);
    else if (programID(readFileSync(path)) !== id) throw Error('本机缓存已损坏');
    return path;
  }
  function save() { replace(path, JSON.stringify(journal)); }
  function clean(live: Iterable<string>) {
    const keep = new Set([...live, journal.active]);
    for (const file of readdirSync(dir)) {
      const id = file.match(/^([a-f0-9]{64})\.mjs$/)?.[1];
      if (id && !keep.has(id)) unlinkSync(join(dir, file));
    }
  }
  return { original, journal, prepare, install, save, clean };
}
