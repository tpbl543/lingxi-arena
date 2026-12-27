import * as T from 'three';

type Eye = [x: number, y: number, w: number, h: number, tilt: number, outline: string];
type Study = {
  camera: [number, number, number, number, number, number, number];
  eyes: [Eye, Eye];
  nose: [number, number];
  mouth: [number, number, number, number, number];
  brow: [string, string];
  tone: string;
  line: string;
};
// Coordinates are measured on each unscaled a5 painting, before the
// orthographic camera and the model's head pivot are applied.
export const studies: Study[] = [
  {
    camera: [410, 204, -0.55, 0.05, 0, 35, -1],
    tone: '#ffe1d2',
    line: '#433238',
    eyes: [
      [376, 203, 26, 31, 0.34, 'M359 188 Q364 185 375 187 L381 190 L389 198 L388 219 L377 219 L364 202Z'],
      [
        438,
        203,
        41,
        32,
        0.19,
        'M417 190 Q424 184 434 184 L440 187 L451 187 L460 195 L455 210 Q441 223 424 217 L416 198Z',
      ],
    ],
    nose: [390.7, 228.5],
    mouth: [414, 249, 23, 11, -0.04],
    brow: ['M355 161 Q367 160 378 170', 'M409 169 Q430 160 445 164'],
  },
  {
    camera: [194, 144, -0.56, 0.05, -0.025, 35, -4],
    tone: '#ffdfce',
    line: '#38262c',
    eyes: [
      [165, 144, 24, 30, 0.34, 'M151 135 L155 130 Q161 126 165 129 L174 139 L177 159 L168 159 L158 150Z'],
      [221, 142, 37, 29, 0.22, 'M201 134 L204 129 L212 124 L221 126 L232 127 L241 133 Q240 151 219 158 L206 157Z'],
    ],
    nose: [179.4, 167],
    mouth: [201, 184, 22, 10, -0.08],
    brow: ['M146 112 Q156 108 168 115', 'M194 112 Q212 102 230 109'],
  },
  {
    camera: [175, 144, -0.57, 0.05, -0.025, 35, -4],
    tone: '#ffdfce',
    line: '#39272b',
    eyes: [
      [145, 144, 24, 30, 0.34, 'M132 134 L137 129 Q144 127 149 130 L157 140 L158 158 L148 160 L139 150Z'],
      [202, 142, 37, 29, 0.2, 'M183 134 L186 129 L195 124 L208 127 L219 129 L223 135 Q220 153 202 157 L187 157Z'],
    ],
    nose: [161, 167],
    mouth: [181, 184, 22, 10, -0.076],
    brow: ['M128 112 Q138 108 148 113', 'M177 112 Q194 103 211 109'],
  },
  {
    camera: [197, 151, 0.56, 0.09, -0.1, -33, -4],
    tone: '#ffe4d3',
    line: '#362633',
    eyes: [
      [168, 152, 38, 26, -0.08, 'M148 149 L153 144 L166 139 L173 135 L185 136 L188 143 L183 165 L159 165Z'],
      [225, 147, 26, 28, -0.18, 'M214 139 L219 132 L226 131 L236 132 L240 136 L234 151 L225 160 L215 160Z'],
    ],
    nose: [214, 168.3],
    mouth: [199, 188, 23, 12, -0.1],
    brow: ['M146 126 Q166 113 186 118', 'M211 117 Q227 108 239 113'],
  },
  {
    camera: [241, 256, -0.55, 0.065, -0.16, 35, 2],
    tone: '#ffceb1',
    line: '#2f1924',
    eyes: [
      [
        207.5,
        259.5,
        25,
        33,
        0.35,
        'M193 251 L196 247 L202 242 L208 243 L216 247 L221 257 L219 275 Q213 280 209 276 L200 265 L196 260Z',
      ],
      [
        267,
        251,
        42,
        34,
        0.17,
        'M245 238 L254 229 L263 229 L270 234 L280 239 L289 243 Q283 268 262 268 L251 266 L244 248Z',
      ],
    ],
    nose: [222.7, 282],
    mouth: [246, 301, 28, 16, -0.13],
    brow: ['M187 232 Q199 219 209 226', 'M239 218 Q260 206 280 219'],
  },
];
type Brush = CanvasRenderingContext2D;
function tint(c: Brush, x: number, y: number, w: number, h: number, color: string) {
  c.save();
  c.translate(x, y);
  c.scale(w, h);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + '00');
  c.fillStyle = g;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}
