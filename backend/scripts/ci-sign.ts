// Run in a separate step with Node built-ins only. Never persist the Actions private key.
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { rules } from '../../shared/simulation/version.ts';
import { releaseMessage, type Release } from '../../shared/releases.ts';

const source = readFileSync('backend/dist/game.mjs');
const id = createHash('sha256').update(source).digest('hex');
const original = 'MCowBQYDK2VwAyEA5ywkWb4vSP1AmK38xhbEaM9KjNwjNM2COu334rfs6N0=';
const trusted = process.env.ARENA_TRUSTED_CI_KEY;
const previous: Release | null = JSON.parse(process.env.ARENA_SIGNED_TARGET || 'null');
let target: Release;
let key: string;
if (!trusted && previous?.id === id && previous.rules === rules) {
  target = previous;
  key = original;
} else {
  if (!trusted) throw Error('请服主先安装并确认 Actions 公钥，禁止向家庭服发送未受信任的版本');
  const privateKey = createPrivateKey(process.env.ARENA_CI_SIGNING_KEY || '');
  key = createPublicKey(privateKey).export({type:'spki', format:'der'}).toString('base64');
  if (key !== trusted) throw Error('Actions 公钥与家庭服确认值不符');
  const info = {id, rules, issued:Date.now()};
  target = {...info, signature:sign(null, Buffer.from(releaseMessage(info)), privateKey).toString('base64')};
}
const pub = createPublicKey({key:Buffer.from(key,'base64'),type:'spki',format:'der'});
if (pub.asymmetricKeyType !== 'ed25519' ||
    !verify(null, Buffer.from(releaseMessage(target)), pub, Buffer.from(target.signature,'base64')))
  throw Error('家庭服发布包签名验证失败');
writeFileSync('backend/dist/release.json', JSON.stringify({...target,payload:gzipSync(source).toString('base64')}));
console.log('家庭服签名已验证', id);
