import { modeNames } from '../../shared/modes';

const { city, ...others } = modeNames;
export const menuModes = { city, ...others };

// A menu group is never saved as a mode or sent to a room.
export const secondaryModes = ['bomb', 'tower', 'spy'] as const;
export const mainModes = ['city', 'solo', 'otherModes', 'freight', 'duel', 'gift'] as const;
