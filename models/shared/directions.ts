export function octant(a: number) {
  return ((Math.round((4 * a) / Math.PI) % 8) + 8) % 8;
}
export function sheetId(id: number, tier: number) {
  return tier === 4 ? 25 + Math.ceil(id / 4) : id;
}

// Horizontal views normally use the action sheet. Until it is decoded,
// keep the nearest diagonal from this outfit's directional sheet.
export function sheetDirection(heading: number, actionReady: boolean) {
  const sector = octant(heading);
  let row = [-1, 2, 3, 2, -1, 1, 0, 1][sector];
  if (row < 0 && !actionReady) row = Math.sin(heading) < 0 ? 1 : 2;
  return { row, flip: sector >= 3 && sector <= 5 };
}
