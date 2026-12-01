import { dirname } from 'node:path';

async function fileExists(path: string): Promise<boolean> {
  try {
    await Deno.stat(path);
    return true;
  } catch {
    return false;
  }
}

const rustupWhich = await new Deno.Command('rustup', {
  args: ['which', 'rustc'],
  stdout: 'piped',
  stderr: 'inherit',
}).output();

if (!rustupWhich.success) {
  console.error('Failed to locate rustup rustc. Ensure rustup and wasm32-unknown-unknown are installed.');
  Deno.exit(rustupWhich.code);
}

const rustupBinDir = dirname(new TextDecoder().decode(rustupWhich.stdout).trim());
const currentPath = Deno.env.get('PATH') ?? '';

const env: Record<string, string> = {
  PATH: `${rustupBinDir}:${currentPath}`,
};

// On macOS, Apple's default clang does not include the wasm32 target required by `ring`.
// Automatically use Homebrew LLVM when installed unless the user explicitly overrides CC/AR.
const brewClang = '/opt/homebrew/opt/llvm/bin/clang';
const brewAr = '/opt/homebrew/opt/llvm/bin/llvm-ar';
if (!Deno.env.get('CC_wasm32_unknown_unknown') && (await fileExists(brewClang))) {
  env.CC_wasm32_unknown_unknown = brewClang;
}
if (!Deno.env.get('AR_wasm32_unknown_unknown') && (await fileExists(brewAr))) {
  env.AR_wasm32_unknown_unknown = brewAr;
}

const build = await new Deno.Command('wasm-pack', {
  args: [
    'build',
    'crates/iroh-wasm',
    '--target',
    'web',
    '--release',
    '--no-pack',
  ],
  env,
  stdout: 'inherit',
  stderr: 'inherit',
}).output();

if (!build.success) {
  Deno.exit(build.code);
}
