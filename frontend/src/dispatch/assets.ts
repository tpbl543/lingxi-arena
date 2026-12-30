const urls = new Map<string, string>();
function embedded(key: string) {
  const elem = document.getElementById(key);
  if (!elem) return;
  const text = atob(elem.textContent!);
  const data = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) data[i] = text.charCodeAt(i);
  const type = key.endsWith('glb') ? 'application/gzip' : key.endsWith('jpg') ? 'image/jpeg' : 'image/webp';
  elem.remove();
  return new Blob([data], { type });
}
export function asset(key: string) {
  const existing = urls.get(key);
  if (existing) return existing;
  const data = embedded(key);
  const url = data ? URL.createObjectURL(data) : '.' + key;
  urls.set(key, url);
  return url;
}
const sources = new Map<number, Blob>();
export function modelSource(id: number) {
  const cached = sources.get(id);
  if (cached) return cached;
  const data = embedded('/models/a' + id + '-0.glb');
  if (data) sources.set(id, data);
  return data;
}
