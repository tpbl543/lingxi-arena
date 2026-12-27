import { AnimationClip, AnimationMixer, type KeyframeTrack, type Object3D } from 'three';
import type { Pose } from './pose';

export const clipNames = ['idle', 'run', 'attack', 'skill1', 'skill2', 'skill3', 'evade'] as const;
export type ClipName = (typeof clipNames)[number];

const lowerBody = (track: KeyframeTrack) => /^(Hips|Skirt|(Thigh|Shin|Foot)_[LR])\./.test(track.name);

// Take the left and right support poses from the same outfit's run cycle.
// Shortening the swing towards these poses retains the inward leg movement,
// including translation tracks on wide stances and skirts.
function planted(track: KeyframeTrack, duration: number) {
  const values = new Float32Array(track.getValueSize());
  const sample = track.InterpolantFactoryMethodLinear(values);
  sample.evaluate(duration * (track.name.includes('_R.') ? .75 : .25));
  const result = track.clone();
  result.times = new Float32Array([0]);
  result.values = values.slice();
  if (track.name === 'Hips.position') {
    sample.evaluate(duration * .75);
    for (let i = 0; i < 3; i++) result.values[i] = (result.values[i] + values[i]) / 2;
  }
  return result;
}

export function createPlayer(root: Object3D, clips: AnimationClip[]) {
  const mixer = new AnimationMixer(root);
  function layer(name: string, duration: number, tracks: KeyframeTrack[]) {
    return mixer.clipAction(new AnimationClip(name, duration, tracks)).play();
  }
  const layers = clipNames.map((name) => {
    const clip = clips.find((c) => c.name === name);
    if (!clip || !clip.tracks.length || !(clip.duration > 0)) throw Error('缺少动作 ' + name);
    const { tracks, duration } = clip;
    const legs = tracks.filter(lowerBody);
    return {
      duration,
      lower: layer(name + '-lower', duration, legs),
      upper: layer(name + '-upper', duration, tracks.filter((track) => !lowerBody(track))),
      plant: name === 'run' ? layer('support', duration, legs.map((track) => planted(track, duration))) : undefined,
    };
  });
  // A model is shared across the battle. Sample from absolute simulation time for
  // every draw, so two fighters with the same outfit can move independently.
  function apply(pose: Pose) {
    const evade = Math.sin(pose.evade * Math.PI) ** 2;
    const free = 1 - evade;
    const cast = Math.max(pose.strike, pose.charge) * free;
    const base = free - cast;
    const attack = pose.skill >= 0 && pose.skill < 3 ? pose.skill + 3 : 2;
    const reach = (pose.reach ?? 1) * (1 - .22 * Math.abs(pose.across));
    const swing = pose.speed * reach;
    for (let i = 0; i < layers.length; i++) {
      const { upper, lower, plant, duration } = layers[i];
      // Upper-body casts replace the arm swing. The legs and pelvis carry
      // on through the same step, even at full charge or on the impact frame.
      let upperWeight = 0, lowerWeight = 0;
      if (i === 0) {
        upperWeight = base * (1 - swing);
        lowerWeight = base * (1 - pose.speed);
      } else if (plant) {
        upperWeight = base * swing;
        lowerWeight = free * swing;
        plant.setEffectiveWeight(free * (pose.speed - swing));
      } else if (i === attack) {
        upperWeight = cast;
        lowerWeight = cast * (1 - pose.speed);
      } else if (i === 6) {
        upperWeight = lowerWeight = evade;
      }
      upper.setEffectiveWeight(upperWeight);
      lower.setEffectiveWeight(lowerWeight);
      if (!upperWeight && !lowerWeight) continue;
      let time: number;
      if (i === 0) time = pose.time % duration;
      else if (i === 1) {
        const phase = pose.stride / (2 * Math.PI);
        time = (phase - Math.floor(phase)) * duration;
      } else if (i === 6) time = duration * (1 - pose.evade);
      else if (pose.strike > 0) {
        const age = pose.releaseAge ?? 0.065;
        // Strike after the wind-up, then play the authored recovery.
        const phase = age < 0.065 ? 1 / 3 + age / 0.065 / 6 : 0.5 + 0.5 * Math.min(1, (age - 0.065) / 0.275);
        time = duration * phase;
      } else time = (duration * pose.charge) / 3;
      upper.time = lower.time = time;
    }
    mixer.update(0);
  }
  return {
    apply,
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
    },
  };
}
