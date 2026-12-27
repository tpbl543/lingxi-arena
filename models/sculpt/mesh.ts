// A shell in local body coordinates. Each occupied grid cell contributes to both
// surfaces. Boundary edges are sewn together, including holes between limbs.
export interface Cut {
  image: HTMLImageElement;
  x: number;
  y: number;
  w: number;
  h: number;
  center: number;
  foot: number;
  height: number;
}
export interface View {
  face: Cut;
  orthogonal: Cut;
  rear: Cut;
  seated: boolean;
}
export function section(mask: Uint8Array, n: number) {
  const widths = new Float32Array(n);
  for (let y = 0; y < n; y++) {
    let left = n,
      right = -1;
    for (let x = 0; x < n; x++)
      if (mask[y * n + x]) {
        left = Math.min(left, x);
        right = Math.max(right, x);
      }
    widths[y] = Math.max(0, right - left + 1) / n;
  }
  return widths;
}

// Chamfer distance to the silhouette, with a second projection to constrain girth.
export function volume(
  mask: Uint8Array,
  n: number,
  widths: Float32Array,
  center: number,
  foot: number,
  height: number,
) {
  const d = Float32Array.from(mask, (v) => (v ? n : 0));
  for (const s of [1, -1]) {
    for (let k = 0; k < n * n; k++) {
      const i = s > 0 ? k : n * n - 1 - k,
        x = i % n;
      if (!d[i]) continue;
      if (!x || x === n - 1 || i < n || i >= n * (n - 1)) {
        d[i] = 1;
        continue;
      }
      d[i] = Math.min(d[i], 1 + d[i - s], 1 + d[i - s * n], 1.414 + d[i - s * n - s], 1.414 + d[i - s * n + s]);
    }
  }
  const side = n + 1,
    vertices: number[] = [],
    triangles: number[] = [];
  const pairs = new Int32Array(side * side).fill(-1);
  function pair(x: number, y: number) {
    const key = y * side + x;
    if (pairs[key] >= 0) return pairs[key];
    let r = 0,
      count = 0;
    for (const b of [y - 1, y])
      for (const a of [x - 1, x]) {
        if (a < 0 || a >= n || b < 0 || b >= n) continue;
        const value = d[b * n + a];
        if (value) {
          count++;
          r += value;
        }
      }
    const u = x / n,
      v = y / n,
      py = (foot - v) / height;
    const radius = Math.min(
      0.202,
      Math.max(0.048, (widths[Math.min(n - 1, Math.max(0, Math.floor(n * (1 - py))))] || 0.24) * 0.49),
    );
    const t = Math.max(0, (r / Math.max(1, count) - 0.55) / (n * height * radius));
    const z = 0.0001 + (count === 4 ? radius * Math.sqrt(1 - Math.pow(1 - Math.min(1, t), 2)) : 0);
    const i = vertices.length / 5;
    for (const depth of [z, -z]) vertices.push((u - center) / height, py, depth, u, v);
    return (pairs[key] = i);
  }
  function stitch(a: number, b: number) {
    triangles.push(a, b, a + 1, b, b + 1, a + 1);
  }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      if (!mask[i]) continue;
      const a = pair(x, y),
        b = pair(x + 1, y),
        c = pair(x, y + 1),
        e = pair(x + 1, y + 1);
      triangles.push(a, c, b, b, c, e, a + 1, b + 1, c + 1, b + 1, e + 1, c + 1);
      if (!x || !mask[i - 1]) stitch(c, a);
      if (x === n - 1 || !mask[i + 1]) stitch(b, e);
      if (!mask[i - n]) stitch(a, b);
      if (!mask[i + n]) stitch(e, c);
    }
  return { vertices: new Float32Array(vertices), indices: new Uint32Array(triangles) };
}

