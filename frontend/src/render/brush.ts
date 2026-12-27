export const TEAM_COLORS = ['#57d8ff', '#ff7489', '#cf9bff'];
export const LIME = '#dbff46',
  INK = '#0c0f20',
  WHITE = '#f3f6ff';
export type RenderQuality = 'basic' | 'standard' | 'high';
export type RenderPalette = 'normal' | 'monochrome';
export interface RenderOptions {
  readonly quality: RenderQuality;
  readonly palette: RenderPalette;
  readonly showText: boolean;
}
export const standard: RenderOptions = { quality: 'standard', palette: 'normal', showText: true };
export const wire: RenderOptions = { quality: 'basic', palette: 'monochrome', showText: false };

type Brush = CanvasRenderingContext2D;
// Each target carries its own policy. A preview, a cached floor and a lens can coexist.
const policies = new WeakMap<Brush, RenderOptions>();
export function configure(c: Brush, policy: RenderOptions) {
  policies.set(c, policy);
}
export const options = (c: Brush) => policies.get(c) ?? standard;
export const basic = (c: Brush) => options(c).quality === 'basic';
export const mono = (c: Brush) => options(c).palette === 'monochrome';

export function paintPath(c: Brush, fill?: string | null, stroke?: string | null, width = 1) {
  if (mono(c)) {
    // Keep translucent range indicators hollow so that actors underneath remain visible.
    if (fill && (fill.length !== 9 || fill.endsWith('ff'))) {
      c.fillStyle = stroke || fill === INK || fill === '#000' ? '#000' : '#fff';
      c.fill();
    }
    if (stroke || fill) {
      c.strokeStyle = '#fff';
      c.lineWidth = Math.min(width, 2);
      c.stroke();
    }
    return;
  }
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = width;
    c.stroke();
  }
}

export function rect(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string | CanvasGradient,
) {
  c.fillStyle = mono(c) ? (color === INK || color === '#000' ? '#000' : '#fff') : color;
  c.fillRect(x, y, w, h);
}
export function path(
  c: CanvasRenderingContext2D,
  points: number[],
  color: string | null,
  stroke?: string | null,
  width = 1,
) {
  c.beginPath();
  c.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
  if (color) c.closePath();
  paintPath(c, color, stroke, width);
}
export function circle(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color?: string | null,
  stroke?: string | null,
  w = 1,
) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  paintPath(c, color, stroke, w);
}
// Only explicit control captions and public HUD values bypass the detail text filter.
export function monoCaption(c: Brush, text: string, x: number, y: number, size: number, width: number, inverse = false) {
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = 'bold ' + size + 'px Arial,"Microsoft YaHei",sans-serif';
  c.fillStyle = inverse ? '#000' : '#fff';
  c.fillText(text, x, y, width);
}
export function label(
  c: CanvasRenderingContext2D,
  str: string | number,
  x: number,
  y: number,
  size: number,
  color = WHITE,
  align: CanvasTextAlign = 'center',
  outline = 0,
) {
  if (!options(c).showText) return;
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.font = 'bold ' + size + 'px Arial,"Microsoft YaHei",sans-serif';
  if (outline) {
    c.lineWidth = outline;
    c.strokeStyle = INK;
    c.strokeText(String(str), x, y);
  }
  c.fillStyle = color;
  c.fillText(String(str), x, y);
}
export function panel(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill = '#0b0e20ed',
  edge = '#535979',
) {
  path(c, [x, y, x + w - 9, y, x + w, y + 9, x + w, y + h, x + 8, y + h, x, y + h - 8], fill, edge);
}
export function glow(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  if (basic(c) || mono(c)) return;
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + '00');
  rect(c, x - r, y - r, r * 2, r * 2, g);
}
