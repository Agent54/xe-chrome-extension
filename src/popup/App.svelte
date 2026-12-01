<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { spawnIrohPingNode, type IrohPingNode } from '../lib/iroh';

  type View = 'menu' | 'connect';

  interface PingLogEntry {
    at: string;
    ok: boolean;
    message: string;
    remoteId?: string;
    relayUrls?: string[];
  }

  const initialParams = new URLSearchParams(window.location.search);
  const openedAsTab = initialParams.get('tab') === '1';

  let view = $state<View>(initialParams.get('view') === 'connect' ? 'connect' : 'menu');

  let node = $state<IrohPingNode | null>(null);
  let nodeStarting = $state(false);
  let endpointId = $state('');
  let relayUrls = $state<string[]>([]);
  let generatedTicket = $state('');
  let ticketCopyState = $state<'idle' | 'copied' | 'failed'>('idle');

  let remoteTicket = $state('');
  let joining = $state(false);
  let statusMessage = $state('');
  let errorMessage = $state('');

  let pingsReceived = $state(0);
  let lastPeer = $state<string | null>(null);
  let pingLog = $state<PingLogEntry[]>([]);

  let pollTimer: ReturnType<typeof setInterval> | null = null;

  const canJoin = $derived(remoteTicket.trim().length > 0 && !joining && !nodeStarting);

  async function ensureNode(): Promise<IrohPingNode> {
    if (node) return node;
    nodeStarting = true;
    errorMessage = '';
    statusMessage = 'Starting Iroh WASM node and connecting to relay...';
    try {
      const spawned = await spawnIrohPingNode();
      node = spawned;
      endpointId = spawned.endpoint_id;
      relayUrls = spawned.relay_urls();
      pingsReceived = spawned.pings_received;
      lastPeer = spawned.last_peer ?? null;
      statusMessage = 'Iroh node online.';
      startPolling();
      return spawned;
    } catch (err) {
      errorMessage = err instanceof Error ? err.message : String(err);
      statusMessage = '';
      throw err;
    } finally {
      nodeStarting = false;
    }
  }

  function startPolling() {
    if (pollTimer) return;
    pollTimer = setInterval(() => {
      if (!node) return;
      pingsReceived = node.pings_received;
      lastPeer = node.last_peer ?? null;
      const latestRelays = node.relay_urls();
      if (latestRelays.length > 0) {
        relayUrls = latestRelays;
      }
    }, 1000);
  }

  async function handleCreateTicket() {
    errorMessage = '';
    try {
      const activeNode = await ensureNode();
      generatedTicket = activeNode.create_ticket();
      relayUrls = activeNode.relay_urls();
      statusMessage = 'Ticket created. Waiting for remote ping...';
    } catch {
      // errorMessage already populated by ensureNode
    }
  }

  async function handleCopyTicket() {
    if (!generatedTicket) return;
    try {
      await navigator.clipboard.writeText(generatedTicket);
      ticketCopyState = 'copied';
    } catch {
      ticketCopyState = 'failed';
    }
    setTimeout(() => {
      ticketCopyState = 'idle';
    }, 1500);
  }

  async function handleJoinAndPing() {
    const ticket = remoteTicket.trim();
    if (!ticket) return;

    joining = true;
    errorMessage = '';
    try {
      const activeNode = await ensureNode();
      statusMessage = 'Joining peer over Iroh and sending PING...';
      const result = await activeNode.ping_ticket(ticket);
      try {
        const rtt = result.rtt_ms.toFixed(1);
        const entry: PingLogEntry = {
          at: new Date().toLocaleTimeString(),
          ok: true,
          message: `PONG in ${rtt} ms`,
          remoteId: result.remote_id,
          relayUrls: result.relay_urls,
        };
        pingLog = [entry, ...pingLog].slice(0, 10);
        statusMessage = `Joined and received PONG in ${rtt} ms`;
      } finally {
        result.free();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errorMessage = msg;
      statusMessage = '';
      pingLog = [
        {
          at: new Date().toLocaleTimeString(),
          ok: false,
          message: msg,
        },
        ...pingLog,
      ].slice(0, 10);
    } finally {
      joining = false;
    }
  }

  async function openInspectorTab() {
    const url = chrome.runtime.getURL('inspector/index.html');
    await chrome.tabs.create({ url });
    if (!openedAsTab) {
      window.close();
    }
  }

  async function openConnectInTab() {
    const url = chrome.runtime.getURL('popup/index.html?view=connect&tab=1');
    await chrome.tabs.create({ url });
    window.close();
  }

  onMount(() => {
    const onBeforeUnload = () => {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  });

  onDestroy(() => {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (node) {
      const current = node;
      node = null;
      void current.shutdown().catch(() => {});
    }
  });
</script>

<main class="container" class:tab-mode={openedAsTab}>
  {#if view === 'menu'}
    <header class="header">
      <h1>XE Extension</h1>
    </header>

    <nav class="menu" aria-label="Extension menu">
      <button type="button" class="menu-item" onclick={() => (view = 'connect')}>
        <span class="menu-title">Connect Device</span>
        <span class="menu-desc">Create or join an Iroh WASM ticket and ping</span>
      </button>

      <button type="button" class="menu-item" onclick={openInspectorTab}>
        <span class="menu-title">Tab &amp; Window Inspector</span>
        <span class="menu-desc">Open fullscreen JSON dump of browser APIs</span>
      </button>
    </nav>
  {:else}
    <header class="header">
      <div class="header-left">
        <button type="button" class="ghost-btn" onclick={() => (view = 'menu')}>← Menu</button>
        <h1>Connect Device</h1>
      </div>
      {#if !openedAsTab}
        <button type="button" class="ghost-btn" onclick={openConnectInTab}>Open in tab</button>
      {/if}
    </header>

    <section class="section">
      <div class="row">
        <button
          type="button"
          class="primary-btn"
          onclick={handleCreateTicket}
          disabled={nodeStarting || joining}
        >
          {nodeStarting && !generatedTicket ? 'Starting Iroh...' : 'Create Ticket'}
        </button>
        {#if generatedTicket}
          <button type="button" class="secondary-btn" onclick={handleCopyTicket}>
            {#if ticketCopyState === 'copied'}
              Copied
            {:else if ticketCopyState === 'failed'}
              Copy failed
            {:else}
              Copy Ticket
            {/if}
          </button>
        {/if}
      </div>

      {#if generatedTicket}
        <div class="ticket-box">
          <div class="label">Your Ticket</div>
          <pre class="mono-block">{generatedTicket}</pre>
          <div class="meta">
            <span>Incoming pings: <strong>{pingsReceived}</strong></span>
            {#if lastPeer}
              <span class="truncate" title={lastPeer}>Last peer: {lastPeer.slice(0, 14)}…</span>
            {/if}
          </div>
        </div>
      {/if}
    </section>

    <section class="section">
      <label class="label" for="ticket-input">Join with Ticket</label>
      <textarea
        id="ticket-input"
        class="ticket-input"
        rows="3"
        bind:value={remoteTicket}
        placeholder="Paste remote Iroh ticket..."
        spellcheck="false"
        autocapitalize="off"
        autocomplete="off"
      ></textarea>
      <div class="row">
        <button type="button" class="primary-btn" onclick={handleJoinAndPing} disabled={!canJoin}>
          {joining ? 'Joining & Pinging...' : 'Join'}
        </button>
      </div>
    </section>

    {#if statusMessage}
      <div class="status ok">{statusMessage}</div>
    {/if}

    {#if errorMessage}
      <div class="status err">{errorMessage}</div>
    {/if}

    {#if endpointId}
      <section class="section info">
        <div class="label">Local Iroh Node</div>
        <div class="mono-line" title={endpointId}>ID: {endpointId}</div>
        {#if relayUrls.length > 0}
          <div class="mono-line">Relay: {relayUrls.join(', ')}</div>
        {/if}
      </section>
    {/if}

    {#if pingLog.length > 0}
      <section class="section">
        <div class="label">Ping Results</div>
        <ul class="log-list">
          {#each pingLog as item}
            <li class:log-ok={item.ok} class:log-err={!item.ok}>
              <div class="log-head">
                <span>{item.message}</span>
                <span class="log-time">{item.at}</span>
              </div>
              {#if item.remoteId}
                <div class="mono-line">Peer: {item.remoteId}</div>
              {/if}
              {#if item.relayUrls && item.relayUrls.length > 0}
                <div class="mono-line">Relay: {item.relayUrls.join(', ')}</div>
              {/if}
            </li>
          {/each}
        </ul>
      </section>
    {/if}
  {/if}
</main>

<style>
  .container {
    width: 100%;
    max-width: 480px;
    margin: 0 auto;
    padding: 14px;
    background: #ffffff;
    color: #111111;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .container.tab-mode {
    min-height: 100dvh;
    padding: max(20px, env(safe-area-inset-top, 20px)) 16px
      max(20px, env(safe-area-inset-bottom, 20px));
  }

  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding-bottom: 10px;
    border-bottom: 1px solid #ececec;
  }

  .header-left {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  h1 {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
  }

  .menu {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .menu-item {
    appearance: none;
    width: 100%;
    text-align: left;
    border: 1px solid #e2e2e2;
    border-radius: 8px;
    background: #ffffff;
    color: #111111;
    padding: 10px 12px;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .menu-item:hover {
    background: #f7f7f7;
    border-color: #cccccc;
  }

  .menu-title {
    font-weight: 600;
    font-size: 13px;
  }

  .menu-desc {
    font-size: 11px;
    color: #555555;
  }

  .section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .row {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .label {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: #555555;
  }

  button {
    font: inherit;
    cursor: pointer;
  }

  .primary-btn {
    appearance: none;
    border: 1px solid #111111;
    border-radius: 6px;
    background: #111111;
    color: #ffffff;
    padding: 7px 12px;
    font-size: 12px;
    font-weight: 500;
  }

  .primary-btn:hover:not(:disabled) {
    background: #2b2b2b;
  }

  .primary-btn:disabled {
    background: #d4d4d4;
    border-color: #d4d4d4;
    color: #737373;
    cursor: not-allowed;
  }

  .secondary-btn,
  .ghost-btn {
    appearance: none;
    border: 1px solid #d4d4d4;
    border-radius: 6px;
    background: #ffffff;
    color: #111111;
    padding: 6px 10px;
    font-size: 12px;
  }

  .ghost-btn {
    padding: 4px 8px;
    font-size: 11px;
  }

  .secondary-btn:hover:not(:disabled),
  .ghost-btn:hover:not(:disabled) {
    background: #f5f5f5;
  }

  .ticket-input {
    width: 100%;
    border: 1px solid #d4d4d4;
    border-radius: 6px;
    padding: 8px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 11px;
    resize: vertical;
    background: #ffffff;
    color: #111111;
  }

  .ticket-input:focus {
    outline: 2px solid #111111;
    outline-offset: -1px;
  }

  .ticket-box {
    border: 1px solid #e5e5e5;
    border-radius: 6px;
    padding: 8px;
    background: #fafafa;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .mono-block {
    margin: 0;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 11px;
    white-space: pre-wrap;
    word-break: break-all;
    user-select: all;
    max-height: 96px;
    overflow-y: auto;
  }

  .mono-line {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 11px;
    word-break: break-all;
    color: #333333;
  }

  .meta {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    font-size: 11px;
    color: #555555;
  }

  .truncate {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .status {
    padding: 8px 10px;
    border-radius: 6px;
    font-size: 12px;
    word-break: break-word;
  }

  .status.ok {
    background: #f0fdf4;
    border: 1px solid #bbf7d0;
    color: #166534;
  }

  .status.err {
    background: #fef2f2;
    border: 1px solid #fecaca;
    color: #991b1b;
  }

  .info {
    padding-top: 8px;
    border-top: 1px solid #ececec;
  }

  .log-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .log-list li {
    padding: 8px;
    border-radius: 6px;
    border: 1px solid #e5e5e5;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .log-list li.log-ok {
    background: #f9fefb;
    border-color: #d1fae5;
  }

  .log-list li.log-err {
    background: #fef9f9;
    border-color: #fee2e2;
  }

  .log-head {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    font-weight: 500;
    font-size: 12px;
  }

  .log-time {
    font-size: 11px;
    color: #666666;
    flex-shrink: 0;
  }
</style>
