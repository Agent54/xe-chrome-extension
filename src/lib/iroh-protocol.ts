// Types shared by the Iroh host (offscreen document or page) and the UI clients.

/** `shared`: node lives in the offscreen document and outlives the popup. `page`: node lives in this page. */
export type HostMode = 'shared' | 'page';

export type NodeStatus = 'idle' | 'starting' | 'online' | 'stopping' | 'error';

export interface IrohEvent {
  seq: number;
  atMs: number;
  kind: string;
  peer?: string;
  message: string;
  rttMs?: number;
}

export interface IrohPath {
  id: string;
  remoteAddr: string;
  localAddr: string;
  selected: boolean;
  relay: boolean;
  rttMs: number;
  stats: string;
}

export interface IrohPeer {
  id: string;
  direction: 'incoming' | 'outgoing';
  side: string;
  alpn: string;
  connectedAtMs: number;
  open: boolean;
  closeReason: string | null;
  pingsSent: number;
  pongsReceived: number;
  pingsReceived: number;
  lastRttMs: number | null;
  paths: IrohPath[];
  connectionStats: string;
  remoteInfo: string | null;
}

export interface IrohRelay {
  url: string;
  connected: boolean;
  lastError: string | null;
  authDeniedReason: string | null;
  protocolIncompatible: boolean;
}

export interface IrohDiagnostics {
  endpointId: string;
  uptimeMs: number;
  alpn: string;
  relayUrls: string[];
  ipAddrs: string[];
  endpointAddr: string;
  homeRelays: IrohRelay[];
  relayMap: string[];
  eventsLogged: number;
  peers: IrohPeer[];
}

export interface IrohState {
  mode: HostMode;
  status: NodeStatus;
  error: string | null;
  endpointId: string | null;
  ticket: string | null;
  startedAtMs: number | null;
  /** Newest first. */
  events: IrohEvent[];
  diagnostics: IrohDiagnostics | null;
  hostUserAgent: string;
}

export type IrohCommand =
  | { cmd: 'start' }
  | { cmd: 'createTicket' }
  | { cmd: 'join'; ticket: string }
  | { cmd: 'ping'; peer: string }
  | { cmd: 'refresh' }
  | { cmd: 'stop' };

export const IROH_PORT_NAME = 'xe-iroh';

export type HostMessage =
  | { type: 'state'; state: IrohState }
  | { type: 'result'; id: number; ok: true; value: unknown }
  | { type: 'result'; id: number; ok: false; error: string };

export type ClientMessage = { type: 'command'; id: number; command: IrohCommand };

export function describeError(err: unknown): string {
  if (err instanceof Error) return err.message;
  return typeof err === 'string' ? err : JSON.stringify(err);
}
