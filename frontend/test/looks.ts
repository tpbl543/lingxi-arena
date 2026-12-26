import { readFileSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
export function serveLook(url:string|undefined, res:ServerResponse) {
  if(!url || !/^\/looks\/(\d+\.webp|a\d+-[0-4]\.jpg)$/.test(url))return false;
  res.setHeader('Content-Type',url.endsWith('.webp')?'image/webp':'image/jpeg');
  res.end(readFileSync(new URL('../../gh-pages'+url,import.meta.url)));
  return true;
}
