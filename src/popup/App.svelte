<script lang="ts">
  import { openExtensionPage } from '../lib/pages';
  import Connect from './Connect.svelte';

  type View = 'menu' | 'connect';

  const params = new URLSearchParams(window.location.search);
  const openedAsTab = params.get('tab') === '1';
  document.documentElement.classList.toggle('tab-mode', openedAsTab);

  let view = $state<View>(params.get('view') === 'connect' ? 'connect' : 'menu');

  async function openInspector() {
    await openExtensionPage('inspector/index.html');
    if (!openedAsTab) window.close();
  }

  async function openInTab() {
    await openExtensionPage(`popup/index.html?view=${view}&tab=1`);
    window.close();
  }
</script>

<main class="container" class:tab-mode={openedAsTab}>
  <header class="header">
    <nav class="nav" aria-label="Extension menu">
      <button type="button" class="nav-item" class:active={view === 'menu'} onclick={() => (view = 'menu')}>
        Menu
      </button>
      <button type="button" class="nav-item" class:active={view === 'connect'} onclick={() => (view = 'connect')}>
        Connect Device
      </button>
      <button type="button" class="nav-item" onclick={openInspector}>Inspector</button>
    </nav>
    {#if !openedAsTab}
      <button type="button" class="btn small" onclick={openInTab}>Open in tab</button>
    {/if}
  </header>

  {#if view === 'menu'}
    <div class="menu">
      <button type="button" class="menu-item" onclick={() => (view = 'connect')}>
        <span class="menu-title">Connect Device</span>
        <span class="menu-desc">Create or join an Iroh ticket, ping peers, and inspect connection diagnostics</span>
      </button>
      <button type="button" class="menu-item" onclick={openInspector}>
        <span class="menu-title">Tab &amp; Window Inspector</span>
        <span class="menu-desc">Open a fullscreen JSON dump of the tabs, windows, and related browser APIs</span>
      </button>
    </div>
  {:else}
    <Connect />
  {/if}
</main>

<style>
  .container {
    width: 100%;
    margin: 0 auto;
    padding: 14px 16px 20px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .container.tab-mode {
    max-width: 760px;
    min-height: 100dvh;
    padding: max(20px, env(safe-area-inset-top, 20px)) 20px max(24px, env(safe-area-inset-bottom, 24px));
  }

  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding-bottom: 10px;
    border-bottom: 1px solid #ececec;
  }

  .nav {
    display: flex;
    gap: 4px;
    flex-wrap: wrap;
  }

  .nav-item {
    appearance: none;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: #444444;
    padding: 5px 10px;
    font-size: 12px;
    font-weight: 500;
  }

  .nav-item:hover {
    background: #f3f3f3;
  }

  .nav-item.active {
    background: #111111;
    color: #ffffff;
  }

  .menu {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .menu-item {
    appearance: none;
    width: 100%;
    text-align: left;
    border: 1px solid #e2e2e2;
    border-radius: 10px;
    background: #ffffff;
    color: #111111;
    padding: 14px 16px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .menu-item:hover {
    background: #f7f7f7;
    border-color: #cccccc;
  }

  .menu-title {
    font-weight: 600;
    font-size: 14px;
  }

  .menu-desc {
    font-size: 12px;
    color: #555555;
  }
</style>
