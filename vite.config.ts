import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig, type Plugin } from 'vite';
import pkg from './package.json' with { type: 'json' };
import {
  backgroundEntry,
  DEV_SERVER_HOST,
  DEV_SERVER_ORIGIN,
  DEV_SERVER_PORT,
  pageEntry,
  pages,
  paths,
} from './build.config.ts';
import { createManifest } from './manifest.ts';

function manifestPlugin(): Plugin {
  return {
    name: 'xe:manifest',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'manifest.json',
        source: `${JSON.stringify(createManifest({ version: pkg.version }), null, 2)}\n`,
      });
    },
  };
}

export default defineConfig({
  root: paths.src,
  publicDir: paths.public,
  cacheDir: paths.cache,
  plugins: [svelte({ configFile: paths.svelteConfig }), manifestPlugin()],
  server: {
    host: DEV_SERVER_HOST,
    port: DEV_SERVER_PORT,
    strictPort: true,
    // Extension pages load modules from the dev server, so asset URLs must be absolute
    // and the chrome-extension:// origin must pass CORS.
    origin: DEV_SERVER_ORIGIN,
    cors: { origin: /^chrome-extension:\/\// },
  },
  build: {
    outDir: paths.out,
    emptyOutDir: true,
    modulePreload: { polyfill: false },
    rolldownOptions: {
      input: {
        ...Object.fromEntries(pages.map((name) => [name, pageEntry(name)])),
        background: backgroundEntry,
      },
      output: {
        // The manifest references the service worker by a fixed name.
        entryFileNames: (chunk) =>
          chunk.name === 'background' ? 'background.js' : 'assets/[name]-[hash].js',
      },
    },
  },
});
