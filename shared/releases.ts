// Managed installations pin the public key locally. The public URL of a game
// server never exposes this channel or accepts a command to install code.
export type Release = { id: string; rules: number; issued: number; signature: string };
export type ReleaseFile = Release & { payload: string };
export type UpdatePolicy = { paused?: boolean; rollback?: string; check?: number };
export const versionHistoryLimit = 200;
export type HomeStatus = {
  active: string;
  accepting: boolean;
  previous?: string;
  state: 'ready' | 'downloading' | 'starting' | 'failed' | 'rollback';
  draining: number;
  pending: number;
  // Newest first. The target of a failed attempt never becomes the next source.
  history: { at: number; state: HomeStatus['state']; id: string; from?: string }[];
};
export type HeartbeatReply = {
  kick: number[];
  origins: string[];
  target?: Release;
  policy?: UpdatePolicy;
};
export function validBuild(id: unknown): id is string {
  return typeof id === 'string' && /^[a-f0-9]{64}$/.test(id);
}
export function releaseMessage(r: Pick<Release, 'id' | 'rules' | 'issued'>) {
  return ['lingxi-home-1', r.id, r.rules, r.issued].join('\n');
}
export function validHome(h: HomeStatus) {
  const states = ['ready', 'downloading', 'starting', 'failed', 'rollback'];
  return h && typeof h.accepting === 'boolean' && validBuild(h.active) && (h.previous === undefined || validBuild(h.previous)) &&
    states.includes(h.state) && Number.isSafeInteger(h.draining) && h.draining >= 0 &&
    Number.isSafeInteger(h.pending) && h.pending >= 0 && Array.isArray(h.history) && h.history.length <= versionHistoryLimit &&
    h.history.every(e => e && validBuild(e.id) && (e.from === undefined || validBuild(e.from)) &&
      Number.isSafeInteger(e.at) && e.at >= 0 && e.at <= 8640000000000000 - 28800000 && states.includes(e.state));
}
