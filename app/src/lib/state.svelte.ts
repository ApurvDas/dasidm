import { api } from './api';
import { SvelteMap } from 'svelte/reactivity';
import type { CoreEvent, ItemView, PendingAdd, Progress, Settings, Status, ToolsStatus, Totals } from './types';

export type Filter = 'all' | 'active' | 'queued' | 'paused' | 'done' | 'failed';
export type SortKey = 'eta' | 'name' | 'type' | 'size' | 'status' | 'added';

const HISTORY = 240; // 60 s at 4 Hz

export const app = $state({
  // Backend events replace whole snapshots. Track keys, not every field of every file.
  items: new SvelteMap<string, ItemView>(),
  progress: new SvelteMap<string, Progress>(),
  totals: { speed: 0, active: 0, queued: 0, remainingBytes: 0, eta: null } as Totals,
  /** Rows that changed and have not been looked at yet (stay lit). */
  lit: {} as Record<string, 'moved' | 'done' | 'failed'>,
  selected: null as string | null,
  filter: 'all' as Filter,
  category: 'all',
  search: '',
  sort: { key: 'eta' as SortKey, desc: false },
  settings: null as Settings | null,
  panel: 'pass' as 'pass' | 'settings' | 'details',
  adding: false as boolean | string,
  /** What came with the link being added (Firefox's headers, its file name and size). */
  addFrom: null as PendingAdd | null,
  /** Bumped for each hand-off shown, so the Add sheet starts over with the new link. */
  addSeq: 0,
  /** Links handed over (Firefox, command line) waiting for the Add sheet, oldest first. */
  addQueue: [] as PendingAdd[],
  /** The row menu: which download, and where it opens. */
  menu: null as { id: string; x: number; y: number } | null,
  /** A removal waiting for an answer (`files`: also delete what is on disk). */
  ask: null as { ids: string[]; files: boolean } | null,
  /** The convert sheet, with the files and folders it starts with. */
  convert: null as string[] | null,
  /** The welcome tour (first start of a fresh install, or "Show the tour" in Settings). */
  welcome: false,
  toast: null as string | null,
  /** Full-width parts view for the selected download. */
  partsOpen: false,
  /** The tab the torrent view opens on. */
  torrentTab: 'files' as 'trackers' | 'files' | 'pieces',
  /** Per download: stable part numbers (by start byte) and parts that were just split off. */
  partMeta: {} as Record<string, PartMeta>,
  /** yt-dlp, ffmpeg and deno: needed for video and music links. */
  tools: null as ToolsStatus | null,
  /** Thumbnails of video items, fetched once (data: URIs). */
  thumbs: {} as Record<string, string>,
});

// One reactive update per tick, instead of shifting 240 reactive array entries.
let samples = $state.raw<number[]>([]);
export function speedHistory() { return samples; }

// Compute once per queue change. Progress events leave this index intact.
const queue = $derived.by(() => {
  const list = Array.from(app.items.values());
  const counts = { all: list.length, active: 0, queued: 0, paused: 0, done: 0, failed: 0, torrents: 0 };
  const active: ItemView[] = [];
  const waiting: ItemView[] = [];
  for (const item of list) {
    counts[item.status === 'downloading' ? 'active' : item.status]++;
    if (item.kind === 'torrent') counts.torrents++;
    if (item.status === 'downloading') active.push(item);
    if (item.status === 'queued') waiting.push(item);
  }
  waiting.sort((a, b) => a.addedAt - b.addedAt);
  return { list, counts, active, waiting };
});
export function queueSummary() { return queue; }

const asked = new Set<string>();
/** The thumbnail for a video item, fetched on first use. */
export function thumbOf(item: ItemView): string | null {
  if (!item.media?.thumb) return null;
  if (app.thumbs[item.id]) return app.thumbs[item.id];
  if (!asked.has(item.id)) {
    asked.add(item.id);
    api.thumbnail(item.id).then((t) => {
      if (t && app.items.has(item.id)) app.thumbs[item.id] = t;
    });
  }
  return null;
}

export interface PartMeta {
  next: number;
  /** start byte -> part number (#01, #02… in order of appearance) */
  nums: Record<number, number>;
  /** start byte -> number of the part it was cut from (0 = unknown); cleared after the flash */
  fresh: Record<number, number>;
}

