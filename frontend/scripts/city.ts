import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { cityPage } from './city-page';

const out = process.argv[2] ?? 'frontend/dist/city.html';
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, await cityPage(true));
