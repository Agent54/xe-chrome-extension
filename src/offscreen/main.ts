// Offscreen document: hosts one Iroh node shared by the popup and tab views, so
// connections survive the popup closing. Offscreen documents only get chrome.runtime.
import { IrohHost } from '../lib/iroh-host';
import {
  describeError,
  IROH_PORT_NAME,
  type ClientMessage,
  type HostMessage,
} from '../lib/iroh-protocol';

const host = new IrohHost('shared');
const ports = new Set<chrome.runtime.Port>();

function post(port: chrome.runtime.Port, message: HostMessage): void {
  try {
    port.postMessage(message);
  } catch {
    ports.delete(port);
  }
}

host.subscribe((state) => {
  for (const port of ports) post(port, { type: 'state', state });
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== IROH_PORT_NAME) return;
  ports.add(port);
  post(port, { type: 'state', state: host.state });

  port.onMessage.addListener(async (msg: ClientMessage) => {
    if (msg?.type !== 'command') return;
    try {
      const value = await host.handle(msg.command);
      post(port, { type: 'result', id: msg.id, ok: true, value });
    } catch (err) {
      post(port, { type: 'result', id: msg.id, ok: false, error: describeError(err) });
    }
  });

  port.onDisconnect.addListener(() => ports.delete(port));
});
