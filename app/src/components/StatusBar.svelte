<script lang="ts">
  import { app, run } from '../lib/state.svelte';
  import { api } from '../lib/api';
  import { feedback, toggleSounds } from '../lib/sounds.svelte';
  import { speed } from '../lib/format';

  const themes = ['System', 'Light', 'Dark', 'Mixed'] as const;
  type Theme = typeof themes[number];

  function savedTheme(): Theme {
    try {
      const saved = localStorage.getItem('dasidm.theme');
      return themes.find((theme) => theme === saved) ?? 'System';
    } catch {
      return 'System';
    }
  }

  let theme = $state<Theme>(savedTheme());
  $effect(() => {
    const system = matchMedia('(prefers-color-scheme: dark)');
    const choice = theme;
    function apply() {
      const resolved = choice === 'System' ? (system.matches ? 'Dark' : 'Light') : choice;
      document.documentElement.dataset.theme = resolved.toLowerCase();
    }
    apply();
    try {
      localStorage.setItem('dasidm.theme', choice);
    } catch {
      // Keep the theme in memory if persistent storage is unavailable.
    }
    if (choice === 'System') {
      system.addEventListener('change', apply);
      return () => system.removeEventListener('change', apply);
    }
  });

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
  <label class="theme">
    Theme
    <select bind:value={theme} aria-label="Theme">
      {#each themes as name}
        <option value={name}>{name}</option>
      {/each}
    </select>
  </label>
  <button class="sound" data-sound-toggle aria-label="Startup and click sounds" aria-pressed={feedback.enabled}
    title={feedback.enabled ? 'Mute startup and click sounds' : 'Enable startup and click sounds'} onclick={toggleSounds}>
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
      <path d="M2 6h3l3-3v10l-3-3H2z" />
      {#if feedback.enabled}
        <path d="M10 5q3 3 0 6M12 3q5 5 0 10"/>
      {:else}
        <path d="m10 6 4 4m-4 0 4-4" />
      {/if}
    </svg>
    Sound {feedback.enabled ? 'on' : 'off'}
  </button>
</footer>

<style>
  .status {
    height: 34px;
    background: var(--concrete);
    border-top: 1px solid var(--line-strong);
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 0 14px;
    font-size: 12px;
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
  .theme {
    margin-left: auto;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  select {
    background: var(--concrete);
    color: var(--ivory);
    border: 1px solid var(--line-strong);
    padding: 2px;
    cursor: pointer;
  }
  .sound {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 0 6px 12px;
    border-left: 1px solid var(--line-strong);
  }
  .dir {
    flex: 0 1 auto;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }
  .toast {
    text-overflow: ellipsis;
    overflow: hidden;
    margin-left: auto;
    color: var(--accent-text);
    white-space: nowrap;
  }
</style>
