type UnavailableResult = {
  __unavailable: true;
  reason: string;
};

async function safeCall<T>(fn: () => Promise<T> | T): Promise<T | UnavailableResult> {
  try {
    return await fn();
  } catch (err) {
    return {
      __unavailable: true,
      reason: err instanceof Error ? err.message : String(err),
    };
  }
}

function listKeys(target: unknown): string[] | UnavailableResult {
  if (!target || (typeof target !== 'object' && typeof target !== 'function')) {
    return { __unavailable: true, reason: 'Namespace not exposed on chrome object' };
  }
  const keys = new Set<string>();
  let current: object | null = target as object;
  while (current && current !== Object.prototype) {
    for (const key of Object.getOwnPropertyNames(current)) {
      if (!key.startsWith('_')) {
        keys.add(key);
      }
    }
    current = Object.getPrototypeOf(current);
  }
  return Array.from(keys).sort();
}

export interface ExtensionApiSnapshot {
  capturedAt: string;
  environment: {
    userAgent: string;
    platform: string;
    language: string;
    runtimeId: string | UnavailableResult;
    manifest: unknown;
    permissions: unknown;
    namespaces: Record<string, boolean>;
  };
  tabs: {
    currentTab: unknown;
    activeTabs: unknown;
    allTabs: unknown;
    apiKeys: string[] | UnavailableResult;
  };
  windows: {
    currentWindow: unknown;
    lastFocusedWindow: unknown;
    allWindows: unknown;
    constants: Record<string, unknown>;
    apiKeys: string[] | UnavailableResult;
  };
  tabGroups: {
    allGroups: unknown;
    constants: Record<string, unknown>;
    apiKeys: string[] | UnavailableResult;
  };
  backgroundSync: {
    alarms: unknown;
    storageSync: unknown;
    storageLocal: unknown;
    syncQuota: Record<string, unknown>;
  };
}

export async function collectApiSnapshot(): Promise<ExtensionApiSnapshot> {
  const rawChrome = chrome as unknown as Record<string, unknown>;

  const [
    permissions,
    currentTab,
    activeTabs,
    allTabs,
    currentWindow,
    lastFocusedWindow,
    allWindows,
    allGroups,
    alarms,
    storageSync,
    storageLocal,
  ] = await Promise.all([
    safeCall(() => chrome.permissions.getAll()),
    safeCall(() => chrome.tabs.getCurrent()),
    safeCall(() => chrome.tabs.query({ active: true })),
    safeCall(() => chrome.tabs.query({})),
    safeCall(() => chrome.windows.getCurrent({ populate: true })),
    safeCall(() => chrome.windows.getLastFocused({ populate: true })),
    safeCall(async () => {
      try {
        return await chrome.windows.getAll({
          populate: true,
          windowTypes: ['normal', 'popup', 'panel', 'app', 'devtools'],
        });
      } catch {
        return await chrome.windows.getAll({ populate: true });
      }
    }),
    safeCall(() => {
      if (!chrome.tabGroups?.query) {
        throw new Error('chrome.tabGroups.query is not available');
      }
      return chrome.tabGroups.query({});
    }),
    safeCall(() => {
      if (!chrome.alarms?.getAll) {
        throw new Error('chrome.alarms.getAll is not available');
      }
      return chrome.alarms.getAll();
    }),
    safeCall(() => {
      if (!chrome.storage?.sync?.get) {
        throw new Error('chrome.storage.sync.get is not available');
      }
      return chrome.storage.sync.get(null);
    }),
    safeCall(() => {
      if (!chrome.storage?.local?.get) {
        throw new Error('chrome.storage.local.get is not available');
      }
      return chrome.storage.local.get(null);
    }),
  ]);

  const winNs = chrome.windows as unknown as Record<string, unknown> | undefined;
  const groupNs = chrome.tabGroups as unknown as Record<string, unknown> | undefined;
  const syncNs = chrome.storage?.sync as unknown as Record<string, unknown> | undefined;

  return {
    capturedAt: new Date().toISOString(),
    environment: {
      userAgent: navigator.userAgent,
      platform: navigator.platform,
      language: navigator.language,
      runtimeId: chrome.runtime?.id ?? { __unavailable: true, reason: 'runtime.id missing' },
      manifest: await safeCall(() => chrome.runtime.getManifest()),
      permissions,
      namespaces: {
        tabs: Boolean(rawChrome.tabs),
        windows: Boolean(rawChrome.windows),
        tabGroups: Boolean(rawChrome.tabGroups),
        storage: Boolean(rawChrome.storage),
        storageSync: Boolean(chrome.storage?.sync),
        storageLocal: Boolean(chrome.storage?.local),
        alarms: Boolean(rawChrome.alarms),
        action: Boolean(rawChrome.action),
      },
    },
    tabs: {
      currentTab,
      activeTabs,
      allTabs,
      apiKeys: listKeys(chrome.tabs),
    },
    windows: {
      currentWindow,
      lastFocusedWindow,
      allWindows,
      constants: {
        WINDOW_ID_NONE: winNs?.WINDOW_ID_NONE ?? null,
        WINDOW_ID_CURRENT: winNs?.WINDOW_ID_CURRENT ?? null,
      },
      apiKeys: listKeys(chrome.windows),
    },
    tabGroups: {
      allGroups,
      constants: {
        TAB_GROUP_ID_NONE: groupNs?.TAB_GROUP_ID_NONE ?? null,
      },
      apiKeys: listKeys(chrome.tabGroups),
    },
    backgroundSync: {
      alarms,
      storageSync,
      storageLocal,
      syncQuota: {
        QUOTA_BYTES: syncNs?.QUOTA_BYTES ?? null,
        QUOTA_BYTES_PER_ITEM: syncNs?.QUOTA_BYTES_PER_ITEM ?? null,
        MAX_ITEMS: syncNs?.MAX_ITEMS ?? null,
      },
    },
  };
}
