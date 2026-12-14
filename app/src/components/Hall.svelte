<script lang="ts">
  import { app, matchesFilter, queueSummary, run, select, type SortKey } from '../lib/state.svelte';
  import { bytes, doneAt, percent, speed, when } from '../lib/format';
  import { untrack } from 'svelte';
  import { api } from '../lib/api';
  import { actionsFor } from '../lib/actions';
  import Icon from '../lib/Icon.svelte';
  import { CATEGORIES, category, typeIcon, type ItemView } from '../lib/types';
  import { PHASE, isPostPhase, mediaLine } from '../lib/media';

  // Re-rank live transfers every two seconds. Hold the order under the pointer.
  const queue = $derived(queueSummary());
  let order = $state.raw<string[]>([]);
  let hovering = $state(false);
  let lastRank: Record<string, number> = {};
  let rankedOnEta: Record<string, boolean> = {};
  let etaSince: Record<string, number> = {};
  const fade: Record<string, ReturnType<typeof setTimeout>> = {};

  function rank() {
    const loading = queue.active.slice();
    // Hysteresis: start from the current order and let a row overtake only when it will
    // finish clearly sooner (15 s or 20%), so near-ties never swap on a speed wobble.
    const eta = (i: ItemView) => app.progress.get(i.id)?.eta ?? Number.POSITIVE_INFINITY;
    const prev = (i: ItemView) => lastRank[i.id] ?? 999;
    loading.sort((a, b) => prev(a) - prev(b) || eta(a) - eta(b) || a.addedAt - b.addedAt);
    const clearlySooner = (a: ItemView, b: ItemView) => {
      const ea = eta(a);
      const eb = eta(b);
      if (!isFinite(ea)) return false;
      if (!isFinite(eb)) return true;
      return ea < eb - Math.max(15, eb * 0.2);
    };
    for (let k = 1; k < loading.length; k++) {
      for (let j = k; j > 0 && clearlySooner(loading[j], loading[j - 1]); j--) {
        [loading[j - 1], loading[j]] = [loading[j], loading[j - 1]];
      }
    }
    const next = [...loading, ...queue.waiting].map((i) => i.id);
    // Only a real overtake lights a row: both rankings based on a known finish time, and the
    // row past its first 10 s (speeds ramp up while connections open; that is not news).
    const now = Date.now();
    const known = (id: string) => app.progress.get(id)?.eta != null;
    etaSince = Object.fromEntries(loading.map(({ id }) => [id, etaSince[id] || (known(id) ? now : 0)]));
    const settled = (id: string) => etaSince[id] && now - etaSince[id] > 10_000;
    // A row overtook another only if it now sits above a row that was above it before
    // (rows leaving the board shift indexes; that is not an overtake).
    let lowest = Infinity;
    for (let idx = next.length - 1; idx >= 0; idx--) {
      const id = next[idx];
      if (lastRank[id] === undefined) continue;
      if (lowest < lastRank[id] && idx < loading.length && rankedOnEta[id] && known(id) && settled(id)) {
        app.lit[id] = 'moved';
        clearTimeout(fade[id]);
        fade[id] = setTimeout(() => {
          if (app.lit[id] === 'moved') delete app.lit[id];
          delete fade[id];
        }, 8000);
      }
      lowest = Math.min(lowest, lastRank[id]);
    }
    rankedOnEta = Object.fromEntries(loading.map(({ id }) => [id, known(id)]));
    if (next.length === order.length && next.every((id, i) => id === order[i])) return;
    lastRank = Object.fromEntries(next.map((id, i) => [id, i]));
    order = next;
  }

  $effect(() => {
    if (hovering) return;
    // Status changes update the order immediately. Only competing transfers can overtake.
    const count = queue.active.length;
    untrack(rank);
    if (count < 2) return;
    const t = setInterval(rank, 2000);
    return () => clearInterval(t);
  });

  const positions = $derived(new Map(order.map((id, index) => [id, index])));
  const canPause = $derived(queue.active.length || queue.waiting.length);
  const canResume = $derived(queue.counts.paused > 0);
  const columns = [
    ['name', 'File'], ['type', 'Type'], ['size', 'Size'], ['', 'Progress'], ['', 'Speed'],
    ['eta', 'Finish'], ['status', 'Status'], ['added', 'Added'], ['', '']
  ] as const;
  $effect(() => {
    void app.filter; void app.category; void app.search; void app.sort;
    if (viewport) viewport.scrollTop = 0;
  });
  let height = $state(400);
  const ROW = $derived(Math.min(68, Math.max(44, Math.floor(height / 9))));
  let viewport = $state<HTMLDivElement>();
  let scrollTop = $state(0);
  let searchEl = $state<HTMLInputElement>();

  export function focusSearch() {
    searchEl?.focus();
    searchEl?.select();
  }

  const statusOrder = { downloading: 0, queued: 1, paused: 2, failed: 3, done: 4 } as const;

  // Count file types within the current search and status filter.
  const scoped = $derived.by(() => {
    const q = app.search.trim().toLowerCase();
    if (!q && app.filter === 'all') return queue.list;
    return queue.list.filter(
      (i) => matchesFilter(i.status, app.filter) && (!q || i.fileName.toLowerCase().includes(q) || i.url.toLowerCase().includes(q)),
    );
  });

  // Keep the chosen type available even when no downloads match.
  const chips = $derived.by(() => {
    const n: Record<string, number> = {};
    for (const i of scoped) {
      const id = category(i.category).id;
      n[id] = (n[id] ?? 0) + 1;
    }
    return CATEGORIES.filter((c) => n[c.id] || app.category === c.id).map((c) => ({ ...c, count: n[c.id] ?? 0 }));
  });

  const names = new Intl.Collator(undefined, { numeric: true });
  const rows = $derived.by(() => {
    const list = scoped.filter((i) => app.category === 'all' || category(i.category).id === app.category);
    const { key, desc } = app.sort;
    const dir = desc ? -1 : 1;
    const cmp: Record<SortKey, (a: ItemView, b: ItemView) => number> = {
      eta: (a, b) => (positions.get(a.id) ?? Infinity) - (positions.get(b.id) ?? Infinity)
        || statusOrder[a.status] - statusOrder[b.status],
      name: (a, b) => names.compare(a.fileName, b.fileName),
      size: (a, b) => (a.size ?? -1) - (b.size ?? -1),
      status: (a, b) => statusOrder[a.status] - statusOrder[b.status],
      added: (a, b) => a.addedAt - b.addedAt,
      type: (a, b) => CATEGORIES.indexOf(category(a.category)) - CATEGORIES.indexOf(category(b.category)),
    };
    return list.sort((a, b) => cmp[key](a, b) * dir || b.addedAt - a.addedAt);
  });

  const first = $derived(Math.max(0, Math.floor(scrollTop / ROW) - 6));
  const visible = $derived(rows.slice(first, first + Math.ceil(height / ROW) + 12));

  function sortBy(key: SortKey) {
    app.sort = app.sort.key === key ? { key, desc: !app.sort.desc } : { key, desc: key === 'added' || key === 'size' };
  }

  function statusText(i: ItemView) {
    const p = app.progress.get(i.id);
    switch (i.status) {
      case 'downloading': {

        if (i.kind === 'convert' && i.convert) return `Converting to ${i.convert.label} · ${i.convert.done + i.convert.skipped} of ${i.convert.files}`;
        if (p?.phase && isPostPhase(p.phase)) return `${PHASE[p.phase]}…`;
        // The percentage sits beside the pieces bar; the text carries the rest.
        if (i.kind === 'torrent') {
          if (p?.torrent?.checking) return 'Checking pieces';
          return p?.speed ? 'Active' : 'Finding peers';
        }
        return p?.speed ? 'Active' : 'Connecting';
      }
      case 'queued':
        return 'Waiting';
      case 'paused':
        return 'Paused';
      case 'failed':
        return i.error ?? 'Failed';
      case 'done':
        if (i.torrent?.seeding) return `Seeding · ↑ ${speed(p?.torrent?.upSpeed)} · ratio ${i.torrent.ratio.toFixed(2)}`;
        if (i.convert && (i.convert.failed || i.convert.skipped))
          return `Converted ${i.convert.done} of ${i.convert.files}${i.convert.skipped ? ` · ${i.convert.skipped} left out` : ''}${i.convert.failed ? ` · ${i.convert.failed} failed` : ''}`;
        return `Finished ${when(i.finishedAt)}`;
    }
  }

  /** Move the selection through the visible list (also used by the window-wide arrow keys). */
  export function move(delta: number) {
    const idx = rows.findIndex((r) => r.id === app.selected);
    const next = rows[idx < 0 ? 0 : Math.max(0, Math.min(rows.length - 1, idx + delta))];
    if (!next) return;
    select(next.id);
    const top = rows.indexOf(next) * ROW;
    if (viewport) {
      viewport.focus({preventScroll:true});
      if (top < viewport.scrollTop) viewport.scrollTop = top;
      else if (top + ROW > viewport.scrollTop + height) viewport.scrollTop = top + ROW - height;
    }
  }

  const sortMark = (k: SortKey) => (app.sort.key === k ? (app.sort.desc ? 'down' : 'up') : null);
