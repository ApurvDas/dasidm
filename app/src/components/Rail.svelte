<script lang="ts">
  import { app, queueSummary, type Filter } from '../lib/state.svelte';
  import Icon from '../lib/Icon.svelte';
  import { feedback, toggleSounds } from '../lib/sounds.svelte';


  const themes = ['System', 'Light', 'Dark', 'Mixed'] as const;
  type Theme = typeof themes[number];

  function savedTheme(): Theme {
    try {
      const saved = localStorage.getItem('dasidm.theme');
      return themes.find((theme) => theme === saved) ?? 'Dark';
    } catch {
      return 'Dark';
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

  const tabs: [Filter, string][] = [
    ['all', 'All'],
    ['active', 'Active'],
    ['queued', 'Queued'],
    ['paused', 'Paused'],
    ['done', 'Finished'],
    ['failed', 'Failed'],
  ];
  const counts = $derived(queueSummary().counts);
  const torrentsSelected = $derived(app.filter === 'all' && app.category === 'torrents');
  const settingsOpen = $derived(app.panel === 'settings');
  const icons = { all: 'down', active: 'play', queued: 'clock', paused: 'pause', done: 'check', failed: 'alert' };
  function filter(f: Filter) {
    if (f === 'all' || torrentsSelected) app.category = 'all';
    app.filter = f;
    app.partsOpen = false;
    app.panel = 'pass';
  }
</script>

<aside class="rail">
  <button class="btn primary" onclick={() => (app.adding = true)}><Icon name="plus" />Add URL</button>
  <nav aria-label="Filter downloads">
    {#each tabs as [f, label]}
      <button class="tab {f}" aria-pressed={!settingsOpen && app.filter === f && !torrentsSelected} onclick={() => filter(f)}>
        <Icon name={icons[f]} />{label}<b>{counts[f]}</b>
      </button>
    {/each}
    <button class="tab torrents" aria-pressed={!settingsOpen && torrentsSelected} onclick={() => {
      const show = settingsOpen || !torrentsSelected;
      filter('all');
      if (show) app.category = 'torrents';
    }}><Icon name="type-torrents" />Torrents<b>{counts.torrents}</b></button>
  </nav>
  <div class="prefs">
    <button aria-pressed={settingsOpen} onclick={() => (app.panel = settingsOpen ? 'pass' : 'settings')}><Icon name="gear" />Settings</button>
  <label class="theme">
    <Icon name="theme" />Theme
    <select bind:value={theme} aria-label="Theme">
      {#each themes as name}
        <option value={name}>{name}</option>
      {/each}
    </select>
  </label>
  <button class="sound" data-sound-toggle aria-label="Sound {feedback.enabled ? 'on' : 'off'} for startup and clicks" aria-pressed={feedback.enabled}
    title={feedback.enabled ? 'Mute startup and click sounds' : 'Enable startup and click sounds'} onclick={toggleSounds}>
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
      <path d="M2 6h3l3-3v10l-3-3H2z" />
      {#if feedback.enabled}
        <path d="M10 5q3 3 0 6M12 3q5 5 0 10"/>
      {:else}
        <path d="m10 6 4 4m-4 0 4-4" />
      {/if}
    </svg>
    Sound <b>{feedback.enabled ? 'on' : 'off'}</b>
  </button>
  </div>
</aside>
<style>
  .rail {
    min-height: 0; overflow: auto; display: flex; flex-direction: column;
    padding: 14px 9px 9px; gap: 15px;
    border-right: 1px solid var(--line-strong); background: var(--concrete);
  }
  button, label {
    display: flex; align-items: center; gap: 9px; width: 100%;
    height: clamp(32px, 4.6vh, 40px); padding: 0 9px; flex-shrink: 0;
    font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: .045em;
    color: var(--fog);
  }
  .primary { justify-content: center; height: 36px; }
  b, select { margin-left: auto; }
  b { font-weight: 500; }
  button:hover, label:hover { background: var(--hover); color: var(--ivory); }
  .active :global(svg), .sound[aria-pressed=true] b { color: var(--ok); }
  .paused :global(svg) { color: var(--yellow); }
  .failed :global(svg) { color: var(--bad); }
  .torrents :global(svg) { color: var(--magenta); }
  .tab[aria-pressed=true], .prefs button:first-child[aria-pressed=true] {
    color: var(--cyan); box-shadow: var(--selected-line); background: var(--selected);
  }
  .prefs { margin-top: auto; border-top: 1px solid var(--line-strong); padding-top: 6px; }
  select { color: inherit; background: var(--concrete); border: 0; cursor: pointer; text-transform: uppercase; font-size: 11px; }
  @media (max-width: 1080px) {
    button, label { gap: 5px; padding: 0 6px; font-size: 11px; }
  }
</style>
