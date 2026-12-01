const SYNC_ALARM_NAME = 'xe-background-sync';
const SYNC_PERIOD_MINUTES = 15;

async function ensureSyncAlarm(): Promise<void> {
  try {
    const existing = await chrome.alarms.get(SYNC_ALARM_NAME);
    if (!existing) {
      await chrome.alarms.create(SYNC_ALARM_NAME, {
        delayInMinutes: 1,
        periodInMinutes: SYNC_PERIOD_MINUTES,
      });
    }
  } catch (err) {
    console.warn('[xe] Failed to register sync alarm:', err);
  }
}

async function recordSyncHeartbeat(reason: string): Promise<void> {
  try {
    const [tabs, windows] = await Promise.all([
      chrome.tabs.query({}).catch(() => []),
      chrome.windows.getAll({}).catch(() => []),
    ]);

    const heartbeat = {
      lastSyncAt: new Date().toISOString(),
      reason,
      tabCount: tabs.length,
      windowCount: windows.length,
    };

    await chrome.storage.local.set({ xeLastHeartbeat: heartbeat });
    await chrome.storage.sync.set({ xeLastHeartbeat: heartbeat }).catch(() => {
      // storage.sync may be unavailable or disabled (e.g. signed-out or mobile browsers)
    });
  } catch (err) {
    console.warn('[xe] Background sync heartbeat failed:', err);
  }
}

// Listeners must be registered synchronously at top level so the service worker
// is woken for these events.
chrome.runtime.onInstalled.addListener((details) => {
  void ensureSyncAlarm();
  void recordSyncHeartbeat(`installed:${details.reason}`);
});

chrome.runtime.onStartup.addListener(() => {
  void ensureSyncAlarm();
  void recordSyncHeartbeat('startup');
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === SYNC_ALARM_NAME) {
    void recordSyncHeartbeat('alarm');
  }
});
