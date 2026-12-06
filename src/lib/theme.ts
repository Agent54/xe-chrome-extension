// Light/dark override on top of the system scheme. Stored in localStorage (shared by
// all extension pages, readable synchronously by public/boot.js before first paint).

export type ThemePreference = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'xe-theme';

function apply(preference: ThemePreference): void {
  if (preference === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = preference;
}

export function getThemePreference(): ThemePreference {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
}

export function setThemePreference(preference: ThemePreference): void {
  try {
    if (preference === 'system') localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, preference);
  } catch {
    // Not persisted; still applied to this page.
  }
  apply(preference);
}

/** Keeps this page in sync when another extension page changes the preference. */
export function onThemePreferenceChange(listener: (preference: ThemePreference) => void): () => void {
  const handler = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    const preference = getThemePreference();
    apply(preference);
    listener(preference);
  };
  window.addEventListener('storage', handler);
  return () => window.removeEventListener('storage', handler);
}
