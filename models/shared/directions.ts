export function octant(a: number) {
  return ((Math.round((4 * a) / Math.PI) % 8) + 8) % 8;
}
export function sheetId(id: number, tier: number) {
  return tier === 4 ? 25 + Math.ceil(id / 4) : id;
}
