import type { Release } from '../../shared/releases';
import manifest from '../dist/target.txt';

export const target: Release | undefined = JSON.parse(manifest) ?? undefined;
