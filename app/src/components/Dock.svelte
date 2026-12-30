<script lang="ts">
  import { app } from '../lib/state.svelte';
  import { actionsFor, askRemove } from '../lib/actions';
  import { bytes, doneAt, duration, host, percent } from '../lib/format';
  import Icon from '../lib/Icon.svelte';
  import PieceMap from './PieceMap.svelte';
  import PartsMap from './PartsMap.svelte';

  const item = $derived(app.selected ? app.items.get(app.selected) : null);
  const p = $derived(item ? app.progress.get(item.id) : undefined);
  const size = $derived(p?.size ?? item?.size ?? null);
  const loaded = $derived(p?.downloaded ?? item?.downloaded ?? 0);
  const fraction = $derived(item?.status === 'done' ? 1 : size ? loaded / size : 0);
  const pc = $derived(item?.status === 'done' ? 100 : percent(loaded, size));
  const actions = $derived(item ? actionsFor(item).flat() : []);
  const secondary = $derived(actions.find(a => a.id === 'force-start') ??
    actions.find(a => a.id === 'details' || a.id === 'restart' || a.id === 'convert'));
  const folder = $derived(actions.find(a => a.id === 'folder'));
</script>

{#if item}
  <aside class="dock surface" aria-label="Selected download">
    <div class="info">
      <strong title={item.fileName}>{item.fileName}</strong>
      <span title={item.saveDir}>{item.saveDir}</span>
      <button class="details" onclick={() => app.panel = 'details'}>File details <Icon name="right" size={14}/></button>
    </div>
    <div class="metrics">
      <div class="labels"><b>{pc == null ? '—' : pc + '%'}</b>
        {#if item.kind === 'torrent'}{p?.torrent?.peers ?? 0} peers · {p?.torrent?.seeds ?? 0} seeds
        {:else if item.kind === 'http'}{p?.activeConnections ?? 0}/{item.connections} lines
        {:else}{item.convert?.label ?? item.media?.quality ?? ''}{/if}
      </div>
      {#if item.kind === 'torrent'}
        <PieceMap pieces={p?.torrent?.pieces} fallback={fraction} height={14} tone="paper"/>
      {:else}
        <PartsMap {p} fallback={fraction} height={14} tone="paper"/>
      {/if}
      <div class="labels"><span>{bytes(loaded)} / {bytes(size)}</span>
        {#if p?.eta != null}{duration(p.eta)} · {doneAt(p.eta)}{:else}{item.status}{/if}
      </div>
      <span class:error={item.status === 'failed'} title={item.error ?? ''}>
        {item.error ?? (item.torrent ? (item.torrent.private ? 'Private torrent' : 'Public torrent') : item.convert ? 'Local conversion' : host(item.url))}
      </span>
    </div>
    <div class="actions">
      {#each [actions[0], secondary, folder] as a}
        {#if a}
          <button class="btn" onclick={() => a.run()}><Icon name={a.icon} size={14}/>{a.label}</button>
        {/if}
      {/each}
      <button class="btn danger" onclick={() => askRemove([item.id], item.status !== 'done')}><Icon name="trash" size={14}/>Remove</button>
    </div>
  </aside>
{:else}
  <div class="hint surface">Select a download to see details <span>Ctrl V · Paste link</span><span>↑ ↓ · Select</span><span>Space · Pause or resume</span></div>
{/if}

<style>
  .dock { border-top: 1px solid var(--cyan); padding: 14px 18px; display: grid; align-items: center;
    grid-template-columns: minmax(0,1fr) minmax(0,1.1fr) 300px; gap: 22px;
    background: color-mix(in srgb, var(--cyan) 4%, var(--paper)); font-size: 11px; color: var(--fog); }
  .info, .metrics { display: grid; gap: 6px; min-width: 0; grid-template-columns: minmax(0,1fr); }
  strong, span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  strong { font-size: 13px; color: var(--ivory); }
  .labels, .details { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
  b, .details { color: var(--cyan); text-transform: uppercase; font-weight: 700; }
  .details { justify-self: start; min-height: 24px; }
  .actions { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
  .actions button { font-size: 11px; text-transform: uppercase; padding-inline: 6px; justify-content: center; color: var(--ivory); }
  .actions .danger, .error { color: var(--bad); }
  .hint { border-top: 1px solid var(--line-strong); padding: 12px 16px; display: flex; gap: 20px; font-size: 11px; color: var(--fog); }
  .hint span:first-child { margin-left: auto; }
  @media (max-width: 1100px) {
    .dock { gap: 12px; grid-template-columns: minmax(0,1fr) 238px 258px; padding: 10px; }
    .actions button { font-size: 10px; gap: 3px; }
  }
</style>
