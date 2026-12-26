import type { Fighter } from './battle.ts';
import type { Loadout } from './collection.ts';
import type { Look } from './festival.ts';
import { skinFor } from './skins.ts';

// Only the resolved skin and slot are public. Expiration stays with the seat owner.
export type Selection = Partial<Pick<Loadout, 'skin' | 'trait'>>;
export function validSelection(v: Selection) {
  return !!v && typeof v === 'object' && !Array.isArray(v) &&
    (v.skin === undefined || (Number.isInteger(v.skin) && v.skin >= 0 && v.skin <= 4)) &&
    (v.trait === undefined || (Number.isInteger(v.trait) && v.trait >= 0 && v.trait <= 2));
}

export function selectedTrait(v?: Selection) {
  if (!v || !validSelection(v)) return;
  return v.skin && v.skin <= 3 ? v.skin - 1 : v.trait;
}

export function withSelection(look: Look, selection?: Selection & { expires?: number }, now = 0): Look {
  const { frame, ink, title } = look;
  const trait = selectedTrait(selection);
  if (trait == null) return { frame, ink, title };
  const skin = selection?.expires != null && selection.expires <= now ? 0 : selection?.skin ?? 0;
  return { frame, ink, title, skin, trait };
}

export function dressFighter(f: Fighter, selection?: Selection) {
  const slot = selectedTrait(selection);
  if (slot === undefined) return;
  f.trait = skinFor(f.p, slot + 1)?.trait;
  if (selection?.skin) f.skin = selection.skin;
  f.max += extraHealth(f);
  f.hp = f.max;
}

export const extraHealth = (f: Fighter) => f.trait === '坚韧' ? 8 : 0;
export const summonHealth = (f: Fighter, hp: number) => f.trait === '驭兽' ? Math.round(hp * 1.05) : hp;
export const healing = (f: Fighter, amount: number) => f.trait === '复苏' ? amount * 1.05 : amount;
export const attackRate = (f: Fighter) => f.trait === '狂战' && !f.rapid ? 1.03 : 1;

// Keep damage against buildings, neutral units, summons and the environment unchanged.
export function heroDamage(f: Fighter, v: Fighter, reflected: boolean) {
  if (f.owner != null || v.owner != null) return 1;
  const offense = reflected ? 1 : f.trait === '强攻' ? 1.03 :
    f.trait === '猎手' && v.hp < v.max * 0.3 ? 1.04 : 1;
  return offense * (v.trait === '守护' ? 0.98 : 1);
}
