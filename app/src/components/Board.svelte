<script lang="ts">
  import { app, speedHistory } from '../lib/state.svelte';
  import { bytes, doneAt, speedParts } from '../lib/format';

  const [bigNum, bigUnit] = $derived(speedParts(app.totals.speed));
  const traces = $derived.by(() => {
    const samples = speedHistory();
    const max = Math.max(1, ...samples);
    const point = (v: number, i: number) =>
      ((240 - samples.length + i) * 600 / 239).toFixed(1) + ',' + (58 - (v / max) * 54).toFixed(1);
    // The second trace is a trailing five-second average, using only real samples.
    let sum = 0;
    const mean = samples.map((v, i) => {
      sum += v - (samples[i - 20] ?? 0);
      return point(sum / Math.min(i + 1, 20), i);
    });
    return { live: samples.map(point).join(' '), mean: mean.join(' ') };
  });
</script>

<section aria-label="Bandwidth">
  <div><span class="cap">Download speed</span>
    <div class="rate">{bigNum}<small>{bigUnit}</small></div>
  </div>
  <div class="chart" title="Last 60 seconds of download speed">
    <div class="key"><span>60 s</span><b>Live</b><b>5 s avg</b></div>
    <svg viewBox="0 0 600 62" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={traces.mean} stroke="var(--magenta)" />
      <polyline points={traces.live} stroke="var(--cyan)" />
    </svg>
  </div>
  <div class="finish">
    <strong>{bytes(app.totals.remainingBytes)} left</strong>
    <span>Finish {app.totals.active ? doneAt(app.totals.eta) : '--:--'}</span>
  </div>
</section>
<style>
  section { background: var(--paper); display: grid; grid-template-columns: minmax(175px, 20%) 1fr auto;
    align-items: center; gap: 22px; padding: 12px 20px; height: clamp(86px, 14vh, 142px); border-bottom: 1px solid var(--line-strong); }
  .rate { font-weight: 700; font-size: clamp(30px, 3vw, 48px); color: var(--accent-text); line-height: 1.25;
    text-shadow: 0 0 20px color-mix(in srgb, var(--accent-text) 25%, transparent); }
  small { font-size: 13px; margin-left: 8px; color: var(--fog); text-shadow: none; }
  .chart { height: 100%; display: grid; grid-template-rows: auto 1fr; min-height: 0; }
  .key { display: flex; gap: 16px; color: var(--fog); font-size: 10px; text-transform: uppercase; margin-bottom: 4px; }
  .key span { margin-right: auto; }
  b:first-of-type { color: var(--cyan); }
  b:last-of-type { color: var(--magenta); }
  svg { height: 100%; width: 100%; min-height: 0; border: 1px solid var(--line);
    background-image: linear-gradient(var(--line) 1px, transparent 1px), linear-gradient(90deg,var(--line) 1px,transparent 1px);
    background-size: 8.3333% 33.3333%; }
  polyline { fill: none; stroke-width: 1.5; vector-effect: non-scaling-stroke; }
  .finish { display: grid; text-align: right; gap: 5px; }
  .finish span { color: var(--fog); font-size: 12px; }
</style>
