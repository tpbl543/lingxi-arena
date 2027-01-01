import type { CastMode } from '../../shared/controls';

// Only a confirmed skill enters the battle input queue. The press that
// confirmed it belongs to that skill until every attack binding is released.
export class SkillPreview {
  key = '';
  private waiting = false;
  private confirming = false;

  select(key: string, mode: CastMode = 'release') {
    if (this.waiting && key === this.key) return this.cancel();
    this.key = key;
    this.waiting = mode === 'click';
  }

  confirmAttack() {
    if (!this.waiting) return false;
    this.confirming = true;
    return true;
  }

  release(key: string) {
    if (key === 'j') this.confirming = false;
    return !this.waiting && key === this.key;
  }

  get blocksAttack() {
    return this.waiting || this.confirming;
  }

  cancel() {
    this.key = '';
    this.waiting = false;
  }

  reset() {
    this.cancel();
    this.confirming = false;
  }
}