// Keep the upper lash, crease, reflected light and lower lid together. These
// shapes exclude the fringe and background; the fringe has its own solid mesh.
export function paintCharlotteFace(c: Brush, tier: number, open: number, art: HTMLImageElement) {
  const s = studies[tier],
    [cx, cy] = s.camera;
  c.save();
  c.translate(100 - cx, 100 - cy);
  const gradient = c.createLinearGradient(0, cy - 74, 0, cy + 72);
  gradient.addColorStop(0, '#f4bfa6');
  gradient.addColorStop(0.45, s.tone);
  gradient.addColorStop(0.75, s.tone);
  gradient.addColorStop(1, s.tone);
  c.fillStyle = gradient;
  c.fillRect(cx - 100, cy - 100, 200, 200);
  // Build each detail on its own small transparent layer. Fade the colour
  // beyond the line work so that there are no rectangular edges on the cheek.
  function detail(x: number, y: number, rx: number, ry: number, angle: number, outline?: string) {
    const t = document.createElement('canvas');
    t.width = 324;
    t.height = 288;
    const p = t.getContext('2d')!;
    p.translate(162, 144);
    p.scale(162 / rx, 144 / ry);
    p.save();
    p.rotate(-angle);
    p.translate(-x, -y);
    if (outline) p.clip(new Path2D(outline));
    p.drawImage(art, 0, 0);
    p.restore();
    p.globalCompositeOperation = 'destination-in';
    p.scale(rx, ry);
    const g = p.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, '#000');
    g.addColorStop(0.75, '#000');
    g.addColorStop(1, '#0000');
    p.fillStyle = g;
    p.fillRect(-1, -1, 2, 2);
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.drawImage(t, -rx, -ry, rx * 2, ry * 2);
    c.restore();
  }
  for (const [i, [x, y, w, h, tilt, outline]] of s.eyes.entries()) {
    tint(c, x, y + 18, w * 0.74, 13, '#fa8c7138');
    c.lineWidth = 1.25;
    c.lineCap = 'round';
    c.strokeStyle = '#663938';
    c.stroke(new Path2D(s.brow[i]));
    if (open > 0) {
      c.save();
      if (open < 1) {
        c.beginPath();
        c.rect(x - w * 0.72, y + h * (0.34 - 0.92 * open), w * 1.44, h);
        c.clip();
      }
      detail(x, y, w * 0.73, h * 0.74, -tilt, outline);
      c.restore();
    }
    if (open < 1) {
      const bottom = y + h * (0.34 - 0.92 * open);
      c.strokeStyle = s.line;
      c.lineWidth = 2.35;
      c.beginPath();
      c.moveTo(x - w * 0.43, bottom);
      c.quadraticCurveTo(x, bottom + 4 - open * 6, x + w * 0.42, bottom - 1);
      c.stroke();
    }
  }
  detail(...s.nose, 3.5, 4, 0);
  const [mx, my, mw, mh, a] = s.mouth;
  detail(mx, my, mw * 0.76, mh * 0.86, a);
  c.restore();
  // The near lid provides the visible lash contour. Undo its foreshortening,
  // but place each iris independently to keep both eyes on the same target.
  const front = features[tier];
  const [ex, ey, ew, eh, tilt, outline] = s.eyes[front.near];
  const dir = front.near === 1 ? 1 : -1;
  const [ix, iy, iw] = front.iris;
  c.save();
  c.translate(300, 100);
  c.beginPath();
  c.rect(-100, -100, 200, 200);
  c.clip();
  c.save();
  c.translate(0, front.level - cy);
  c.fillStyle = gradient;
  c.fillRect(-100, cy - 125, 200, 220);
  c.restore();
  for (const side of [-1, 1]) {
    c.save();
    c.translate(side * front.center, front.level);
    tint(c, side * 6, 18, 22, 12, '#f17d612e');
    c.save();
    c.scale(side * dir, 1);
    c.strokeStyle = '#613638';
    c.lineWidth = 1.1;
    c.translate(-ex, -ey + 4);
    c.stroke(new Path2D(s.brow[front.near]));
    c.restore();
    const bottom = eh * (0.33 - 1.04 * open);
    if (open > 0) {
      c.save();
      c.beginPath();
      c.rect(-25, bottom, 50, eh * 1.25);
      c.clip();
      const lid = () => {
        c.scale((side * dir * front.width) / ew, 1);
        c.rotate(-front.roll);
        c.translate(-ex, -ey);
        c.clip(new Path2D(outline));
      };
      c.save();
      c.scale(side, 1);
      c.scale(front.width / 40, eh / 32);
      const shadow = c.createLinearGradient(0, -14, 0, 14);
      shadow.addColorStop(0, '#cab4b2');
      shadow.addColorStop(0.38, '#f8ede9');
      shadow.addColorStop(0.7, '#fff6f0');
      shadow.addColorStop(1, '#fff6f020');
      c.fillStyle = shadow;
      c.fill(new Path2D('M-17 -7 C-11 -17 9 -16 16 -7 Q16 5 5 13 Q-4 17 -11 12 Q-17 6 -17 -7Z'));
      c.restore();
      c.save();
      c.translate(-side * 2.2, iy - ey - 1.5);
      c.scale(front.diameter / iw, 1);
      c.transform(1, 0, -tilt, 1, 0, 0);
      c.translate(-ix, -iy);
      c.clip(new Path2D(front.rim));
      c.drawImage(art, 0, 0);
      c.restore();
      // The upper edge of the iris sits behind the lash.
      c.save();
      lid();
      c.clip(new Path2D(front.lash));
      c.drawImage(art, 0, 0);
      c.restore();
      c.restore();
    }
    if (open < 1) {
      c.scale(side, 1);
      c.strokeStyle = s.line;
      c.lineWidth = 2.25;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(-front.width * 0.415, bottom);
      c.quadraticCurveTo(0, bottom + 4 - open * 8, front.width * 0.42, bottom - 1.4);
      c.stroke();
    }
    c.restore();
  }
  c.save();
  c.translate(0, front.level + front.nose);
  c.translate(-s.nose[0], -s.nose[1]);
  detail(...s.nose, 3.5, 4, 0);
  c.restore();
  c.translate(0, front.level + front.smile);
  c.rotate(-a);
  c.translate(-mx, -my);
  detail(mx, my, mw * 0.71, mh * 0.78, a);
  c.restore();
}

