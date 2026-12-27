import { basic, LIME, mono, paintPath, rect } from './brush';

// Draw only the four margins. Rotating the same gradient keeps the falloff
// identical on portrait, landscape and ultrawide screens.
function halo(c: CanvasRenderingContext2D, w: number, h: number, depth: number) {
  const light = c.createLinearGradient(0, 0, 0, depth);
  light.addColorStop(0, '#f5ff928c');
  light.addColorStop(.08, LIME + '59');
  light.addColorStop(.3, LIME + '25');
  light.addColorStop(.65, '#b4ff720b');
  light.addColorStop(1, '#b4ff7200');
  c.save();
  for (let i = 0; i < 4; i++) {
    const length = i % 2 ? h : w;
    rect(c, 0, 0, length, depth, light);
    c.translate(length, 0);
    c.rotate(Math.PI / 2);
  }
  c.restore();
}

export class Awakening {
  private start?: number;
  private opacity = 0;

  reset() {
    this.start = undefined;
    this.opacity = 0;
  }

  // Sample once per frame. The field and detail lens share the same zoom and
  // light. Only the authoritative remaining seconds determine when it ends.
  sample(now: number, remaining: number, reduced: boolean) {
    if (!(remaining > 0)) {
      this.reset();
      return 1;
    }
    this.start ??= now;
    const age = Math.max(0, now - this.start);
    const t = reduced ? 1 : Math.min(1, age / 340, remaining / .48);
    const strength = t * t * (3 - 2 * t);
    this.opacity = strength * (reduced ? .88 : .88 + .12 * Math.cos(age * .002));
    return 1 - .06 * strength;
  }

  paint(c: CanvasRenderingContext2D, w: number, h: number) {
    if (!this.opacity) return;
    const side = Math.min(w, h);
    const inset = Math.min(8, side * .02);
    c.save();
    c.globalAlpha *= this.opacity;
    // A broken outline remains distinct from the solid damage warning.
    if (basic(c) || mono(c)) c.setLineDash([14, 7]);
    else halo(c, w, h, Math.min(90, side * .105));
    c.beginPath();
    c.roundRect(inset, inset, w - inset * 2, h - inset * 2, Math.min(42, side * .06));
    paintPath(c, null, '#f5ffae99', 1.5);
    c.restore();
  }
}
