// Managed installations pin the public key locally. The public URL of a game
// server never exposes this channel or accepts a command to install code.
export type Release = { id: string; rules: number; issued: number; signature: string };
export type ReleaseFile = Release & { payload: string };
export type UpdatePolicy = { paused?: boolean; rollback?: string; check?: number };
export type HomeStatus = {
  active: string;
  accepting: boolean;
  previous?: string;
  state: 'ready' | 'downloading' | 'starting' | 'failed' | 'rollback';
  draining: number;
  pending: number;
  history: { at: number; state: HomeStatus['state']; id: string }[];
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
    Number.isSafeInteger(h.pending) && h.pending >= 0 && Array.isArray(h.history) && h.history.length <= 8 &&
    h.history.every(e => e && validBuild(e.id) && Number.isSafeInteger(e.at) && states.includes(e.state));
}