// Source-pixel paths traced in the individual a5 portraits. Positions in
// the frontal view are inferred from the eye line and chin of that pose.
const paintedIris = [
  [375.5, 430.2],
  [166, 214.1],
  [146, 195.3],
  [175, 224],
  [210, 258.6],
];
const features = [
  {
    near: 1,
    center: 34.4,
    width: 40,
    level: 15.2,
    nose: 24.7,
    smile: 44.5,
    roll: 0.02,
    diameter: 16.3,
    iris: [430.2, 204.2, 13.2, 26],
    rim: 'M423.1 192 Q427 189 432 194 C438 201 439 218 433 218 C427 219 421 199 423.1 192Z',

    lash: 'M416 198 C424 190 441 188 450 196 L451 207 L460 196 L438 179 L419 183Z',
  },
  {
    near: 1,
    center: 32.4,
    width: 37,
    level: 16.4,
    nose: 24,
    smile: 41,
    roll: -0.04,
    diameter: 16.1,
    iris: [214.1, 143.6, 13.3, 23],
    rim: 'M207 133 Q211 129 216 134 C222 142 223 156 216 156 C209 156 207 139 207 133Z',

    lash: 'M201 138 C206 131 223 129 233 136 L233 145 L242 134 L211 119Z',
  },
  {
    near: 1,
    center: 32.7,
    width: 37,
    level: 16.4,
    nose: 24,
    smile: 41,
    roll: -0.04,
    diameter: 16.1,
    iris: [195.3, 143.8, 13.4, 23],
    rim: 'M188 134 Q192 130 196 133 C204 142 205 156 197 156 C190 156 188 140 188 134Z',

    lash: 'M182 138 C190 130 201 131 214 136 L214 146 L224 134 L190 120Z',
  },
  {
    near: 0,
    center: 31.6,
    width: 36,
    level: 14.8,
    nose: 18,
    smile: 37,
    roll: -0.1,
    diameter: 16.3,
    iris: [175, 153.6, 14.5, 21],
    rim: 'M171 143 Q178 140 182 144 C184 154 181 164 175 164 C164 164 167 148 171 143Z',

    lash: 'M149 157 L159 157 L156 150 Q174 140 187 147 L187 137 L154 134Z',
  },
  {
    near: 1,
    center: 34.2,
    width: 39.7,
    level: 12.5,
    nose: 25.8,
    smile: 45,
    roll: 0.018,
    diameter: 17.6,
    iris: [258.6, 253, 14.6, 27],
    rim: 'M250.7 241 Q254 236 260 241 C267 248 269 267 260 267 C254 267 250 250 250.7 241Z',

    lash: 'M245 246 C252 235 273 235 281 246 L280 256 L290 243 L251 220Z',
  },
] as const;

