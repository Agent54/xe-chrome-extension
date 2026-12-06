<script lang="ts">
  import { onMount } from 'svelte';
  import { connectIroh, type IrohClient } from '../lib/iroh-client';
  import { describeError, type IrohEvent, type IrohPeer, type IrohState } from '../lib/iroh-protocol';

  type Busy = 'start' | 'ticket' | 'join' | 'stop' | 'refresh';

  let client = $state<IrohClient | null>(null);
  let iroh = $state<IrohState | null>(null);
  let connectError = $state<string | null>(null);
  let busy = $state<Busy | null>(null);
  let pinging = $state<Record<string, boolean>>({});
  let actionError = $state<string | null>(null);
  let remoteTicket = $state('');
  let copied = $state<string | null>(null);
  let now = $state(Date.now());

  const diagnostics = $derived(iroh?.diagnostics ?? null);
  const peers = $derived(diagnostics?.peers ?? []);
  const running = $derived(iroh?.status === 'online');
  const starting = $derived(iroh?.status === 'starting');
  const canJoin = $derived(remoteTicket.trim().length > 0 && busy === null && !starting);

  onMount(() => {
    let disposed = false;
    let unsubscribe: (() => void) | null = null;
    let connected: IrohClient | null = null;

    connectIroh()
      .then((c) => {
        if (disposed) {
          c.close();
          return;
        }
        connected = c;
        client = c;
        unsubscribe = c.subscribe((state) => (iroh = state));
      })
      .catch((err) => (connectError = describeError(err)));

    const clock = setInterval(() => (now = Date.now()), 1000);
    return () => {
      disposed = true;
      clearInterval(clock);
      unsubscribe?.();
      // Shared mode only drops the port; the node keeps running in the offscreen document.
      connected?.close();
    };
  });

  async function run(name: Busy, fn: (c: IrohClient) => Promise<unknown>) {
    if (!client) return;
    busy = name;
    actionError = null;
    try {
      await fn(client);
    } catch (err) {
      actionError = describeError(err);
    } finally {
      busy = null;
    }
  }

  const start = () => run('start', (c) => c.send({ cmd: 'start' }));
  const createTicket = () => run('ticket', (c) => c.send({ cmd: 'createTicket' }));
  const join = () => run('join', (c) => c.send({ cmd: 'join', ticket: remoteTicket.trim() }));
  const stop = () => run('stop', (c) => c.send({ cmd: 'stop' }));
  const refresh = () => run('refresh', (c) => c.send({ cmd: 'refresh' }));

  async function ping(peer: string) {
    if (!client) return;
    pinging = { ...pinging, [peer]: true };
    actionError = null;
    try {
      await client.send({ cmd: 'ping', peer });
    } catch (err) {
      actionError = describeError(err);
    } finally {
      pinging = { ...pinging, [peer]: false };
    }
  }

  async function copy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      copied = key;
    } catch {
      copied = `${key}-failed`;
    }
    setTimeout(() => (copied = null), 1500);
  }

  function short(id: string): string {
    return id.length > 18 ? `${id.slice(0, 10)}…${id.slice(-6)}` : id;
  }

  function clock(ms: number): string {
    return new Date(ms).toLocaleTimeString();
  }

  function duration(ms: number): string {
    const s = Math.max(0, Math.floor(ms / 1000));
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m ${s % 60}s`;
    return `${Math.floor(m / 60)}h ${m % 60}m`;
  }

  function ms(value: number | null | undefined): string {
    return value == null ? '–' : `${value.toFixed(1)} ms`;
  }

  function selectedPath(peer: IrohPeer) {
    return peer.paths.find((p) => p.selected) ?? peer.paths[0];
  }

  function eventTone(event: IrohEvent): string {
    if (event.kind === 'error' || event.kind === 'connection-closed') return 'err';
    if (['path', 'relay', 'host', 'connect', 'ticket', 'started'].includes(event.kind)) return '';
    return 'ok';
  }

  function copyLabel(key: string, label: string): string {
    if (copied === key) return 'Copied';
    if (copied === `${key}-failed`) return 'Copy failed';
    return label;
  }
</script>

<div class="connect">
  {#if connectError}
    <div class="status err">Could not start Iroh host: {connectError}</div>
  {/if}

  <section class="card">
    <div class="row spread">
      <h2>Node</h2>
      <div class="row">
        {#if iroh}
          <span
            class="badge"
            class:ok={running}
            class:warn={starting || iroh.status === 'stopping'}
            class:err={iroh.status === 'error'}>{iroh.status}</span
          >
        {/if}
        {#if client}
          <span class="badge" title={client.fallbackReason ?? 'Node runs in the offscreen document'}>
            {client.mode === 'shared' ? 'shared host' : 'page host'}
          </span>
        {/if}
      </div>
    </div>

    {#if client?.mode === 'page'}
      <div class="muted">
        Node runs in this page only and stops when it closes ({client.fallbackReason}).
      </div>
    {/if}

    {#if iroh?.error}
      <div class="status err">{iroh.error}</div>
    {/if}

    {#if iroh?.endpointId}
      <dl class="kv">
        <dt>Endpoint ID</dt>
        <dd class="row">
          <code class="break">{iroh.endpointId}</code>
          <button type="button" class="btn small" onclick={() => copy(iroh!.endpointId!, 'id')}>
            {copyLabel('id', 'Copy')}
          </button>
        </dd>
        {#if iroh.startedAtMs}
          <dt>Uptime</dt>
          <dd>{duration(now - iroh.startedAtMs)}</dd>
        {/if}
        {#if diagnostics}
          <dt>Home relay</dt>
          <dd>
            {#each diagnostics.homeRelays as relay (relay.url)}
              <div class="row">
                <span class="badge" class:ok={relay.connected} class:err={!relay.connected}>
                  {relay.connected ? 'connected' : 'down'}
                </span>
                <code class="break">{relay.url}</code>
              </div>
              {#if relay.lastError}<div class="muted break">{relay.lastError}</div>{/if}
            {:else}
              <span class="muted">none yet</span>
            {/each}
          </dd>
          {#if diagnostics.ipAddrs.length > 0}
            <dt>Direct addrs</dt>
            <dd><code class="break">{diagnostics.ipAddrs.join(', ')}</code></dd>
          {/if}
          <dt>ALPN</dt>
          <dd><code>{diagnostics.alpn}</code></dd>
        {/if}
      </dl>
    {/if}

    <div class="row">
      {#if !running}
        <button type="button" class="btn" onclick={start} disabled={!client || starting || busy !== null}>
          {starting ? 'Starting…' : 'Start node'}
        </button>
      {:else}
        <button type="button" class="btn" onclick={refresh} disabled={busy !== null}>Refresh</button>
        <button type="button" class="btn" onclick={stop} disabled={busy !== null}>Stop node</button>
      {/if}
    </div>
  </section>

  <section class="card">
    <h2>Create ticket</h2>
    <div class="row">
      <button
        type="button"
        class="btn primary"
        onclick={createTicket}
        disabled={!client || busy !== null || starting}
      >
        {busy === 'ticket' && !running ? 'Starting node…' : 'Create ticket'}
      </button>
      {#if iroh?.ticket}
        <button type="button" class="btn" onclick={() => copy(iroh!.ticket!, 'ticket')}>
          {copyLabel('ticket', 'Copy ticket')}
        </button>
      {/if}
    </div>
    {#if iroh?.ticket}
      <pre class="ticket">{iroh.ticket}</pre>
    {/if}
  </section>

  <section class="card">
    <h2>Join ticket</h2>
    <textarea
      class="ticket-input"
      rows="3"
      bind:value={remoteTicket}
      placeholder="Paste a remote Iroh ticket…"
      spellcheck="false"
      autocapitalize="off"
      autocomplete="off"
    ></textarea>
    <div class="row">
      <button type="button" class="btn primary" onclick={join} disabled={!client || !canJoin}>
        {busy === 'join' ? 'Joining & pinging…' : 'Join & ping'}
      </button>
    </div>
  </section>

  {#if actionError}
    <div class="status err">{actionError}</div>
  {/if}

  <section class="card">
    <h2>Peers ({peers.length})</h2>
    {#each peers as peer (peer.id)}
      {@const path = selectedPath(peer)}
      <div class="peer">
        <div class="row spread">
          <div class="row">
            <code title={peer.id}>{short(peer.id)}</code>
            <span class="badge">{peer.direction}</span>
            <span class="badge" class:ok={peer.open} class:err={!peer.open}>{peer.open ? 'open' : 'closed'}</span>
          </div>
          <button
            type="button"
            class="btn small primary"
            onclick={() => ping(peer.id)}
            disabled={!peer.open || pinging[peer.id]}
          >
            {pinging[peer.id] ? 'Pinging…' : 'Ping'}
          </button>
        </div>
        <div class="muted">
          PINGs sent {peer.pingsSent} · PONGs received {peer.pongsReceived} · PINGs received {peer.pingsReceived} ·
          last RTT {ms(peer.lastRttMs)} · connected {duration(now - peer.connectedAtMs)} ago
        </div>
        {#if path}
          <div class="muted">
            Path: <code>{path.remoteAddr}</code> ({path.relay ? 'relay' : 'direct'}, QUIC RTT {ms(path.rttMs)})
            {#if peer.paths.length > 1}· {peer.paths.length} paths open{/if}
          </div>
        {/if}
        <div class="muted break">ID: <code>{peer.id}</code></div>
        {#if peer.closeReason}
          <div class="muted err-text">Closed: {peer.closeReason}</div>
        {/if}
      </div>
    {:else}
      <div class="muted">No connections yet. Create a ticket and join it from another device, or join one here.</div>
    {/each}
  </section>

  <section class="card">
    <div class="row spread">
      <h2>Activity ({iroh?.events.length ?? 0})</h2>
    </div>
    {#if iroh && iroh.events.length > 0}
      <ol class="events">
        {#each iroh.events as event (event.seq)}
          <li>
            <span class="event-time">{clock(event.atMs)}</span>
            <span class="badge {eventTone(event)}">{event.kind}</span>
            {#if event.peer}<code title={event.peer}>{short(event.peer)}</code>{/if}
            <span class="event-msg">{event.message}</span>
          </li>
        {/each}
      </ol>
    {:else}
      <div class="muted">Nothing yet.</div>
    {/if}
  </section>

  <section class="card">
    <details>
      <summary>Raw diagnostics</summary>
      <div class="row diag-actions">
        <button type="button" class="btn small" onclick={() => copy(JSON.stringify(iroh, null, 2), 'diag')}>
          {copyLabel('diag', 'Copy all')}
        </button>
      </div>
      <pre class="diag">{JSON.stringify(
          { mode: client?.mode, fallbackReason: client?.fallbackReason, hostUserAgent: iroh?.hostUserAgent, diagnostics },
          null,
          2,
        )}</pre>
    </details>
  </section>
</div>

<style>
  .connect {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .kv {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 6px 12px;
    margin: 0;
  }

  .kv dt {
    color: var(--fg-muted);
    font-size: 11px;
    padding-top: 2px;
  }

  .kv dd {
    margin: 0;
    min-width: 0;
  }

  .ticket,
  .diag {
    margin: 0;
    padding: 8px;
    border-radius: 6px;
    background: var(--bg-subtle);
    border: 1px solid var(--border);
    white-space: pre-wrap;
    word-break: break-all;
  }

  .ticket {
    user-select: all;
    max-height: 120px;
    overflow-y: auto;
  }

  .diag {
    max-height: 360px;
    overflow: auto;
  }

  .diag-actions {
    margin: 8px 0;
  }

  .ticket-input {
    width: 100%;
    border: 1px solid var(--border-strong);
    border-radius: 6px;
    padding: 8px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 11px;
    resize: vertical;
    background: var(--bg);
    color: var(--fg);
  }

  .ticket-input::placeholder {
    color: var(--fg-subtle);
  }

  .ticket-input:focus {
    outline: 2px solid var(--accent);
    outline-offset: -1px;
  }

  .peer {
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .err-text {
    color: var(--err-fg);
  }

  .events {
    list-style: none;
    margin: 0;
    padding: 0;
    max-height: 280px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .events li {
    display: flex;
    gap: 6px;
    align-items: baseline;
    flex-wrap: wrap;
    font-size: 12px;
    padding-bottom: 4px;
    border-bottom: 1px solid var(--border);
  }

  .event-time {
    color: var(--fg-subtle);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }

  .event-msg {
    word-break: break-word;
  }

  summary {
    cursor: pointer;
    font-size: 12px;
    font-weight: 600;
    color: var(--fg-muted);
  }
</style>
