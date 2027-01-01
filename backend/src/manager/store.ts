import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync, readdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { type HomeStatus, type ReleaseFile, validBuild } from '../../../shared/releases';
import { programID, unpack } from './release';

type Journal = {
  active: string;
  previous?: string;
  issued: number;
  history: HomeStatus['history'];
};

function replace(path: string, bytes: string | Buffer) {
  writeFileSync(path + '.new', bytes, { mode: 0o600, flush: true });
  renameSync(path + '.new', path);
}

// Keep the locally installed bootstrap separate from downloaded programs.
// Recheck the envelope on every load. Never execute a stored path or command.
export function releaseStore(dir: string, initial: string, key: string) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const bootstrap = readFileSync(initial);
  const original = programID(bootstrap);
  const path = join(dir, 'state.json');
  const journal: Journal = existsSync(path)
    ? JSON.parse(readFileSync(path, 'utf8'))
    : { active: original, issued: 0, history: [] };
  function location(id: string) {
    if (!validBuild(id)) throw Error('无效版本');
    return join(dir, id);
  }
  function install(file: ReleaseFile) {
    unpack(file, key);
    if (file.issued < journal.issued) throw Error('过期版本');
    replace(location(file.id) + '.json', JSON.stringify(file));
  }
  function prepare(id: string) {
    const base = location(id);
    if (id === original) {
      replace(base + '.mjs', bootstrap);
      return base + '.mjs';
    }
    const file: ReleaseFile = JSON.parse(readFileSync(base + '.json', 'utf8'));
    if (file.id !== id) throw Error('缓存版本不一致');
    replace(base + '.mjs', unpack(file, key));
    return base + '.mjs';
  }
  function save() { replace(path, JSON.stringify(journal)); }
  function clean(live: Iterable<string>) {
    const keep = new Set([...live, journal.active, journal.previous, original]);
    for (const file of readdirSync(dir)) {
      const id = file.match(/^([a-f0-9]{64})\.(?:json|mjs)$/)?.[1];
      if (id && !keep.has(id)) unlinkSync(join(dir, file));
    }
  }
  return { original, journal, prepare, install, save, clean };
}
