import { createReadStream } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { artMime } from '../../models/assets';
import { siteDir } from '../scripts/site';

export function serveLook(url: string | undefined, res: ServerResponse) {
  const path = url?.split('?', 1)[0];
  if (!path) return false;
  const mime = artMime(path);
  if (!mime) return false;
  res.setHeader('Content-Type', mime);
  createReadStream(new URL(path.slice(1), siteDir))
    .on('error', () => res.writeHead(404).end())
    .pipe(res);
  return true;
}
