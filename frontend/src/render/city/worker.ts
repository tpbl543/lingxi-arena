import '../../../../models/runtime/render-worker';
import type { RequestFrame } from '../../../../models/runtime/stage';

// file: pages and their workers have distinct opaque origins. Create object URLs
// in the renderer's own origin, once per packed outfit.
const render = self.onmessage!;
const files = new Map<string, string>();
self.onmessage = (event: MessageEvent<RequestFrame | Map<string, Blob>>) => {
  if (event.data instanceof Map) {
    for (const [name, file] of event.data) files.set(name, URL.createObjectURL(file));
    return;
  }
  const file = new URL(event.data.url).pathname.split('/').pop()!;
  event.data.url = files.get(file)!;
  render.call(self, event);
};
