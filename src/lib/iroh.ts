import init, { IrohPingNode, type PingResult } from '../../crates/iroh-wasm/pkg/iroh_wasm.js';
import wasmUrl from '../../crates/iroh-wasm/pkg/iroh_wasm_bg.wasm?url';

let initPromise: Promise<unknown> | null = null;

export async function ensureIrohWasmReady(): Promise<void> {
  if (!initPromise) {
    initPromise = init({ module_or_path: wasmUrl }).catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
}

export async function spawnIrohPingNode(): Promise<IrohPingNode> {
  await ensureIrohWasmReady();
  return await IrohPingNode.spawn();
}

export type { IrohPingNode, PingResult };
