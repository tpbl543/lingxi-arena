import type { AnimationClip, Group } from 'three';
import { motionProfile } from '../motions';
import { bindCharlotte } from './charlotte';
import { clips } from './clips';
import { bindShell } from './shell';

/** Bind one fresh, static glTF scene. Never called in a live match. */
export function bindActor(scene: Group, id: number, tier: number): AnimationClip[] {
  const profile = motionProfile(id, tier);
  const { nodes, height } = id === 5 ? bindCharlotte(scene, tier) : bindShell(scene, id, profile.gait === 'seated');
  return clips(nodes, height, profile, tier);
}
