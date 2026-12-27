import * as T from 'three';
import { stop, smooth, solidRig, type P, type Paint, type SolidRig, type Motion } from './solid-rig';
import { charlotteHead } from './charlotte-head';
import { starCostume } from './charlotte-star';
import { dayCostume } from './charlotte-dress';
const { max, sin, cos } = Math;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export type Dress = ReturnType<typeof createDress>;
function createDress({ group, pelvis, surface, legs }: SolidRig) {
  const skirts = group(pelvis);
  const drapes: { m: T.Mesh; base: Float32Array }[] = [];
  function drape(p: Paint, shape: (u: number, t: number) => P, n = 108, h = 20) {
    const m = surface(skirts, p, n, h, shape);
    drapes.push({ m, base: new Float32Array(m.geometry.getAttribute('position').array) });
    return m;
  }
  function drapeLegs(run: number, phase: number) {
    const dz = legs.map((l) => l.lower.position.z);
    for (const { m, base } of drapes) {
      const attr = m.geometry.getAttribute('position');
      for (let i = 0; i < attr.count; i++) {
        const x = base[i * 3],
          y = base[i * 3 + 1],
          z = base[i * 3 + 2],
          w = stop((0.253 - y) / 0.904);
        const knee = mix(dz[0], dz[1], smooth(0.5 + 2.7 * x));
        const front = stop(z * 3),
          back = stop(-z * 3),
          flare = max(0, knee - 0.3) * front;
        attr.setXYZ(
          i,
          x + w * w * (0.032 * run * sin(phase - 0.35) + 0.033 * x * run),
          y + w * w * (flare * 0.355 + run * (back * 0.162 + 0.027 * sin(2 * phase + x * 4))),
          z + w * w * (flare * 0.76 - run * back * (0.262 + 0.069 * cos(phase * 2 + z * 4))),
        );
      }
      attr.needsUpdate = true;
    }
  }

  return { drape, drapes, skirts, drapeLegs };
}
export function createSolidCharlotte(art: HTMLImageElement, tier: number) {
  const rig = solidRig();
  const hair = charlotteHead(rig, art, tier);
  const dress = createDress(rig);
  const costume = tier === 4 ? starCostume(rig, art, dress) : dayCostume(rig, tier, dress);
  return rig.finish((m: Motion) => {
    hair(m);
    costume(m);
    dress.drapeLegs(m.run, m.phase);
  });
}
