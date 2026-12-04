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

/** The service worker is registered as a classic script, so it must not import other chunks. */
function selfContainedBackgroundPlugin(): Plugin {
  return {
    name: 'xe:self-contained-background',
    apply: 'build',
    generateBundle(_, bundle) {
      const chunk = Object.values(bundle).find(
        (output) => output.type === 'chunk' && output.fileName === 'background.js',
      );
      if (!chunk || chunk.type !== 'chunk') {
        this.error('background.js was not emitted');
      } else if (chunk.imports.length > 0 || chunk.dynamicImports.length > 0) {
        this.error(`background.js must be self-contained but imports: ${[...chunk.imports, ...chunk.dynamicImports].join(', ')}`);
      }
    },
  };
}

/**
 * WebKit-based browsers (Orion) apply CORS to `crossorigin` resources on the extension
 * scheme and can refuse to load them, leaving extension pages blank.
 */
function stripCrossoriginPlugin(): Plugin {
  return {
    name: 'xe:strip-crossorigin',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (html) => html.replace(/\s+crossorigin(="[^"]*")?(?=[\s>])/g, ''),
    },
  };
}

export default defineConfig({
  root: paths.src,
  // Relative URLs keep pages working regardless of the extension URL scheme.
  base: './',
  publicDir: paths.public,
  cacheDir: paths.cache,
  plugins: [
    svelte({ configFile: paths.svelteConfig }),
    manifestPlugin(),
    selfContainedBackgroundPlugin(),
    stripCrossoriginPlugin(),
  ],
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
    modulePreload: false,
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
