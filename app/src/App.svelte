<script lang="ts">
  import { flushSync, onMount } from 'svelte';
  import { listenForClicks } from './lib/sounds.svelte';
  import Startup from './components/Startup.svelte';
  import TitleBar from './components/TitleBar.svelte';
  import Rail from './components/Rail.svelte';
  import Dock from './components/Dock.svelte';
  import Board from './components/Board.svelte';
  import Hall from './components/Hall.svelte';
  import Pass from './components/Pass.svelte';
  import SettingsPanel from './components/SettingsPanel.svelte';
  import AddSheet from './components/AddSheet.svelte';
  import ConvertSheet from './components/ConvertSheet.svelte';
  import StatusBar from './components/StatusBar.svelte';
  import PartsView from './components/PartsView.svelte';
  import TorrentView from './components/TorrentView.svelte';
  import RowMenu from './components/RowMenu.svelte';
  import DeleteDialog from './components/DeleteDialog.svelte';
  import Welcome from './components/Welcome.svelte';
  import { askRemove } from './lib/actions';
  import { api, inTauri } from './lib/api';
  import type { PendingAdd } from './lib/types';
  import { app, init, run, select, toast } from './lib/state.svelte';

  let hall = $state<ReturnType<typeof Hall>>();
  let ready = $state(false);
  let launching = $state(new URLSearchParams(location.search).has('startup') || (!inTauri && !location.search));

  function dismissStartup() {
    launching = false;
  }

  onMount(listenForClicks);

  onMount(() => {
    // Links handed to DasIDM (command line, second launch, Firefox) wait in a queue; each gets
    // the Add sheet in turn. Taking them is what tells Firefox it may drop its own copy.
    const pull = async () => {
      const got = await api.takePendingAdds().catch(() => [] as PendingAdd[]);
      if (got.length) app.addQueue.push(...got);
    };
    api.onOpenAdd(pull);
    api.onOpenConvert((paths) => {
      app.adding = false;
      app.convert = paths;
    });
    init().catch((error) => toast(String(error))).then(async () => {
      ready = true;
      if (inTauri) await pull();
      // Design preview only (synthetic data): ?select=<id>&parts opens a state for review captures.
      if (!inTauri) {
        const q = new URLSearchParams(location.search);
        const id = q.get('select');
        if (id && app.items.get(id)) select(id);
        if (q.has('parts')) app.partsOpen = true;
        if (q.has('add')) app.adding = q.get('add') || true;
        // ?convert previews the convert sheet with a sample album.
        if (q.has('convert')) app.convert = ['C:\\Users\\you\\Music\\Harbour Lights - Night Shift'];
        // ?firefox previews a download Firefox handed over (?firefox=3: three at once).
        if (q.has('firefox')) {
          const n = Number(q.get('firefox')) || 1;
          for (let i = 1; i <= n; i++) {
            const file = n > 1 ? `Setup-Studio-2026-part${i}.exe` : 'Setup-Studio-2026.exe';
            app.addQueue.push({ url: `https://downloads.example.org/files/${file}?token=a81f`, headers: [['Cookie', 'session=1']], fileName: file, size: 1.42 * 1024 ** 3, from: 'Firefox' });
          }
        }
      }
    });
    const open = (e: Event) => run(api.openFile((e as CustomEvent<string>).detail));
    window.addEventListener('das:open', open);
    return () => window.removeEventListener('das:open', open);
  });

  // A handoff, paste or file drop during startup takes priority immediately.
  $effect(() => {
    if (app.adding || app.convert || app.addQueue.length) dismissStartup();
  });

  // The next handed-over link gets the Add sheet as soon as none is open.
  $effect(() => {
    if (app.adding || !app.addQueue.length) return;
    const p = app.addQueue.shift()!;
    app.addFrom = p.from || p.headers?.length ? p : null;
    app.addSeq++;
    app.adding = p.url;
  });

  const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

  function onPaste(e: ClipboardEvent) {
    if (typing(e.target) || app.adding || app.convert || app.ask || app.welcome) return;
    const text = e.clipboardData?.getData('text')?.trim() ?? '';
    if (/^https?:\/\/\S+$/i.test(text) || /^magnet:\?/i.test(text)) {
      e.preventDefault();
      app.adding = text;
    }
  }

  function onKey(e: KeyboardEvent) {
    if (launching && !['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) {
      // Remove inert before passing a shortcut such as Ctrl+F to the shell.
      flushSync(dismissStartup);
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        return;
      }
    }
    if (app.adding || app.convert || app.ask || app.menu || app.welcome || typing(e.target)) return;
    const id = app.selected;
    const item = id ? app.items.get(id) : null;
    if (e.ctrlKey && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      flushSync(() => {
        app.panel = 'pass';
        app.partsOpen = false;
      });
      hall?.focusSearch();
    } else if (e.ctrlKey && e.key.toLowerCase() === 'n') {
      e.preventDefault();
      app.adding = true;
    } else if (e.key === 'Escape') {
      app.partsOpen = false;
      app.panel = 'pass';
    } else if (app.panel !== 'pass' || (e.target instanceof HTMLButtonElement && [' ', 'Enter'].includes(e.key))) {
      return;
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (app.partsOpen) return;
      hall?.move(e.key === 'ArrowDown' ? 1 : -1);
    } else if (e.key.toLowerCase() === 'p' && !e.ctrlKey && item &&
               (app.partsOpen || item.kind === 'torrent' || (item.kind === 'http' && item.status === 'downloading'))) {
      app.partsOpen = !app.partsOpen;
    } else if (!item) {
      return;
    } else if (e.key === ' ') {
      e.preventDefault();
      if (item.status === 'downloading' || item.status === 'queued') run(api.pause([item.id]));
      else if (item.status === 'paused' || item.status === 'failed') run(api.resume([item.id]));
    } else if (e.key === 'Enter' && item.status === 'done') {
      run(api.openFile(item.id));
    } else if (e.key === 'Delete') {
      // Del asks (remove, or delete the files too); Shift+Del goes straight to deleting.
      e.preventDefault();
      askRemove([item.id], e.shiftKey || item.status !== 'done');
    } else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      e.preventDefault();
      const r = document.querySelector(`[data-row="${CSS.escape(item.id)}"]`)?.getBoundingClientRect();
      app.menu = { id: item.id, x: r ? r.left + 40 : innerWidth / 3, y: r ? r.bottom : innerHeight / 3 };
    }
  }
