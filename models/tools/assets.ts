import { fileURLToPath } from 'node:url';
import { artMime } from '../assets';
import { CAST } from '../../shared/powers';
import { grades, skinIndex } from '../../shared/skins';

// Do not glob models/. Only runtime files named by the roster may be published.
export function gameArt() {
  const files = new Map<string, { source: string; mime: string; slot?: number }>();
  function add(dir: string, name: string, slot?: number) {
    const path = (slot === undefined ? '/looks/' : '/models/') + name;
    const mime = artMime(path);
    if (!mime || files.has(path)) throw Error('角色资源路径无效或重复 ' + path);
    const source = fileURLToPath(new URL('../' + dir + '/' + name, import.meta.url));
    files.set(path, { source, mime, slot });
  }
  for (const { alias, p } of CAST) {
    const id = skinIndex(p);
    const folder = 'characters/' + String(id).padStart(2, '0') + '-' + alias;
    for (const tier of grades.keys()) {
      const key = 'a' + id + '-' + tier;
      add(folder, key + '.jpg');
      add(folder, key + '.glb', id * grades.length + tier);
    }
    add(folder, id + '.webp');
    add(folder, 32 + id + '.webp');
  }
  for (let sheet = 25; sheet < 32; sheet++) add('shared', sheet + '.webp');
  return files;
}
