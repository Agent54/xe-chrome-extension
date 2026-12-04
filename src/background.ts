// Must never throw at top level: a failing service worker can leave the extension
// half-installed in browsers with partial API support (Orion, Vivaldi). Every API is
// optional here, and errors are kept in storage.local (xeBackgroundErrors) so the
// inspector page shows them.

const SYNC_ALARM_NAME = 'xe-background-sync';
const SYNC_PERIOD_MINUTES = 15;
const MAX_STORED_ERRORS = 20;

function describe(err: unknown): string {
  return err instanceof Error ? (err.stack ?? err.message) : String(err);
}

async function recordError(where: string, err: unknown): Promise<void> {
  console.warn(`[xe] ${where}:`, err);
  try {
    const local = chrome.storage?.local;
    if (!local) return;
    const { xeBackgroundErrors } = await local.get('xeBackgroundErrors');
    const previous = Array.isArray(xeBackgroundErrors) ? xeBackgroundErrors : [];
    const entry = { at: new Date().toISOString(), where, error: describe(err) };
    await local.set({ xeBackgroundErrors: [entry, ...previous].slice(0, MAX_STORED_ERRORS) });
  } catch {
    // Storage itself is unavailable; the console warning is all we can do.
  }
}

async function ensureSyncAlarm(): Promise<void> {
  try {
    if (!chrome.alarms?.create) return;
    const existing = await chrome.alarms.get(SYNC_ALARM_NAME);
    if (!existing) {
      await chrome.alarms.create(SYNC_ALARM_NAME, {
        delayInMinutes: 1,
        periodInMinutes: SYNC_PERIOD_MINUTES,
      });
    }
  } catch (err) {
    await recordError('ensureSyncAlarm', err);
  }
}

async function recordSyncHeartbeat(reason: string): Promise<void> {
  try {
    const [tabs, windows] = await Promise.all([
      chrome.tabs?.query ? chrome.tabs.query({}).catch(() => []) : [],
      chrome.windows?.getAll ? chrome.windows.getAll({}).catch(() => []) : [],
    ]);

    const heartbeat = {
      lastSyncAt: new Date().toISOString(),
      reason,
      tabCount: tabs.length,
      windowCount: windows.length,
    };

    await chrome.storage?.local?.set({ xeLastHeartbeat: heartbeat });
    // storage.sync may be unavailable or disabled (signed-out profiles, mobile browsers).
    await chrome.storage?.sync?.set({ xeLastHeartbeat: heartbeat }).catch(() => {});
  } catch (err) {
    await recordError('recordSyncHeartbeat', err);
  }
}

function listen(where: string, register: () => void): void {
  try {
    register();
  } catch (err) {
    void recordError(`register ${where}`, err);
  }
}

self.addEventListener('error', (event) => void recordError('uncaught', event.error ?? event.message));
self.addEventListener('unhandledrejection', (event) => void recordError('unhandledrejection', event.reason));

// Listeners must be registered synchronously at top level so the service worker
// is woken for these events.
listen('runtime.onInstalled', () =>
  chrome.runtime.onInstalled.addListener((details) => {
    void ensureSyncAlarm();
    void recordSyncHeartbeat(`installed:${details.reason}`);
  }),
);

listen('runtime.onStartup', () =>
  chrome.runtime.onStartup.addListener(() => {
    void ensureSyncAlarm();
    void recordSyncHeartbeat('startup');
  }),
);

listen('alarms.onAlarm', () =>
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === SYNC_ALARM_NAME) {
      void recordSyncHeartbeat('alarm');
    }
  }),
);
