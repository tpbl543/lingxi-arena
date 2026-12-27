import { createReadStream } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { artMime } from '../../models/assets';

export function serveLook(url: string | undefined, res: ServerResponse) {
  const path = url?.split('?', 1)[0];
  if (!path) return false;
  const mime = artMime(path);
  if (!mime) return false;
  res.setHeader('Content-Type', mime);
  createReadStream(new URL('../../gh-pages' + path, import.meta.url))
    .on('error', () => res.writeHead(404).end())
    .pipe(res);
  return true;
}
