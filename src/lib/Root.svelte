<script lang="ts">
  import type { Component } from 'svelte';
  import { reportError } from './diagnostics';

  let { app: App }: { app: Component } = $props();
</script>

<svelte:boundary onerror={(err) => reportError('render failed', err)}>
  <App />

  {#snippet failed(error, reset)}
    <div class="crash">
      <p>Page crashed: {error instanceof Error ? error.message : String(error)}</p>
      <button type="button" onclick={reset}>Retry</button>
    </div>
  {/snippet}
</svelte:boundary>

<style>
  .crash {
    padding: 12px;
    font: 12px/1.4 ui-monospace, Menlo, monospace;
    color: var(--err-fg);
  }
</style>
