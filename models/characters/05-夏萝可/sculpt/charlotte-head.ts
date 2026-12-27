import * as T from 'three';
import { paintCharlotteFace, facialPerspective, faceUV } from './charlotte-face';
import { between, smooth, stop, skin, type Section, type P, type SolidRig, type Motion } from './solid-rig';
const pi = Math.PI,
  tau = pi * 2,
  { cos, sin, abs, min, max, sqrt } = Math;
const R = 140,
  CY = 244,
  unit = 0.468,
  yOrigin = 89;
const bell = (x: number) => Math.exp(-x * x);
// Horizontal sections of the head in drawing coordinates. Use the front and
// back surfaces separately so the jaw under the ear can turn up without
// stretching the mouth or shortening the chin. The back is inferred.
const skullRows: [height: number, halfWidth: number, front: number, back: number][] = [
  [100, 3, -4, -10],
  [131, 44, 40, -50],
  [192, 68, 68, -72],
  [255, 78, 82, -82],
  [304, 77.8, 84, -84],
  [344, 72.4, 84, -80],
  [370, 65.9, 83.7, -66],
  [391, 59.2, 83.5, -50],
  [409, 55.6, 83.6, -35],
  [425, 52.1, 83.5, -23],
  [440, 48.1, 82.7, -11],
  [454, 43.2, 81.3, 0.4],
  [467, 37, 79.6, 11],
  [479, 29.2, 77.9, 21.5],
  [490, 20.2, 76, 32.2],
  [499, 11.9, 73.6, 43.5],
  [505.5, 5.2, 70.6, 55],
  [508, 0, 65, 65],
];
// Store only the original half-widths that differed. Both shapes share the
// same crown, eye line, chin, depth profile and tessellation.
const oldJaw: Record<number, number> = {
  409: 53.9, 425: 48.8, 440: 42.9, 454: 36, 467: 29.1, 479: 21.5, 490: 14.3, 499: 7.9, 505.5: 3.65,
};
const originalRows: Section[] = skullRows.map(([v, w, front, back]) => [v, oldJaw[v] ?? w, front, back]);
// Match the individual cheek breadth and chin position in the five portraits.
const jawProfiles = [
  { breadth: 1.015, drop: -4, inset: 12, depth: -2, fullness: 0.12 },
  { breadth: 0.957, drop: -8, inset: 14, depth: -4, fullness: -0.13 },
  { breadth: 0.955, drop: -8, inset: 14, depth: -4, fullness: -0.13 },
  { breadth: 0.936, drop: -16, inset: 17, depth: -6, fullness: -0.28 },
  { breadth: 1.043, drop: 4, inset: 1, depth: 5, fullness: 0.2 },
];
export function charlotteSkull(tier: number, theta: number, t: number, previous = false): P {
  const [v, w, front, back] = between(previous ? originalRows : skullRows, t);
  const { breadth, drop, inset, depth, fullness } = jawProfiles[tier];
  // All samples on the last ring share one exact pole, including the seam.
  if (t === 1) return [0, (CY - yOrigin - unit * (v + drop)) / R, (front - inset) / R];
  const taper = smooth((v - 312) / 82);
  const tip = smooth((508 - v) / 30);
  const x = w * (1 + taper * (breadth - 1)) * sin(theta),
    k = max(0, cos(theta));
  const nose = 4.9 * bell((v - 418) / 15) * bell(x / 8) + 1.6 * bell((v - 413) / 28) * bell(x / 11);
  const lips = 1.13 * bell((v - 449) / 9) * bell(x / 12) + 0.8 * bell((v - 468) / 8) * bell(x / 11);
  const socket = 2.9 * bell((v - 366) / 33) * bell((abs(x) - 35) / 19);
  const cheek = 2.3 * bell((v - 418) / 25) * bell((abs(x) - 36) / 21);
  // Preserve the front centre of each row as the cheeks curve back towards
  // the ears. Fade the local relief to zero where all meridians meet.
  const radius = (front - back) / 2 + depth * bell((v - 429) / 43) * tip;
  const roundness = 0.23 + 0.18 * bell((v - 453) / 26) + fullness * bell((v - 393) / 43);
  const cheekPlane = cos(theta) * (1 + roundness * (1 - k * k) * k);
  // Retain the fuller cheeks seen at three quarters, without moving the
  // profile at the centre of the lips or the outer edge of the face.
  const sweep = (tier === 4 ? 12 : 5) * bell((v - 445) / 36) * tip * cos(theta) * sin(theta) ** 2;
  const chin = inset * (0.15 * smooth((v - 350) / 70) + 0.85 * smooth((v - 410) / 98));
  return [
    x / R,
    (CY - yOrigin - unit * (v + drop * smooth((v - 404) / 104))) / R,
    (front - chin + radius * (cheekPlane - 1) + sweep + (nose + lips + cheek - socket) * k * tip) / R,
  ];
}