</script>

<svelte:window onkeydown={onKey} onpaste={onPaste} />

{#if launching}
  <Startup {ready} dismiss={dismissStartup} />
{/if}

<div class="shell" class:ready inert={!!(launching || app.adding || app.convert || app.ask || app.welcome)}>
  <TitleBar />
  <main>
    <Rail />
    <div class="workspace">
      <div class="queue" inert={app.partsOpen || app.panel !== 'pass'}>
        <Board />
        <Hall bind:this={hall} />
        <Dock />
      </div>
      {#if app.panel === 'settings' && app.settings}
        <SettingsPanel />
      {:else if app.partsOpen && app.selected}
        {#key app.selected}
          {#if app.items.get(app.selected)?.kind === 'torrent'}
            <TorrentView />
          {:else}
            <PartsView />
          {/if}
        {/key}
      {:else if app.panel === 'details' && app.selected}
        <Pass />
      {/if}
    </div>
  </main>
  <StatusBar />
</div>

{#if app.adding}
  {#key app.addSeq}
    <AddSheet />
  {/key}
{/if}
{#if app.convert}
  <ConvertSheet />
{/if}
<RowMenu />
<DeleteDialog />
{#if app.welcome && !launching && !app.adding && !app.convert}
  <Welcome />
{/if}

<style>
  .shell {
    height: 100%;
    display: grid;
    /* minmax(0, 1fr): no child (e.g. the title bar) may push the window wider than itself. */
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr) auto;
    opacity: 0;
    transition: opacity 180ms var(--ease);
  }
  .shell.ready {
    opacity: 1;
  }
  main {
    display: grid;
    grid-template-rows: minmax(0, 1fr);
    grid-template-columns: clamp(160px, 16vw, 212px) minmax(0, 1fr);
    min-height: 0;
  }
  .workspace { min-height: 0; min-width: 0; position: relative; }
  .queue { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; height: 100%; }
  .queue[inert] { visibility: hidden; }
  .workspace > :global(aside) {
    position: absolute; inset: 0;
    padding-inline: max(24px, (100% - 820px) / 2);
  }
</style>
