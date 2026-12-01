# XE Tab & Window Inspector + Iroh WASM Ping Test

Chrome Manifest V3 extension built with plain **Vite**, **Svelte 5**, **TypeScript**, **Deno 2**, and **Iroh 1.5 (WASM)**. No extension framework: the manifest, page entries, and dev server wiring are a few small files you can read end to end.

Clicking the toolbar icon opens a popup menu with two entries:
- **Connect Device** — Iroh WASM ping test: **Create Ticket** spins up a browser Iroh node and shows a ticket; pasting a remote ticket enables **Join**, which connects and sends an `iroh/ping/0` PING/PONG probe.
- **Tab & Window Inspector** — opens a fullscreen white tab with a pretty-printed JSON dump of the `tabs`, `windows`, `tabGroups`, `permissions`, `alarms`, and `storage` (`sync` + `local`) APIs.

## Layout

```
manifest.ts          createManifest() -> manifest.json (prod and dev variants)
build.config.ts      shared paths, page list, dev server origin (no tool imports)
vite.config.ts       Vite build: pages + background service worker, emits manifest.json
svelte.config.js
src/
  background.ts      service worker (alarms-based background sync heartbeat)
  popup/             action popup (menu + Connect Device)
  inspector/         fullscreen JSON inspector tab
  lib/               chrome API snapshot, Iroh WASM loader
crates/iroh-wasm/    Rust Iroh ping node, built with wasm-pack into crates/iroh-wasm/pkg
scripts/             dev server, wasm build, zip packaging, icon generator
public/icon/         icons copied as-is into the build
dist/                build output (gitignored)
```

Adding another browser target later means adding a target parameter to `createManifest()` and an output dir in `build.config.ts`; the page/background entries stay the same.

## Development (Svelte HMR)

```bash
deno install
deno task dev
```

Then in `chrome://extensions` enable Developer mode, **Load unpacked**, and pick `dist/chrome-dev`.

How it works (`scripts/dev.ts`):
- The Vite dev server runs on `http://127.0.0.1:5173`. The dev manifest adds that origin to the `extension_pages` CSP; Chrome allows localhost sources in the CSP of unpacked extensions only.
- `dist/chrome-dev/<page>/index.html` load `@vite/client` and the page's `main.ts` from the dev server, so Svelte components hot-reload in place.
- `background.ts` is rebuilt on change with `vite build --watch`; reload the extension in `chrome://extensions` to pick up service worker changes.

## Build & Package

```bash
deno task check   # svelte-check + deno check
deno task build   # wasm + extension -> dist/chrome
deno task zip     # build + dist/xe-chrome-extension-<version>-chrome.zip
```

`build:wasm` needs `rustup` with the `wasm32-unknown-unknown` target, `wasm-pack`, and on macOS Homebrew LLVM (`brew install llvm`) since Apple clang can't compile `ring` for wasm32.

CI ([.github/workflows/build.yml](.github/workflows/build.yml), the one dot folder GitHub requires) runs the Rust tests, `check`, and `zip` on every push to `main` and on PRs, and uploads `dist/chrome` as the `xe-chrome-extension-chrome` artifact (download it, unzip, load unpacked).

### Trying in Orion Mobile (iOS / iPadOS)

Copy `dist/xe-chrome-extension-0.1.0-chrome.zip` to iCloud Drive, then on iPhone/iPad:

1. **Orion → `•••` → Settings → Extensions**: enable **Chrome Extensions**.
2. **Orion → `•••` → Extensions → `+` → Install from file**, pick the zip.
3. Open the extension, tap **Connect Device** (use **Open in tab** if you switch apps to copy/paste a ticket so the WASM node stays alive).

## Safari / WebKit Trailing-Dot Relay Fix

Orion runs on WebKit. Iroh's default relay hostnames are FQDNs with a trailing dot (e.g. `https://euc1-1.relay.n0.iroh.link.`), which fail in WebKit. [crates/iroh-wasm/src/lib.rs](crates/iroh-wasm/src/lib.rs) fixes this by:
1. Using `RelayMode::Custom(...)` with the N0 production relays without the trailing dot.
2. Stripping trailing dots from every `TransportAddr::Relay` in generated and joined `EndpointTicket`s, so tickets from native peers work too.
