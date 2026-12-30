import { bombRules } from '../battle.ts';
import type { Dispatch, State, Parcel } from './match.ts';
import { floor, local, offices, rules } from './map.ts';
import { worldSize as W } from '../world.ts';

// Only the simulation and its private checkpoints retain routes, intentions and original parcel identities.
export function dispatchView(b: Dispatch, slot: number) {
  const team = b.fighters[slot].team;
  const { parcels, players, pairs, initial, fuse, seconds } = b.post;
  const view = parcels
    .map((p) => {
      const known = p.team === team || p.site >= 0;
      const owner = known ? p.owner : -1;
      const masked: Parcel = {
        x: known ? p.x : local(p),
        y: p.y,
        owner,
        real: known && p.real,
        team: p.team,
        site: p.site,
        label: p.site >= 0 ? p.label : '',
        transit: known && p.transit,
        wait: 0,
        trail: [],
        back: [],
        blocked: known ? p.blocked : -1,
        release: known ? p.release : 0,
      };
      return masked;
    })
    .sort((a, z) => a.x - z.x || a.y - z.y);
  const post: State = {
    parcels: view,
    pairs: structuredClone(pairs),
    initial,
    fuse,
    seconds,
    players: players.map((s, i) => ({
      used: i === slot && s.used,
      gateAt: i === slot ? s.gateAt : 0,
      refuse: i === slot && s.refuse,
      protectedUntil: 0,
      latch: false,
      act: '',
      mark: { x: 0, y: 0 },
      fakeAt: 0,
      manual: false,
      skip: false,
      rewarded: false,
    })),
  };
  // No separate true signal when all that the viewer knows is a set of identical dots.
  const bomb = view.find((p) => p.real) ?? {
    x: 0,
    y: 0,
    owner: -1,
    team: 1 - team,
    real: false,
    site: -1,
    label: '',
    transit: false,
    trail: [],
    back: [],
    wait: 0,
    blocked: -1,
    release: 0,
  };
  return { post, bomb };
}
export function validDispatch(p: State | undefined, count: number) {
  const point = (v: { x: number; y: number }) =>
    v && Number.isFinite(v.x) && Number.isFinite(v.y) && local(v) >= 0 && local(v) <= W && v.y >= 0 && v.y <= W;
  return (
    !!p &&
    Number.isFinite(p.seconds) &&
    p.seconds >= 0 &&
    p.seconds <= bombRules.round &&
    Number.isFinite(p.fuse) &&
    p.fuse >= 0 &&
    p.fuse <= rules.fuse &&
    Number.isInteger(p.initial) &&
    !!offices[p.initial] &&
    Array.isArray(p.players) &&
    p.players.length === count &&
    p.players.every((v) => v && typeof v.used === 'boolean' && Number.isFinite(v.gateAt)) &&
    Array.isArray(p.pairs) &&
    p.pairs.length === (count === 6 ? 4 : 6) &&
    p.pairs.every(
      (pair) => Array.isArray(pair) && pair.length === 2 && pair.every((v, i) => point(v) && floor(v) === i),
    ) &&
    Array.isArray(p.parcels) &&
    p.parcels.length > 0 &&
    p.parcels.length <= count + 1 &&
    p.parcels.every(
      (v) =>
        point(v) &&
        (v.owner === null || (Number.isInteger(v.owner) && v.owner >= -1 && v.owner < count)) &&
        Number.isInteger(v.site) &&
        v.site >= -1 &&
        v.site < offices.length &&
        (v.team === 0 || v.team === 1) &&
        typeof v.real === 'boolean' &&
        typeof v.transit === 'boolean' &&
        typeof v.label === 'string' &&
        Number.isFinite(v.wait) &&
        Number.isFinite(v.release) &&
        Number.isInteger(v.blocked) &&
        Array.isArray(v.trail) &&
        v.trail.every(point) &&
        Array.isArray(v.back) &&
        v.back.every(point),
    )
  );
}
