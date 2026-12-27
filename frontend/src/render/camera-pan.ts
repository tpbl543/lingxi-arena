import type { Point } from '../../../shared/battle';

// A look gesture owns a single pointer on the field. The stick, fire and
// skill buttons capture their own pointers and never start a camera drag.
export class CameraPan {
  private start?: Point & { pointer: number };
  private dx = 0;
  private dy = 0;
  private released?: number;

  get dragging() {
    return this.start !== undefined;
  }

  begin(pointer: number, x: number, y: number) {
    if (this.start) return false;
    this.reset();
    this.start = { pointer, x, y };
    return true;
  }

  move(pointer: number, x: number, y: number) {
    if (pointer !== this.start?.pointer) return;
    const dx = x - this.start.x, dy = y - this.start.y;
    if (Math.hypot(dx, dy) >= 5 || this.dx || this.dy) {
      this.dx = dx;
      this.dy = dy;
    }
  }

  end(pointer: number, now: number) {
    if (pointer !== this.start?.pointer) return;
    this.start = undefined;
    this.released = now;
  }

  sample(now: number, reduced: boolean): Point {
    if (this.released === undefined) return { x: this.dx, y: this.dy };
    if (reduced || now >= this.released + 160) {
      this.reset();
      return { x: 0, y: 0 };
    }
    const remaining = (1 - Math.max(0, now - this.released) / 160) ** 2;
    return { x: this.dx * remaining, y: this.dy * remaining };
  }

  reset() {
    this.start = this.released = undefined;
    this.dx = this.dy = 0;
  }
}

export function bindCameraPan(field: HTMLCanvasElement, current: () => CameraPan | undefined) {
  let pan: CameraPan | undefined;
  field.addEventListener('contextmenu', (event) => {
    if (current()) event.preventDefault();
  });
  field.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch' ? event.button !== 0 : event.button !== 2) return;
    const active = current();
    if (!active?.begin(event.pointerId, event.clientX, event.clientY)) return;
    pan = active;
    event.preventDefault();
    field.setPointerCapture(event.pointerId);
  });
  field.addEventListener('pointermove', event => {
    pan?.move(event.pointerId, event.clientX, event.clientY);
  });
  function finish(event: PointerEvent) {
    pan?.end(event.pointerId, performance.now());
    if (!pan?.dragging) pan = undefined;
  }
  field.addEventListener('pointercancel', finish);
  field.addEventListener('pointerup', finish);
  field.addEventListener('lostpointercapture', finish);
}
