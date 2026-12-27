import * as T from 'three';
import { reconstruct, extendMaterial, type View } from './mesh';

// Flatten the original three view-specific UVs into one glTF texture. Share
// positions within each projection, splitting only at the sewn border.
export function bodyMesh(view: View, key: string, skin: string) {
  const { vertices, indices, canvas } = reconstruct(view, 156);
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width / 3, h = canvas.height;
  for (let i = 0; i < 3; i++) {
    const pic = ctx.getImageData(i * w, 0, w, h);
    extendMaterial(pic.data, w, h);
    ctx.putImageData(pic, i * w, 0);
  }

  const positions: number[] = [], uv: number[] = [], triangles: number[] = [];
  const remap = new Map<number, number>();
  for (let i = 0; i < indices.length; i += 3) {
    const tri = indices.subarray(i, i + 3);
    const side = vertices[tri[0] * 9 + 8];
    const tile = tri.every(j => vertices[j * 9 + 8] === side) ? (side > 0 ? 0 : 1) : 2;
    for (const j of tri) {
      const index = j * 3 + tile;
      if (!remap.has(index)) {
        remap.set(index, positions.length / 3);
        const p = j * 9, u = vertices[p + [3, 5, 6][tile]];
        positions.push(vertices[p] * 4.4, vertices[p + 1] * 4.4, vertices[p + 2] * 4.4);
        uv.push(Math.min((tile + 0.999) / 3, Math.max((tile + 0.001) / 3, u)), 1 - vertices[p + 4]);
      }
      triangles.push(remap.get(index)!);
    }
  }
  const geom = new T.BufferGeometry();
  geom.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geom.setIndex(triangles);
  geom.computeVertexNormals();
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.name = key + ' 三视图';
  const mat = new T.MeshStandardMaterial({
    map, emissiveMap: map,
    emissive: new T.Color(0.67, 0.67, 0.67),
    color: new T.Color(0.33, 0.33, 0.33),
    roughness: 1, side: T.DoubleSide,
  });
  mat.name = skin + ' · 正背侧';
  return new T.Mesh(geom, mat);
}
