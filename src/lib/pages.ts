import { reportError } from './diagnostics';

/** Opens an extension page in a new tab, falling back to window.open where tabs.create is missing or fails. */
export async function openExtensionPage(path: string): Promise<void> {
  const url = chrome.runtime?.getURL ? chrome.runtime.getURL(path) : `../${path}`;
  try {
    if (!chrome.tabs?.create) throw new Error('chrome.tabs.create is not available');
    await chrome.tabs.create({ url });
  } catch (err) {
    reportError('tabs.create failed, using window.open', err);
    window.open(url, '_blank');
  }
}
