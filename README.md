# <img src="app/src-tauri/icons/64x64.png" alt="" width="34" height="34" align="center"> DasIDM

A free download manager for Windows 10 and 11. Download files over multiple connections, choose individual files from torrents, and send downloads straight from Firefox.

**[Download for Windows x64](https://github.com/ApurvDas/dasidm/releases/latest)** · [Design guide](DESIGN.md) · [Firefox add-on](https://addons.mozilla.org/firefox/addon/9c9e5ee628b94892b981/) · [Privacy](PRIVACY.md)

![DasIDM 0.8.0 in Dark mode with active transfers sorted by finish time, a speed graph, and file details for an Ubuntu download](docs/screenshots/main.png)

| Light · Connection progress | Mixed · Torrent file selection |
| :---: | :---: |
| [![Eight connections downloading different ranges of the same file in Light mode](docs/screenshots/connections.png)](docs/screenshots/connections.png) | [![Torrent folders and individual files with checkboxes and progress in Mixed mode](docs/screenshots/torrent.png)](docs/screenshots/torrent.png) |

*The screenshots show DasIDM 0.8.0 with sample downloads.*

**DasIDM 0.8.5** adds an on-demand torrent file check alongside automatic recovery. See the [fix history and benchmarks](docs/fix-history.md), the [0.8.0 design guide](DESIGN.md) and the [0.7.2 design archive](docs/design/0.7.2/README.md).

## Get started

1. **Install DasIDM.** Run the Windows x64 setup executable from the [release page](https://github.com/ApurvDas/dasidm/releases/latest). The installer is unsigned and installs for your Windows account. You can compare its SHA-256 hash with `SHA256SUMS.txt` before running it.
2. **Add a download.** Copy a file link and press **Ctrl+V** in DasIDM, or click **Add URL**. Check the name and folder, then press **Enter**. By default, DasIDM sorts files into subfolders of **Downloads** by type.
3. **Choose a theme.** Use the left sidebar to follow your system theme or select **Light**, **Dark**, or **Mixed**. The **Sound** button controls clicks and the startup chime. Click or press **Esc** to skip the [startup screen](docs/screenshots/start.png).

Closing the window keeps downloads running in the system tray by default. Click the DasIDM tray icon to reopen the window. You can change this behavior in **Settings**.

## Firefox

Start DasIDM once to register it with Firefox. Then open the [official Firefox add-on](https://addons.mozilla.org/firefox/addon/9c9e5ee628b94892b981/) and select **Add to Firefox**.

When you download a file, the add-on can start DasIDM and open the download dialog directly. Press **Enter** to confirm. Several downloads open in turn. Firefox keeps the download if the handoff fails.

- **Keep one download in Firefox** by holding **Alt** while clicking its link.
- **Send a link that opens in a tab** by right-clicking it and choosing **Download with DasIDM**.
- **Check a missing download** in the add-on’s **Recent downloads** list. If the connection fails, use **Settings → Firefox → Repair** in DasIDM and click **Retry** in the add-on.

## Torrents and automatic tracker updates

Paste a magnet link or open a `.torrent` file. Select the files you want and click **Download**. Select the torrent and press **P** to inspect trackers, change the file selection, or view the piece map.

Starting or resuming a public torrent fetches the full [ngosang tracker list](https://raw.githubusercontent.com/ngosang/trackerslist/master/trackers_all.txt) in the background. DasIDM merges new addresses, skips duplicates, and retires entries removed from the feed. It keeps the torrent’s original trackers and your custom entries. If the request fails, DasIDM uses the last successful list when available. Private torrents skip automatic updates.

- **Settings → Torrents → Refresh public trackers on start and resume** controls automatic updates. It’s on by default.
- **Trackers → Find more peers** checks the list on demand. **Ask all now** contacts the trackers already listed.
- **Settings → Torrents** also controls upload speed, seeding limits, the incoming port, UPnP, DHT, and uTP.
- DasIDM checks completed torrents on startup and periodically while running, including in the tray. If a selected file is missing or shorter than expected, DasIDM verifies the pieces on disk and downloads the missing or damaged pieces when peers are available.
- Open a torrent and select **Recheck files** to verify its pieces immediately, even if the files have the expected size. A paused torrent stays paused until you resume it.

## Files and media

| Task | How to do it |
| --- | --- |
| Monitor a large file | Press **P** to see the byte range, speed, and progress of each connection. When a connection finishes early, it can take over part of the remaining work. |
| Manage bandwidth | Set the speed limit, simultaneous downloads, and up to 32 connections per file in **Settings**. |
| Start a download now | Select **Force start** in a queued, paused or failed file or media download's actions. It starts even when all download slots are full and reuses partial data when the source supports resuming. |
| Save video or audio | Paste a supported video page link. Choose a resolution or audio only. On first use, DasIDM asks before fetching yt-dlp, FFmpeg, and Deno and checks the publishers’ SHA-256 lists. |
| Find music to buy | Paste a Spotify or Amazon Music share link to look up the track and search download stores. |
| Convert local music | Choose **Add URL → Convert music** or drop files onto the window. Export MP3, AAC, Opus, Ogg, ALAC, FLAC, or WAV and keep your originals. |
| Locate a file | Select a download and click **Show in folder** or the path in the bottom bar. |

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| **Ctrl+N** / **Ctrl+V** | Open Add URL / paste a copied link |
| **Ctrl+F** / **↑ ↓** | Search / move through downloads |
| **Space** | Pause, resume, or retry the selected download |
| **Enter** | Confirm a download or open a completed file |
| **P** / **Esc** | Open parts or torrent details / return to the list |
| **Shift+F10** | Open the selected download’s actions |
| **Delete** / **Shift+Delete** | Remove from the list / request deletion from disk |

## Help and privacy

If a link expires, get a fresh link from the original site. For recurring problems, check the [Windows and Firefox fix history](docs/fix-history.md) or [open an issue](https://github.com/ApurvDas/dasidm/issues). To uninstall, use **Windows Settings → Apps → Installed apps → DasIDM**. Downloaded files stay in their folders.

DasIDM has no account, ads, or telemetry. The Firefox add-on communicates with the desktop app on the same PC. The [privacy guide](PRIVACY.md) explains what goes to download sites, GitHub, and BitTorrent peers.

## For developers

### Build from source

Use the Rust MSVC toolchain, Node.js 22.12 or later, and WebView2 on Windows. DasIDM uses Rust for downloads, Tauri 2 for the desktop shell, and Svelte 5 for the interface.

```powershell
cd app
npm ci
npx tauri dev                 # run with hot reload
npx tauri build               # installer in target/release/bundle/nsis
npx tauri build --no-bundle   # just target/release/dasidm.exe
```

`npm run dev` serves a browser preview with sample data. Append `?welcome` for the tour, `?startup` for the launch screen, or `?chrome&select=a2&parts` to inspect a download’s connections.

### Tests

From the repository root, run

```powershell
npm ci --prefix app
npm test --prefix app          # Playwright and axe using Microsoft Edge
cargo test --workspace --locked
cargo test -p librqbit-tracker-comms --lib automatic_tests
npm ci --prefix extension
npm test --prefix extension    # the add-on's capture rules
npm run lint --prefix extension  # Mozilla's add-on checker
```

### The Firefox add-on

`extension/firefox` is plain JavaScript with no build step. `DasIDM.exe` is its own native messaging host: Firefox starts it, and it relays each message over a named pipe that only your Windows account can reach (no network port) to the running DasIDM, starting it in the tray if needed. DasIDM registers this on every start (`%LOCALAPPDATA%\DasIDM\browser` and `HKCU\Software\Mozilla\NativeMessagingHosts\dev.dasidm.host`) and unpacks the add-on there. Settings → Firefox shows the state, opens that folder and repairs it.

To try a development copy: Firefox → `about:debugging` → This Firefox → Load Temporary Add-on… → `manifest.json` in that folder. `extension\sign.ps1` signs it with your own addons.mozilla.org API key (it asks in the terminal and never saves the key).

### Layout

```
crates/das-engine   download engine (no UI, no database)
crates/das-core     manager: SQLite, queue, categories, settings, video, torrents, music, convert
crates/das-torrent  BitTorrent session on librqbit (patched copy in third_party/)
app/src-tauri       Tauri shell: commands, tray, Mica window, Firefox helper
app/src             Svelte UI
extension/firefox   Firefox add-on
```

Your downloads list and settings live in `%APPDATA%\dev.dasidm.app`. Use `dasidm.exe --background` to start in the tray or `dasidm.exe https://example.com/file.iso` to pass a link to the app.

### Contributing

Issues and pull requests are welcome. Work goes on a branch, one commit per step with tests passing, and commit messages follow Conventional Commits (`feat:`, `fix:`, `docs:`…).

## Licence

Apache License 2.0; see [LICENSE](LICENSE) and [NOTICE](NOTICE). DasIDM was written from scratch, inspired by the feature set of [Prism Download Manager](https://github.com/FortoGraphy/prism-download-manager). It is not affiliated with Internet Download Manager or Tonec Inc.
