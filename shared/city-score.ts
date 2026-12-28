import type { Battle, Fighter } from './battle';
import { awards, goal } from './city/rules';

// Public final totals are archived even on draws. Only verified individual rows enter career totals.
export type CityFinal = { blue: number; red: number };
export type CityScore = CityFinal & {
  team: number;
  deployments: number;
  captures: number;
  recovers: number;
  points: number;
};
export type CityTotals = Pick<CityScore, 'deployments' | 'captures' | 'recovers' | 'points'> & { games: number };

export function cityScore(game: Battle, f: Fighter): CityScore {
  const { deployments, captures, recovers } = game.city!.players[f.id];
  return {
    team: f.team, blue: game.score[0], red: game.score[1],
    deployments, captures, recovers, points: f.objectives,
  };
}

const count = (n: number, max: number) => Number.isSafeInteger(n) && n >= 0 && n <= max;

export function validCityFinal(score: CityFinal | undefined): score is CityFinal {
  if (!score || typeof score !== 'object' || Array.isArray(score)) return false;
  // Before the last step both teams are below the goal. Each tower may score at most once.
  const bonus = 2 * (awards.deployments + awards.captures);
  return count(score.blue, goal - 1 + bonus) && count(score.red, goal - 1 + bonus) &&
    score.blue + score.red <= 2 * (goal - 1) + 4 * awards.deployments;
}

export function cityRank(score: CityScore) {
  if (score.blue === score.red) return 0;
  return score.team === +(score.red > score.blue) ? 1 : 2;
}

export function validCityScore(mode: string, score: CityScore | undefined) {
  if (mode !== 'city') return score === undefined;
  if (!validCityFinal(score) || Object.keys(score).length !== 7 || !count(score.team, 1)) return false;
  const { deployments, captures, recovers, points } = score;
  return count(deployments, goal) && count(captures, goal + 1) && count(recovers, 1000) &&
    points === deployments * awards.deployments + captures * awards.captures &&
    points <= (score.team ? score.red : score.blue);
}
