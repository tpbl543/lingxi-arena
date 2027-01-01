import type { Release } from '../../shared/releases';
import raw from '../dist/home.txt';
import manifest from '../dist/target.txt';

export const target: Release | undefined = JSON.parse(manifest) ?? undefined;
export function download(id: unknown) {
  if (!target || id !== target.id) return new Response(null, { status: 404 });
  return new Response(raw, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } });
}
