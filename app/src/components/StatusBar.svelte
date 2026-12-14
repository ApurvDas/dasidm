<script lang="ts">
  import { app, run } from '../lib/state.svelte';
  import { api } from '../lib/api';
  import { speed } from '../lib/format';
  let online = $state(navigator.onLine);
  // The selected download's own folder (where its file is, or will be); with nothing selected,
  // the default folder new downloads go to.
  const item = $derived(app.selected ? app.items.get(app.selected) : null);
  const folder = $derived.by(() => {
    if (!item) return app.settings?.downloadDir ?? null;
    const path = item.filePath;
    const cut = path ? Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/')) : -1;
    return cut > 0 ? path!.slice(0, cut) : item.saveDir;
  });
  const label = $derived(!item ? 'Default folder' : item.status === 'done' ? 'Saved in' : 'Saving to');
</script>

<svelte:window ononline={() => online = true} onoffline={() => online = false} />
<footer class="status">
  <button onclick={() => (app.panel = 'settings')}>
    Speed limit <b>{app.settings?.speedLimit ? speed(app.settings.speedLimit) : 'None'}</b>
  </button>
  <button onclick={() => (app.panel = 'settings')}>Lines <b>{app.settings?.connections ?? '—'}</b></button>
  <button onclick={() => (app.panel = 'settings')}>At once <b>{app.settings?.maxConcurrent ?? '—'}</b></button>
  {#if item}
    <button class="dir" title="Show in Explorer: {folder}" onclick={() => run(api.openFolder(item.id))}>{label} <b>{folder ?? '—'}</b></button>
  {:else}
    <button class="dir" title={folder ?? ''} onclick={() => (app.panel = 'settings')}>{label} <b>{folder ?? '—'}</b></button>
  {/if}
  {#if app.toast}
    <span class="toast" role="status">{app.toast}</span>
  {/if}
  <span class="network" class:offline={!online}>{online ? 'Connected' : 'Offline'}</span>
</footer>

<style>
  .status {
    height: 30px;
    background: var(--concrete);
    border-top: 1px solid var(--line-strong);
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 0 14px;
    font-size: 11px; text-transform: uppercase;
    color: var(--fog);
  }
  button {
    flex: none;
    color: inherit;
    font-size: inherit;
  }
  button:hover {
    color: var(--ivory);
  }
  b {
    color: var(--ivory);
    font-weight: 600;
  }
  .network { margin-left: auto; color: var(--ok); }
  .network::before { content: ''; display: inline-block; width: 7px; height: 7px; margin-right: 7px; background: currentColor; }
  .offline { color: var(--bad); }
  .dir {
    flex: 0 1 auto;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }
  .toast {
    flex-shrink: 0; max-width: 45%;
    text-overflow: ellipsis;
    overflow: hidden;
    margin-left: auto;
    color: var(--accent-text);
    white-space: nowrap;
  }
</style>
