import type { IrohNode } from './iroh';
import {
  describeError,
  type HostMode,
  type IrohCommand,
  type IrohDiagnostics,
  type IrohEvent,
  type IrohState,
} from './iroh-protocol';

const MAX_EVENTS = 300;
const EVENT_POLL_MS = 500;
const DIAGNOSTICS_POLL_MS = 3000;

type RawEvent = Omit<IrohEvent, 'seq'> & { id: number };

/** Owns the Iroh WASM node and its state; runs in the offscreen document or in a page. */
export class IrohHost {
  state: IrohState;
  #node: IrohNode | null = null;
  #starting: Promise<IrohNode> | null = null;
  #listeners = new Set<(state: IrohState) => void>();
  #seq = 0;
  #eventTimer: ReturnType<typeof setInterval> | null = null;
  #diagnosticsTimer: ReturnType<typeof setInterval> | null = null;
  #refreshing = false;

  constructor(mode: HostMode) {
    this.state = {
      mode,
      status: 'idle',
      error: null,
      endpointId: null,
      ticket: null,
      startedAtMs: null,
      events: [],
      diagnostics: null,
      hostUserAgent: navigator.userAgent,
    };
  }

  subscribe(listener: (state: IrohState) => void): () => void {
    this.#listeners.add(listener);
    listener(this.state);
    return () => this.#listeners.delete(listener);
  }

  async handle(command: IrohCommand): Promise<unknown> {
    switch (command.cmd) {
      case 'start':
        await this.#ensureNode();
        return this.state.endpointId;
      case 'createTicket': {
        const node = await this.#ensureNode();
        const ticket = node.create_ticket();
        this.#update({ ticket });
        this.#pollEvents();
        return ticket;
      }
      case 'join': {
        const node = await this.#ensureNode();
        const peer = await this.#run(() => node.connect(command.ticket));
        await this.refresh();
        const rttMs = await this.#run(() => node.ping(peer));
        return { peer, rttMs };
      }
      case 'ping': {
        const node = await this.#ensureNode();
        return await this.#run(() => node.ping(command.peer));
      }
      case 'refresh':
        await this.refresh();
        return this.state.diagnostics;
      case 'stop':
        await this.stop();
        return null;
    }
  }

  async refresh(): Promise<void> {
    const node = this.#node;
    if (!node || this.#refreshing) return;
    this.#refreshing = true;
    try {
      const diagnostics = JSON.parse(await node.diagnostics()) as IrohDiagnostics;
      this.#update({ diagnostics });
    } catch (err) {
      this.#log('error', `diagnostics failed: ${describeError(err)}`);
    } finally {
      this.#refreshing = false;
    }
  }

  async stop(): Promise<void> {
    const node = this.#node;
    if (!node) return;
    this.#stopTimers();
    this.#pollEvents();
    this.#node = null;
    this.#update({ status: 'stopping' });
    try {
      await node.shutdown();
      this.#log('host', 'node stopped');
    } catch (err) {
      this.#log('error', `shutdown failed: ${describeError(err)}`);
    }
    this.#update({
      status: 'idle',
      endpointId: null,
      ticket: null,
      startedAtMs: null,
      diagnostics: null,
    });
  }

  async #ensureNode(): Promise<IrohNode> {
    if (this.#node) return this.#node;
    if (!this.#starting) {
      this.#starting = this.#start().finally(() => {
        this.#starting = null;
      });
    }
    return await this.#starting;
  }

  async #start(): Promise<IrohNode> {
    const startedAt = performance.now();
    this.#update({ status: 'starting', error: null });
    this.#log('host', `starting Iroh node (${this.state.mode} host)`);
    try {
      const { spawnIrohNode } = await import('./iroh');
      const node = await spawnIrohNode();
      this.#node = node;
      this.#update({
        status: 'online',
        endpointId: node.endpoint_id,
        startedAtMs: Date.now(),
      });
      this.#log('host', `node ready in ${Math.round(performance.now() - startedAt)} ms`);
      this.#pollEvents();
      this.#startTimers();
      void this.refresh();
      return node;
    } catch (err) {
      const message = describeError(err);
      this.#update({ status: 'error', error: message });
      this.#log('error', `failed to start node: ${message}`);
      throw new Error(message);
    }
  }

  /** Runs a node call, then pulls the events it produced and refreshes diagnostics. */
  async #run<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      throw new Error(describeError(err));
    } finally {
      this.#pollEvents();
      void this.refresh();
    }
  }

  #startTimers(): void {
    this.#eventTimer ??= setInterval(() => this.#pollEvents(), EVENT_POLL_MS);
    this.#diagnosticsTimer ??= setInterval(() => void this.refresh(), DIAGNOSTICS_POLL_MS);
  }

  #stopTimers(): void {
    if (this.#eventTimer) clearInterval(this.#eventTimer);
    if (this.#diagnosticsTimer) clearInterval(this.#diagnosticsTimer);
    this.#eventTimer = null;
    this.#diagnosticsTimer = null;
  }

  #pollEvents(): void {
    const node = this.#node;
    if (!node) return;
    let raw: RawEvent[];
    try {
      raw = JSON.parse(node.drain_events()) as RawEvent[];
    } catch (err) {
      // drain_events can fail while an exclusive borrow (shutdown) is in progress.
      console.warn('[xe] drain_events failed', err);
      return;
    }
    if (raw.length === 0) return;
    const events = raw.map(({ id: _id, ...event }) => ({ ...event, seq: ++this.#seq }));
    this.#update({ events: [...events.reverse(), ...this.state.events].slice(0, MAX_EVENTS) });
    if (events.some((e) => e.kind !== 'path' && e.kind !== 'relay')) void this.refresh();
  }

  #log(kind: string, message: string): void {
    const event: IrohEvent = { seq: ++this.#seq, atMs: Date.now(), kind, message };
    this.#update({ events: [event, ...this.state.events].slice(0, MAX_EVENTS) });
  }

  #update(patch: Partial<IrohState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.#listeners) {
      try {
        listener(this.state);
      } catch (err) {
        console.warn('[xe] iroh state listener failed', err);
      }
    }
  }
}
