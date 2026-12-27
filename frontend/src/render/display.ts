import { ref } from 'vue';

export const battleModes = {
  '3d': '3D 固定俯视',
  '2d': '2D 原版',
  wire: '黑白线稿',
} as const;
export type BattleMode = keyof typeof battleModes;
export const currentMode = ref<BattleMode>('3d');

// The detail lens shares the wire camera. It never switches the field back to 3D.
export const display = {
  get wire() { return currentMode.value === 'wire'; },
  observing: false,
  black: false,
};
