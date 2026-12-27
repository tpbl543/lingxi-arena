/** Offline rigging parameters. They only affect the exported poses, never combat timing. */
export type Gesture = 'thrust' | 'sweep' | 'raise' | 'guard' | 'burst';
export type MotionProfile = {
  gait: 'run' | 'glide' | 'seated';
  stride: number;
  swing: number;
  bounce: number;
  /** Actor's leading arm in local X coordinates. */
  lead: -1 | 1;
  attack?: Gesture;
  skills: readonly [Gesture, Gesture, Gesture];
};

export const sides = [-1, 1] as const;
export type Side = (typeof sides)[number];
export type Part =
  | 'Hips' | 'Spine' | 'Head' | 'Skirt' | 'Cape'
  | `${'Thigh' | 'Shin' | 'Foot' | 'UpperArm' | 'Forearm' | 'Hand' | 'Ponytail'}_${'L' | 'R'}`;

export function sideName(side: Side) {
  return side === 1 ? 'L' : 'R';
}
