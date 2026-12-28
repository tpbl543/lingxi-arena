import type { CityScore } from '../../../shared/city-score';

export const cityColumns = 'city_blue,city_red,city_deployments,city_captures,city_recovers,city_points';
export const selectCity = 'm.team AS city_team,' + cityColumns.split(',').map(c => 'm.' + c).join(',');
export function cityBindings(score?: CityScore) {
  return [score?.blue ?? null, score?.red ?? null, score?.deployments ?? null, score?.captures ?? null,
    score?.recovers ?? null, score?.points ?? null];
}

export type CityColumns = { [K in keyof CityScore as `city_${K}`]: number | null };
export function withCity<T extends CityColumns>(row: T) {
  const { city_blue: blue, city_red: red, city_team: team, city_deployments: deployments,
    city_captures: captures, city_recovers: recovers, city_points: points, ...rest } = row;
  const city = team !== null && blue !== null && red !== null && deployments !== null &&
    captures !== null && recovers !== null && points !== null
    ? { team, blue, red, deployments, captures, recovers, points } : undefined;
  return { ...rest, city };
}
