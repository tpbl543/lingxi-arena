import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { rules } from '../../shared/simulation/version';
import { releaseMessage, type ReleaseFile } from '../../shared/releases';
import { programID } from '../src/manager/release';

const path = process.env.ARENA_SIGNING_KEY || join(homedir(), '.config/lingxi-arena/release.pem');
if (process.argv.includes('--init')) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const key = generateKeyPairSync('ed25519').privateKey;
  writeFileSync(path, key.export({ format: 'pem', type: 'pkcs8' }), { flag: 'wx', mode: 0o600 });
}
const key = createPrivateKey(readFileSync(path));
if (key.asymmetricKeyType !== 'ed25519') throw Error('需要 Ed25519 发布密钥');
console.log('GAME_UPDATE_KEY=' + createPublicKey(key).export({ format: 'der', type: 'spki' }).toString('base64'));
if (!process.argv.includes('--init') && !process.argv.includes('--public')) {
  const source = readFileSync(new URL('../dist/game.mjs', import.meta.url));
  const info = { id: programID(source), rules, issued: Date.now() };
  const release: ReleaseFile = {
    ...info,
    signature: sign(null, Buffer.from(releaseMessage(info)), key).toString('base64'),
    payload: gzipSync(source).toString('base64'),
  };
  writeFileSync(new URL('../dist/release.json', import.meta.url), JSON.stringify(release));
  console.log('已签名', info.id);
}
