import { debugEvent } from '../debug';

export function blankColor(pixels: Uint8ClampedArray) {
  let white = 0, black = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 250) continue;
    if (Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) >= 247) white++;
    if (Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) <= 5) black++;
  }
  const threshold = pixels.length / 4 * .98;
  return white > threshold ? 'blankWhite' : black > threshold ? 'blankBlack' : null;
}

// Sample only the visible battle surface. Discard pixels immediately, including on read failure.
export class BlankProbe {
  private next = 0;
  private sample?: CanvasRenderingContext2D | null;
  private blank: ReturnType<typeof blankColor> = null;
  private start = 0;
  reset() {
    this.next = 0;
    this.blank = null;
  }
  check(field: HTMLCanvasElement, now: number) {
    if (now < this.next || document.hidden || !field.width || !field.height) return;
    this.next = 0;
    try {
      if (!this.sample) {
        const canvas = document.createElement('canvas');
        canvas.width = 20;
        canvas.height = 12;
        this.sample = canvas.getContext('2d', { willReadFrequently: true });
      }
      const c = this.sample;
      if (!c || c.isContextLost?.()) throw Error();
      c.clearRect(0, 0, 20, 12);
      c.drawImage(field, 0, 0, 20, 12);
      const color = blankColor(c.getImageData(0, 0, 20, 12).data);
      if (color === this.blank) return;
      if (this.blank) debugEvent('recovered', { from: this.blank, durationMs: Math.round(now - this.start) });
      this.blank = color;
      this.start = now;
      if (color) debugEvent(color, { width: field.width, height: field.height });
    } catch {
      this.sample = undefined;
      this.next = now + 5000;
      debugEvent('probeFailed');
    }
  }
}
