import { IrohHost } from './iroh-host';
import {
  describeError,
  IROH_PORT_NAME,
  type ClientMessage,
  type HostMessage,
  type HostMode,
  type IrohCommand,
  type IrohState,
} from './iroh-protocol';

const OFFSCREEN_PATH = 'offscreen/index.html';
const CONNECT_ATTEMPTS = 10;
const CONNECT_RETRY_MS = 200;
const HANDSHAKE_TIMEOUT_MS = 1500;

export interface IrohClient {
  readonly mode: HostMode;
  /** Why the shared host isn't used, when running in page mode. */
  readonly fallbackReason: string | null;
  subscribe(listener: (state: IrohState) => void): () => void;
  send(command: IrohCommand): Promise<unknown>;
  close(): void;
}

/**
 * Connects to the shared Iroh host in the offscreen document so the node and its
 * connections survive the popup closing. Browsers without chrome.offscreen (e.g.
 * Orion) get a node that lives in the current page instead.
 */
export async function connectIroh(): Promise<IrohClient> {
  try {
    await ensureOffscreenDocument();
    return await connectPort();
  } catch (err) {
    console.warn('[xe] shared Iroh host unavailable, using page host', err);
    return createPageClient(describeError(err));
  }
}

async function ensureOffscreenDocument(): Promise<void> {
  const offscreen = chrome.offscreen;
  if (!offscreen?.createDocument) throw new Error('chrome.offscreen is not supported in this browser');

  if (chrome.runtime.getContexts) {
    const existing = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT' as chrome.runtime.ContextType],
    });
    if (existing.length > 0) return;
  }

  try {
    await offscreen.createDocument({
      url: OFFSCREEN_PATH,
      reasons: ['WORKERS' as chrome.offscreen.Reason],
      justification: 'Hosts the Iroh P2P node (WebAssembly) so connections outlive the popup.',
    });
  } catch (err) {
    // Another page created it concurrently.
    if (!/single offscreen/i.test(describeError(err))) throw err;
  }
}

function openPort(): Promise<{ port: chrome.runtime.Port; state: IrohState } | null> {
  return new Promise((resolve) => {
    let port: chrome.runtime.Port;
    try {
      port = chrome.runtime.connect({ name: IROH_PORT_NAME });
    } catch {
      resolve(null);
      return;
    }
    const finish = (result: { port: chrome.runtime.Port; state: IrohState } | null) => {
      clearTimeout(timer);
      port.onMessage.removeListener(onMessage);
      port.onDisconnect.removeListener(onDisconnect);
      resolve(result);
    };
    const onMessage = (msg: HostMessage) => {
      if (msg?.type === 'state') finish({ port, state: msg.state });
    };
    const onDisconnect = () => {
      void chrome.runtime.lastError;
      finish(null);
    };
    const timer = setTimeout(() => {
      port.disconnect();
      finish(null);
    }, HANDSHAKE_TIMEOUT_MS);
    port.onMessage.addListener(onMessage);
    port.onDisconnect.addListener(onDisconnect);
  });
}

async function connectPort(): Promise<IrohClient> {
  // The offscreen document may still be loading and not yet listening.
  let opened: Awaited<ReturnType<typeof openPort>> = null;
  for (let attempt = 0; attempt < CONNECT_ATTEMPTS && !opened; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, CONNECT_RETRY_MS));
    opened = await openPort();
  }
  if (!opened) throw new Error('offscreen Iroh host did not answer');

  const { port } = opened;
  let state = opened.state;
  let nextId = 1;
  const listeners = new Set<(state: IrohState) => void>();
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

  const emit = (next: IrohState) => {
    state = next;
    for (const listener of listeners) listener(state);
  };

  port.onMessage.addListener((msg: HostMessage) => {
    if (msg.type === 'state') {
      emit(msg.state);
    } else if (msg.type === 'result') {
      const entry = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.ok) entry?.resolve(msg.value);
      else entry?.reject(new Error(msg.error));
    }
  });

  port.onDisconnect.addListener(() => {
    const reason = chrome.runtime.lastError?.message ?? 'port disconnected';
    for (const entry of pending.values()) entry.reject(new Error(`Lost shared Iroh host: ${reason}`));
    pending.clear();
    emit({ ...state, status: 'error', error: `Lost connection to the shared Iroh host (${reason}). Reopen to reconnect.` });
  });

  return {
    mode: 'shared',
    fallbackReason: null,
    subscribe(listener) {
      listeners.add(listener);
      listener(state);
      return () => listeners.delete(listener);
    },
    send(command) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        try {
          port.postMessage({ type: 'command', id, command } satisfies ClientMessage);
        } catch (err) {
          pending.delete(id);
          reject(new Error(describeError(err)));
        }
      });
    },
    close() {
      port.disconnect();
    },
  };
}

function createPageClient(fallbackReason: string): IrohClient {
  const host = new IrohHost('page');
  return {
    mode: 'page',
    fallbackReason,
    subscribe: (listener) => host.subscribe(listener),
    send: (command) => host.handle(command),
    close: () => void host.stop(),
  };
}
