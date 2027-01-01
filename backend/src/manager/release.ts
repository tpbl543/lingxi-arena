import { createHash, createPublicKey, verify } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { releaseMessage, validBuild, type Release, type ReleaseFile } from '../../../shared/releases';

export const programID = (source: Buffer) => createHash('sha256').update(source).digest('hex');

export function verifyTarget(release: Release, key: string) {
  if (!validBuild(release?.id) || !Number.isSafeInteger(release.rules) || release.rules < 1 ||
      !Number.isSafeInteger(release.issued) || release.issued < 1 ||
      typeof release.signature !== 'string' || release.signature.length !== 88)
    throw Error('无效的版本清单');
  const publicKey = createPublicKey({ type: 'spki', format: 'der', key: Buffer.from(key, 'base64') });
  if (publicKey.asymmetricKeyType !== 'ed25519' ||
      !verify(null, Buffer.from(releaseMessage(release)), publicKey, Buffer.from(release.signature, 'base64')))
    throw Error('版本签名无效');
}

export function unpack(release: ReleaseFile, key: string) {
  verifyTarget(release, key);
  if (typeof release.payload !== 'string' || release.payload.length > 2000000) throw Error('无效的发布包');
  const source = gunzipSync(Buffer.from(release.payload, 'base64'), { maxOutputLength: 4000000 });
  if (programID(source) !== release.id) throw Error('发布包内容不匹配');
  return source;
}
