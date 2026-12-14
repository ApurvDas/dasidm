# DasIDM 0.7.2 design archive

This snapshot records the Windows UI at [106775d](https://github.com/ApurvDas/dasidm/tree/106775d/app/src) before the 0.8.0 redesign. The four PNGs use sample downloads. The [original design notes](DESIGN.md) are preserved verbatim. Some sections describe an earlier yellow, smoked-glass proposal. Use the screenshots and the source at that commit for the orange and charcoal interface that shipped in 0.7.2.

| Original view | Source files under app/src | Where to find it in 0.8.0 |
| --- | --- | --- |
| [Main window](screenshots/main.png) | App.svelte, components/TitleBar.svelte, Board.svelte, Hall.svelte | TitleBar keeps the drag region and window controls. Rail holds filters and Add URL. Board shows bandwidth. Hall combines both lists. |
| File details on the right | components/Pass.svelte, StatusBar.svelte | Dock holds quick actions below the grid. File details opens Pass with metadata, artwork, torrent contents and extra actions. |
| [Connections](screenshots/connections.png) | components/PartsView.svelte, PartsMap.svelte | Select a live HTTP download and press P. |
| [Torrent files](screenshots/torrent.png) | components/TorrentView.svelte, FileTree.svelte, PieceMap.svelte | Select a torrent and press P. Files, Trackers and Pieces remain available. |
| Add, Firefox and conversion sheets | components/AddSheet.svelte, ConvertSheet.svelte | Centered dialogs with the same workflows. |
| Theme and audio controls | app.css, components/StatusBar.svelte, lib/sounds.svelte.ts | Rail holds the selectors. The saved preference keys are unchanged. |
| [Launch screen](screenshots/start.png) | components/Startup.svelte and app/src-tauri/icons | Same logo artwork, native icons and startup cue. |

## Recreate the snapshot

Run this from the repository root to export the old UI without changing the working tree. This reference archive excludes credentials, downloads, databases, installers and build caches.

    git archive --format=zip --output=DasIDM-0.7.2-original-design.zip 106775d -- app/src app/index.html app/src-tauri/icons DESIGN.md docs/screenshots app/package.json app/package-lock.json app/vite.config.ts

See the [current design guide](../../../DESIGN.md) for the new layout.
