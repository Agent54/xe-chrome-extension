# XE Tab & Window Inspector + Iroh WASM Ping Test

Chrome Manifest V3 extension built with plain **Vite**, **Svelte 5**, **TypeScript**, **Deno 2**, and **Iroh 1.6 (WASM)**. No extension framework: the manifest, page entries, and dev server wiring are a few small files you can read end to end.

Clicking the toolbar icon opens a popup menu with two entries:
- **Connect Device** — Iroh WASM ping test: **Create ticket** starts a browser Iroh node and shows a ticket; pasting a remote ticket enables **Join & ping**. Connections stay open, every peer gets a **Ping** button (both sides can ping), and the view shows an activity log (connections, PING/PONG, path and relay changes, errors) plus node, relay, path, and connection diagnostics.
- **Tab & Window Inspector** — opens a fullscreen white tab with a pretty-printed JSON dump of the `tabs`, `windows`, `tabGroups`, `permissions`, `alarms`, and `storage` (`sync` + `local`) APIs.

## Iroh Node Hosting

The node runs in an [offscreen document](src/offscreen/main.ts) (`chrome.offscreen`), so it and its connections survive the popup closing, and the popup and **Open in tab** show the same node. UI pages talk to it over a `chrome.runtime` port ([src/lib/iroh-client.ts](src/lib/iroh-client.ts)); the node itself is wrapped by [src/lib/iroh-host.ts](src/lib/iroh-host.ts).

Browsers without `chrome.offscreen` (likely Orion) fall back to a node inside the current page, marked **page host** in the UI; it stops when that page closes, so use **Open in tab** there.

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
  offscreen/         hidden document hosting the shared Iroh node
  lib/               chrome API snapshot, Iroh host/client, WASM loader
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

CI ([.github/workflows/build.yml](.github/workflows/build.yml), the one dot folder GitHub requires) runs the Rust tests (including a native two-node ping test), `check`, and `zip` on every push to `main`, on `v*` tags, and on PRs, and uploads `dist/chrome` as the `xe-chrome-extension-chrome` artifact.

Releases:
- Every push to `main` replaces the rolling **Latest main build** release (tag `latest`); the zip is always at `https://github.com/Agent54/xe-chrome-extension/releases/latest/download/xe-chrome-extension-chrome.zip`.
- Every push to `int` replaces the rolling **Latest int build** prerelease (tag `int-latest`); the zip is always at `https://github.com/Agent54/xe-chrome-extension/releases/download/int-latest/xe-chrome-extension-chrome.zip`.
- Pushing a `v*` tag creates a versioned release with generated notes.

### Trying in Orion Mobile (iOS / iPadOS)

Download the zip from the latest release (or copy `dist/xe-chrome-extension-0.1.0-chrome.zip`) to iCloud Drive, then on iPhone/iPad:

1. **Orion → `•••` → Settings → Extensions**: enable **Chrome Extensions**.
2. **Orion → `•••` → Extensions → `+` → Install from file**, pick the zip.
3. Open the extension, tap **Connect Device**. If it shows **page host**, use **Open in tab** before switching apps to copy/paste a ticket so the node stays alive.

## Fault Tolerance & Debugging (Vivaldi, Orion)

Extension pages are built to start, or at least show why they didn't, in browsers with partial or quirky API support:

- [public/boot.js](public/boot.js) is a plain classic script (copied verbatim, no build step) loaded before the Svelte bundle. If the bundle fails to load, throws, or doesn't mount within 4s, the page shows the errors, the user agent and available extension APIs, plus **Raw API dump** and **Open inspector tab** buttons.
- Svelte render errors are caught by a boundary ([src/lib/Root.svelte](src/lib/Root.svelte)) and reported to the same panel.
- The Iroh WASM module is only loaded when Connect Device is used.
- Built HTML uses relative URLs and no `crossorigin` attributes (WebKit applies CORS to those on the extension scheme). The service worker is a self-contained classic script; the build fails if it ever imports another chunk.
- The service worker treats every API as optional, never throws at top level, and keeps its last errors in `storage.local.xeBackgroundErrors`, which shows up in the inspector dump.

The inspector's `nonStandardFields` section lists every tab/window property outside the Chrome schema (including non-enumerable ones), parses JSON-string fields such as Vivaldi's `vivExtData`, and counts tabs per Vivaldi `workspaceId`.

## Safari / WebKit Trailing-Dot Relay Fix

Orion runs on WebKit. Iroh's default relay hostnames are FQDNs with a trailing dot (e.g. `https://euc1-1.relay.n0.iroh.link.`), which fail in WebKit. [crates/iroh-wasm/src/lib.rs](crates/iroh-wasm/src/lib.rs) fixes this by:
1. Using `RelayMode::Custom(...)` with the N0 production relays without the trailing dot.
2. Stripping trailing dots from every `TransportAddr::Relay` in generated and joined `EndpointTicket`s, so tickets from native peers work too.
