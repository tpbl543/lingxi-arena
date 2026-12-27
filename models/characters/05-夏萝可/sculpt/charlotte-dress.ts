import { gold, light, skin, type SolidRig, type Motion, type P, type Parent } from './solid-rig';
import type { Dress } from './charlotte-solid';
const { PI: pi, cos, sin, abs } = Math,
  tau = 2 * pi;
const cream = '#fff1e3',
  leather = '#643329',
  red = '#803049',
  trim = '#bf8250',
  ribbon = '#682632';

function walkingBoots({ legs, oval, lathe, box, tube, line, surface }: SolidRig) {
  for (const { upper, lower, end } of legs) {
    lathe(upper, skin, [
      [0, 0.144, 0.15],
      [-0.38, 0.151, 0.148],
      [-0.67, 0.118, 0.115],
      [-0.832, 0.1, 0.105],
    ]);
    oval(lower, skin, [0, 0, 0], 0.102, 0.104, 0.109);
    lathe(lower, skin, [
      [0, 0.1, 0.105],
      [-0.27, 0.117, 0.122, -0.015],
      [-0.57, 0.083, 0.086],
      [-0.82, 0.075, 0.078],
    ]);
    surface(lower, cream, 72, 6, (u, t) => {
      const a = u * tau,
        r = 0.099 + (0.044 + 0.015 * cos(12 * a)) * (1 - t);
      return [r * sin(a), -0.376 - 0.126 * t + 0.021 * sin(12 * a) * (1 - t), r * cos(a)];
    });
    lathe(lower, leather, [
      [-0.445, 0.146, 0.15],
      [-0.5, 0.143, 0.145],
      [-0.665, 0.11, 0.115],
      [-0.81, 0.114, 0.128],
    ]);
    lathe(lower, trim, [
      [-0.449, 0.149, 0.157],
      [-0.467, 0.151, 0.156],
      [-0.48, 0.144, 0.151],
    ]);
    for (const s of [-1, 1]) {
      tube(
        lower,
        trim,
        [
          [0.06 * s, -0.45, 0.144],
          [0.045 * s, -0.62, 0.114],
          [0.048 * s, -0.789, 0.122],
        ],
        0.01,
      );
      for (let i = 0; i < 4; i++) {
        const y = -0.492 - i * 0.067,
          z = 0.125 + 0.025 * cos(i * 0.98);
        oval(lower, gold, [s * 0.047, y, z], 0.012, 0.013, 0.012);
        line(lower, '#efc07d', [s * 0.045, y, z], [-s * 0.045, y - 0.052, z + 0.007], 0.007);
      }
    }
    oval(end, leather, [0, 0, 0.018], 0.119, 0.133, 0.144);
    oval(end, leather, [0, -0.04, 0.112], 0.132, 0.112, 0.208);
    oval(end, '#774231', [0, -0.064, 0.214], 0.132, 0.089, 0.141);
    box(end, '#3e2426', [0, -0.143, 0.11], 0.268, 0.066, 0.473, 0.032);
    box(end, trim, [0, -0.116, 0.11], 0.267, 0.018, 0.463, 0.009);
    box(end, '#391f23', [0, -0.17, -0.04], 0.22, 0.05, 0.17, 0.02);
    tube(
      end,
      trim,
      [
        [-0.129, -0.089, 0.211],
        [-0.098, -0.018, 0.211],
        [0, 0.028, 0.198],
        [0.098, -0.018, 0.211],
        [0.129, -0.089, 0.211],
      ],
      0.007,
    );
  }
}

