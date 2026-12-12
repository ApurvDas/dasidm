<script lang="ts">
  import { api } from '../lib/api';
  import { app, run } from '../lib/state.svelte';
  import { bytes, doneAt, duration, host, percent, speed, when } from '../lib/format';
  import Icon from '../lib/Icon.svelte';
  import { CATEGORIES, category, typeIcon } from '../lib/types';
  import { askRemove } from '../lib/actions';
  import PartsMap from './PartsMap.svelte';
  import PieceMap from './PieceMap.svelte';
  import FileTree from './FileTree.svelte';
  import type { TorrentFile } from '../lib/types';
  import { thumbOf } from '../lib/state.svelte';
  import { PHASE, mediaLine } from '../lib/media';
  import { clock } from '../lib/format';

  const item = $derived(app.selected ? app.items[app.selected] : null);
  const p = $derived(item ? app.progress[item.id] : undefined);
  const size = $derived(p?.size ?? item?.size ?? null);
  const loaded = $derived(p?.downloaded ?? item?.downloaded ?? 0);
  const pc = $derived(percent(loaded, size));
  const tl = $derived(p?.torrent);
  const isTorrent = $derived(item?.kind === 'torrent');
  const catName = $derived(CATEGORIES.find((c) => c.id === item?.category)?.name ?? 'Other');
  const ext = $derived(item?.fileName.match(/\.([a-z0-9]{1,6})$/i)?.[1].toUpperCase() ?? '');


  // What is inside a torrent, filling up file by file. Read while it downloads or seeds (the
  // session runs then anyway); a paused torrent keeps the last list instead of waking it.
  let contents = $state<{ id: string; files: TorrentFile[]; chosen: Set<number> } | null>(null);
  const live = $derived(isTorrent && (item?.status === 'downloading' || !!item?.torrent?.seeding));
  $effect(() => {
    const id = item?.id;
    if (!id || !live) return;
    let alive = true;
    const load = () =>
      api
        .torrentFiles(id)
        .then((r) => {
          if (alive && r.files.length) contents = { id, files: r.files, chosen: new Set(r.chosen ?? r.files.map((f) => f.index)) };
        })
        .catch(() => {});
    load();
    const t = setInterval(load, 1500);
    return () => {
      alive = false;
      clearInterval(t);
    };
  });
  const fetching = $derived(contents ? contents.files.filter((f) => contents!.chosen.has(f.index)) : []);
  const finished = $derived(fetching.filter((f) => f.done >= f.size).length);

  function chooseFiles() {
    app.torrentTab = 'files';
    app.partsOpen = true;
  }

  async function act(fn: () => Promise<unknown>) {
    await run(fn());
  }
</script>

