/** Installed by public/boot.js, which shows startup errors without depending on this bundle. */
interface BootDiagnostics {
  mounted(): void;
  report(kind: string, detail: unknown): void;
}

declare global {
  interface Window {
    __xeBoot?: BootDiagnostics;
  }
}

export function reportError(kind: string, detail: unknown): void {
  console.error(`[xe] ${kind}`, detail);
  window.__xeBoot?.report(kind, detail);
}

export function reportMounted(): void {
  window.__xeBoot?.mounted();
}