// Separate coordinates for the model's frontal view and the painting.
// Register both layouts at the eyes, nose and smile before interpolating
// so the iris moves with its lid as the head turns.
export function faceUV(mesh: T.Mesh, tier: number) {
  const s = studies[tier],
    front = features[tier];
  const [cx, cy, yaw, pitch, roll, dx, dy] = s.camera;
  const pos = mesh.geometry.getAttribute('position'),
    uv = mesh.geometry.getAttribute('uv');
  const pose = new Float32Array(pos.count * 4);
  const { sin, cos, abs } = Math;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i) * 140,
      py = pos.getY(i) * 140,
      pz = pos.getZ(i) * 140;
    const a = cos(yaw) * (px + 3.078) + sin(yaw) * (pz + 6.95) + dx;
    const b = -cos(pitch) * (py + 17.84) + sin(pitch) * (cos(yaw) * (pz + 6.95) - sin(yaw) * (px + 3.078)) + dy;
    const x = cos(roll) * a - sin(roll) * b + cx,
      y = cos(roll) * b + sin(roll) * a + cy;
    const side = px < 0 ? -1 : 1,
      behind = abs((uv.getX(i) - 0.5) * 2 * Math.PI) > 1.02;
    const [ex, ey, ew, eh, tilt] = s.eyes[side < 0 ? 0 : 1];
    const [mx, my, , , angle] = s.mouth;
    const [nx, ny] = s.nose;
    const smooth = (v: number) => {
      const t = Math.max(0, Math.min(1, v));
      return t * t * (3 - 2 * t);
    };
    const eyeLine = front.level;
    const across = smooth((abs(px) - 9) / 8);
    const nose = smooth((-py - eyeLine - 10 - across * 7) / 6),
      mouth = smooth((-py - eyeLine - front.nose - 4) / 8);
    const mid = paintedIris[tier][side < 0 ? 0 : 1] - ex;
    const sx = x - ex - tilt * (y - ey);
    const u = sx - mid;
    const r = Math.min(1, Math.abs(u) / (ew * 0.5 - Math.sign(u) * mid));
    const irisScale = front.diameter / (side === front.near * 2 - 1 ? front.iris[2] : front.iris[2] * 0.8);
    const edge = side * front.center + (sx * front.width) / ew;
    const pupil = side * (front.center - 2.2) + u * irisScale;
    const eyeX = pupil + (edge - pupil) * smooth((r - 0.18) / 0.82);
    const eyeY = ((y - ey) * s.eyes[front.near][3]) / eh - 1.4;
    const lipX = x - mx + angle * (y - my);
    const lipY = front.smile + y - my - angle * (x - mx);
    const loX = (x - nx) * (1 - mouth) + lipX * mouth,
      loY = (front.nose + y - ny) * (1 - mouth) + lipY * mouth;
    const t = smooth((abs(px) - 5) / 8);
    const ax = (px * (1 - t) + eyeX * t) * (1 - nose) + loX * nose;
    const ay = eyeY * (1 - nose) + Math.max(loY, eh * 0.58) * nose;
    uv.setXY(i, 0.75 + (behind ? side * 98 : px) / 400, 0.5 + py / 200);
    pose[4 * i] = 0.75 + (behind ? side * 98 : ax) / 400;
    pose[4 * i + 1] = 0.5 - (ay + eyeLine) / 200;
    pose[4 * i + 2] = 0.25 + (behind ? side * 98 : x - cx) / 400;
    pose[4 * i + 3] = 0.5 - (y - cy) / 200;
  }
  mesh.geometry.setAttribute('portraitUV', new T.BufferAttribute(pose, 4));
  return mesh;
}
export function facialPerspective(
  shader: { fragmentShader: string; vertexShader: string; uniforms: Record<string, unknown> },
  tier: number,
) {
  shader.uniforms.faceYaw = { value: -Math.sin(studies[tier].camera[2]) };
  shader.vertexShader =
    'attribute vec4 portraitUV; uniform float faceYaw; varying vec3 poseUV;\n' + shader.vertexShader;
  shader.vertexShader = shader.vertexShader.replace(
    '#include <uv_vertex>',
    `
 #include <uv_vertex>
 float turn=modelViewMatrix[0].z/faceYaw;
 float weight=smoothstep(.12,1.,turn)*smoothstep(.23,.77,modelViewMatrix[2].z);
 vMapUv=mix(vMapUv,portraitUV.xy,weight);
 poseUV=vec3(portraitUV.zw+(vMapUv-portraitUV.xy),smoothstep(.68,.996,weight));
 vEmissiveMapUv=vMapUv;
 `,
  );
  shader.fragmentShader = 'varying vec3 poseUV;\n' + shader.fragmentShader;
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <map_fragment>',
      `
 vec4 cheek=mix(texture2D(map,vMapUv),texture2D(map,poseUV.xy),poseUV.z);
 diffuseColor*=cheek;
 `,
    )
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance*=cheek.rgb;');
}
