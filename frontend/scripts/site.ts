// Keep deployable files separate from offline exports and temporary previews.
export const siteDir = new URL('../dist/site/', import.meta.url);
export const siteEntry = new URL('index.html', siteDir);
