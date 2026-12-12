<script lang="ts">
  // The welcome tour: four short steps on a fresh install's first start (people who already
  // used DasIDM never see it; Settings can show it again). Esc or Skip ends it at any step.
  import { api } from '../lib/api';
  import Icon from '../lib/Icon.svelte';
  import { app, run } from '../lib/state.svelte';

  type Step = { icon: string; title: string };
  const steps: Step[] = [
    { icon: 'down', title: 'Welcome to DasIDM' },
    { icon: 'type-video', title: 'Videos, music and torrents' },
    { icon: 'link', title: 'Catch downloads from Firefox' },
    { icon: 'check', title: 'It keeps going in the tray' },
  ];
  let at = $state(0);
  const last = $derived(at === steps.length - 1);
  let next = $state<HTMLButtonElement>();
  $effect(() => {
    void at;
    next?.focus();
  });

  async function done() {
    app.welcome = false;
    if (app.settings && !app.settings.welcomed) {
      const s = { ...app.settings, welcomed: true };
      await run(api.setSettings(s));
      app.settings = s;
    }
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      done();
    } else if (e.key === 'ArrowRight' && !last) at++;
    else if (e.key === 'ArrowLeft' && at > 0) at--;
  }
</script>

<div class="scrim"></div>
<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="wel-t" tabindex="-1" onkeydown={onKey}>
  <div class="top">
    <span class="badge"><Icon name={steps[at].icon} size={18} /></span>
    <span class="count">{at + 1} of {steps.length}</span>
  </div>
  <h2 id="wel-t">{steps[at].title}</h2>

  <div class="body">
    {#if at === 0}
      <p>DasIDM downloads files faster by fetching each one over many connections at once. You can pause a download and pick it up later, even after a restart.</p>
      <p><b>To add a download:</b> copy its link, then press <kbd>Ctrl</kbd>+<kbd>V</kbd> anywhere in this window, or click <b>Add URL</b>. Check the name and folder, then press <kbd>Enter</kbd>.</p>
    {:else if at === 1}
      <p><b>Video and music:</b> paste the link of a video page (YouTube and many other sites) and pick the quality, or sound only. The first time, DasIDM asks before it fetches the free tools it needs for this.</p>
      <p><b>Torrents:</b> paste a magnet link or open a <code>.torrent</code> file, then tick the files you want.</p>
    {:else if at === 2}
      <ol>
        <li>Click <b>Get the Firefox add-on</b> below. Its page opens in Firefox.</li>
        <li>Click <b>Add to Firefox</b>, then <b>Add</b>.</li>
        <li>Download any file in Firefox: DasIDM comes up with it, ready to go.</li>
      </ol>
      <p class="soft">Alt+click a link to keep that one download in Firefox. You can also do this later from <b>Settings</b>.</p>
      <button class="btn" onclick={() => run(api.openAddonPage())}><Icon name="open" />Get the Firefox add-on</button>
    {:else}
      <p>Closing this window doesn't stop your downloads: DasIDM keeps working in the tray, by the clock. Click its icon to come back.</p>
      <p>New files go to <b class="path" title={app.settings?.downloadDir}>{app.settings?.downloadDir ?? 'your Downloads folder'}</b>{app.settings?.categoryFolders ? ', sorted into folders by type' : ''}. Change that, the speed limit and more in <b>Settings</b>.</p>
    {/if}
  </div>

  <div class="foot">
    <div class="dots" aria-hidden="true">
      {#each steps as _, i (i)}<span class:on={i === at}></span>{/each}
    </div>
    {#if !last}<button class="btn ghost" onclick={done}>Skip</button>{/if}
    {#if at > 0}<button class="btn" onclick={() => at--}><Icon name="left" />Back</button>{/if}
    {#if last}
      <button class="btn primary" bind:this={next} onclick={done}><Icon name="check" />Start using DasIDM</button>
    {:else}
      <button class="btn primary" bind:this={next} onclick={() => at++}>Next<Icon name="right" /></button>
    {/if}
  </div>
</div>

<style>
  .scrim {
    position: fixed;
    inset: 0;
    z-index: 60;
    background: rgb(0 0 0 / 0.5);
  }
  .dlg {
    position: fixed;
    z-index: 61;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: min(520px, calc(100vw - 32px));
    min-height: 330px;
    padding: 20px 20px 16px;
    border-radius: var(--radius);
    background: var(--panel);
    border: 1px solid var(--line-strong);
    box-shadow: 6px 6px 0 rgb(0 0 0 / 0.48);
    border-top: 3px solid var(--alert);
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .badge {
    width: 34px;
    height: 34px;
    border-radius: var(--radius);
    display: grid;
    place-items: center;
    background: var(--alert);
    color: var(--alert-ink);
  }
  .count {
    font-family: var(--mono);
    font-stretch: 75%;
    font-size: 11px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--fog);
  }
  h2 {
    font-family: var(--gothic);
    font-size: 24px;
    font-weight: 600;
    letter-spacing: 0.01em;
  }
  .body {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 10px;
    line-height: 1.5;
  }
  .body p,
  .body li {
    color: var(--ivory);
  }
  .body b {
    font-weight: 600;
  }
  .soft {
    color: var(--fog) !important;
    font-size: 12.5px;
  }
  ol {
    margin: 0;
    padding-left: 20px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .path {
    font-family: var(--mono);
    font-stretch: 75%;
    font-size: 12px;
    overflow-wrap: anywhere;
  }
  .body .btn {
    align-self: flex-start;
  }
  kbd,
  code {
    font-family: var(--mono);
    font-stretch: 75%;
    font-size: 11px;
    padding: 1px 5px;
    border-radius: var(--radius);
    border: 1px solid var(--line-strong);
    background: rgb(255 255 255 / 0.04);
  }
  .foot {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .dots {
    display: flex;
    gap: 6px;
    margin-right: auto;
  }
  .dots span {
    width: 24px;
    height: 4px;
    background: var(--line-strong);
  }
  .dots span.on {
    background: var(--alert);
  }
</style>
