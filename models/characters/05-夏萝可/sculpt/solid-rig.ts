import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Pose } from '../../../runtime/pose';
const pi = Math.PI,
  tau = 2 * pi,
  { sin, cos, pow, abs, max, min, sqrt } = Math;
const V = T.Vector3,
  up = new V(0, 1, 0);
export type P = [number, number, number];
export type Parent = T.Object3D;
export type Paint = string | T.Material;
// Sections from top to bottom. Each entry is height, half-width, depth and optional forward offset.
export type Section = [number, number, number, number?];

export const skin = '#ffcfaf',
  gold = '#efa950',
  light = '#ffdb81';
export type Motion = {
  t: number;
  run: number;
  phase: number;
  breath: number;
  sway: number;
  r: number;
  step: number;
  prepare: number;
  throwing: number;
  accent: number;
  blink: number;
};
export type SolidRig = ReturnType<typeof solidRig>;
export type SolidModel = { scene: T.Scene; head: T.Group; pose: (p: Pose) => void; dispose: () => void };

// Amount of eyelid closure. Replaying the same pose must produce the same blink.
export function eyelidClosure(time: number) {
  const t = (time + 0.62) % 3.8;
  const distance = min(abs(t - 2.61), abs(t - 2.926) + 0.022);
  return smooth((0.105 - distance) / 0.085);
}

