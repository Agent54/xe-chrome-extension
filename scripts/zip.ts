// Packages the production build (dist/chrome) as dist/<name>-<version>-chrome.zip.
import pkg from '../package.json' with { type: 'json' };
import { paths } from '../build.config.ts';

const zipName = `${pkg.name}-${pkg.version}-chrome.zip`;
const zipPath = `${paths.dist}/${zipName}`;

await Deno.remove(zipPath).catch((err) => {
  if (!(err instanceof Deno.errors.NotFound)) throw err;
});

const zip = await new Deno.Command('zip', {
  args: ['-r', '-X', '-q', zipPath, '.'],
  cwd: paths.out,
  stdout: 'inherit',
  stderr: 'inherit',
}).output();

if (!zip.success) {
  Deno.exit(zip.code);
}

const { size } = await Deno.stat(zipPath);
console.log(`Packaged ${zipPath} (${(size / 1024 / 1024).toFixed(2)} MB)`);
