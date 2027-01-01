import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

// Fingerprint the finished, inlined page. Worker-only pushes must not ask
// players to reload. Use the exact same manifest for both Pages deployments.
export function pageRelease(): Plugin {
  return {
    name: 'page-release',
    enforce: 'post',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const entry = bundle['index.html'];
        if (entry?.type !== 'asset') throw Error('Missing release entry');
        const html = String(entry.source);
        const id = createHash('sha256').update(html).digest('hex').slice(0, 24);
        entry.source = html.replace('</head>', '<meta name="arena-release" content="' + id + '"></head>');
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ id }) });
      },
    },
  };
}
