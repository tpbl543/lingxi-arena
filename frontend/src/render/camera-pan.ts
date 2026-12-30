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

type FieldActions = {
  camera(): CameraPan | undefined;
  isPan(button: number): boolean;
  startPan(): void;
  tapPoint(x: number, y: number): Point | undefined;
  walk(point: Point): void;
};

export function bindCameraPan(field: HTMLCanvasElement, actions: FieldActions) {
  let pan: CameraPan | undefined;
  let button: number | undefined;
  let finger: { id: number; x: number; y: number; point?: Point } | undefined;
  const mouse = -1;
  field.addEventListener('contextmenu', event => event.preventDefault());
  field.addEventListener('mousedown', event => {
    if (finger || !actions.isPan(event.button)) return;
    event.preventDefault();
    const active = actions.camera();
    if (!active?.begin(mouse, event.clientX, event.clientY)) return;
    pan = active;
    button = event.button;
    actions.startPan();
  });
  window.addEventListener('mousemove', event => {
    if (button !== undefined) pan?.move(mouse, event.clientX, event.clientY);
  });
  window.addEventListener('mouseup', event => {
    if (event.button !== button) return;
    pan?.end(mouse, performance.now());
    button = undefined;
  });

  // Save the original ground point before the camera or player moves. A
  // swipe must never turn back into a tap, including in fixed 2D views.
  field.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch') return;
    event.preventDefault();
    if (finger || button !== undefined) return;
    const { pointerId: id, clientX: x, clientY: y } = event;
    finger = { id, x, y, point: actions.tapPoint(x, y) };
    pan = actions.camera();
    pan?.begin(id, x, y);
    field.setPointerCapture(id);
  });
  function move(event: PointerEvent) {
    if (!finger || event.pointerId !== finger.id) return;
    if (Math.hypot(event.clientX - finger.x, event.clientY - finger.y) >= 5) finger.point = undefined;
    pan?.move(event.pointerId, event.clientX, event.clientY);
  }
  function finish(event: PointerEvent) {
    if (!finger || event.pointerId !== finger.id) return;
    if (event.type === 'pointerup') {
      move(event);
      if (finger.point) actions.walk(finger.point);
    }
    pan?.end(finger.id, performance.now());
    finger = undefined;
  }
  field.addEventListener('pointermove', move);
  field.addEventListener('pointercancel', finish);
  field.addEventListener('pointerup', finish);
  field.addEventListener('lostpointercapture', finish);
  return () => {
    finger = button = undefined;
    pan?.reset();
    pan = undefined;
  };
}
