import { createHash } from 'node:crypto';

export const programID = (source: Uint8Array) => createHash('sha256').update(source).digest('hex');