/** Number new parts and detect splits: a new part starting where an existing part now ends was cut from it. */
function trackParts(p: Progress) {
  if (!p.parts.length) return;
  const first = !app.partMeta[p.id];
  if (first) app.partMeta[p.id] = { next: 1, nums: {}, fresh: {} };
  // Read the reactive object back before assigning numbers, including on the first tick.
  const meta = app.partMeta[p.id];
  // The engine orders segments by start. Only new segments need numbering.
  const sorted = p.parts.filter(part => meta.nums[part.start] === undefined).sort((a, b) => a.start - b.start);
  for (const part of sorted) {
    meta.nums[part.start] = meta.next++;
    if (first) continue; // initial set is not news
    const victim = p.parts.find((o) => o.end === part.start && o.start !== part.start);
    meta.fresh[part.start] = victim ? (meta.nums[victim.start] ?? 0) : 0;
    const key = part.start;
    const id = p.id;
    setTimeout(() => {
      const m = app.partMeta[id];
      if (m) delete m.fresh[key];
    }, 2600);
  }
}

export function matchesFilter(s: Status, f: Filter) {
  switch (f) {
    case 'all':
      return true;
    case 'active':
      return s === 'downloading';
    case 'queued':
      return s === 'queued';
    case 'paused':
      return s === 'paused';
    case 'done':
      return s === 'done';
    case 'failed':
      return s === 'failed';
  }
}

function onEvent(e: CoreEvent) {
  switch (e.type) {
    case 'upsert': {
      const prev = app.items.get(e.item.id);
      app.items.set(e.item.id, e.item);
      if (prev && prev.status !== e.item.status) {
        if (e.item.status === 'failed') app.lit[e.item.id] = 'failed';
        if (e.item.status !== 'downloading') app.progress.delete(e.item.id);
        if (e.item.status === 'done') delete app.partMeta[e.item.id];
      }
      break;
    }
    case 'completed':
      app.lit[e.item.id] = 'done';
      break;
    case 'tools':
      app.tools = e.status;
      break;
    case 'removed':
      for (const id of e.ids) {
        app.items.delete(id);
        app.progress.delete(id);
        asked.delete(id);
        delete app.lit[id];
        delete app.partMeta[id];
        delete app.thumbs[id];
        if (app.selected === id) {
          app.selected = null;
          if (app.panel === 'details') app.panel = 'pass';
          app.partsOpen = false;
        }
      }
      break;
    case 'progress': {
      const active = new Set<string>();
      for (const p of e.items) {
        active.add(p.id);
        app.progress.set(p.id, p);
        trackParts(p);
      }
      for (const id of app.progress.keys()) if (!active.has(id)) app.progress.delete(id);
      app.totals = e.totals;
      if (samples.length < HISTORY || !samples.every(s => s === e.totals.speed)) {
        samples = [...samples.slice(1 - HISTORY), e.totals.speed];
      }
      break;
    }
  }
}

export async function init() {
  await api.listen(onEvent);
  const [list, settings, history, tools] = await Promise.all([
    api.list(),
    api.settings(),
    api.history().catch(() => []),
    api.toolsStatus().catch(() => null),
  ]);
  app.tools = tools;
  app.items = new SvelteMap(list.map(i => [i.id, i] as const));
  app.settings = settings;
  // A fresh install opens with the welcome tour; anyone who used DasIDM before never sees it.
  if (settings.welcomed === false) app.welcome = true;
  // The core kept the last minute while the window was closed; continue from it.
  samples = [...history.slice(-HISTORY), ...samples].slice(-HISTORY);
}

export function seen(id: string) {
  if (app.lit[id]) delete app.lit[id];
}

export function select(id: string | null) {
  if (id !== app.selected) app.partsOpen = false;
  app.selected = id;
  app.panel = 'pass';
  if (id) seen(id);
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function toast(msg: string) {
  app.toast = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (app.toast = null), 4000);
}

export async function run<T>(p: Promise<T>): Promise<T | undefined> {
  try {
    return await p;
  } catch (e) {
    toast(String(e));
    return undefined;
  }
}
