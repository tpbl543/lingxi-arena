import * as T from 'three';
import { gold, light, skin, type SolidRig, type Motion, type P, type Parent, type Paint } from './solid-rig';
import type { Dress } from './charlotte-solid';
const pi = Math.PI,
  tau = 2 * pi,
  { sin, cos, abs } = Math;
export function starCostume(rig: SolidRig, art: HTMLImageElement, dress: Dress) {
  const { group, oval, lathe, line, box, tube, ring, mesh, surface, finger, pelvis, torso, texture, dot, pat } = rig;
  const wine = '#70142d',
    shade = '#3e1026',
    cream = '#fff2df',
    leather = '#542735',
    sole = '#271925';
  const { skirts, drapes, drape } = dress;
  function brocade(n: number, kind = 'skirt') {
    return texture(2048, 512, (c) => {
      const w = 2048 / n;
      const g = c.createLinearGradient(0, 0, 0, 512);
      g.addColorStop(0, '#471222');
      g.addColorStop(0.52, kind === 'shell' ? '#852039' : '#791932');
      g.addColorStop(0.82, '#6a142d');
      g.addColorStop(0.945, '#551428');
      g.addColorStop(1, '#b93c32');
      c.fillStyle = g;
      c.fillRect(0, 0, 2048, 512);
      for (let j = 0; j < n; j++) {
        const x = w * (j + 0.5);
        c.save();
        c.translate(x, 0);
        c.scale(w / 200, 1);
        const pleat = c.createLinearGradient(-100, 0, 100, 0);
        pleat.addColorStop(0, '#19072199');
        pleat.addColorStop(0.24, '#2e0c1f3a');
        pleat.addColorStop(0.67, '#ff624b26');
        pleat.addColorStop(1, '#2c091a88');
        c.fillStyle = pleat;
        c.fillRect(-100, 0, 200, 512);
        c.translate(0, 463);
        c.scale(1, kind === 'skirt' ? 0.74 : 1.21);
        for (const s of [1, -1]) {
          c.save();
          c.scale(s, 1);
          pat(c, 'M0 1 Q58 -16 64 -64 Q66 -93 45 -83 Q32 -67 54 -71 Q34 -57 37 -80 Q63 -102 68 -70 Q70 -12 0 1Z', gold);
          pat(
            c,
            'M29 -11 Q9 -51 29 -75 Q23 -54 34 -43 Q40 -27 29 -11 M34 -13 Q68 -48 98 -42 Q80 -34 73 -21 Q62 -12 34 -13 M64 -54 Q73 -85 94 -86 Q90 -71 64 -54',
            light,
          );
          pat(c, 'M5 -42 Q4 -75 18 -86 Q15 -55 5 -42 M2 -82 Q6 -120 33 -134 Q18 -109 2 -82', gold);
          dot(c, 80, -15, 3, 5, light);
          dot(c, 51, -104, 3, 5, gold);
          c.restore();
        }
        pat(c, 'M0 -144 L6 -122 L17 -117 L6 -111 L0 -86 L-6 -111 L-17 -117 L-6 -122Z', light);
        pat(c, 'M0 -47 L14 -18 L0 5 L-14 -18Z', gold);
        pat(c, 'M0 -35 L6 -18 L0 -11 L-6 -18Z', wine);
        c.restore();
      }
      for (const [y, h] of [
        [470, 3],
        [483, 10],
        [503, 5],
      ]) {
        c.fillStyle = y === 483 ? gold : light;
        c.fillRect(0, y, 2048, h);
      }
    });
  }
  const embroidered = brocade(14),
    capeCloth = brocade(9, 'shell'),
    sleeveCloth = brocade(5);
  // Rounded shoulder caps keep the anime silhouette from collapsing into a cone.
  for (const s of [-1, 1]) {
    const shoulder = group(torso, s * 0.45, 2.79, 0.035);
    shoulder.rotation.z = s * 0.08;
    oval(shoulder, capeCloth, [0, 0, 0], 0.29, 0.21, 0.25);
    tube(
      shoulder,
      gold,
      [
        [-0.17, 0.02, 0.17],
        [0, 0.08, 0.21],
        [0.17, 0.02, 0.17],
      ],
      0.009,
      20,
    );
  }
  function star(g: Parent, pos: P, r: number, p: Paint) {
    const node = group(g, ...pos);
    for (let j = 0; j < 4; j++) {
      const a = mesh(node, new T.OctahedronGeometry(1), p);
      a.scale.set(r * 0.17, j % 2 ? 0.74 * r : r, 0.019);
      a.rotation.z = (j * pi) / 4;
    }
    oval(node, light, [0, 0, 0.018], r * 0.187, r * 0.187, 0.013);
  }
  drape(shade, (u, t) => {
    const a = (u - 0.5) * tau,
      w = 0.325 + 0.269 * t + 0.022 * t * cos(14 * a);
    return [w * sin(a), 0.25 - 0.752 * t - 0.14 * t * (1 - cos(a)) * 0.5, w * 0.86 * cos(a)];
  });
  for (let i = 0; i < 2; i++)
    drape(
      i ? '#fff0df' : '#efd4c2',
      (u, t) => {
        const a = tau * (u - 0.5),
          r = 0.424 + (0.223 + i * 0.026) * t + (0.032 + 0.02 * i) * sin(31 * a + 0.04 * i) * t;
        return [
          r * sin(a),
          -0.19 - 0.447 * t + i * 0.076 + t * (0.022 * cos(31 * a) + 0.065 * cos(a)),
          r * 0.893 * cos(a),
        ];
      },
      192,
      8,
    );
  drape(embroidered, (u, t) => {
    const a = (u - 0.5) * tau,
      r = 0.328 + 0.443 * t + 0.04 * t * cos(14 * a) + 0.04 * sin(t * pi);
    return [r * sin(a), 0.25 - 0.782 * t + t * (0.069 * cos(a) + 0.024 * cos(14 * a)), r * 0.84 * cos(a)];
  });
  function skirtShape(u: number, t: number): P {
    const a = (u - 0.5) * (tau - 2 * (0.163 + 0.63 * t)),
      r = 0.345 + 0.584 * t + 0.038 * sin(t * pi) + t * 0.043 * cos(11 * a);
    return [-r * sin(a), 0.25 - t * (0.997 + 0.082 * cos(a)) + 0.02 * t * cos(11 * a), -0.829 * r * cos(a) - 0.04 * t];
  }
  drape(embroidered, skirtShape, 120);
  for (const u of [0, 1]) {
    const pts = Array.from({ length: 21 }, (_, i) => skirtShape(u, i / 20));
    const trim = tube(skirts, gold, pts, 0.012, 24);
    drapes.push({ m: trim, base: new Float32Array(trim.geometry.getAttribute('position').array) });
  }
  // Laced bodice and double collar
  lathe(torso, '#531127', [
    [2.95, 0.19, 0.17],
    [2.88, 0.28, 0.21],
    [2.78, 0.36, 0.25],
    [2.65, 0.426, 0.271],
    [2.42, 0.354, 0.253],
    [2.14, 0.32, 0.214],
    [1.98, 0.352, 0.266],
    [1.87, 0.404, 0.303],
  ]);
  lathe(torso, cream, [
    [3.023, 0.184, 0.166],
    [2.94, 0.189, 0.19],
    [2.8, 0.321, 0.224],
    [2.56, 0.282, 0.205],
  ]);
  for (const s of [-1, 1]) {
    tube(
      torso,
      '#b76834',
      [
        [s * 0.321, 2.69, 0.19],
        [s * 0.195, 2.49, 0.234],
        [s * 0.151, 2.19, 0.202],
        [s * 0.142, 2.02, 0.265],
      ],
      0.013,
    );
    for (let i = 0; i < 4; i++) {
      const x = s * (0.162 - 0.009 * i),
        y = 2.427 - 0.101 * i,
        z = 0.241 - 0.023 * sin(i * 1.15);
      oval(torso, gold, [x, y, z], 0.022, 0.022, 0.019);
      tube(
        torso,
        '#cf7748',
        [
          [x, y, z],
          [0, y - 0.045, z + 0.039],
          [-x * 0.87, y - 0.102, z + 0.009],
        ],
        0.009,
      );
    }
  }
  const cloak = group(torso, 0, 2.94, -0.12);
  surface(cloak, capeCloth, 76, 16, (u, t) => {
    const a = (u - 0.5) * 3.01,
      w = 0.36 + 0.5 * t + 0.031 * sin(9 * a) * t;
    return [-w * sin(a), -0.09 - 0.711 * t - 0.101 * t * cos(a), -w * cos(a) * 0.747 + 0.026];
  });
  const collarShape = (u: number, t: number): P => {
    const a = tau * (u - 0.5),
      r = 0.196 + 0.519 * Math.sin(t * 1.58) + 0.021 * t * cos(8 * a);
    return [
      r * sin(a),
      2.981 - 0.446 * t ** 1.82 + 0.121 * cos(a) ** 8 * t * cos(a) + 0.038 * t * cos(8 * a),
      r * 0.709 * cos(a),
    ];
  };
  surface(torso, capeCloth, 100, 20, collarShape);
  for (const t of [0.987, 0.923]) {
    tube(
      torso,
      t === 0.987 ? gold : light,
      Array.from({ length: 85 }, (_, j) => collarShape(j / 84, t)),
      t === 0.987 ? 0.014 : 0.006,
      88,
    );
  }
  for (const s of [-1, 1]) {
    const wing = group(torso, 0.11 * s, 2.935, 0.218);
    wing.rotation.z = -s * 0.38;
    oval(wing, cream, [0, 0, 0], 0.139, 0.089, 0.069);
    const bow = group(torso, 0, 2.793, 0.525);
    const node = group(bow);
    node.rotation.z = s * 1.247;
    lathe(node, '#951433', [
      [0.241, 0.093, 0.053],
      [0.205, 0.105, 0.063],
      [0.102, 0.063, 0.041],
      [0, 0.044, 0.044],
    ]);
    oval(node, wine, [0, 0.24, 0], 0.093, 0.014, 0.05);
    tube(
      node,
      '#d74444',
      [
        [0, 0, 0.039],
        [s * 0.038, 0.107, 0.042],
        [s * 0.085, 0.218, 0.041],
      ],
      0.008,
    );
    const trail = group(bow);
    trail.rotation.z = s * 0.292;
    surface(trail, '#9b1836', 9, 12, (u, t) => [
      (u - 0.5) * (0.074 + 0.083 * t),
      -0.39 * t + 0.062 * t ** 3 * (1 - abs(u * 2 - 1)),
      0.014 * cos(tau * u) + 0.038 * sin(t * pi) - 0.17 * t,
    ]);
  }
  oval(torso, gold, [0, 2.796, 0.548], 0.087, 0.112, 0.06);
  oval(torso, '#321f34', [0, 2.796, 0.574], 0.073, 0.093, 0.049);
  oval(torso, '#ffb542', [0, 2.796, 0.596], 0.053, 0.068, 0.034);
  oval(torso, cream, [-0.013, 2.824, 0.628], 0.014, 0.021, 0.012);
  star(torso, [0.385, 2.754, 0.423], 0.114, light);
  const belt = group(pelvis, 0, 0.231, 0);
  lathe(belt, leather, [
    [0.063, 0.345, 0.262],
    [0.054, 0.365, 0.28],
    [-0.059, 0.396, 0.304],
    [-0.078, 0.391, 0.298],
  ]);
  box(belt, gold, [0, 0, 0.295], 0.19, 0.149, 0.045);
  box(belt, leather, [0, 0, 0.32], 0.14, 0.093, 0.016);
  box(belt, gold, [0.052, 0, 0.339], 0.09, 0.02, 0.019);
  const bag = group(belt, -0.401, -0.16, 0.357);
  bag.rotation.set(-0.47, -0.483, -0.123);
  box(bag, '#49212a', [0, 0, 0], 0.379, 0.452, 0.148, 0.047);
  box(bag, '#d19255', [0, -0.005, 0.074], 0.33, 0.396, 0.026, 0.023);
  box(bag, '#612e2c', [0, 0, 0.083], 0.313, 0.38, 0.03, 0.022);
  box(bag, '#311627', [0, 0.108, 0.107], 0.376, 0.22, 0.046, 0.031);
  box(bag, '#83402d', [0, 0.115, 0.118], 0.357, 0.187, 0.047, 0.029);
  box(bag, leather, [0, 0, 0.144], 0.067, 0.118, 0.038);
  box(bag, gold, [0, -0.046, 0.159], 0.075, 0.059, 0.021);
  star(bag, [0, 0.118, 0.154], 0.071, gold);
  for (const s of [-1, 1]) {
    tube(
      bag,
      gold,
      [
        [s * 0.164, 0.184, 0.14],
        [s * 0.16, 0.045, 0.14],
        [s * 0.04, 0.034, 0.14],
      ],
      0.006,
    );
    star(bag, [0.103 * s, -0.132, 0.108], 0.035, gold);
  }

  const tights = '#43303a',
    boot = '#40232b',
    rim = '#ad6938';
  for (const { upper, lower, end } of rig.legs) {
    lathe(upper, tights, [
      [0, 0.122, 0.126],
      [-0.222, 0.154, 0.147],
      [-0.596, 0.122, 0.129],
      [-0.83, 0.097, 0.102],
    ]);
    oval(lower, tights, [0, 0, 0], 0.1, 0.108, 0.108);
    lathe(lower, tights, [
      [0, 0.1, 0.104],
      [-0.3, 0.117, 0.125, -0.014],
      [-0.678, 0.071, 0.074],
      [-0.817, 0.077, 0.088],
    ]);
    lathe(lower, boot, [
      [-0.229, 0.139, 0.141, -0.016],
      [-0.344, 0.13, 0.145, -0.02],
      [-0.665, 0.098, 0.112],
      [-0.723, 0.104, 0.123],
      [-0.806, 0.103, 0.123],
    ]);
    lathe(lower, rim, [
      [-0.227, 0.149, 0.154, -0.019],
      [-0.271, 0.143, 0.149, -0.019],
      [-0.316, 0.139, 0.153, -0.02],
    ]);
    lathe(lower, leather, [
      [-0.238, 0.15, 0.155, -0.019],
      [-0.268, 0.15, 0.158, -0.019],
      [-0.308, 0.143, 0.157, -0.02],
    ]);
    box(lower, gold, [0, -0.288, 0.136], 0.124, 0.146, 0.028);
    box(lower, boot, [0, -0.286, 0.149], 0.098, 0.119, 0.021);
    star(lower, [0, -0.288, 0.164], 0.04, gold);
    for (const d of [-1, 1]) {
      tube(
        lower,
        rim,
        [
          [d * 0.057, -0.337, 0.12],
          [d * 0.048, -0.515, 0.115],
          [d * 0.04, -0.746, 0.119],
        ],
        0.009,
      );
      for (let k = 0; k < 4; k++) {
        const y = -0.372 - 0.079 * k;
        line(lower, '#e8ad66', [d * 0.044, y, 0.118], [-d * 0.044, y - 0.071, 0.123], 0.006);
        oval(lower, gold, [d * 0.05, y, 0.119], 0.011, 0.012, 0.01);
      }
    }
    oval(end, boot, [0, 0, 0.015], 0.109, 0.124, 0.129);
    oval(end, boot, [0, -0.047, 0.112], 0.121, 0.102, 0.212);
    oval(end, '#57332d', [0, -0.073, 0.227], 0.122, 0.082, 0.127);
    box(end, sole, [0, -0.143, 0.113], 0.244, 0.064, 0.466, 0.032);
    box(end, rim, [0, -0.115, 0.113], 0.244, 0.019, 0.455, 0.009);
    box(end, sole, [0, -0.166, -0.045], 0.2, 0.05, 0.171);
    tube(
      end,
      '#bd864a',
      [
        [-0.119, -0.107, 0.202],
        [-0.091, -0.031, 0.202],
        [0, 0.008, 0.192],
        [0.091, -0.031, 0.202],
        [0.119, -0.107, 0.202],
      ],
      0.009,
    );
  }
  const imageMap = new T.Texture(art);
  imageMap.colorSpace = T.SRGBColorSpace;
  imageMap.anisotropy = 4;
  const label = new T.MeshBasicMaterial({ map: imageMap, side: T.DoubleSide });
  function detail(g: Parent, w: number, h: number, z: number, quad: number[][]) {
    const patch = surface(g, label, 12, 18, (u, v) => [(u - 0.5) * w, (0.5 - v) * h, z]);
    const uv = patch.geometry.getAttribute('uv');
    for (let j = 0; j < uv.count; j++) {
      const u = uv.getX(j),
        v = 1 - uv.getY(j);
      const coord = (k: number) =>
        (1 - v) * ((1 - u) * quad[0][k] + u * quad[1][k]) + v * ((1 - u) * quad[2][k] + u * quad[3][k]);
      uv.setXY(j, coord(0) / 420, 1 - coord(1) / 710);
    }
  }

  for (const { upper, lower } of rig.arms) {
    oval(upper, wine, [0, 0, 0], 0.174, 0.154, 0.164);
    lathe(upper, sleeveCloth, [
      [0.078, 0.12, 0.121],
      [-0.082, 0.189, 0.186],
      [-0.317, 0.193, 0.218],
      [-0.538, 0.234, 0.244],
      [-0.61, 0.273, 0.279],
    ]);
    oval(lower, shade, [0, 0, 0], 0.232, 0.13, 0.237);
    lathe(lower, cream, [
      [0.05, 0.178, 0.174],
      [-0.109, 0.19, 0.191],
      [-0.206, 0.118, 0.121],
      [-0.261, 0.104, 0.11],
    ]);
    lathe(lower, skin, [
      [-0.166, 0.107, 0.106],
      [-0.351, 0.092, 0.089],
      [-0.536, 0.067, 0.068],
    ]);
    surface(lower, cream, 80, 9, (u, t) => {
      const a = u * tau,
        w = 0.111 + t * (0.048 + 0.026 * cos(9 * a));
      return [w * sin(a), -0.238 - 0.131 * t + 0.019 * sin(a * 9) * t, w * cos(a)];
    });
    oval(lower, cream, [0, -0.276, 0], 0.142, 0.066, 0.146);
  }
  const [cardArm, bookArm] = rig.arms,
    cardHand = cardArm.end,
    bookHand = bookArm.end;
  // Thumb on the edge of the binding, fingers curling over the cover.
  const book = group(bookHand, -0.188, 0.088, -0.145);
  book.rotation.set(-0.051, 0.058, -0.164);
  box(book, '#310f20', [0, 0, 0], 0.416, 0.674, 0.16, 0.021);
  box(book, '#ddb579', [-0.014, 0, 0], 0.413, 0.646, 0.134);
  for (let i = -2; i <= 2; i++) box(book, '#93643e', [-0.222, 0, i * 0.023], 0.005, 0.634, 0.005);
  box(book, '#3c1d20', [0, 0, 0.089], 0.444, 0.695, 0.032);
  box(book, gold, [0, 0, 0.105], 0.407, 0.659, 0.012);
  box(book, '#452024', [0, 0, 0.111], 0.382, 0.633, 0.013);
  box(book, gold, [0, 0, 0.118], 0.339, 0.557, 0.008);
  box(book, '#351726', [0, 0, 0.122], 0.327, 0.544, 0.008);
  for (const d of [-1, 1]) {
    for (const e of [-1, 1]) star(book, [d * 0.157, e * 0.261, 0.135], 0.042, gold);
  }
  for (const r of [0.142, 0.129, 0.094]) ring(book, r > 0.13 ? gold : rim, [0, 0.078, 0.135], r, 0.005);
  star(book, [0, 0.078, 0.146], 0.131, gold);
  star(book, [0, -0.179, 0.138], 0.055, gold);
  oval(bookHand, skin, [-0.085, 0.007, 0.049], 0.118, 0.095, 0.055);
  for (let k = 0; k < 4; k++) {
    const y = 0.079 - 0.044 * k,
      x = -0.281 + 0.015 * abs(k - 1);
    finger(
      bookHand,
      [
        [-0.141, y * 0.87, 0.062],
        [-0.202, y, 0.077],
        [x, y - 0.008, 0.073],
        [x - 0.023, y - 0.024, 0.053],
      ],
      0.024,
    );
  }
  finger(
    bookHand,
    [
      [-0.048, 0.038, 0.019],
      [-0.082, 0.103, 0.023],
      [-0.148, 0.143, 0.039],
      [-0.184, 0.142, 0.048],
    ],
    0.032,
  );
  // The original pressed flower bookmark is printed on both sides.
  oval(cardHand, skin, [-0.034, 0.071, 0.02], 0.095, 0.119, 0.071);
  const card = group(cardHand, -0.076, 0.279, 0.083);
  card.rotation.z = 0.26;
  box(card, rim, [0, 0, 0], 0.232, 0.491, 0.025, 0.012);
  box(card, '#fcd69b', [0, 0, 0.01], 0.217, 0.478, 0.018, 0.009);
  detail(card, 0.201, 0.445, 0.022, [
    [54, 266],
    [95, 257],
    [83, 356],
    [123, 347],
  ]);
  ring(card, leather, [0, 0.211, 0.023], 0.016, 0.007);
  const tassel = group(card, 0, 0.219, 0.018);
  tube(
    tassel,
    '#af2629',
    [
      [0, 0, 0],
      [-0.067, 0.049, 0.028],
      [-0.172, 0.017, 0.011],
      [-0.238, -0.15, 0],
    ],
    0.012,
  );
  oval(tassel, gold, [-0.239, -0.158, 0], 0.028, 0.037, 0.027);
  lathe(group(tassel, -0.238, -0.177, 0), gold, [
    [0, 0.018, 0.018],
    [-0.081, 0.035, 0.035],
    [-0.191, 0.062, 0.056],
    [-0.194, 0.001, 0.001],
  ]);
  for (let i = 0; i < 4; i++) {
    const y = 0.142 - 0.041 * i,
      x = -0.154 + 0.011 * abs(i - 1);
    finger(
      cardHand,
      [
        [-0.093, y, 0.025],
        [x, y, 0.048],
        [x - 0.012, y, 0.105],
        [x + 0.032, y + 0.01, 0.132],
      ],
      0.023,
    );
  }
  finger(
    cardHand,
    [
      [0.027, 0.067, 0.046],
      [0.055, 0.137, 0.087],
      [0.022, 0.176, 0.124],
      [-0.019, 0.185, 0.128],
    ],
    0.033,
  );

  tube(
    belt,
    leather,
    [
      [-0.215, 0, 0.228],
      [-0.335, 0.012, 0.286],
      [-0.44, -0.019, 0.321],
    ],
    0.045,
  );
  tube(
    belt,
    rim,
    [
      [-0.215, 0.022, 0.253],
      [-0.335, 0.027, 0.327],
      [-0.44, 0.011, 0.352],
    ],
    0.008,
  );
  ring(belt, gold, [-0.367, 0.019, 0.349], 0.046, 0.012);

  imageMap.needsUpdate = true;
  return ({ t, phase, run, breath, sway, step, throwing, prepare, accent }: Motion) => {
    const swing = sin(phase + 0.58);
    cardArm.solve(
      [
        -0.834 - 0.058 * sway + 0.09 * run + 0.198 * prepare - 0.194 * throwing,
        2.405 +
          0.047 * breath -
          0.086 * run +
          0.216 * swing * run +
          0.202 * prepare +
          0.395 * throwing +
          0.083 * accent,
        0.683 + 0.055 * sin(t * 1.63) - 0.305 * run + 0.396 * run * swing - 0.247 * prepare + 0.226 * throwing,
      ],
      [-0.585, -0.642, -1.04],
    );
    cardHand.rotation.set(
      -0.087 - 0.056 * sway - run * 0.24 * (1 - swing) + 0.077 * prepare + 0.289 * throwing,
      -0.19 + 0.094 * breath - 0.088 * run + 0.521 * prepare - 0.287 * throwing,
      0.076 + 0.072 * sway + 0.082 * run * cos(phase) - 0.424 * prepare + 0.146 * throwing,
      'YXZ',
    );
    bookArm.solve(
      [
        0.549 + 0.028 * sway - 0.018 * run,
        2.13 + 0.011 * breath + 0.037 * run - 0.027 * step,
        0.631 - 0.023 * run * swing + 0.03 * prepare,
      ],
      [1, -0.69, -1],
    );
    bookHand.rotation.set(-0.041 + 0.012 * breath, -0.101 + 0.039 * sway, -0.04 + 0.014 * breath);
    tassel.rotation.set(
      0.035 + 0.369 * run - 0.35 * run * cos(phase + 0.31) + 0.45 * accent,
      0,
      -0.34 - 0.068 * sway + 0.213 * run * sin(phase - 1.5) - 0.16 * throwing,
    );
    cloak.rotation.x = run * (0.46 + 0.072 * cos(2 * phase - 0.68)) + 0.071 * breath + 0.26 * throwing;
    bag.rotation.x = -0.46 + 0.054 * sin(2.132 * t) + run * (-0.18 + 0.093 * cos(phase * 2));
  };
}
