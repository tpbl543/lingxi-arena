import { createHash, createPublicKey, verify } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { releaseMessage, validBuild, type Release, type ReleaseFile } from '../../../shared/releases';

export const programID = (source: Buffer) => createHash('sha256').update(source).digest('hex');

export function trustedKeys(key: string) {
  return key.split(',').map(value => {
    const bytes = Buffer.from(value.trim(), 'base64');
    const pub = createPublicKey({ key: bytes, type: 'spki', format: 'der' });
    if (pub.asymmetricKeyType !== 'ed25519' || !pub.export({ type: 'spki', format: 'der' }).equals(bytes))
      throw Error('请配置受信任的 Ed25519 发布公钥');
    return pub;
  });
}

export function verifyTarget(release: Release, key: string) {
  if (!validBuild(release?.id) || !Number.isSafeInteger(release.rules) || release.rules < 1 ||
      !Number.isSafeInteger(release.issued) || release.issued < 1 ||
      typeof release.signature !== 'string' || release.signature.length !== 88)
    throw Error('无效的版本清单');
  const message = Buffer.from(releaseMessage(release));
  const signature = Buffer.from(release.signature, 'base64');
  if (!trustedKeys(key).some(pub => verify(null, message, pub, signature)))
    throw Error('版本签名无效');
}

export function unpack(release: ReleaseFile, key: string) {
  verifyTarget(release, key);
  if (typeof release.payload !== 'string' || release.payload.length > 2000000) throw Error('无效的发布包');
  const source = gunzipSync(Buffer.from(release.payload, 'base64'), { maxOutputLength: 4000000 });
  if (programID(source) !== release.id) throw Error('发布包内容不匹配');
  return source;
}