</script>

<section class="hall surface" aria-label="All downloads">
  <div class="bar">
    <h2 class="glitch">Downloads</h2>
    <label class="search">
      <Icon name="search" />
      <input bind:this={searchEl} class="field" placeholder="Filter queue…" aria-label="Search names and links" bind:value={app.search} spellcheck="false" />
      <kbd>Ctrl F</kbd>
    </label>
    <select class="field" aria-label="File type" bind:value={app.category}>
      <option value="all">All types</option>
      {#each chips as c (c.id)}
        <option value={c.id}>{c.name} ({c.count})</option>
      {/each}
    </select>
    <select class="field sort" aria-label="Sort downloads" value={app.sort.key} onchange={e => sortBy(e.currentTarget.value as SortKey)}>
      {#each columns as [key, label]}
        {#if key}<option value={key}>{label}</option>{/if}
      {/each}
    </select>
    <button class="direction" aria-label="Reverse sort" title="Reverse sort" onclick={() => sortBy(app.sort.key)}>
      <Icon name={app.sort.desc ? 'down' : 'up'} />
    </button>
    {#if canPause}
      <button class="btn" onclick={() => run(api.pauseAll())}><Icon name="pause" />Pause all</button>
    {:else if canResume}
      <button class="btn" onclick={() => run(api.resumeAll())}><Icon name="play" />Resume all</button>
    {/if}
  </div>
  <div class="thead cap">
    {#each columns as [key, label]}
      {#if key}
        <button class={key} onclick={() => sortBy(key)} aria-label="Sort by {label}" aria-pressed={app.sort.key === key}>
          {label}{#if sortMark(key)}<Icon name={sortMark(key)!} size={12} />{/if}
        </button>
      {:else}
        <span>{label}</span>
      {/if}
    {/each}
  </div>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div
    class="viewport"
    onpointerenter={() => hovering = true}
    onpointerleave={() => hovering = false}
    bind:this={viewport} bind:clientHeight={height}
    onscroll={(e) => scrollTop = e.currentTarget.scrollTop}
    tabindex="0" role="list" aria-label="Downloads"
  >
    <div style:height="{rows.length * ROW}px" class="spacer">
      {#each visible as i, n (i.id)}
        {@const p = app.progress.get(i.id)}
        {@const size = p?.size ?? i.size}
        {@const pc = i.status === 'done' ? 100 : percent(p?.downloaded ?? i.downloaded, size)}
        {@const quick = actionsFor(i)[0][0]}
        <div class="tr {i.status}" class:sel={app.selected === i.id} role="listitem" data-row={i.id}
          style:height="{ROW}px" style:transform="translateY({(first + n) * ROW}px)">
          <button class="pick" aria-pressed={app.selected === i.id}
            onclick={() => {select(i.id); viewport?.focus({preventScroll:true});}}
            oncontextmenu={(e) => {
              e.preventDefault();
              select(i.id);
              app.menu = { id: i.id, x: e.clientX, y: e.clientY };
            }}
            ondblclick={() => i.status === 'done' && run(api.openFile(i.id))}>
            <span class="name" title={i.fileName}>{i.fileName}</span>
            <span class="type" title={mediaLine(i) ?? category(i.category).name}><Icon name={typeIcon(i.category)} size={15}/>{category(i.category).short}</span>
            <span>{bytes(size)}</span>
            <span class="progress">
              <span class="meter"><i style:width="{pc ?? 0}%"></i></span>
              {pc == null ? '—' : pc + '%'}
            </span>
            <span class="rate">{speed(p?.speed)}</span>
            <span>{i.status === 'downloading' ? doneAt(p?.eta) : '—'}</span>
            <span class="status" title={statusText(i)}>{app.lit[i.id] === 'moved' ? 'Moved up' : statusText(i)}
              {#if p?.torrent && i.status === 'downloading'}<small>{p.torrent.peers} peers</small>{/if}
            </span>
            <span class="added">{when(i.addedAt)}</span>
          </button>
          <div class="tools">
            <button aria-label="{quick.label} {i.fileName}" title={quick.label} onclick={() => quick.run()}><Icon name={i.status === 'failed' ? 'restart' : quick.icon}/></button>
            <button aria-label="Actions for {i.fileName}" title="Actions" onclick={(e) => {
              select(i.id);
              const r = e.currentTarget.getBoundingClientRect();
              app.menu = { id: i.id, x: r.right - 232, y: r.bottom + 4 };
            }}><Icon name="dots" /></button>
          </div>
        </div>
      {/each}
    </div>
    {#if rows.length === 0}
      <div class="none">
        {#if app.items.size === 0}
          <p>Start your first download</p>
          <button class="btn primary" onclick={() => (app.adding = true)}><Icon name="plus" />Add URL</button>
        {:else}
          <p>No downloads match.</p>
          <button class="btn" onclick={() => ((app.search = ''), (app.category = 'all'), (app.filter = 'all'))}>Clear filters</button>
        {/if}
      </div>
    {/if}
  </div>
</section>

<style>
  .hall { min-height: 0; display: grid; grid-template-rows: auto 34px minmax(0,1fr); container-type: inline-size;
    --cols: minmax(0, 2fr) 93px 78px minmax(120px, 1.2fr) 92px 66px minmax(124px,1fr) 100px; }
  .bar { display: flex; gap: 14px; padding: 10px 16px; align-items: center; background: var(--panel); }
  h2 { font-size: 14px; letter-spacing: .06em; }
  .search { position: relative; width: clamp(190px, 30%, 335px); color: var(--fog); }
  .search :global(svg), kbd { position: absolute; top: 8px; left: 8px; pointer-events: none; }
  kbd { left: auto; right: 9px; font: 11px var(--mono); }
  input { padding: 0 54px 0 31px; color: var(--ivory); }
  select { width: 170px; }
  .bar .btn { margin-left: auto; text-transform: uppercase; }
  .thead, .pick {
    display: grid; grid-template-columns: var(--cols); gap: 12px; padding-left: 16px;
    align-items: center; text-align: left;
  }
  .thead { grid-template-columns: var(--cols) 62px; background: var(--concrete); border-block: 1px solid var(--line); }
  .thead button { display: flex; align-items: center; gap: 4px; text-transform: uppercase; height: 24px; outline-offset: 0; }
  .thead button:hover, .thead button[aria-pressed=true] { color: var(--cyan); }
  .viewport { overflow-y: auto; overflow-x: hidden; outline-offset: -2px; }
  .spacer { position: relative; }
  .tr { position: absolute; top: 0; left: 0; right: 0; display: flex; border-bottom: 1px solid var(--line); --tone: var(--fog); }
  .tr:hover, .tools button:hover { background: var(--hover); }
  .tr.sel { background: var(--selected); box-shadow: var(--selected-line); }
  .pick { flex: 1; min-width: 0; font-size: 12px; font-weight: 500; outline-offset: -3px; }
  .pick > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .name { font-size: 13px; }
  .sel .name { font-weight: 700; }
  .tools, .progress, .type { display: flex; align-items: center; gap: 6px; }
  .pick .type, .added { font-size: 11px; color: var(--fog); }
  .tools { width: 62px; justify-content: center; gap: 0; margin-left: 12px; color: var(--fog); }
  .tools button { width: 28px; height: 30px; display: grid; place-items: center; outline-offset: 0; }
  .progress { justify-content: flex-end; text-align: right; }
  .progress { display: grid; grid-template-columns: 1fr 32px; }
  .meter { flex: 1; height: 9px; background: var(--track); margin-right: 3px; }
  .meter i { display: block; height: 100%; background: var(--tone); mask: repeating-linear-gradient(90deg, #000 0 5px, transparent 5px 7px); transition: width .25s linear; }
  .downloading { --tone: var(--ok); }
  .paused { --tone: var(--yellow); }
  .failed { --tone: var(--bad); }
  .status { color: var(--tone); text-transform: uppercase; font-size: 11px; font-weight: 600; }
  .downloading .rate { color: var(--ok); }
  small { margin-left: 5px; font-size: 10px; color: var(--magenta); border: 1px solid; padding-inline: 3px; }
  .none { display: grid; height: 100%; place-content: center; justify-items: center; gap: 16px; }
  .none p { font-weight: 600; font-size: 16px; }
  .direction, .sort { display: none; }
  @container (max-width: 1160px) {
    .direction { display: grid; place-items: center; width: 24px; height: 30px; color: var(--cyan); margin-left: -10px; }
    .sort { display: block; width: 100px; }

    .thead, .pick { --cols: minmax(0,2fr) 93px 74px minmax(124px,1.25fr) 84px 60px minmax(128px,1fr); gap: 9px; }
    .thead .added, .pick .added { display: none; }
  }
  @container (max-width: 925px) {
    .thead, .pick { --cols: minmax(0,2fr) 72px minmax(105px,1fr) 82px 60px minmax(105px,1fr); gap: 7px; padding-left: 10px; }
    .pick .type, .thead .type { display: none; }
    .name, .pick { font-size: 11px; }
    .status { font-size: 10px; }
    .bar { gap: 8px; }
    .bar h2 { display: none; }
    .search { width: 200px; }
    select { width: 145px; }
  }
</style>
