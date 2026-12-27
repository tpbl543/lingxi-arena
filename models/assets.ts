// These are the only public URLs for character art. Keep authoring files and
// previews out of both the development server and the Pages static route.
export const modelMime = 'model/gltf-binary';

export function artMime(path: string) {
  if (/^\/models\/a(?:[0-9]|1[0-9]|2[0-4])-[0-4]\.glb$/.test(path)) return modelMime;
  if (/^\/looks\/a(?:[0-9]|1[0-9]|2[0-4])-[0-4]\.jpg$/.test(path)) return 'image/jpeg';
  if (/^\/looks\/(?:[0-9]|[1-4][0-9]|5[0-6])\.webp$/.test(path)) return 'image/webp';
}
