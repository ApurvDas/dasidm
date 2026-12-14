<script lang="ts">
  import { inTauri, windowControls } from '../lib/api';
  import Icon from '../lib/Icon.svelte';
  import logo from '../../src-tauri/icons/source.svg';
  import { version } from '../lib/version';
  // Design preview can draw the window controls too (?chrome) so captures match the app.
  const showChrome = typeof location !== 'undefined' && location.search.includes('chrome');
  async function win(action: 'minimize' | 'toggleMaximize' | 'close') {
    const w = await windowControls();
    await w?.[action]();
  }
</script>

<header class="title surface" data-tauri-drag-region>
  <span class="brand" data-tauri-drag-region title="DasIDM {version}">
    <img src={logo} width="22" height="22" alt="" draggable="false" data-tauri-drag-region />
    DASIDM
    <span class="ver" data-tauri-drag-region>v{version}</span>
  </span>

  {#if inTauri || showChrome}
    <div class="win">
      <button onclick={() => win('minimize')} aria-label="Minimize"><Icon name="min" /></button>
      <button onclick={() => win('toggleMaximize')} aria-label="Maximize"><Icon name="max" size={14} /></button>
      <button class="x" onclick={() => win('close')} aria-label="Close to tray"><Icon name="close" /></button>
    </div>
  {/if}
</header>

<style>
  .title, .brand, .win { display: flex; align-items: center; }
  .title { height: var(--title-height); background: var(--panel); border-bottom: 1px solid var(--line-strong); }
  .brand { flex: 1; height: 100%; padding-left: 12px; gap: 9px; font-weight: 700; letter-spacing: .08em; }
  .ver { color: var(--fog); font-size: 11px; }
  .win button { width: 44px; height: 34px; display: grid; place-items: center; outline-offset: -3px; }
  .win button:hover { background: var(--hover); }
  .win .x:hover { background: #b02020; color: white; }
</style>
