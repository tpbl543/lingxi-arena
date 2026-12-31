import { circle, path } from './brush';
import { groundScale, groundSkew } from './projection';

type Brush = CanvasRenderingContext2D;
type Vertex = [number, number, number];
type Paint = string | CanvasGradient;

// Highlights, enamel, shaded panels, rocker trim.
const paints = [
  ['#e0ccff', '#a687ed', '#6851a6', '#3e335f'],
  ['#ffc7ad', '#df5964', '#a92c44', '#591f38'],
  ['#c1eeff', '#50afd1', '#226e9b', '#163956'],
  ['#fff1b0', '#ffc554', '#c67727', '#70412a'],
  ['#d0e6ff', '#759ade', '#395c9d', '#253453'],
];

// Model space runs from the tail (0) to the nose (100), from -25 to 25
// across the axles and from 0 to 1 in height. Rotate only the footprint.
export function vehicle(c: Brush, w: number, h: number, lift: number, style: number, train = false) {
  const across = w > h;
  const [light, paint, shade, dark] = paints[style] ?? paints[0];
  const point = ([u, v, z]: Vertex): [number, number] => [
    (across ? u / 100 : v / 50 + .5) * w - lift * z * groundSkew,
    (across ? v / 50 + .5 : u / 100) * h - lift * z,
  ];
  function face(color: Paint, ...vertices: Vertex[]) {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(...point(vertices[0]));
    for (let i = 1; i < vertices.length; i++) c.lineTo(...point(vertices[i]));
    c.closePath();
    c.fill();
  }
  function fade(a: Vertex, b: Vertex, ...stops: string[]) {
    const gradient = c.createLinearGradient(...point(a), ...point(b));
    stops.forEach((color, i) => gradient.addColorStop(i / (stops.length - 1), color));
    return gradient;
  }
  const line = (color: string, width: number, ...points: Vertex[]) =>
    path(c, points.flatMap(point), null, color, width);
  const side = (u: number, z: number, length: number, rise: number, color: Paint) =>
    face(color, [u, 25, z], [u + length, 25, z], [u + length, 25, z + rise], [u, 25, z + rise]);
  const end = (v: number, z: number, width: number, rise: number, color: Paint) =>
    face(color, [100, v, z], [100, v + width, z], [100, v + width, z + rise], [100, v, z + rise]);
  const top = (u: number, v: number, length: number, width: number, z: number, color: Paint) =>
    face(color, [u, v, z], [u + length, v, z], [u + length, v + width, z], [u, v + width, z]);
  const rubber = '#101621';
  const glass = fade([78, 0, .56], [63, 0, 1], '#101d30', '#315670', '#82abc1');

  // Postal carriages have a continuous roof, not a passenger car stretched over the track.
  if (train) {
    side(0, 0, 100, 1, fade([0, 25, 0], [0, 25, 1], '#0d1424', '#334669', '#7488a2'));
    side(0, .34, 100, .13, paint);
    for (let x = 3; x < 95; x += 8) side(x, .52, 6, .34, '#17223a');
    end(-25, 0, 50, 1, dark);
    end(-20, .45, 40, .4, glass);
    top(0, -25, 100, 50, 1, fade([0, -25, 1], [0, 25, 1], '#8594aa', '#506588', '#27364e'));
    for (const edge of [-24, 22]) top(0, edge, 100, 2, 1, paint);
    for (let x = 6; x < 94; x += 22) {
      top(x, -14, 18, 28, 1, '#222f45');
      for (let i = 1; i < 17; i += 2) top(x + i, -13, 1.4, 25, 1, '#697e9a');
    }
    return;
  }

  // Chassis, tyres and a chamfered belt line shared by the hood and doors.
  side(5, .08, 90, .45, fade([0, 25, .08], [0, 25, .53], rubber, dark, paint, shade));
  end(-19, .1, 38, .43, fade([100, 0, .1], [100, 0, .53], rubber, shade, paint));
  for (const d of [-1, 1]) {
    face(shade, [95, d * 25, .08], [100, d * 19, .1], [100, d * 19, .54], [95, d * 25, .54]);
    face(dark, [0, d * 19, .12], [5, d * 25, .08], [5, d * 25, .54], [0, d * 19, .54]);
    for (const axle of [19, 81]) {
      face(rubber, [axle - 8, d * 24, 0], [axle + 8, d * 24, 0], [axle + 8, d * 19, 0], [axle - 8, d * 19, 0]);
    }
  }
  const enamel = fade([0, -25, .54], [15, 25, .54], light, paint, paint, shade);
  face(enamel, [0,-19,.54], [5,-25,.54], [95,-25,.54], [100,-19,.54],
    [100,19,.54], [95,25,.54], [5,25,.54], [0,19,.54]);
  side(5, .46, 90, .035, light);
  side(29, .16, 41, .04, shade);
  for (const x of [28, 49, 70]) side(x, .16, .7, .3, dark);
  for (const x of [31, 52]) side(x, .37, 5, .05, '#cad5dc');
  if (across) {
    for (const axle of [19, 81]) {
      const r = Math.min(w * .091, lift * groundScale * .41);
      c.save();
      c.translate(...point([axle, 25, 0]));
      c.transform(1, 0, groundSkew, 1, 0, 0);
      c.scale(1, 1 / groundScale);
      circle(c, 0, -r, r, rubber, '#030a18', 1);
      circle(c, 0, -r, .6 * r, '#566880', '#9babb7', 1);
      for (let i = 0; i < 5; i++) {
        const a = i * Math.PI * .4;
        circle(c, Math.sin(a) * r * .4, -r + Math.cos(a) * r * .4, r * .14, '#182032');
      }
      circle(c, 0, -r, .18 * r, '#dae1e9');
      c.restore();
    }
  }
  // Bumper, grille, running lights and creases along the bonnet.
  end(-19, .13, 38, .055, '#152338');
  end(-10, .27, 20, .23, rubber);
  end(-9, .38, 18, .025, '#6e8293');
  end(-4.5, .19, 9, .1, '#c1ced6');
  for (const d of [-1, 1]) {
    const v = d * 19;
    line(dark, 1.1, [75,v,.54], [94,d*15,.54], [97,d*9,.54]);
    line(light, 1.2, [75,v-d,.54], [94,d*14,.54]);
    top(1, d * 16 - 5, 4, 10, .55, '#ad1731');
    top(1, d * 16 - 4, 2, 8, .56, '#ff605e');
    face('#15293b', [95,d*22,.55], [92,d*16,.55], [99,d*9,.55], [100,v,.55]);
    face('#fff7ce', [95,d*20,.56], [94,d*17,.56], [99,d*11,.56], [99,v,.56]);
    end(d > 0 ? 11 : -19, .38, 8, .12, '#fff8e0');
  }
  // A sloped greenhouse with separate front, rear and side glass.
  face('#112238', [9,-20,.55], [27,-17,.98], [27,17,.98], [9,20,.55]);
  face('#4e7391', [10,-18,.56], [24,-15,.93], [24,16,.93], [10,5,.56]);
  face(glass, [60,-17,.99], [78,-21,.55], [78,21,.55], [60,17,.99]);
  face('#d3ecff42', [60,-15,.99], [77,-19,.58], [77,-15,.58], [60,9,.99]);
  line('#0b1628', 2, [77,-19,.56], [77,19,.56]);
  for (const d of [-1, 1]) {
    if (d === 1) {
      face('#0e1b2b', [9,20,.55], [27,17,.99], [60,17,.99], [78,21,.55]);
      face('#33506a', [21,20,.61], [29,17,.93], [45,17,.93], [45,20,.61]);
      face('#44657f', [49,20,.61], [49,17,.93], [59,17,.93], [72,20,.61]);
    }
    line(d < 0 ? light : paint, 2.1, [9,d*20,.55], [27,d*17,1], [60,d*17,1], [78,d*21,.55]);
    top(68, d * 24 - 2, 6, 4, .65, dark);
    top(68, d * 24 - 2, 5, 4, .7, paint);
  }
  top(26, -17, 35, 34, 1, fade([26,-17,1], [54,17,1], light, paint, paint, shade));
  line('#ffffffa6', 1.15, [27,16,1], [27,-16,1], [60,-16,1]);
  line(dark, 1, [28,15,1], [59,15,1]);
  if (style % 2) {
    top(39, -13, 17, 26, 1, '#24384d');
    top(40, -12, 15, 24, 1, fade([40,-8,1], [55,9,1], '#67839c', '#1a2e46'));
  }
}
