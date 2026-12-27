export type Pose = {
  time: number;
  heading: number;
  stride: number;
  speed: number;
  across: number;
  forward: number;
  charge: number;
  strike: number;
  evade: number;
  skill: number;
};
export function approachAngle(from: number, to: number, seconds: number) {
  const diff = to - from;
  return from + Math.atan2(Math.sin(diff), Math.cos(diff)) * (1 - Math.exp(-seconds * 18));
}
export function release(age: number) {
  return age < 0 || age > 0.34
    ? 0
    : age < 0.065
      ? Math.sin(((age / 0.065) * Math.PI) / 2)
      : 0.5 + 0.5 * Math.cos((Math.PI * (age - 0.065)) / 0.275);
}
export function previewHeading(mode: number, time: number) {
  return mode === 0 ? Math.PI / 2 - time * 0.71 : mode === 1 ? Math.PI / 2 : 0.15;
}
export function showcase(time: number, heading: number, mode: number): Pose {
  const cycle = time % 1;
  // Reach full extension at the effect cue. Blend out the wind-up before the loop wraps.
  const impact = (cycle + 0.065) % 1;
  const pull = Math.min(1, Math.max(0, (cycle - 0.52) / 0.345));
  const recover = Math.min(1, (1 - cycle) / 0.135);
  return {
    time,
    heading,
    stride: time * 4 * Math.PI,
    speed: mode === 2 ? 1 : 0,
    across: 0,
    forward: 1,
    charge: mode >= 3 ? (1 - Math.cos(Math.PI * pull * recover)) / 2 : 0,
    strike: mode >= 3 ? release(impact) : 0,
    evade: 0,
    skill: mode - 3,
  };
}