export function between(items: Section[], v: number) {
  const f = v * (items.length - 1),
    j = Math.min(items.length - 2, Math.floor(f)),
    t = f - j;
  return [0, 1, 2, 3].map((i) => {
    const a = items[Math.max(0, j - 1)][i] ?? 0,
      b = items[j][i] ?? 0,
      c = items[j + 1][i] ?? 0,
      d = items[Math.min(items.length - 1, j + 2)][i] ?? 0;
    return b + t * 0.5 * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * b - a - 3 * c + d)));
  });
}
export function stop(t: number) {
  return min(1, max(0, t));
}
export function smooth(x: number) {
  const t = stop(x);
  return t * t * (3 - 2 * t);
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
// Time, foot height, fore-aft travel, instep pitch. Constant speed during ground contact.
const stride = [
  [0, 0.192, 0.563, -0.103],
  [0.074, 0.191, 0.356, 0],
  [0.2, 0.191, 0, 0],
  [0.318, 0.212, -0.332, 0.083],
  [0.39, 0.316, -0.532, 0.417],
  [0.467, 0.529, -0.741, 0.839],
  [0.56, 0.76, -0.798, 1.13],
  [0.653, 0.798, -0.489, 1.02],
  [0.748, 0.636, 0.086, 0.673],
  [0.837, 0.474, 0.506, 0.222],
  [0.925, 0.304, 0.676, -0.151],
  [1, 0.192, 0.563, -0.103],
  [1.074, 0.191, 0.356, 0],
];
function gait(u: number, k: number) {
  let j = 0;
  while (stride[j + 1][0] < u) j++;
  const a = j ? stride[j - 1] : [-0.075, 0.304, 0.676, -0.151],
    b = stride[j],
    c = stride[j + 1],
    d = stride[j + 2];
  const h = c[0] - b[0],
    t = (u - b[0]) / h;
  return (
    mix(b[k], c[k], smooth(t)) +
    h * t * (1 - t) * (((1 - t) * (c[k] - a[k])) / (c[0] - a[0]) - (t * (d[k] - b[k])) / (d[0] - b[0]))
  );
}

export function solidRig() {
  const materials = new Map<string, T.Material>();
  function mat(p: Paint) {
    if (typeof p !== 'string') return p;
    if (!materials.has(p))
      materials.set(
        p,
        new T.MeshPhongMaterial({
          color: p,
          specular: p === gold || p === light ? 0xffcf70 : 0x121018,
          shininess: 30,
          side: T.DoubleSide,
        }),
      );
    return materials.get(p)!;
  }
  function add<G extends Parent>(g: Parent, x: G, pos: P) {
    g.add(x);
    x.position.set(...pos);
    return x;
  }
  const group = (g: Parent, x = 0, y = 0, z = 0) => add(g, new T.Group(), [x, y, z]);
  function mesh(g: Parent, geo: T.BufferGeometry, p: Paint, pos: P = [0, 0, 0]) {
    return add(g, new T.Mesh(geo, mat(p)), pos);
  }
  const sph = new T.SphereGeometry(1, 20, 14),
    small = new T.SphereGeometry(1, 10, 8);
  function oval(g: Parent, p: Paint, pos: P, w: number, h: number, d: number) {
    const o = mesh(g, max(w, h, d) < 0.086 ? small : sph, p, pos);
    o.scale.set(w, h, d);
    return o;
  }
  function box(g: Parent, p: Paint, pos: P, w: number, h: number, d: number, r = 0.012) {
    return mesh(g, new RoundedBoxGeometry(w, h, d, 2, r), p, pos);
  }
  function surface(g: Parent, p: Paint, n: number, m: number, fn: (u: number, v: number) => P, flip = false) {
    const attr: number[] = [],
      idx: number[] = [],
      uv: number[] = [];
    for (let j = 0; j <= m; j++)
      for (let i = 0; i <= n; i++) {
        const a = j * (n + 1) + i,
          b = a + n + 1;
        attr.push(...fn(i / n, j / m));
        uv.push(i / n, 1 - j / m);
        if (i < n && j < m) idx.push(...(flip ? [a, a + 1, b, b, a + 1, b + 1] : [a, b, a + 1, b, b + 1, a + 1]));
      }
    const geom = new T.BufferGeometry();
    geom.setAttribute('position', new T.Float32BufferAttribute(attr, 3));
    geom.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geom.setIndex(idx);
    geom.computeVertexNormals();
    return mesh(g, geom, p);
  }
  function tube(g: Parent, p: Paint, pts: P[], r: number, N = 14) {
    const path = new T.CatmullRomCurve3(pts.map((a) => new V(...a)));
    return mesh(g, new T.TubeGeometry(path, N, r, 6, false), p);
  }
  function ring(g: Parent, p: Paint, at: P, r: number, thick: number) {
    const k = mesh(g, new T.TorusGeometry(r, thick, 8, 28), p, at);
    return k;
  }
  function lathe(g: Parent, p: Paint, rows: Section[], N = 36) {
    return surface(g, p, N, (rows.length - 1) * 3, (u, v) => {
      const [y, w, d, z] = between(rows, v),
        a = tau * (u - 0.5);
      return [w * sin(a), y, z + d * cos(a)];
    });
  }
  function line(g: Parent, p: Paint, a: P, b: P, r: number, r2 = r) {
    const dir = new V(...b).sub(new V(...a)),
      mid = new V(...a).lerp(new V(...b), 0.5);
    const q = mesh(g, new T.CylinderGeometry(r2, r, dir.length(), 14), p, mid.toArray() as P);
    q.quaternion.setFromUnitVectors(up, dir.normalize());
    return q;
  }
  function texture(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    paint(canvas.getContext('2d')!);
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return new T.MeshPhongMaterial({ map, specular: 0x080505, side: T.DoubleSide });
  }
  function pat(c: CanvasRenderingContext2D, s: string, fill: string | CanvasGradient, stroke?: string, w = 1) {
    const p = new Path2D(s);
    c.fillStyle = fill;
    c.fill(p);
    if (stroke) {
      c.lineWidth = w;
      c.strokeStyle = stroke;
      c.stroke(p);
    }
  }
  function dot(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, p: string | CanvasGradient) {
    c.fillStyle = p;
    c.beginPath();
    c.ellipse(x, y, w, h, 0, 0, tau);
    c.fill();
  }
  const scene = new T.Scene(),
    world = group(scene),
    root = group(world),
    pelvis = group(root, 0, 1.79, 0),
    chest = group(pelvis, 0, 0.19, 0);
  const torso = group(chest, 0, -1.98, 0),
    neck = group(torso, 0, 3.34, -0.015),
    head = group(neck, 0, 0.26, 0.052);
  scene.add(new T.HemisphereLight(0xfff5ee, 0xffd4de, 1.47));
  function lightAt(col: number, intensity: number, pos: P) {
    const lit = new T.DirectionalLight(col, intensity);
    lit.position.set(...pos);
    scene.add(lit);
  }
  lightAt(0xfff3eb, 1.89, [-3, 5, 4]);
  lightAt(0xd8e6ff, 0.78, [3, 2, 2]);
  lightAt(0xffd19b, 3.05, [1, 3, -4]);
  const shadowMap = texture(256, 256, (c) => {
    const h = c.createRadialGradient(128, 128, 1, 128, 128, 128);
    h.addColorStop(0, '#050418e8');
    h.addColorStop(0.55, '#05041878');
    h.addColorStop(1, '#05041800');
    c.fillStyle = h;
    c.fillRect(0, 0, 256, 256);
  }).map;
  function shadow(w: number, d: number) {
    const s = mesh(
      world,
      new T.PlaneGeometry(w, d),
      new T.MeshBasicMaterial({ transparent: true, map: shadowMap, depthWrite: false }),
      [0, 0.002, 0],
    );
    s.rotation.x = -pi / 2;
    return s;
  }
  shadow(3.1, 1.9);
  // Blend the base into the collar, with the upper rings following the skull.
  const neckMaterial = texture(8, 128, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#bd7061');
    g.addColorStop(0.46, '#e89f80');
    g.addColorStop(0.82, '#ffd5b7');
    g.addColorStop(1, '#f3b798');
    c.fillStyle = g;
    c.fillRect(0, 0, 8, 128);
  });
  const throat = lathe(torso, neckMaterial, [
    [3.57, 0.209, 0.206, 0.042],
    [3.44, 0.176, 0.16, 0.018],
    [3.34, 0.136, 0.134, 0.003],
    [3.235, 0.12, 0.112, -0.002],
    [3.105, 0.115, 0.109],
    [3.016, 0.137, 0.121],
    [2.957, 0.212, 0.155],
    [2.893, 0.312, 0.17],
  ]);
  const verts = throat.geometry.getAttribute('position'),
    rest = new Float32Array(verts.array),
    point = new T.Vector3(),
    deformed = new T.Vector3();
  function turnNeck() {
    for (let i = 0; i < verts.count; i++) {
      point.fromArray(rest, 3 * i);
      const weight = smooth((point.y - 3.01) / 0.38);
      deformed.copy(point).sub(neck.position).applyQuaternion(neck.quaternion).add(neck.position);
      point.lerp(deformed, weight);
      verts.setXYZ(i, point.x, point.y, point.z);
    }
    verts.needsUpdate = true;
    throat.geometry.computeVertexNormals();
  }
  // Solid hair locks with tapered elliptical cross sections.
  function lock(g: Parent, p: Paint, pts: P[], w: number, d: number, glint?: string, axis: P = [0, 0, 1]) {
    const path = new T.CatmullRomCurve3(pts.map((a) => new V(...a))),
      dir = new V(...axis);
    function section(v: number, a: number): P {
      const center = path.getPoint(v),
        t = path.getTangent(v),
        across = new V().crossVectors(dir, t).normalize(),
        out = new V().crossVectors(t, across);
      const k = pow(max(0.00001, sin(pi * pow(v, 1.18))), 0.81) * (0.96 + 0.33 * cos(v * pi));
      return center
        .addScaledVector(across, w * k * sin(a))
        .addScaledVector(out, d * k * cos(a))
        .toArray() as P;
    }
    const strand = surface(g, p, 16, 30, (u, v) => section(v, u * tau));
    if (glint) {
      tube(
        g,
        glint,
        Array.from({ length: 15 }, (_, i) => section(0.23 + i * 0.042, -0.43)),
        0.004,
        18,
      );
    }
    return strand;
  }
  // Two-link limbs. World-relative foot targets keep the feet on the ground.
  function joint(parent: Parent, origin: P, l1: number, l2: number) {
    const upper = group(parent, ...origin),
      lower = group(parent),
      end = group(parent),
      down = new V(0, -1, 0);
    function solve(p: P, pole: P) {
      const dir = new V(...p).sub(upper.position),
        len = Math.min(l1 + l2 - 0.001, dir.length());
      dir.normalize();
      const a = (l1 * l1 - l2 * l2 + len * len) / (2 * len),
        towards = new V(...pole);
      towards.addScaledVector(dir, -dir.dot(towards)).normalize();
      end.position.copy(upper.position).addScaledVector(dir, len);
      lower.position
        .copy(upper.position)
        .addScaledVector(dir, a)
        .addScaledVector(towards, sqrt(max(0, l1 * l1 - a * a)));
      upper.quaternion.setFromUnitVectors(down, lower.position.clone().sub(upper.position).normalize());
      lower.quaternion.setFromUnitVectors(down, end.position.clone().sub(lower.position).normalize());
    }
    return { upper, lower, end, solve };
  }
  function finger(g: Parent, points: P[], r: number) {
    for (let j = 0; j < points.length; j++) {
      const k = r * (1 - (0.19 * j) / (points.length - 1));
      oval(g, skin, points[j], k, k, k);
      if (j > 0) line(g, skin, points[j - 1], points[j], k * 1.05, k);
    }
  }
  function porcelain(map: T.Texture | null, f = 0.75) {
    const m = new T.MeshPhongMaterial({ map, emissiveMap: map, shininess: 16, specular: 0x060304, side: T.DoubleSide });
    m.emissive.setRGB(f, f, f);
    m.color.setRGB(1 - f, 1 - f, 1 - f);
    return m;
  }
  const inkMat = new T.ShaderMaterial({
    vertexShader: `void main(){
  vec4 p=modelViewMatrix*vec4(position,1.);
  p.xyz+=normalize(normalMatrix*normal)*.006;
  gl_Position=projectionMatrix*p;
 }`,
    fragmentShader: `void main(){
  gl_FragColor=vec4(.039,.008,.013,1.);
  #include <colorspace_fragment>
 }`,
    side: T.BackSide,
  });

  function outline(item: T.Mesh) {
    const shell = mesh(item, item.geometry, inkMat);
    shell.renderOrder = 2;
    return shell;
  }
  const legs = [-1, 1].map((s) => ({
    ...joint(pelvis, [s * 0.199, 0, 0], 0.831, 0.817),
    shade: shadow(0.66, 0.83),
    s,
  }));
  const arms = [-1, 1].map((s) => ({ ...joint(torso, [s * 0.441, 2.779, -0.006], 0.555, 0.54), s }));
  const alternateMaterials = new Set<T.Material>();
  function finish(update: (motion: Motion) => void): SolidModel {
    function pose(pose: Pose) {
      const { time: t, speed: run, charge: prepare, strike: throwing } = pose;
      const u = (((pose.stride / tau) % 1) + 1) % 1,
        phase = u * tau,
        breath = sin(2.73 * t),
        sway = sin(t * 1.74),
        r = sin(phase + 0.77);
      const accent = throwing * throwing;
      const step = run * cos(phase * 2 - 2.24),
        bounce = 0.02 * breath * (1 - run) - 0.074 * step;
      const swayX = mix(0.028 * sway, -0.039 * sin(phase + 0.31), run) + 0.068 * prepare - 0.047 * throwing;
      pelvis.position.set(
        swayX,
        1.79 - 0.134 * run + bounce - 0.113 * prepare - 0.042 * throwing,
        0.039 * prepare - 0.061 * throwing,
      );
      const twist = 0.061 + 0.043 * sin(1.7 * t) + 0.21 * run * r - 0.63 * prepare + 0.472 * throwing;
      chest.rotation.set(
        0.018 +
          0.029 * breath * (1 - run) +
          run * (0.288 - 0.039 * cos(2 * phase)) -
          0.093 * prepare +
          0.118 * throwing,
        twist,
        -0.029 + 0.022 * sway + run * 0.077 * sin(phase - 0.86) + 0.128 * throwing - 0.073 * prepare,
        'YXZ',
      );
      neck.rotation.set(
        -0.057 + 0.017 * sin(t * 2.91 + 0.5) - run * 0.235 + 0.043 * step + 0.13 * prepare - 0.151 * throwing,
        -twist * 0.84 + 0.115 * sin(1.08 * t) - 0.383 * throwing,
        0.092 + 0.024 * sin(t * 1.918) - 0.069 * throwing - 0.037 * run * cos(phase),
        'YXZ',
      );
      turnNeck();
      legs.forEach(({ s, solve, end, shade }, i) => {
        const p = (u + i * 0.5) % 1,
          z = mix(0.116 * s, gait(p, 2), run);
        const h = mix(0.19, gait(p, 1), run);
        const side = z * pose.across * run;
        solve(
          [
            s * mix(0.268 + 0.058 * throwing, 0.166, run) - pelvis.position.x + side,
            h - pelvis.position.y,
            z * mix(1, pose.forward, run) - pelvis.position.z,
          ],
          [s * mix(0.232, 0.051, run), 0, 1],
        );
        end.rotation.set(run * gait(p, 3), s * mix(0.113, 0.047, run), 0, 'YXZ');
        shade.position.set(end.position.x + pelvis.position.x, 0.003, end.position.z + pelvis.position.z + 0.093);
        shade.material.opacity = 0.75 * stop(1 - (h - 0.19) * 1.84);
      });

      update({ t, run, phase, breath, sway, r, step, prepare, throwing, accent, blink: eyelidClosure(t) });
    }
    pose({
      time: 0,
      stride: 0,
      speed: 0,
      forward: 1,
      across: 0,
      heading: pi / 2,
      charge: 0,
      strike: 0,
      skill: -1,
      evade: 0,
    });
    head.quaternion.copy(head.getWorldQuaternion(new T.Quaternion()).invert());
    const dispose = () => {
      const geometry = new Set<T.BufferGeometry>();
      const textures = new Set<T.Texture>();
      scene.traverse((obj) => {
        if (!(obj instanceof T.Mesh)) return;
        geometry.add(obj.geometry);
        alternateMaterials.add(obj.material);
      });
      for (const m of alternateMaterials) {
        if ('map' in m && m.map instanceof T.Texture) textures.add(m.map);
        m.dispose();
      }
      for (const g of geometry) g.dispose();
      for (const tex of textures) tex.dispose();
    };
    return { scene, head, pose, dispose };
  }
  return {
    group,
    mesh,
    oval,
    box,
    surface,
    tube,
    ring,
    lathe,
    line,
    texture,
    pat,
    dot,
    torso,
    head,
    pelvis,
    lock,
    legs,
    arms,
    finger,
    porcelain,
    outline,
    alternateMaterials,
    finish,
  };
}
