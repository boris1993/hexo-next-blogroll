'use strict';

import { readFile } from 'node:fs/promises';

const types = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', woff2: 'font/woff2', svg: 'image/svg+xml' };

export function createAssetReader(directory) {
  return async function readAsset(path) {
    if (path !== 'index.html' && !/^assets\/[a-zA-Z0-9_.-]+$/.test(path)) return null;
    try {
      const bytes = await readFile(new URL(path, directory));
      return new Response(bytes, { headers: { 'content-type': types[path.split('.').at(-1)] ?? 'application/octet-stream' } });
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'EISDIR') return null;
      throw error;
    }
  };
}
