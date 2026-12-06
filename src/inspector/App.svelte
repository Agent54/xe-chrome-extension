<script lang="ts">
  import { onMount } from 'svelte';
  import { collectApiSnapshot } from '../lib/inspect';
  import { openExtensionPage } from '../lib/pages';
  import ThemeToggle from '../lib/ThemeToggle.svelte';

  let formattedJson = $state('Loading tab & window APIs...');
  let loading = $state(true);
  let copyState = $state<'idle' | 'copied' | 'failed'>('idle');

  async function openConnectDevice() {
    await openExtensionPage('popup/index.html?view=connect&tab=1');
  }

  async function refresh() {
    loading = true;
    try {
      const snapshot = await collectApiSnapshot();
      formattedJson = JSON.stringify(snapshot, null, 2);
    } catch (err) {
      formattedJson = JSON.stringify(
        {
          error: err instanceof Error ? err.message : String(err),
        },
        null,
        2,
      );
    } finally {
      loading = false;
    }
  }

  async function copyJson() {
    try {
      await navigator.clipboard.writeText(formattedJson);
      copyState = 'copied';
    } catch {
      copyState = 'failed';
    }
    setTimeout(() => {
      copyState = 'idle';
    }, 1500);
  }

  onMount(() => {
    void refresh();
  });
</script>

<main class="page">
  <div class="controls">
    <div class="theme"><ThemeToggle /></div>
    <button type="button" onclick={openConnectDevice}>Connect Device</button>
    <button type="button" onclick={refresh} disabled={loading}>
      {loading ? 'Refreshing...' : 'Refresh'}
    </button>
    <button type="button" onclick={copyJson}>
      {#if copyState === 'copied'}
        Copied
      {:else if copyState === 'failed'}
        Copy failed
      {:else}
        Copy JSON
      {/if}
    </button>
  </div>

  <pre class="json-dump">{formattedJson}</pre>
</main>

<style>
  .page {
    position: relative;
    width: 100%;
    min-height: 100dvh;
    background: var(--bg);
    color: var(--fg);
    padding: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px)
      env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px);
  }

  .controls {
    position: sticky;
    top: 0;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 8px;
    padding: 12px 16px;
    background: var(--bg-overlay);
    backdrop-filter: blur(6px);
    border-bottom: 1px solid var(--border);
  }

  .theme {
    margin-right: auto;
  }

  button {
    appearance: none;
    border: 1px solid var(--border-strong);
    border-radius: 6px;
    background: var(--bg);
    color: var(--fg);
    font: inherit;
    font-size: 12px;
    padding: 6px 10px;
    cursor: pointer;
  }

  button:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  button:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .json-dump {
    margin: 0;
    padding: 16px;
    font-size: 13px;
    line-height: 1.5;
    white-space: pre-wrap;
    word-break: break-word;
    tab-size: 2;
  }
</style>
