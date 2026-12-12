<script lang="ts">
  import { onMount } from 'svelte';
  import logo from '../../src-tauri/icons/source.svg?raw';
  import { playStartup } from '../lib/sounds.svelte';
  import { version } from '../lib/version';

  let { ready, dismiss }: { ready: boolean; dismiss: () => void } = $props();
  let settled = $state(false);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  onMount(() => {
    const stopSound = playStartup();
    const hold = setTimeout(() => (settled = true), reduced ? 500 : 1050);
    return () => {
      clearTimeout(hold);
      stopSound?.();
    };
  });

  // The core and the first download list load in parallel with the reveal.
  $effect(() => {
    if (!settled || !ready) return;
    const exit = setTimeout(dismiss, reduced ? 0 : 200);
    return () => clearTimeout(exit);
  });
</script>

<button class="startup" class:leaving={settled && ready} onclick={dismiss} aria-label="Skip DasIDM startup">
  <span class="lockup" aria-hidden="true">
    <span class="mark">
      <span class="guides"></span>
      <!-- The same bundled SVG supplies the title bar and native icons. -->
      {@html logo}
    </span>
    <span class="name">DASIDM</span>
    <span class="version">v{version}</span>
  </span>
</button>

<style>
  .startup {
    position: fixed;
    inset: 0;
    z-index: 100;
    display: grid;
    place-items: center;
    background: var(--panel);
    cursor: default;
    transition: opacity 200ms var(--ease);
  }
  .startup.leaving {
    opacity: 0;
  }
  .lockup {
    display: grid;
    justify-items: center;
    animation: arrive 250ms var(--ease) both;
  }
  .mark {
    position: relative;
    width: 144px;
    height: 144px;
  }
  /* The drafting grid shares the mark's center and 36px divisions. */
  .mark::before {
    content: '';
    position: absolute;
    inset: -288px;
    background:
      linear-gradient(90deg, var(--line) 1px, transparent 1px) 0 0 / 36px 36px,
      linear-gradient(var(--line) 1px, transparent 1px) 0 0 / 36px 36px;
    mask-image: radial-gradient(ellipse 50% 44%, #000 10%, transparent 100%);
    opacity: 0.55;
  }
  .guides {
    position: absolute;
    inset: -22px;
    border: 1px solid var(--line-strong);
    --ends: #000 13px, transparent 13px calc(100% - 13px), #000 0;
    mask: linear-gradient(90deg, var(--ends)) intersect, linear-gradient(var(--ends));
    animation: register 250ms var(--ease) 240ms both;
  }
  .mark :global(svg) {
    display: block;
    position: relative;
    width: 100%;
    height: 100%;
    animation: settle 200ms var(--ease) 260ms backwards;
  }
  .mark :global(#monogram) {
    animation: assemble 250ms var(--ease) 80ms both;
  }
  .mark :global(#arrow) {
    animation: land 250ms var(--ease) 160ms both;
  }
  .name {
    margin-top: 30px;
    font: 700 52px/1 var(--gothic);
    letter-spacing: 0.035em;
    animation: rise 250ms var(--ease) 240ms both;
  }
  .version {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-top: 12px;
    font: 500 11px/16px var(--mono);
    letter-spacing: 0.05em;
    color: var(--fog);
    animation: rise 250ms var(--ease) 320ms both;
  }
  .version::before, .version::after {
    content: '';
    width: 32px;
    height: 1px;
    background: var(--line-strong);
  }
  @keyframes arrive {
    from { opacity: 0; transform: scale(0.94); }
  }
  @keyframes assemble {
    from { opacity: 0; transform: translateY(12px); }
  }
  @keyframes land {
    from { opacity: 0; transform: translateY(-30px); }
  }
  @keyframes settle {
    0% { transform: translateY(0); }
    30% { transform: translateY(3px); }
    100% { transform: translateY(0); }
  }
  @keyframes register {
    from { opacity: 0; transform: scale(1.12); }
  }
  @keyframes rise {
    from { opacity: 0; transform: translateY(8px); }
  }
  @media (prefers-reduced-motion: reduce) {
    .startup :global(*) { animation: none !important; }
  }
</style>