<aside class="pass-col surface" aria-label="Selected download">
  <h2>File details</h2>
  {#if item}
    <article class="pass" class:failed={item.status === 'failed'}>
      {#if item.media}
        {@const art = thumbOf(item)}
        {#if art}
          <!-- Real media art is the only imagery DasIDM shows. -->
          <img class="art" src={art} alt="" />
        {/if}
      {/if}
      <header>
        <div>
          <h3 title={item.fileName}>{item.fileName.replace(/([_.\-])/g, '$1​')}</h3>
          <span class="kind"
            ><Icon name={typeIcon(item.category)} size={14} />{category(item.category).short}{#if item.media && !item.media.audioOnly}<span class="q"
                >{item.media.quality}</span
              >{/if}{#if ext}<span class="ext">{ext}</span>{/if}{#if item.media?.duration}<span class="len">{clock(item.media.duration)}</span>{/if}</span
          >
          {#if item.media?.channel}<span class="by">{item.media.channel}</span>{/if}
        </div>
      </header>

      {#if item.status === 'failed' && item.error}
        <p class="err"><Icon name="alert" /> {item.error}</p>
      {:else if item.convert?.note && (item.convert.failed || item.convert.skipped)}
        <p class="err"><Icon name="alert" /> {item.convert.note}</p>
      {/if}
      <div class="meter">
        <span class="lbl">Progress</span>
        <strong>{item.status === 'done' ? '100%' : pc == null ? '—' : pc + '%'}</strong>
        <div class="track" aria-hidden="true">
          <div style:width="{item.status === 'done' ? 100 : pc ?? 0}%"></div>
        </div>
      </div>
      <div class="seg two">
        <div><span class="lbl">Downloaded</span><b>{bytes(loaded)}</b><span class="sub">of {bytes(size)}</span></div>
        <div>
          {#if item.status === 'done'}
            <span class="lbl">Completed</span><b>{when(item.finishedAt)}</b>
          {:else if item.status === 'downloading'}
            <span class="lbl">Finish time</span><b>{doneAt(p?.eta)}</b><span class="sub">{duration(p?.eta)} left</span>
          {:else}
            <span class="lbl">Status</span><b>{item.status === 'queued' ? 'Waiting' : item.status === 'paused' ? 'Paused' : 'Failed'}</b>
          {/if}
        </div>
      </div>
      {#if item.convert}
        <div class="seg three">
          <div><span class="lbl">Files</span><b>{item.convert.done}<span class="sub"> / {item.convert.files}</span></b></div>
          <div><span class="lbl">Format</span><b>{item.convert.label}</b></div>
          <div><span class="lbl">Cover</span><b>{item.convert.keepsCover ? 'Kept' : 'No'}</b></div>
        </div>
      {:else}
      <div class="seg three">
        <div>
          <span class="lbl">Speed</span>
          {#if item.status === 'downloading' && p?.speed}
            {@const [n, u] = speed(p.speed).split(' ')}
            <b>{n}<span class="sub unit">{u}</span></b>
          {:else}
            <b>—</b>
          {/if}
        </div>
        {#if isTorrent}
          <div><span class="lbl">Peers</span><b>{tl?.peers ?? '—'}</b><span class="sub">{tl?.seeds ?? 0} seeds</span></div>
        {:else if item.media}
          <div><span class="lbl">Quality</span><b>{item.media.audioOnly ? item.media.format : item.media.quality}</b></div>
        {:else}
          <div><span class="lbl">Lines</span><b>{item.status === 'downloading' ? (p?.activeConnections ?? 0) : '—'}<span class="sub"> / {item.connections}</span></b></div>
        {/if}
        {#if isTorrent}
          <div><span class="lbl">Ratio</span><b>{(item.torrent?.ratio ?? 0).toFixed(2)}</b><span class="sub">↑ {tl?.upSpeed ? speed(tl.upSpeed) : bytes(item.torrent?.uploaded ?? 0)}</span></div>
        {:else}
          <div><span class="lbl">Resume</span><b>{item.resumable || item.status === 'done' ? 'Yes' : 'No'}</b></div>
        {/if}
      </div>
      {/if}

      <div class="route">
        <span class="lbl">Source</span>
        {#if isTorrent}
          <span>{tl ? `${tl.peers} peers · ${tl.seeds} seeds` : 'Torrent'}</span>
        {:else if item.convert}
          <span>{item.convert.files} local files</span>
        {:else}
          <span title={item.url}>{host(item.url)}</span>
        {/if}
        <span class="lbl">Folder</span>
        <span title={item.saveDir}>{item.saveDir}</span>
      </div>

      <div class="scan">
        {#if isTorrent && item.status !== 'done'}
          <PieceMap pieces={tl?.pieces} fallback={size ? loaded / size : 0} tone="paper" height={32} />
        {:else if item.status === 'done'}
          <div class="complete" aria-label="All parts on disk"></div>
        {:else}
          <PartsMap {p} fallback={size ? loaded / size : 0} tone="paper" height={32} />
        {/if}
        <div class="scanfoot">
          <span class="lbl">
            {#if isTorrent}
              {item.torrent?.seeding ? 'Seeding · ' : ''}{item.torrent?.chosenFiles ?? item.torrent?.files ?? 0} of {item.torrent?.files ?? 0}
              {item.torrent?.files === 1 ? 'file' : 'files'}{tl?.checking ? ' · checking pieces' : ''}
            {:else if item.convert}
              {item.convert.label} · {item.convert.done} of {item.convert.files} {item.convert.files === 1 ? 'file' : 'files'}{item.convert.skipped
                ? ` · ${item.convert.skipped} left out`
                : ''}{item.convert.failed ? ` · ${item.convert.failed} failed` : ''}{item.convert.keepsCover ? '' : ' · no cover art'}
            {:else if item.status === 'done'}
              {catName} · complete
            {:else if item.status === 'downloading' && p?.phase}
              {catName} · {PHASE[p.phase]}
            {:else if item.status === 'downloading' && p}
              {catName} · {p.partsTotal} {p.partsTotal === 1 ? 'part' : 'parts'} · {p.parts.length} loading now
            {:else}
              {catName} · {pc ?? 0}% on disk
            {/if}
          </span>
          {#if isTorrent}
            <button class="partsbtn" onclick={() => (app.partsOpen = true)}>Open torrent<kbd>P</kbd></button>
          {:else if item.status === 'downloading' && item.kind !== 'video' && item.kind !== 'convert'}
            <button class="partsbtn" onclick={() => (app.partsOpen = true)}>Open parts<kbd>P</kbd></button>
          {/if}
        </div>
      </div>
    </article>

    <div class="actions">
      {#if item.status === 'downloading' || item.status === 'queued'}
        <button class="btn" onclick={() => act(() => api.pause([item.id]))}><Icon name="pause" />Pause<kbd>Space</kbd></button>
      {:else if item.status === 'paused' || item.status === 'failed'}
        <button class="btn primary" onclick={() => act(() => api.resume([item.id]))}><Icon name="play" />{item.status === 'failed' ? 'Retry' : 'Resume'}<kbd>Space</kbd></button>
        {#if !isTorrent}
          <button class="btn" onclick={() => act(() => api.restart([item.id]))}><Icon name="restart" />Start over</button>
        {/if}
      {/if}
      {#if item.status === 'done'}
        <button class="btn primary" onclick={() => act(() => api.openFile(item.id))}><Icon name="open" />Open<kbd>Enter</kbd></button>
        {#if isTorrent}
          {#if item.torrent?.seeding}
            <button class="btn" onclick={() => act(() => api.pause([item.id]))}><Icon name="pause" />Stop seeding</button>
          {:else}
            <button class="btn" onclick={() => act(() => api.seed([item.id]))}><Icon name="upload" />Seed</button>
          {/if}
        {/if}
      {/if}
      <button class="btn" onclick={() => act(() => api.openFolder(item.id))}><Icon name="folder" />Show in folder</button>
      <button class="btn ghost danger" onclick={() => askRemove([item.id], item.status !== 'done')}><Icon name="trash" />Remove<kbd>Del</kbd></button>
    </div>

    {#if isTorrent && contents && contents.id === item.id}
      <section class="contents" aria-label="Files in this torrent">
        <div class="chead">
          <span class="ct">In this torrent</span>
          <span class="cn">{finished} of {fetching.length} {fetching.length === 1 ? 'file' : 'files'} done</span>
          <button class="btn ghost sm" onclick={chooseFiles}>Choose files</button>
        </div>
        <div class="clist">
          <FileTree files={contents.files} root={item.fileName} chosen={contents.chosen} progress folded />
        </div>
      </section>
    {/if}
  {:else}
    <div class="nothing">
      <p class="t">No download selected</p>
      <p>Select a file to see its progress, source and destination.</p>
      <dl>
        <dt><kbd>Ctrl V</kbd></dt><dd>Add a copied link</dd>
        <dt><kbd>Space</kbd></dt><dd>Pause or resume</dd>
        <dt><kbd>Enter</kbd></dt><dd>Open a finished file</dd>
        <dt><kbd>Del</kbd></dt><dd>Remove</dd>
        <dt><kbd>↑ ↓</kbd></dt><dd>Move through the list</dd>
      </dl>
    </div>
  {/if}
</aside>

<style>
  .pass-col {
    background: var(--concrete);
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-height: 0;
    overflow: auto;
    scroll-padding-bottom: 112px;
  }
  h2 {
    font: 700 26px/1 var(--gothic);
    text-transform: uppercase;
    display: flex;
    align-items: center;
    gap: 12px;
  }
  h2::after {
    content: '';
    height: 2px;
    flex: 1;
    background: var(--ivory);
  }
  .route {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: baseline;
    gap: 8px 14px;
    padding: 12px 14px;
    border-top: 1px solid var(--line);
  }
  .route span:not(.lbl) {
    user-select: text;
    overflow-wrap: anywhere;
  }
  .pass {
    flex: none;
    background: var(--paper);
    border: 1px solid var(--outline);
  }
  header {
    padding: 14px;
    border-bottom: 1px solid var(--outline);
  }
  .meter {
    padding: 10px 14px 16px;
    display: grid;
    align-items: center;
    grid-template-columns: 1fr auto;
    gap: 8px;
  }
  .meter strong {
    font: 700 52px/1 var(--gothic);
  }
  .track {
    grid-column: 1 / -1;
    background: var(--track);
    height: 12px;
    position: relative;
  }
  .track div {
    height: 100%;
    background: var(--alert);
  }
  .track::after {
    content: '';
    position: absolute;
    inset: 0;
    background: repeating-linear-gradient(to right, transparent 0 calc(5% - 2px), var(--paper) calc(5% - 2px) 5%);
  }
  h3 {
    font-family: var(--mono);
    font-stretch: 75%;
    font-weight: 700;
    font-size: 17px;
    line-height: 1.25;
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    margin-top: 2px;
  }
  .seg b {
    display: block;
    font-family: var(--mono);
    font-stretch: 75%;
    font-weight: 600;
    font-size: 17px;
    margin-top: 2px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .art {
    display: block;
    width: 100%;
    aspect-ratio: 16 / 9;
    max-height: 168px;
    object-fit: cover;
    background: #2a2f36;
  }
  .q,
  .len {
    font-family: var(--mono);
    font-stretch: 75%;
    font-size: 11px;
    font-weight: 600;
  }
  .by {
    display: block;
    margin-top: 2px;
    font-size: 12px;
    color: var(--fog);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .kind {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 6px;
    font-size: 12px;
    font-weight: 600;
    color: var(--fog);
  }
  .kind :global(svg) {
    flex: none;
  }
  .ext {
    font-family: var(--mono);
    font-stretch: 75%;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.06em;
    padding: 1px 5px;
    border-radius: var(--radius);
    border: 1px solid var(--line-strong);
    color: var(--fog);
  }
  .lbl {
    font-family: var(--mono);
    font-stretch: 75%;
    font-size: 10px;
    font-weight: 500;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--fog);
  }
  .sub {
    font-family: var(--ui);
    font-size: 12px;
    color: var(--fog);
    font-weight: 400;
  }
  .seg {
    display: grid;
    border-top: 1px solid var(--line);
  }
  .seg.two {
    grid-template-columns: 1fr 1fr;
  }
  /* Speed, Peers, Ratio: Ratio carries the upload speed underneath, so it gets the room. */
  .seg.three {
    grid-template-columns: 1.25fr 0.85fr 1.15fr;
  }
  .seg.three > div {
    padding-inline: 9px;
  }
  .seg.three b {
    font-size: 15px;
  }
  .seg > div {
    padding: 10px 16px;
    min-width: 0;
  }
  /* Live figures change every second: the small line under each one stays a single line, so
     the pass never grows or shrinks while a download runs. */
  .seg > div > .sub {
    display: block;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .seg > div + div {
    border-left: 1px solid var(--line);
  }
  .scan {
    border-top: 1px solid var(--line);
    padding: 12px 16px 14px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .complete {
    height: 4px;
    background: var(--ok);
  }
  .scanfoot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .partsbtn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 26px;
    padding: 0 10px;
    border-radius: var(--radius);
    background: var(--ivory);
    color: var(--paper);
    font-weight: 600;
    font-size: 12px;
    white-space: nowrap;
  }
  .partsbtn:hover {
    background: var(--fog);
  }
  .unit {
    margin-left: 4px;
  }
  .err {
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 10px 16px;
    background: var(--error-bg);
    color: var(--error-text);
    overflow-wrap: anywhere;
    font-weight: 600;
  }
  .actions {
    display: flex;
    position: sticky;
    bottom: -16px;
    background: var(--concrete);
    padding-block: 10px;
    margin-top: -10px;
    z-index: 1;
    flex-wrap: wrap;
    gap: 8px;
  }
  .actions .btn {
    flex: 1 0 auto;
    justify-content: center;
    padding-inline: 8px;
  }
  kbd {
    font-family: var(--mono);
    font-stretch: 75%;
    font-size: 10px;
    padding: 1px 4px;
    border-radius: var(--radius);
    border: 1px solid currentColor;
    opacity: 0.55;
  }
  .contents {
    flex: none;
    display: flex;
    flex-direction: column;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--paper);
    overflow: hidden;
  }
  .chead {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 6px 6px 12px;
    border-bottom: 1px solid var(--line-strong);
  }
  .ct {
    font-weight: 600;
  }
  .cn {
    flex: 1;
    min-width: 0;
    color: var(--fog);
    font-size: 12px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .sm {
    height: 26px;
    padding: 0 8px;
    font-size: 12px;
  }
  .clist {
    max-height: 300px;
    overflow: hidden auto;
  }
  .nothing {
    color: var(--fog);
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 6px 4px;
  }
  .nothing .t {
    color: var(--ivory);
    font-weight: 600;
    font-size: 15px;
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 8px 12px;
    margin-top: 8px;
    align-items: center;
  }
  dd {
    color: var(--ivory);
  }
  .nothing kbd {
    opacity: 1;
    border-color: var(--line-strong);
    color: var(--fog);
  }
  @media (max-height: 680px) {
    .pass-col { padding: 10px; gap: 8px; }
    .actions { bottom: -10px; margin-top: -8px; padding-block: 8px; }
    .actions kbd { display: none; }
    header, .route, .scan, .seg > div, .meter { padding: 8px 10px; }
    .meter strong { font-size: 34px; }
    .track { height: 8px; }
    .art { max-height: 96px; }
  }
</style>
