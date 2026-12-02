<script lang="ts">
  import { app, run } from '../lib/state.svelte';
  import { api } from '../lib/api';
  import { speed } from '../lib/format';

  // The selected download's own folder (where its file is, or will be); with nothing selected,
  // the default folder new downloads go to.
  const item = $derived(app.selected ? app.items[app.selected] : null);
  const folder = $derived.by(() => {
    if (!item) return app.settings?.downloadDir ?? null;
    const path = item.filePath;
    const cut = path ? Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/')) : -1;
    return cut > 0 ? path!.slice(0, cut) : item.saveDir;
  });
  const label = $derived(!item ? 'Default folder' : item.status === 'done' ? 'Saved in' : 'Saving to');
</script>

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
</footer>

<style>
  .status {
    height: 28px;
    display: flex;
    align-items: center;
    gap: 18px;
    padding: 0 14px;
    font-size: 12px;
    color: var(--fog);
  }
  button {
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
  .dir {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }
  .toast {
    margin-left: auto;
    color: var(--alert);
    white-space: nowrap;
  }
</style>