function kitten({ torso, group, tube, oval, lathe, lock }: SolidRig) {
  const body = group(torso, 0.06, 2.317, 0.536),
    orange = '#e79a49',
    white = '#fff4de',
    ink = '#512c29';
  oval(body, orange, [0, -0.047, 0], 0.256, 0.318, 0.202);
  oval(body, white, [0, -0.061, 0.092], 0.222, 0.288, 0.128);
  const head = group(body, 0.036, 0.238, 0.024);
  oval(head, orange, [0, 0, 0], 0.302, 0.244, 0.227);
  oval(head, white, [0, -0.082, 0.066], 0.282, 0.172, 0.179);
  for (const s of [-1, 1]) {
    const ear = group(head, 0.213 * s, 0.125, 0);
    ear.rotation.z = -s * 0.34;
    lathe(ear, orange, [
      [0.224, 0.005, 0.004],
      [0.154, 0.065, 0.037],
      [0.059, 0.108, 0.074],
      [0, 0.118, 0.078],
    ]);
    lathe(ear, '#ffb8a0', [
      [0.18, 0.002, 0.002, 0.024],
      [0.106, 0.052, 0.027, 0.045],
      [0.05, 0.076, 0.038, 0.045],
    ]);
    tube(
      head,
      ink,
      [
        [s * 0.17, -0.01, 0.197],
        [s * 0.123, 0.018, 0.214],
        [s * 0.073, -0.005, 0.225],
      ],
      0.012,
    );
    tube(
      head,
      ink,
      [
        [0, -0.077, 0.248],
        [s * 0.048, -0.114, 0.243],
        [s * 0.096, -0.094, 0.233],
      ],
      0.007,
    );
    for (let j = 0; j < 3; j++)
      tube(
        head,
        '#88513b',
        [
          [s * 0.121, -0.075 - j * 0.023, 0.219],
          [s * 0.21, -0.071 - j * 0.034, 0.202],
          [s * 0.353, -0.057 - j * 0.049, 0.18],
        ],
        0.003,
      );
    oval(body, white, [s * 0.145, -0.272, 0.132], 0.083, 0.124, 0.088);
    oval(body, white, [s * 0.193, 0.01, 0.171], 0.072, 0.112, 0.073);
    lock(
      head,
      '#b76530',
      [
        [s * 0.074, 0.226, 0.049],
        [s * 0.062, 0.168, 0.161],
        [s * 0.042, 0.087, 0.213],
      ],
      0.026,
      0.013,
    );
  }
  oval(head, ink, [0, -0.064, 0.244], 0.033, 0.019, 0.013);
  tube(
    body,
    orange,
    [
      [-0.15, -0.243, -0.08],
      [-0.432, -0.28, -0.02],
      [-0.5, -0.096, 0.03],
      [-0.424, -0.034, 0.057],
    ],
    0.052,
  );
  oval(body, white, [-0.42, -0.034, 0.057], 0.058, 0.061, 0.062);
  return (m: Motion) => {
    body.position.y = 2.317 + 0.019 * m.breath + 0.024 * m.step;
    head.rotation.set(0.035 * m.breath, 0.124 * m.sway, -0.12 + 0.046 * m.breath);
  };
}
function umbrella({ group, lathe, tube, oval, line, torso, surface }: SolidRig) {
  const shaft = group(torso, 0.029, 2.356, 0.632);
  line(shaft, leather, [0, -1.04, 0], [0, 0.638, 0], 0.028);
  tube(
    shaft,
    gold,
    [
      [0, 0.571, 0],
      [0, 0.79, 0],
      [0.062, 0.905, 0],
      [0.179, 0.927, 0],
      [0.259, 0.846, 0],
      [0.233, 0.781, 0],
    ],
    0.043,
    32,
  );
  oval(shaft, gold, [0.233, 0.781, 0], 0.043, 0.043, 0.043);
  lathe(shaft, '#532532', [
    [0.61, 0.042, 0.042],
    [0.563, 0.047, 0.047],
    [0.533, 0.046, 0.046],
  ]);
  surface(shaft, '#a82d40', 80, 12, (u, v) => {
    const a = u * tau,
      r = (0.144 + 0.016 * cos(10 * a)) * (1 - 0.83 * v);
    return [r * sin(a), 0.524 - 1.487 * v + 0.033 * sin(10 * a) * (1 - v), r * cos(a)];
  });
  for (let j = 0; j < 10; j++) {
    const a = (tau * j) / 10;
    line(shaft, '#611a2d', [0.161 * sin(a), 0.526, 0.161 * cos(a)], [0.025 * sin(a), -0.959, 0.025 * cos(a)], 0.006);
  }
  lathe(shaft, ribbon, [
    [0.282, 0.152, 0.152],
    [0.178, 0.143, 0.143],
  ]);
  oval(shaft, gold, [0, 0.225, 0.141], 0.022, 0.022, 0.014);
  lathe(shaft, gold, [
    [-0.907, 0.047, 0.047],
    [-1.041, 0.031, 0.031],
    [-1.13, 0.001, 0.001],
  ]);
  return shaft;
}

