import type { Mode } from './protocol';

export type Chapter = 'basics' | Exclude<Mode,'gift' | 'city' | 'dispatch'>;
export const chapterSteps: Record<Chapter, number> = {
  basics: 11,
  solo: 3,
  bomb: 3,
  tower: 3,
  spy: 3,
  freight: 3,
  duel: 3,
};
export const chapters = Object.keys(chapterSteps) as Chapter[];
export type Checkpoint = { chapter: Chapter; step: number; skipped: boolean; played: boolean };

export function validProgress(data: unknown): data is Checkpoint[] {
  return (
    Array.isArray(data) &&
    data.length <= chapters.length &&
    data.every((row, i) => {
      if (!row || typeof row !== 'object') return false;
      const { chapter, step, skipped, played } = row as Checkpoint;
      return (
        chapters.includes(chapter) &&
        data.findIndex((entry) => entry.chapter === chapter) === i &&
        Number.isInteger(step) &&
        step >= 0 &&
        step <= chapterSteps[chapter] &&
        typeof skipped === 'boolean' &&
        typeof played === 'boolean' &&
        !(played && chapter === 'basics')
      );
    })
  );
}
