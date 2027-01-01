// All arena layouts and the shared movement bounds use this edge length.
export const worldSize = 3888;
export const walkRadius = 17;
export const walkEdge = 20;
export const sprintScale = 1.42;

// Layered arenas reserve an empty arena-width gap between floors.
export const lowerOrigin = 2 * worldSize;
export const arenaLeft = (x: number) => (x > lowerOrigin * 0.75 ? lowerOrigin : 0);
