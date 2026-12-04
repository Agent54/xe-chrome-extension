// Shared build layout, imported by vite.config.ts and scripts/. Keep free of tool imports.
import { fileURLToPath } from 'node:url';

const resolve = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export const paths = {
  src: resolve('src'),
  public: resolve('public'),
  cache: resolve('node_modules/vite-cache'),
  dist: resolve('dist'),
  out: resolve('dist/chrome'),
  devOut: resolve('dist/chrome-dev'),
  svelteConfig: resolve('svelte.config.js'),
};

/** Extension pages. Each `src/<name>/index.html` is emitted as `<name>/index.html`. */
export const pages = ['popup', 'inspector', 'offscreen'] as const;

export const pageEntry = (name: string) => resolve(`src/${name}/index.html`);
export const backgroundEntry = resolve('src/background.ts');

export const DEV_SERVER_HOST = '127.0.0.1';
export const DEV_SERVER_PORT = 5173;
export const DEV_SERVER_ORIGIN = `http://${DEV_SERVER_HOST}:${DEV_SERVER_PORT}`;
