// Dev mode: extension pages are served by the Vite dev server (Svelte HMR), the
// service worker is rebuilt on change. Load `dist/chrome-dev` as an unpacked extension.
import { build, createServer } from 'vite';
import pkg from '../package.json' with { type: 'json' };
import { createManifest } from '../manifest.ts';
import { backgroundEntry, DEV_SERVER_ORIGIN, pages, paths } from '../build.config.ts';

// Vite's build() sets NODE_ENV=production for the whole process unless already set,
// which would disable Svelte HMR on the dev server.
Deno.env.set('NODE_ENV', 'development');

await Deno.remove(paths.devOut, { recursive: true }).catch((err) => {
  if (!(err instanceof Deno.errors.NotFound)) throw err;
});
await Deno.mkdir(paths.devOut, { recursive: true });

const manifest = createManifest({ version: pkg.version, devServerOrigin: DEV_SERVER_ORIGIN });
await Deno.writeTextFile(`${paths.devOut}/manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`);

// Each page's local module script is swapped for the same module on the dev server,
// preceded by the Vite HMR client.
const moduleScript = /<script type="module" src="\.\/([^"]+)"><\/script>/g;
for (const name of pages) {
  const html = await Deno.readTextFile(`${paths.src}/${name}/index.html`);
  if (!html.match(moduleScript)) {
    throw new Error(`src/${name}/index.html has no relative <script type="module" src="./...">`);
  }
  const devHtml = html.replace(
    moduleScript,
    (_, file) =>
      `<script type="module" src="${DEV_SERVER_ORIGIN}/@vite/client"></script>\n` +
      `    <script type="module" src="${DEV_SERVER_ORIGIN}/${name}/${file}"></script>`,
  );
  await Deno.mkdir(`${paths.devOut}/${name}`, { recursive: true });
  await Deno.writeTextFile(`${paths.devOut}/${name}/index.html`, devHtml);
}

const backgroundWatcher = await build({
  configFile: false,
  mode: 'development',
  root: paths.src,
  publicDir: paths.public,
  cacheDir: paths.cache,
  logLevel: 'warn',
  build: {
    outDir: paths.devOut,
    emptyOutDir: false,
    minify: false,
    sourcemap: 'inline',
    watch: {},
    rolldownOptions: {
      input: { background: backgroundEntry },
      output: { entryFileNames: 'background.js' },
    },
  },
});

const server = await createServer({
  configFile: 'vite.config.ts',
  configLoader: 'native',
  mode: 'development',
});
await server.listen();
server.printUrls();

console.log(`\nLoad unpacked extension from: ${paths.devOut}`);
console.log('Pages hot-reload; reload the extension in chrome://extensions after background changes.\n');

Deno.addSignalListener('SIGINT', async () => {
  if ('close' in backgroundWatcher) await backgroundWatcher.close();
  await server.close();
  Deno.exit(0);
});
