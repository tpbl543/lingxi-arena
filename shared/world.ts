// All arena layouts and the shared movement bounds use this edge length.
export const worldSize = 3888;

// Offline layered arenas reserve an empty arena-width gap between floors.
export const lowerOrigin = 2 * worldSize;
export const arenaLeft = (x: number) => (x > lowerOrigin * 0.75 ? lowerOrigin : 0);