function sample(cut: Cut, n: number) {
  const canvas = document.createElement('canvas');
  canvas.width = cut.w;
  canvas.height = cut.h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(cut.image, cut.x, cut.y, cut.w, cut.h, 0, 0, cut.w, cut.h);
  const pixels = ctx.getImageData(0, 0, cut.w, cut.h).data;
  const mask = new Uint8Array(n * n);
  for (let y = 0; y < cut.h; y++)
    for (let x = 0; x < cut.w; x++) {
      if (pixels[(y * cut.w + x) * 4 + 3] > 96) mask[Math.floor((y * n) / cut.h) * n + Math.floor((x * n) / cut.w)] = 1;
    }
  return { canvas, mask };
}
// Propagate the nearest valid texel across the transparent UV margin in 2D.
// This keeps the rim coloured without horizontal streaks between accessories.
export function extendMaterial(data: Uint8ClampedArray, w: number, h: number) {
  const queue = new Int32Array(w * h);
  let end = 0;
  for (let i = 0; i < queue.length; i++)
    if (data[4 * i + 3] >= 120) {
      data[4 * i + 3] = 255;
      queue[end++] = i;
    }
  const visit = (i: number, j: number) => {
    if (data[j * 4 + 3] === 255) return;
    data.copyWithin(4 * j, 4 * i, 4 * i + 4);
    queue[end++] = j;
  };
  for (let start = 0; start < end; start++) {
    const i = queue[start];
    if (i % w) visit(i, i - 1);
    if (i % w < w - 1) visit(i, i + 1);
    if (i >= w) visit(i, i - w);
    if (i < w * (h - 1)) visit(i, i + w);
  }
}
export function reconstruct(view: View, n: number) {
  const { face, orthogonal } = view;
  const { canvas, mask } = sample(face, n);
  const side = sample(orthogonal, n),
    back = sample(view.rear, n);
  const widths = section(side.mask, n);
  const profile = Float32Array.from(widths, (_, i) => {
    const row = Math.floor(((orthogonal.foot - orthogonal.y - orthogonal.height * (1 - i / n)) * n) / orthogonal.h);
    let sum = 0,
      weight = 0;
    const span = Math.ceil(n * 0.043);
    for (let j = -span; j <= span; j++)
      if (widths[row + j]) {
        const w = span + 1 - Math.abs(j);
        sum += widths[row + j] * w;
        weight += w;
      }
    return ((sum / Math.max(1, weight)) * orthogonal.w) / orthogonal.height;
  });
  const mesh = volume(
    mask,
    n,
    profile,
    (face.center - face.x) / face.w,
    (face.foot - face.y) / face.h,
    face.height / face.h,
  );
  for (let i = 0; i < mesh.vertices.length; i += 5) mesh.vertices[i] *= face.w / face.h;
  const atlas = document.createElement('canvas');
  atlas.width = face.w * 3;
  atlas.height = face.h;
  const ctx = atlas.getContext('2d')!;
  ctx.drawImage(canvas, 0, 0);
  // Rear and side material are registered to the same ankle/crown planes.
  const v = mesh.vertices;
  const points = new Float32Array((v.length / 5) * 9);
  const radius = new Float32Array(n + 1);
  for (let i = 0; i < v.length; i += 5) {
    const y = Math.round(v[i + 4] * n);
    radius[y] = Math.max(radius[y], v[i + 2]);
  }
  for (const [index, source] of [back, side].entries()) {
    const tile = source.canvas;
    const paint = tile.getContext('2d')!;
    const pixels = paint.getImageData(0, 0, tile.width, tile.height);
    extendMaterial(pixels.data, tile.width, tile.height);
    paint.putImageData(pixels, 0, 0);
    const part = index ? orthogonal : view.rear;
    const scale = face.height / part.height;
    ctx.drawImage(
      tile,
      (index + 1) * face.w,
      face.foot - face.y - (part.foot - part.y) * scale,
      face.w,
      part.h * scale,
    );
  }
  // Front and rear artwork can have different stances. Register each horizontal
  // section and relax over adjacent rows so a hand cannot shift the whole jacket.
  const borders = (bitmap: Uint8Array) => {
    const rows = Array.from({ length: n }, (_, y) => {
      let lo = n,
        hi = 0;
      for (let x = 0; x < n; x++)
        if (bitmap[y * n + x]) {
          lo = Math.min(lo, x);
          hi = x + 1;
        }
      return { lo, hi };
    });
    const span = Math.ceil(n * 0.037);
    return rows.map((_, i) => {
      let left = 0,
        right = 0,
        total = 0;
      for (let j = -span; j <= span; j++) {
        const row = rows[i + j];
        if (!row || row.lo >= row.hi) continue;
        const weight = span + 1 - Math.abs(j);
        left += row.lo * weight;
        right += row.hi * weight;
        total += weight;
      }
      return total ? { left: left / (n * total), right: right / (n * total) } : { left: 0.4, right: 0.6 };
    });
  };
  const frontRows = borders(mask),
    backRows = borders(back.mask);
  for (let i = 0, k = 0; i < v.length; i += 5, k += 9) {
    const y = Math.round(v[i + 4] * n);
    const z = v[i + 2] / Math.max(0.003, radius[y]);
    const rear = view.rear;
    const row = frontRows[Math.min(n - 1, y)];
    const targetRow = Math.floor(((rear.foot - rear.y - v[i + 1] * rear.height) * n) / rear.h);
    const target = backRows[Math.max(0, Math.min(n - 1, targetRow))];
    const f = Math.min(1, Math.max(0, (v[i + 3] - row.left) / (row.right - row.left)));
    const mapped = target.right - (target.right - target.left) * f;
    const neutral = (rear.center - rear.x - v[i] * rear.height) / rear.w;
    const u = Math.min(0.992, Math.max(0.008, neutral + Math.max(-0.07, Math.min(0.07, mapped - neutral)) * 0.7));
    const x =
      v[i] + (((neutral - u) * rear.w) / rear.height) * (z < 0 ? 0.47 : 0.02) * (1 - Math.pow(1 - Math.abs(z), 2));
    const sectionRadius = Math.min(
      0.193,
      (profile[Math.max(0, Math.min(n - 1, Math.round(n * (1 - v[i + 1]))))] || 0.2) * 0.485,
    );
    const depth = z * Math.min(sectionRadius, radius[y] * 1.03) * (0.89 + 0.11 * Math.abs(z));
    const step = view.seated ? 0 : Math.min(1, Math.max(0, (0.43 - v[i + 1]) / 0.22)) * Math.tanh(v[i] * 22) * 0.036;
    const head = Math.max(0, Math.min(1, (v[i + 1] - 0.64) * 9));
    const flankUV = 0.445 - 0.104 * head + (0.236 - 0.176 * head) * z;
    points.set(
      [x, v[i + 1], depth + step, v[i + 3] / 3, v[i + 4], (1 + u) / 3, (2 + flankUV) / 3, z, v[i + 2] > 0 ? 1 : -1],
      k,
    );
  }
  // Relax staircase edges in three dimensions while keeping the UV anchors fixed.
  const sum = new Float32Array(points.length),
    indices = mesh.indices;
  for (let pass = 0; pass < 6; pass++) {
    sum.fill(0);
    for (let i = 0; i < indices.length; i += 3)
      for (let j = 0; j < 3; j++) {
        const a = indices[i + j] * 9,
          b = indices[i + ((j + 1) % 3)] * 9;
        for (let k = 0; k < 3; k++) sum[a + k] += points[b + k];
        sum[a + 3]++;
      }
    for (let i = 0; i < points.length; i += 9)
      for (let k = 0; k < 3; k++) points[i + k] += (sum[i + k] / sum[i + 3] - points[i + k]) * 0.55;
  }
  return { vertices: points, indices: mesh.indices, canvas: atlas };
}