export function charlotteHead(rig: SolidRig, art: HTMLImageElement, tier: number) {
  const { head, group, surface, oval, lock, tube, porcelain, outline } = rig;

  function sourceSurface(paint: (c: CanvasRenderingContext2D) => void) {
    const sheet = document.createElement('canvas');
    sheet.width = sheet.height = 1024;
    const c = sheet.getContext('2d')!;
    c.scale(4, 4);
    c.translate(-128, -96);
    paint(c);
    const map = new T.CanvasTexture(sheet);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return new T.MeshBasicMaterial({ map, side: T.DoubleSide });
  }
  function original(c: CanvasRenderingContext2D) {
    c.save();
    c.translate(258, 243);
    c.rotate(0.15);
    c.translate(-258, -243);
    c.drawImage(art, 0, 0);
    c.restore();
  }
  function take(c: CanvasRenderingContext2D, d: string) {
    c.save();
    c.clip(new Path2D(d));
    original(c);
    c.restore();
  }

  const eyes: T.Material[] = [];
  const mid = 433;
  // Source coordinates are expressed in the same magnification as the skin proof.
  function skinMap(draw: (c: CanvasRenderingContext2D) => void) {
    const t = document.createElement('canvas');
    t.width = 810;
    t.height = 648;
    const c = t.getContext('2d')!;
    c.imageSmoothingQuality = 'low';
    draw(c);
    const map = new T.CanvasTexture(t);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  }
  function setUV(m: T.Mesh, coords?: (u: number, v: number, x: number, y: number, z: number) => number[]) {
    const positions = m.geometry.getAttribute('position'),
      uv = m.geometry.getAttribute('uv');
    for (let j = 0; j < positions.count; j++) {
      const px = mid + (positions.getX(j) * R) / unit,
        py = (CY - yOrigin - positions.getY(j) * R) / unit;
      const [x, y] = coords ? coords(uv.getX(j), 1 - uv.getY(j), px, py, positions.getZ(j) * R) : [px, py];
      uv.setXY(j, x / 810, 1 - y / 648);
    }
    return m;
  }
  function faceTexture(open: number) {
    const sheet = document.createElement('canvas');
    sheet.width = 1536;
    sheet.height = 768;
    const c = sheet.getContext('2d')!;
    c.scale(768 / 200, 768 / 200);
    paintCharlotteFace(c, tier, open, art);
    const map = new T.CanvasTexture(sheet);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    const finish = porcelain(map, 0.91);
    finish.onBeforeCompile = (shader) => facialPerspective(shader, tier);
    return finish;
  }
  const previousVertices: number[] = [];
  const face = faceUV(surface(head, skin, 192, 144, (u, v) => {
    const theta = (u - 0.5) * tau;
    previousVertices.push(...charlotteSkull(tier, theta, v, true));
    return charlotteSkull(tier, theta, v);
  }), tier);
  const jaw = new T.Float32BufferAttribute(previousVertices, 3);
  jaw.name = '上版下颌';
  face.geometry.morphAttributes.position = [jaw];
  face.updateMorphTargets();
  const ears: T.Mesh[] = [];
  for (const s of [-1, 1]) {
    const ear = surface(head, skin, 48, 28, (u, v) => {
      const p = pi * v,
        q = tau * u,
        dx = sin(q) * sin(p),
        dy = cos(p),
        dz = cos(q) * sin(p);
      const w = 12.9 * dx + 3.6 * dy,
        depth = 8 * dz - 2 * bell(dx / 0.55) * bell(dy / 0.68) * max(0, dz);
      return [
        (s * (66.5 + w * 0.52 + depth * 0.55)) / R,
        (15.8 * dy - (tier === 4 ? 30 : 24)) / R,
        (11 - w * 0.83 + depth * 0.78) / R,
      ];
    });
    const uv = ear.geometry.getAttribute('uv');
    for (let j = 0; j < uv.count; j++) {
      const p = pi * (1 - uv.getY(j)),
        q = tau * uv.getX(j);
      uv.setXY(j, (317.5 + 11.7 * sin(q) * sin(p) + 5.9 * cos(p) - 128) / 256, 1 - (274.5 - 19 * cos(p) - 96) / 256);
    }
    ears.push(ear);
  }
  const chestnut = tier === 4 ? '#3a1e29' : '#623836',
    nut = tier === 4 ? '#4a2329' : '#73423b',
    toffee = tier === 4 ? '#713536' : '#884d40',
    shadowHair = '#46202a';
  const lift = tier === 0 ? 21 : tier === 4 ? -7 : 5;
  const tieHeight = (lift + [14, 10, 10, 17, 4][tier]) / R;
  const crownInk = new T.MeshPhongMaterial({ color: '#6a392c', shininess: 12, specular: 0x080402, side: T.DoubleSide });
  function cap(theta: number, t: number, d = 0): P {
    const a = (0.76 + 0.824 * smooth((abs(theta) - 0.55) / 0.8) + 0.87 * smooth((abs(theta) - 1.38) / 0.74)) * t;
    return [
      ((94 + d) * sin(a) * sin(theta)) / R,
      (22 + (97 + lift + d) * cos(a)) / R,
      (-3 + (101 + d) * sin(a) * cos(theta)) / R,
    ];
  }
  // No back view in the paintings. Continue the crown colour around
  // the head without sampling the low-resolution battle sheet.
  const rear = skinMap((c) => {
    const fill = c.createLinearGradient(0, 0, 0, 648);
    fill.addColorStop(0, tier === 4 ? '#673936' : '#895346');
    fill.addColorStop(0.42, tier === 4 ? '#45242b' : '#643532');
    fill.addColorStop(1, tier === 4 ? '#2e1723' : '#412125');
    c.fillStyle = fill;
    c.fillRect(0, 0, 810, 648);
  });
  const scalp = porcelain(rear, 0.78);
  const stray: P[] = [
    [-48, 102, 27],
    [-41, 115, 29],
    [-23, 126, 26],
    [-4, 130, 26],
    [10, 127, 25],
    [17, 111, 23],
  ].map(([x, y, z]) => [x / R, (y + lift) / R, z / R]);
  tube(head, tier === 4 ? '#8d5945' : '#582e2d', stray, 0.0068, 30);
  const crown = surface(head, scalp, 104, 44, (u, v) => cap((u - 0.5) * tau, v));
  const uv = crown.geometry.getAttribute('uv'),
    pos = crown.geometry.getAttribute('position');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 - 0.714 * pos.getX(i), 0.344 + 0.736 * pos.getY(i));
  // Tuck the hair under the occiput. Stagger the lower locks at the nape.
  const fall: Section[] = [
    [0.213, 0.618, 0.621, -0.066],
    [0.031, 0.631, 0.614, -0.075],
    [-0.178, 0.574, 0.522, -0.085],
    [-0.324, 0.479, 0.382, -0.082],
    [-0.427, 0.364, 0.241, -0.049],
    [-0.491, 0.222, 0.157, -0.027],
    [-0.499, 0.119, 0.094, -0.02],
  ];
  surface(head, '#603126', 78, 27, (u, t) => {
    const [y, w, d, z] = between(fall, t),
      a = (u - 0.5) * 3.38;
    return [-w * sin(a), y + 0.1 * t * (1 - cos(a)) + 0.011 * sin(13 * a) * t * t, z - d * cos(a)];
  });
  for (const s of [-1, 1]) {
    for (let j = 0; j < 5; j++) {
      const a = 0.11 + j * 0.31;
      const pts = Array.from({ length: 9 }, (_, i): P => {
        const t = 0.27 + i * 0.09,
          [y, w, d, z] = between(fall, t),
          q = a + 0.232 * (1 - t);
        return [s * w * sin(q), y + 0.067 * t * (1 - cos(q)) + 0.013 * cos(j * 3), z - d * cos(q)];
      });
      lock(head, j % 2 ? '#693832' : '#62312b', pts, 0.102, 0.035, undefined, [s * sin(a), 0, -cos(a)]);
    }
  }
  const skinLocks: T.Mesh[] = [];
  function hairSection(source: Section[], layer: number, temple = 0) {
    const shape = (u: number, v: number): P => {
      const [vRow, l, r, b] = between(source, v),
        h = vRow - (tier === 3 ? 12 : tier === 4 ? 8 : 0) * smooth((vRow - 254) / 90),
        xx = l + (r - l) * (0.5 + 0.5 * sin(tau * u)),
        x = (tier === 3 ? -1 : 1) * unit * (xx - mid),
        q = h * unit + yOrigin;
      const z = 100 * sqrt(max(0.002, 1 - ((q - 220) / 101) ** 2 - (x / 97) ** 2));
      const t = smooth((h - 225) / 116) * temple;
      const edgeDepth = (xx < mid ? 64 : tier === 3 ? 44 : 53) + 0.61 * (63 - abs(x)) + 5 * smooth((h - 379) / 105);
      const thick = min(5, max(0.02, r - l) * 0.09);
      const depth = z * (1 - t) + edgeDepth * t + layer + b + thick * cos(u * tau) - 9 * (1 - smooth((h - 87) / 75));
      return [
        x / R,
        (CY - q + lift * (1 - smooth((h - 95) / 135))) / R,
        (depth + (xx < mid ? 11 : 0) * smooth((-unit * (xx - mid) - 32) / 34) * (1 - smooth((h - 293) / 160))) / R,
      ];
    };
    const strand = surface(head, crownInk, 32, 46, shape, tier === 3);
    skinLocks.push(setUV(strand, (u, _v, _x, y) => [405 + 405 * sin(tau * u), y]));
    outline(strand);
  }
  hairSection(
    [
      [75, 422, 423, -3],
      [82, 353, 478, -1],
      [102, 328, 526, -1],
      [153, 272, 573, 0],
      [164, 254, 598, 0],
      [171, 241, 604, 0],
      [180, 248, 596, 0],
    ],
    -6,
  );
  hairSection(
    [
      [82, 380, 381, -3],
      [120, 313, 381, -3],
      [168, 282, 368, -1],
      [220, 266, 354, 0],
      [275, 246, 318, 0],
      [327, 242, 298, 0],
      [376, 256, 291, 0],
      [415, 278, 312, 0],
      [450, 299, 323, 1],
      [470, 328, 329, 1],
    ],
    0.3,
    1,
  );
  hairSection(
    [
      [87, 377, 378, -1],
      [138, 323, 372, 0],
      [230, 289, 354, 1],
      [289, 276, 315, 1],
      [337, 273, 293, 1],
      [383, 278, 294, 1],
      [409, 299, 315, 2],
      [437, 329, 329.3, 2],
    ],
    2,
    1,
  );
  hairSection(
    [
      [94, 457, 458, 1],
      [139, 499, 560, 2],
      [192, 553, 592, 1],
      [251, 576, 614, -1],
      [300, 583, 622, -1],
      [337, 580, 618, -2],
      [374, 575, 604, -3],
      [405, 569, 583, -2],
      [421, 561, 561.5, -1],
    ],
    1,
    1,
  );
  hairSection(
    [
      [86, 455, 456, -2],
      [147, 489, 550, 0],
      [212, 518, 581, 0],
      [281, 542, 596, 0],
      [334, 552, 604, 0],
      [375, 565, 593, 1],
      [404, 558, 576, 2],
      [425, 551, 565, 2],
      [447, 537, 537.5, 1],
    ],
    0,
    1,
  );
  hairSection(
    [
      [92, 488, 489, -1],
      [145, 485, 544, 1],
      [213, 525, 581, 0],
      [271, 548, 600, 0],
      [354, 556, 590, 0],
      [383, 552, 561, 0],
      [419, 540, 540.5, 0],
    ],
    1.3,
    1,
  );
  hairSection(
    [
      [81, 427, 428, -2],
      [120, 417, 490, 0],
      [187, 482, 514, 0.5],
      [246, 506, 521, 0.5],
      [279, 519, 530, 0],
      [309, 529, 536, 0],
      [321, 541, 541.2, 0],
    ],
    2,
  );
  hairSection(
    [
      [110, 444, 445, 0],
      [186, 489, 541, 1],
      [242, 516, 554, 1],
      [285, 537, 564, 1],
      [311, 550, 564, 1],
      [336, 563, 563.2, 0],
    ],
    1.5,
  );
  hairSection(
    [
      [109, 458, 458.5, -1],
      [192, 461, 479, 0.2],
      [253, 466, 477, 0],
      [286, 472, 477, 0],
      [324, 482, 482.2, 0],
    ],
    3,
  );
  hairSection(
    [
      [86, 390, 391, -2],
      [125, 337, 407, 0],
      [184, 290, 350, 0.9],
      [252, 276, 315, 0],
      [307, 299, 312, 0],
      [325, 331, 331.5, 0],
    ],
    3,
  );
  hairSection(
    [
      [130, 384, 385, -1],
      [193, 323, 389, 0],
      [246, 337, 386, 0],
      [305, 359, 379, 0],
      [321, 384, 384.2, 0],
    ],
    4,
  );
  hairSection(
    [
      [82, 410, 411, -1],
      [120, 380, 440, 0],
      [189, 373, 458, 1],
      [246, 399, 460, 1],
      [293, 420, 460, 1],
      [325, 433, 457, -3],
      [340, 448, 460, -7],
      [tier === 4 ? 348 : 355, 461, 461.2, -11],
    ],
    4.6,
  );
  hairSection(
    [
      [145, 395, 396, 0],
      [220, 396, 412, 0],
      [280, 402, 417, 0],
      [317, 421, 429, -2],
      [334, 439, 439.2, -5],
    ],
    4,
  );
  const cover: T.Mesh[] = [];
  for (const s of [-1, 1]) {
    const mane = surface(
      head,
      crownInk,
      30,
      40,
      (u, v) => {
        const [y, length, z1, z2] = between(
          [
            [133, 22, -10, 23],
            [152, 46, -23, 52],
            [185, 63, -27, 66],
            [218, 68, -26, 64],
            [239, 67, -8, 55],
            [250, 67, 8, 35],
            [258, 66, 22, 23],
          ],
          v,
        );
        const z = z1 + (z2 - z1) * (0.5 + 0.5 * sin(u * tau));
        const x = length + Math.min(8, (z2 - z1) * 0.27) * cos(u * tau) + 10 * sin(v * pi);
        return [(s * (x + 3 * smooth((y - 217) / 25))) / R, (244 - y) / R, z / R];
      },
      s < 0,
    );
    cover.push(
      setUV(mane, (u, v, _x, _y, _z) => [s > 0 ? 503 + 18 * sin(u * tau) : 345 - 18 * sin(u * tau), 139 + v * 115]),
    );
    const bun = oval(head, '#6e3b2c', [s * 0.556, 0.425 + tieHeight, 0.013], 0.129, 0.12, 0.158);
    bun.rotation.x = -0.19;
    const side = (p: P[]) => p.map(([x, y, z]): P => [(s * x) / R, (244 - y) / R, z / R]);
    lock(
      head,
      '#5e3227',
      side([
        [48, 154, -49],
        [77, 208, -47],
        [79, 246, -30],
        [71, 270, -17],
        [59, 286, -10],
        [43, 300, 0],
      ]),
      0.161,
      0.108,
      undefined,
      [s, 0, 0],
    );
    lock(
      head,
      '#522b26',
      side([
        [70, 201, -30],
        [75, 235, -15],
        [74, 258, -7],
        [72, 276, -2],
        [58, 288, 4],
        [46, 296, 7],
      ]),
      0.124,
      0.075,
      undefined,
      [s, 0, 0],
    );
    lock(
      head,
      '#784334',
      side([
        [35, 142, 30],
        [66, 186, 33],
        [72, 230, 23],
        [66, 245, 22],
        [64, 250, 21],
      ]),
      0.14,
      0.087,
      undefined,
      [s, 0, 0],
    );
  }
  function prepareSkin() {
    const star = tier === 4;
    const hairMap = skinMap((c) => {
      const fill = c.createLinearGradient(0, 100, 0, 485);
      for (const [i, col] of (star
        ? ['#3f2227', '#542b2b', '#663634', '#512a30', '#301927']
        : ['#613934', '#7d4740', '#89514a', '#78453e', '#59302b']
      ).entries())
        fill.addColorStop(i / 4, col);
      c.fillStyle = fill;
      c.fillRect(0, 0, 810, 648);
      const edge = c.createLinearGradient(0, 0, 810, 0);
      for (const [t, col] of [
        [0, '#130c19be'],
        [0.08, '#230d223d'],
        [0.21, '#230d2200'],
        [0.76, '#180c1a00'],
        [0.94, '#180c1a36'],
        [1, '#140b19a2'],
      ] as const)
        edge.addColorStop(t, col);
      c.fillStyle = edge;
      c.fillRect(0, 0, 810, 648);
      c.fillStyle = star ? '#ea93784a' : '#ffb28e3b';
      for (const [x, y, w, h] of [
        [95, 208, 40, 16],
        [167, 195, 107, 25],
        [294, 196, 59, 17],
        [590, 192, 39, 19],
        [649, 195, 27, 12],
      ]) {
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + w, y - 6);
        c.lineTo(x + w * 0.87, y + h - 6);
        c.lineTo(x + w * 0.2, y + h);
        c.fill();
      }
    });
    const material = porcelain(hairMap, 0.88);
    skinLocks.forEach((m) => (m.material = material));
    const sideTone = new T.MeshPhongMaterial({
      color: star ? '#43242a' : '#6f3930',
      side: T.DoubleSide,
      shininess: 6,
      specular: 0x080204,
    });
    cover.forEach((m) => (m.material = sideTone));
    if (tier !== 4) return;
    const earArt = sourceSurface((c) => {
      c.fillStyle = '#ffd4b0';
      c.fillRect(128, 96, 256, 256);
      take(c, 'M308 279 Q310 261 320 257 Q329 254 329 269 Q330 283 309 292 L304 292Z');
    });
    const earMat = porcelain(earArt.map, 0.62);
    ears.forEach((x) => (x.material = earMat));
  }

  const tails: T.Group[] = [];
  for (const s of [-1, 1]) {
    const pts = (a: P[]) => a.map(([x, y, z]): P => [s * x, y, z]);
    const tie = group(head, s * 0.542, 0.459 + tieHeight, 0.037);
    oval(tie, shadowHair, [s * 0.047, 0, 0.0], 0.124, 0.127, 0.129);
    const tail = group(tie);
    tail.scale.set(0.91, 1, 0.57);
    tails.push(tail);
    if (tier === 3) {
      for (let k = 0; k < 3; k++) {
        const braid = Array.from({ length: 43 }, (_, j): P => {
          const t = j / 42,
            a = t * 23 + (k * tau) / 3;
          return [s * (0.051 + 0.662 * t + 0.047 * cos(a)), -0.078 - t * 1.528, -0.013 - 0.156 * t + 0.049 * sin(a)];
        });
        tube(tail, k === 0 ? '#ac243a' : '#5c2e27', braid, 0.045, 54);
      }
    }
    lock(
      tail,
      chestnut,
      pts([
        [0, 0, 0.01],
        [0.226, 0.044, -0.159],
        [0.359, -0.339, -0.369],
        [0.361, -0.851, -0.461],
        [0.51, -1.251, -0.48],
        [0.587, -1.741, -0.39],
        [0.36, -2.009, -0.367],
      ]),
      0.282,
      0.222,
      toffee,
    );
    lock(
      tail,
      nut,
      pts([
        [0.02, 0.003, 0],
        [0.221, -0.099, -0.035],
        [0.235, -0.518, -0.176],
        [0.303, -0.923, -0.206],
        [0.495, -1.387, -0.21],
        [0.491, -1.732, -0.171],
        [0.359, -1.866, -0.193],
      ]),
      0.166,
      0.122,
      '#98523c',
    );
    lock(
      tail,
      '#54232a',
      pts([
        [0.08, 0.04, -0.08],
        [0.209, -0.191, -0.29],
        [0.182, -0.696, -0.482],
        [0.211, -1.028, -0.519],
        [0.379, -1.564, -0.52],
        [0.267, -1.946, -0.548],
      ]),
      0.147,
      0.165,
    );
    lock(
      tail,
      nut,
      pts([
        [0.073, 0.101, -0.064],
        [0.347, -0.065, -0.195],
        [0.515, -0.691, -0.33],
        [0.639, -1.102, -0.323],
        [0.817, -1.55, -0.357],
        [0.751, -1.804, -0.309],
      ]),
      0.097,
      0.067,
      '#b76f4a',
    );
    lock(
      tail,
      '#743933',
      pts([
        [0.044, 0.093, -0.026],
        [0.217, -0.012, -0.311],
        [0.346, -0.564, -0.669],
        [0.386, -0.99, -0.659],
        [0.615, -1.41, -0.698],
        [0.576, -1.836, -0.616],
      ]),
      0.154,
      0.073,
      undefined,
      [0, 0, -1],
    );
    tube(
      tail,
      '#9b523c',
      pts([
        [0.061, 0.116, -0.02],
        [0.37, -0.014, -0.13],
        [0.557, -0.596, -0.285],
        [0.749, -1.129, -0.26],
        [0.885, -1.611, -0.32],
      ]),
      0.009,
      35,
    );
  }

  // The knot, loops and trailing ends share the ponytail attachment.
  for (const s of [-1, 1]) {
    const bow = group(head, s * 0.63, 0.51 + tieHeight, 0.245);
    bow.rotation.set(-0.24, s * 0.55, s * -0.21, 'YXZ');
    bow.scale.set(1.21, 1.13, 1.05);
    const red = tier === 4 ? '#b31738' : '#bd3847';
    const inner = tier === 4 ? '#660d29' : '#762233';
    const wing = (rows: Section[], shade: string) => {
      const ribbon = surface(bow, shade, 32, 34, (u, v) => {
        const [h, l, r, d] = between(rows, v);
        const t = sin(tau * u);
        const p = l + (r - l) * (0.5 + 0.5 * t);
        const fold = cos(tau * u) * min(3.7, 0.31 * (r - l));
        return [p / R, -h / R, (d + fold + (t * t - 0.5) * 2.7 * sin(pi * v)) / R];
      });
      outline(ribbon);
    };
    wing(
      [
        [-2, -2, -1, 0],
        [7, -11, 3, -3],
        [19, -21, -3, -3],
        [31, -21, -9, -2],
        [36, -15, -14, -2],
      ],
      red,
    );
    wing(
      [
        [1, 0, 1, -1],
        [9, 0, 10, -2],
        [20, 3, 20, -1],
        [30, 11, 21, 0],
        [34, 14, 15, 1],
      ],
      red,
    );
    wing(
      [
        [-25, -15, -14, 0],
        [-22, -20, -8, 1],
        [-14, -21, -3, 1],
        [-2, -15, 0, 3],
        [4, -8, 0, 3],
        [5, -4, -3, 2],
      ],
      red,
    );
    wing(
      [
        [-21, 16, 17, 2],
        [-19, 10, 22, 1],
        [-11, 4, 25, 0],
        [0, 0, 22, 2],
        [6, 3, 14, 3],
        [6.5, 6, 7, 3],
      ],
      red,
    );
    wing(
      [
        [-12, -14, -13, 4],
        [-9, -15, -8, 5],
        [-1, -10, -2, 6],
        [2, -4, -3, 5],
      ],
      inner,
    );
    wing(
      [
        [-8, 16, 17, 5],
        [-6, 8, 18, 5.1],
        [-1, 3, 14, 5.5],
        [2, 4, 5, 5],
      ],
      inner,
    );
    const knot = oval(bow, red, [0, 0, 0.056], 0.045, 0.041, 0.034);
    outline(knot);
  }

  const strands = tails.flatMap((tail, i) =>
    tail.children.map((node) => {
      const a = (node as T.Mesh).geometry.getAttribute('position');
      return { a, base: new Float32Array(a.array), i };
    }),
  );
  function hairFlow(t: number, run: number, phase: number, cast: number) {
    for (const { a, base, i } of strands) {
      const w = 1.97 * t + i * 0.86;
      for (let j = 0; j < a.count; j++) {
        const y = base[j * 3 + 1],
          f = stop(-y / 2);
        const wave = sin(2 * phase - 5.7 * f + i * 0.312),
          s = i * 2 - 1;
        a.setXYZ(
          j,
          base[j * 3] + f * (0.085 * sin(w - f * 3.2) + s * 0.09 * run * wave - 0.118 * cast),
          y - f * f * 0.11 * run,
          base[j * 3 + 2] + f * (0.058 * sin(w + 1.9 - f * 4) + run * (0.152 * wave - 0.087 * sin(pi * f))),
        );
      }
      a.needsUpdate = true;
    }
  }

  const edges: T.Mesh[] = [];
  head.traverse((node) => {
    if (
      node instanceof T.Mesh &&
      (node === face ||
        node.geometry.getAttribute('position').count === 527 ||
        node.geometry.getAttribute('position').count === 2937)
    )
      edges.push(node);
  });
  edges.forEach(outline);
  eyes.push(...[1, 0.67, 0.33, 0].map(faceTexture));
  eyes.forEach((material) => rig.alternateMaterials.add(material));
  head.position.y += 0.037;
  prepareSkin();

  return ({ blink, t, run, phase, throwing, prepare, r }: Motion) => {
    face.material = eyes[Math.round(3 * blink)];
    tails.forEach((tail, i) => {
      const s = i * 2 - 1;
      tail.rotation.set(
        0.039 +
          0.043 * sin(t * 2.8 + i) +
          run * (0.679 + 0.071 * sin(2 * phase - 1.21 + i * 0.29)) +
          0.259 * throwing -
          0.112 * prepare,
        s * 0.095 * sin(t * 2.32) + 0.183 * run * r + 0.267 * prepare - 0.242 * throwing,
        0.025 * s + 0.044 * sin(t * 2.126 + 0.94 * i) + run * (s * 0.059 + 0.099 * sin(phase - 0.674)),
        'ZXY',
      );
    });

    hairFlow(t, run, phase, throwing);
  };
}