export function dayCostume(rig: SolidRig, tier: number, dress: Dress) {
  const { torso, pelvis, group, lathe, oval, tube, texture, pat, surface, lock, arms, finger, box } = rig;
  const { drape } = dress,
    cat = tier === 1,
    rain = tier === 2,
    green = tier === 3,
    cloak = rain || green;
  const fabric = [red, '#f6c469', '#8d263b', '#fff0df'][tier],
    coat = green ? '#24433b' : '#92263b',
    edge = cat ? '#ce8942' : green ? '#d1a567' : '#b66056';
  walkingBoots(rig);
  function silk(color: string, n: number, leaf = false) {
    return texture(1536, 384, (c) => {
      c.fillStyle = color;
      c.fillRect(0, 0, 1536, 384);
      for (let j = 0; j < n; j++) {
        c.save();
        c.translate((1536 * j) / n, 0);
        c.scale(1536 / n / 120, 1);
        const g = c.createLinearGradient(0, 0, 120, 0);
        g.addColorStop(0, '#270d263f');
        g.addColorStop(0.48, '#ffedbc22');
        g.addColorStop(0.86, '#51193113');
        g.addColorStop(1, '#2a0b253f');
        c.fillStyle = g;
        c.fillRect(0, 0, 120, 384);
        if (leaf) {
          c.translate(60, 343);
          pat(c, 'M-1 2 Q-12 -28 0 -54 Q10 -77 0 -105 Q14 -89 3 -52 Q-8 -21 2 4Z', gold);
          for (const d of [-1, 1]) {
            c.save();
            c.scale(d, 1);
            pat(
              c,
              'M0 0 Q44 -11 56 -50 Q51 -13 0 4 M3 -18 Q4 -41 27 -49 Q23 -28 3 -18 M5 -54 Q5 -73 22 -80 Q19 -63 5 -54 M20 -6 Q36 -21 56 -14 Q46 -4 20 -6 M27 -15 Q23 -39 48 -50 Q40 -23 27 -15',
              light,
            );
            c.restore();
          }
        }
        c.restore();
      }
      for (const [y, h] of [
        [349, 3],
        [361, leaf ? 10 : 4],
        [378, 3],
      ]) {
        c.fillStyle = leaf ? gold : edge;
        c.fillRect(0, y, 1536, h);
      }
    });
  }
  // The hem, lining and lace share the knee deformation of the base rig.
  function flounce(y: number, h: number, width: number, color: string, frill: boolean) {
    const n = frill ? 34 : 14;
    drape(
      frill ? cream : silk(color, n),
      (u, t) => {
        const a = (u - 0.5) * tau,
          q = cos(n * a),
          r =
            (frill ? width - 0.126 : 0.34) +
            (frill ? 0.126 : width - 0.34) * t +
            (cat && width === 0.728 ? 0.051 * t : 0) +
            0.034 * t * q +
            0.025 * sin(t * pi);
        return [r * sin(a), y - h * t + 0.021 * t * q + 0.023 * t * cos(a), r * 0.83 * cos(a)];
      },
      frill ? 168 : 112,
      frill ? 5 : 13,
    );
  }
  const skirt = green ? 0.949 : cat ? 0.93 : 0.827;
  flounce(0.25 - skirt + 0.093, 0.196, cat ? 0.864 : 0.771, cream, true);
  flounce(0.25, skirt, cat ? 0.87 : 0.779, fabric, false);
  if (cat || green) {
    flounce(-0.175, 0.192, cat ? 0.79 : 0.719, cream, true);
    flounce(0.25, 0.551, 0.728, fabric, false);
  }
  lathe(torso, cloak || cat ? cream : red, [
    [2.988, 0.154, 0.148],
    [2.906, 0.282, 0.2],
    [2.794, 0.396, 0.231],
    [2.66, 0.409, 0.269],
    [2.48, 0.37, 0.259],
    [2.18, 0.315, 0.224],
    [2.007, 0.353, 0.266],
    [1.935, 0.378, 0.278],
  ]);
  if (cat)
    lathe(torso, fabric, [
      [2.55, 0.398, 0.277],
      [2.452, 0.38, 0.266],
      [2.17, 0.32, 0.231],
      [2.005, 0.37, 0.27],
    ]);
  const belt = group(pelvis, 0, 0.228, 0);
  lathe(belt, cloak ? leather : cat ? '#eca851' : '#55222e', [
    [0.075, 0.349, 0.264],
    [0.012, 0.369, 0.279],
    [-0.056, 0.406, 0.311],
  ]);
  if (!cat) {
    box(belt, gold, [0, 0, 0.298], 0.183, 0.122, 0.028);
    box(belt, leather, [0, 0, 0.316], 0.135, 0.082, 0.02);
    box(belt, trim, [0.045, 0, 0.334], 0.078, 0.015, 0.014);
  }
  for (let k = 0; k < 3; k++)
    oval(torso, cat ? '#aa5937' : gold, [0, 2.491 - 0.14 * k, 0.27 - 0.017 * k], 0.029, 0.032, 0.019);
  function bow(parent: Parent, p: P, color: string, size: number) {
    const knot = group(parent, ...p);
    knot.scale.setScalar(size);
    for (const s of [-1, 1]) {
      const loop = group(knot);
      loop.rotation.z = -s * 1.24;
      lathe(loop, color, [
        [0.263, 0.009, 0.011],
        [0.23, 0.123, 0.061],
        [0.16, 0.111, 0.061],
        [0.04, 0.04, 0.026],
        [0, 0.019, 0.015],
      ]);
      tube(
        loop,
        edge,
        [
          [0, 0.02, 0.026],
          [0.017 * s, 0.137, 0.056],
          [0.024 * s, 0.207, 0.055],
        ],
        0.006,
      );
      const trail = group(knot);
      trail.rotation.z = 0.31 * s;
      surface(trail, color, 12, 14, (u, t) => [
        (u - 0.5) * (0.067 + 0.065 * t),
        -0.374 * t + 0.057 * t ** 4 * (1 - abs(2 * u - 1)),
        0.018 * cos(tau * u) + 0.042 * sin(t * pi) + 0.08 * t,
      ]);
    }
    oval(knot, color, [0, 0, 0.031], 0.078, 0.073, 0.068);
    return knot;
  }
  if (!cloak) {
    const knot = bow(belt, [0, 0, -0.327], cat ? fabric : red, cat ? 1.24 : 0.78);
    knot.rotation.set(-0.435, pi, 0);
    for (const s of [-1, 1]) {
      // Folded collar and pinafore straps continue over the shoulders.
      const collar = (u: number, t: number): P => {
        const x = 0.015 + 0.276 * u;
        return [
          s * x,
          2.974 - 0.078 * u - t * (0.201 + 0.062 * sin(u * pi) - 0.079 * u),
          0.157 + 0.122 * t - 0.124 * u * u + 0.021 * sin(t * pi),
        ];
      };
      surface(torso, cream, 27, 10, collar);
      tube(
        torso,
        cat ? '#efc79c' : ribbon,
        Array.from({ length: 20 }, (_, i) => collar(i / 19, 0.938)),
        0.009,
      );
      tube(
        torso,
        cat ? fabric : cream,
        [
          [s * 0.18, 2.048, 0.225],
          [s * 0.239, 2.53, 0.224],
          [s * 0.299, 2.829, 0.172],
          [s * 0.281, 2.921, 0],
          [s * 0.28, 2.817, -0.18],
          [s * 0.197, 2.073, -0.206],
        ],
        cat ? 0.036 : 0.015,
      );
      if (cat)
        for (let j = 0; j < 11; j++) {
          const a = j / 10;
          oval(
            torso,
            '#ffd883',
            [s * (0.248 + 0.062 * sin(pi * a)), 2.515 + 0.394 * a, 0.232 - 0.186 * a * a],
            0.055,
            0.033,
            0.034,
          ).rotation.z = -0.28 * s;
        }
    }
    bow(torso, [0, 2.725, 0.298], ribbon, 0.67);
    if (!cat) oval(torso, gold, [0, 2.725, 0.372], 0.039, 0.045, 0.024);
  }
  const cape = group(torso, 0, 2.965, 0);
  if (cloak) {
    const cloth = silk(coat, 10, true);
    function panel(u: number, t: number): P {
      const a = (u - 0.5) * (tau - 0.42 - 0.934 * t),
        r = 0.282 + 0.538 * sin(t * pi * 0.44) ** 0.53 + 0.248 * t * t + 0.047 * t * cos(11 * a);
      return [-r * sin(a), -t * (1.89 + 0.161 * cos(a)) + 0.026 * t * cos(11 * a), -0.789 * r * cos(a) - 0.101 * t];
    }
    surface(cape, cloth, 110, 26, panel);
    for (const side of [0, 1])
      tube(
        cape,
        gold,
        Array.from({ length: 33 }, (_, i) => panel(side, i / 32)),
        0.016,
        44,
      );
    const hood = group(torso, 0, 2.935, -0.229);
    oval(hood, coat, [0, -0.124, -0.101], 0.492, 0.33, 0.268);
    tube(
      hood,
      green ? '#182f2d' : '#671b2d',
      [
        [-0.389, 0.041, -0.098],
        [-0.303, 0.083, -0.274],
        [0, 0.017, -0.365],
        [0.303, 0.083, -0.274],
        [0.389, 0.041, -0.098],
      ],
      0.096,
      28,
    );
    surface(torso, silk(coat, 9, true), 96, 16, (u, t) => {
      const a = (u - 0.5) * (tau - 0.083 - 1.31 * t),
        w = 0.232 + 0.568 * sin(t * 1.51);
      return [-w * sin(a), 3.031 - 0.58 * t + 0.181 * cos(a) ** 6 * t * (cos(a) < 0 ? 1 : 0), -0.76 * w * cos(a)];
    });
    if (green) {
      for (let k = 0; k < 26; k++) {
        const a = ((k + 0.5) / 26) * 4.86 - 2.43;
        const point = (r: number, y: number, da = 0): P => [sin(a + da) * r, y, -cos(a + da) * r * 0.81];
        lock(
          torso,
          k % 2 ? '#fff8eb' : '#eddcc9',
          [
            point(0.48, 2.933),
            point(0.652, 2.844),
            point(0.758, 2.769, 0.04),
            point(0.843, 2.619 + 0.034 * sin(k), 0.1),
          ],
          0.109,
          0.046,
          undefined,
          [sin(a), 0, -cos(a)],
        );
      }
    }
    bow(torso, [0, 2.777, 0.461], green ? leather : ribbon, 0.87);
    if (green) {
      oval(torso, gold, [0, 2.78, 0.538], 0.118, 0.141, 0.059);
      oval(torso, '#246d54', [0, 2.78, 0.58], 0.079, 0.103, 0.046);
      oval(torso, '#fff9da', [-0.024, 2.813, 0.621], 0.015, 0.028, 0.008);
    }
  }
  for (const { upper, lower, s, end } of arms) {
    oval(upper, cloak ? coat : cream, [0, -0.037, 0], 0.187, 0.173, 0.18);
    lathe(upper, cloak ? coat : cream, [
      [0.06, 0.152, 0.15],
      [-0.121, 0.199, 0.204],
      [-0.282, 0.217, 0.224],
      [-0.414, 0.133, 0.132],
      [-0.462, 0.129, 0.123],
    ]);
    lathe(upper, cloak ? cream : skin, [
      [-0.364, 0.117, 0.116],
      [-0.553, 0.099, 0.098],
    ]);
    oval(lower, cloak ? cream : skin, [0, 0, 0], 0.107, 0.111, 0.105);
    lathe(lower, skin, [
      [0, 0.102, 0.106],
      [-0.26, 0.097, 0.098],
      [-0.55, 0.069, 0.067],
    ]);
    if (cloak)
      lathe(lower, cream, [
        [0, 0.116, 0.121],
        [-0.205, 0.123, 0.128],
        [-0.423, 0.093, 0.095],
      ]);
    const piece = cloak ? lower : upper;
    surface(piece, cream, 80, 7, (u, t) => {
      const a = u * tau,
        r = (cloak ? 0.1 : 0.135) + (0.052 + 0.023 * sin(10 * a)) * t;
      return [r * sin(a), -0.391 - 0.137 * t + 0.019 * t * sin(10 * a), r * cos(a)];
    });
    lathe(piece, '#efd2bc', [
      [-0.39, cloak ? 0.1 : 0.145, cloak ? 0.1 : 0.145],
      [-0.42, cloak ? 0.11 : 0.149, cloak ? 0.11 : 0.149],
    ]);
    oval(end, skin, [0, -0.069, 0.002], 0.092, 0.114, 0.061);
    for (let k = 0; k < 4; k++) {
      const x = (k - 1.5) * 0.04 * s,
        h = 0.24 - 0.021 * abs(k - 1);
      finger(
        end,
        [
          [x, -0.12, 0.013],
          [x * 1.28, -0.176, 0.019],
          [x * 1.42, -h, cat || rain ? 0.07 : 0.033],
          [x * 1.37, -h - 0.017, cat || rain ? 0.096 : 0.053],
        ],
        0.022,
      );
    }
    finger(
      end,
      [
        [-s * 0.053, -0.035, 0.017],
        [-s * 0.1, -0.084, 0.047],
        [-s * 0.106, -0.138, 0.071],
      ],
      0.03,
    );
  }
  const pet = cat ? kitten(rig) : null,
    parasol = rain ? umbrella(rig) : null;
  return (m: Motion) => {
    const { sway, phase, run, breath, throwing, prepare } = m;
    cape.rotation.x = 0.013 * breath + run * (0.364 + 0.035 * sin(phase * 2)) + 0.133 * throwing;
    pet?.(m);
    if (parasol) parasol.rotation.z = -0.51 - 0.044 * sway - 0.055 * run + 0.193 * throwing;
    arms.forEach(({ solve, s, end }) => {
      const swing = s * run * sin(phase + 0.62),
        reach = s < 0 ? throwing : 0;
      if (cat) {
        solve([s * 0.238, 2.219 + 0.021 * breath + 0.026 * m.step, 0.676], [s, -0.92, -0.76]);
        end.rotation.set(-0.171, 0, -s * 1.41);
      } else if (parasol) {
        const y = s < 0 ? 0.142 : -0.123;
        solve(
          [0.032 - y * sin(parasol.rotation.z) + s * 0.098, 2.356 + y * cos(parasol.rotation.z) + 0.026, 0.724],
          [s, -0.93, -0.51],
        );
        end.rotation.set(0.341, 0, -s * 1.409);
      } else {
        solve(
          [
            s * (0.728 + 0.035 * sway - 0.084 * run + 0.202 * reach),
            1.839 + 0.033 * breath + 0.237 * run + 0.139 * swing + 0.816 * reach + 0.163 * prepare,
            0.279 + 0.535 * swing + 0.642 * reach - 0.31 * prepare,
          ],
          [s * 0.86, -0.36, -1],
        );
        end.rotation.set(-0.262 - 0.42 * run - 0.159 * swing - 1.65 * reach, 0.278 * s, 0.17 * s + 0.513 * s * reach);
      }
    });
  };
}
