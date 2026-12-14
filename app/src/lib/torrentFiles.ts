import { api } from './api';
import type { TorrentFile } from './types';

// The native command returns fresh objects on every call. Avoid rebuilding the
// file tree when a paused, stalled or seeding torrent has no changes.
export function watchFiles(id: string, ms: number, update: (files: TorrentFile[], chosen: Set<number>, first: boolean) => void) {
  let previous: Awaited<ReturnType<typeof api.torrentFiles>> | undefined;
  let pending = false;
  let disposed = false;
  async function refresh() {
    if (disposed || pending || document.hidden) return;
    pending = true;
    try {
      const result = await api.torrentFiles(id);
      if (disposed) return;
      const { files, chosen } = result;
      const before = previous;
      if (before && before.files.length === files.length &&
          before.chosen?.length === chosen?.length && (!chosen || chosen.every((n, i) => n === before.chosen?.[i])) &&
          files.every((f, i) => {
            const old = before.files[i];
            return old.index === f.index && old.done === f.done && old.size === f.size && old.path === f.path;
          })) return;
      update(files, new Set(chosen ?? files.map(f => f.index)), !previous);
      previous = result;
    } catch {
      // The session can be starting or stopping. Keep the last good snapshot.
    } finally {
      pending = false;
    }
  }
  void refresh();
  const timer = setInterval(refresh, ms);
  document.addEventListener('visibilitychange', refresh);
  return () => {
    disposed = true;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', refresh);
  };
}
