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

// Properties of chrome.tabs.Tab / chrome.windows.Window per the Chrome API schema.
// Anything else on returned objects is browser-specific (e.g. Vivaldi's vivExtData).
const STANDARD_TAB_KEYS = new Set([
  'active', 'audible', 'autoDiscardable', 'discarded', 'favIconUrl', 'frozen', 'groupId',
  'height', 'highlighted', 'id', 'incognito', 'index', 'lastAccessed', 'mutedInfo',
  'openerTabId', 'pendingUrl', 'pinned', 'selected', 'sessionId', 'splitViewId', 'status',
  'title', 'url', 'width', 'windowId',
]);

const STANDARD_WINDOW_KEYS = new Set([
  'alwaysOnTop', 'focused', 'height', 'id', 'incognito', 'left', 'sessionId', 'state', 'tabs',
  'top', 'type', 'width',
]);

interface ExtraFields {
  id: unknown;
  windowId?: unknown;
  title?: unknown;
  fields: Record<string, unknown>;
}

/** Vivaldi stores vivExtData as a JSON string; show it parsed next to the raw value. */
function decodeField(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return value;
  try {
    return { raw: value, parsed: JSON.parse(trimmed) };
  } catch {
    return value;
  }
}

/** Own properties not in the standard schema, including non-enumerable ones JSON.stringify skips. */
function extraFields(obj: unknown, standard: Set<string>): Record<string, unknown> | null {
  if (!obj || typeof obj !== 'object') return null;
  const record = obj as Record<string, unknown>;
  const extras: Record<string, unknown> = {};
  for (const key of Object.getOwnPropertyNames(record)) {
    if (!standard.has(key)) extras[key] = decodeField(record[key]);
  }
  return Object.keys(extras).length > 0 ? extras : null;
}

function asArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

function workspaceIdOf(fields: Record<string, unknown>): unknown {
  const viv = fields.vivExtData;
  const data =
    viv && typeof viv === 'object' && 'parsed' in viv ? (viv as { parsed: unknown }).parsed : viv;
  return data && typeof data === 'object' ? (data as Record<string, unknown>).workspaceId : undefined;
}

function collectNonStandardFields(allTabs: unknown, allWindows: unknown) {
  const windows = asArray(allWindows);
  const tabs = new Map<unknown, ExtraFields>();
  for (const tab of [...asArray(allTabs), ...windows.flatMap((w) => asArray(w.tabs))]) {
    const fields = extraFields(tab, STANDARD_TAB_KEYS);
    if (!fields) continue;
    const existing = tabs.get(tab.id);
    tabs.set(tab.id, {
      id: tab.id,
      windowId: tab.windowId,
      title: tab.title,
      fields: { ...existing?.fields, ...fields },
    });
  }

  const windowExtras: ExtraFields[] = [];
  for (const win of windows) {
    const fields = extraFields(win, STANDARD_WINDOW_KEYS);
    if (fields) windowExtras.push({ id: win.id, fields });
  }

  const tabExtras = Array.from(tabs.values());
  const workspaces: Record<string, number> = {};
  for (const tab of tabExtras) {
    const workspaceId = workspaceIdOf(tab.fields);
    if (workspaceId !== undefined) {
      const key = String(workspaceId);
      workspaces[key] = (workspaces[key] ?? 0) + 1;
    }
  }

  return {
    fieldNames: {
      tabs: Array.from(new Set(tabExtras.flatMap((t) => Object.keys(t.fields)))).sort(),
      windows: Array.from(new Set(windowExtras.flatMap((w) => Object.keys(w.fields)))).sort(),
    },
    vivaldi: {
      tabsWithVivExtData: tabExtras.filter((t) => 'vivExtData' in t.fields).length,
      windowsWithVivExtData: windowExtras.filter((w) => 'vivExtData' in w.fields).length,
      tabCountByWorkspaceId: workspaces,
    },
    tabs: tabExtras,
    windows: windowExtras,
  };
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
  nonStandardFields: ReturnType<typeof collectNonStandardFields>;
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
  if (typeof chrome === 'undefined') {
    throw new Error('The chrome extension API object is not defined on this page');
  }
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
    nonStandardFields: collectNonStandardFields(allTabs, allWindows),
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
