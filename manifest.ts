/// <reference types="@types/chrome" />

export interface ManifestOptions {
  version: string;
  /** Vite dev server origin; when set, extension pages may load scripts from it (unpacked dev builds only). */
  devServerOrigin?: string;
}

const icons = {
  16: 'icon/16.png',
  32: 'icon/32.png',
  48: 'icon/48.png',
  96: 'icon/96.png',
  128: 'icon/128.png',
};

export function createManifest({ version, devServerOrigin }: ManifestOptions): chrome.runtime.ManifestV3 {
  const scriptSrc = ["'self'", "'wasm-unsafe-eval'", ...(devServerOrigin ? [devServerOrigin] : [])];

  return {
    manifest_version: 3,
    name: devServerOrigin ? 'XE Tab & Window Inspector (dev)' : 'XE Tab & Window Inspector',
    description: 'Tab & Window API JSON inspector with an Iroh WASM ping connectivity test.',
    version,
    icons,
    // offscreen: hosts the shared Iroh node (src/offscreen) so it outlives the popup.
    permissions: ['tabs', 'tabGroups', 'storage', 'alarms', 'offscreen'],
    // Classic service worker (no "type": "module"): background.js is bundled without
    // imports, and module workers are less widely supported (Orion / WebKit).
    background: {
      service_worker: 'background.js',
    },
    action: {
      default_title: 'XE Extension Menu',
      default_popup: 'popup/index.html',
      default_icon: icons,
    },
    content_security_policy: {
      extension_pages: `script-src ${scriptSrc.join(' ')}; object-src 'self';`,
    },
  };
}
