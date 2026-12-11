# DasIDM

A free, fast download manager for Windows 10 and 11. It fetches each file over many connections at once, pauses and resumes, downloads videos and music from websites, handles torrents, and catches the files you download in Firefox. No account, no ads, no tracking.

![The DasIDM window: a departures board of active downloads, the list with each download's pieces filling, and the selected download's pass](docs/screenshots/main.png)

**[Download DasIDM for Windows](https://github.com/ApurvDas/dasidm/releases/latest)** · **[Firefox add-on](https://addons.mozilla.org/firefox/addon/9c9e5ee628b94892b981/)**

## Get started

### 1. Install DasIDM
1. Open the **[latest release](https://github.com/ApurvDas/dasidm/releases/latest)**. Under **Assets**, click **`DasIDM_<version>_x64-setup.exe`** to download it.
2. Run it. It installs for your Windows user only, so it doesn't need admin rights.
3. If Windows says **"Windows protected your PC"**, click **More info → Run anyway**. The installer isn't code-signed yet; its SHA-256 is listed in `SHA256SUMS.txt` on the release page if you want to check it.

DasIDM opens with a short welcome tour.

### 2. Download your first file
1. Copy a download link, for example by right-clicking a link in your browser and choosing **Copy link**.
2. In DasIDM, press **Ctrl+V** (or click **Add URL**).
3. Check the file name and folder, then press **Enter**.

Files go to your **Downloads** folder, sorted into folders by type. You can change that in **Settings**.

### 3. Add the Firefox add-on (optional)
With the add-on, files you download in Firefox go to DasIDM by themselves.
1. Start DasIDM at least once; it sets up the connection to Firefox.
2. In **Firefox**, open **[DasIDM on Firefox Add-ons](https://addons.mozilla.org/firefox/addon/9c9e5ee628b94892b981/)** and click **Add to Firefox**, then **Add**. In DasIDM, **Settings → Get the Firefox add-on** opens the same page in Firefox.
3. Download any file in Firefox: DasIDM comes up with it, ready to go. Press **Enter** to start.

> Install the add-on only from that page. The green **Code → Download ZIP** button here gives you DasIDM's source code, not the add-on, and Firefox says it "appears to be corrupt".

## Everyday use

| To… | Do this |
|---|---|
| Download a file | Copy its link, press **Ctrl+V** in DasIDM, press **Enter** |
| Download a video or music | Paste the link of the video page (YouTube and many other sites) and pick the quality, or sound only. The first time, DasIDM asks before it fetches the free tools it needs |
| Download a torrent | Paste a magnet link, or open or drop a `.torrent` file, then tick the files you want |
| Find where to buy music | Paste a Spotify or Amazon Music share link: DasIDM shows the track and searches stores that sell it as a download (MP3, FLAC, hi-res). It doesn't download from streaming services |
| Convert music you own | **Add URL → Convert music…**, or drop music files on the window: MP3, AAC, Opus, Ogg, ALAC, FLAC or WAV. Your originals are never changed |
| Pause or resume | Select it and press **Space**, or right-click it |
| Keep one download in Firefox | **Alt+click** the link |
| Send a link Firefox would just show (PDF, video) | Right-click the link → **Download with DasIDM** |
| Find a downloaded file | Select it: the bottom bar shows its folder; click it to open the folder |

Closing the window doesn't stop downloads: DasIDM keeps going in the tray, by the clock. Click its icon to come back.

Keyboard: `Ctrl+V` add a copied link · `Ctrl+N` add · `Space` pause or resume · `Enter` open · `P` parts or torrent view · `Del` remove · `Shift+Del` delete from PC · `Shift+F10` actions · `Ctrl+F` search · `↑ ↓` move.

## If something doesn't work

- **The Firefox add-on says "Not connected".** Start DasIDM once, then click **Retry** in the add-on's popup. If it still says so, open DasIDM's **Settings → Firefox → Repair**.
- **A Firefox download didn't go to DasIDM.** Click the DasIDM button in Firefox's toolbar: **Recent downloads** shows where each one went and why. Files Firefox shows itself (PDFs, videos, pictures) stay in Firefox unless the site sends them as a download; right-click the link → **Download with DasIDM** for those.
- **"This add-on could not be installed because it appears to be corrupt".** That's a ZIP from GitHub, not the add-on. Install it from [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/9c9e5ee628b94892b981/).
- **Windows SmartScreen blocks the installer.** Click **More info → Run anyway** (the installer isn't code-signed yet).
- **A download fails.** Select it and press **Space** to try again, or right-click it → **Start over**. Some links work only once or expire. If that happens, download it again from the site.
- **Uninstall.** Windows **Settings → Apps → Installed apps → DasIDM → Uninstall**. Your downloaded files stay where they are.

See the [Windows and Firefox fix history](docs/fix-history.md) for symptoms, fixes, and verification. Found a bug? [Open an issue](https://github.com/ApurvDas/dasidm/issues).

## What it does

**Files.** 1 to 32 connections per file with work stealing: an idle connection takes half of the biggest remaining range, so every line stays busy until the last byte. Lines that stall or crawl near the end are replaced. Pause, resume and crash safety: progress is saved every 2 seconds and checked against the server's ETag and Last-Modified when you resume. Retries with backoff, a global live speed limit, a queue with "N at once", and file types sorted into folders. A link that turns out to be a web page asks before saving it.

**Video and music** from YouTube and the other sites yt-dlp reads. A quality picker shows every resolution as "MP4 · H.264 · plays everywhere" or best quality (VP9/AV1), and sound-only as M4A, MP3 320, Opus or FLAC. Playlists, titles, artists and cover art are embedded. The tools (yt-dlp, FFmpeg, Deno) are downloaded once, only after you agree, from their publishers' GitHub releases, and each file is checked against the publisher's SHA-256 list before use.

**Torrents.** Magnet links, .torrent links and files. See the folders and files before adding, pick what to fetch, and watch each file fill while it loads. qBittorrent-style trackers you can edit while it runs: each tracker's status, seeds, peers and next announce; add, edit, remove, Ask all now. A piece map; seeding to a ratio or time limit; upload limit, port, UPnP, DHT and uTP settings; uploads held back while you download so downloads keep their speed.

**Music links and converter.** A Spotify or Amazon Music share link shows the track or album and searches Bandcamp, Qobuz and HDtracks, which sell downloads in the quality you choose. Music you own converts to MP3, AAC, Opus, Ogg Vorbis, ALAC, FLAC (including 16-bit, high-quality resampling with dither) or WAV, with tags and cover art kept.

**Firefox.** Files you download in Firefox open in DasIDM's Add sheet, with the site's cookie and referrer so files behind a login work. Several at once each get their own sheet in turn. Firefox lets go of a download only once DasIDM has it; if DasIDM can't take it, Firefox simply keeps it.

**The window.** A "Gate Board" design on Windows 11 Mica glass:
- a departures board of active downloads ranked by finish time;
- a list where each download's bar is cut into its pieces, each filling on its own, with the percentage beside it;
- a boarding-pass view of the selected download with a live map of every connection.

Right-click any download to open, pause, resume, start or stop seeding, show in folder, copy its link, remove it from the list, or delete it from the PC (which asks first). Closing the window unloads it completely; downloads continue in the tray at a few megabytes of RAM.

From the command line (also hands links to a running DasIDM): `dasidm.exe https://example.com/file.iso`, or `dasidm.exe --background` to start in the tray.

## Privacy

No account, no telemetry, no ads. The add-on talks only to DasIDM on the same PC. See [PRIVACY.md](PRIVACY.md).

## For developers

### Build from source

Requirements: Rust (MSVC toolchain), Node 20+, WebView2 (built into Windows 11). Written in Rust (engine and core), Tauri 2 (shell) and Svelte 5 (UI).

```powershell
cd app
npm install
npx tauri dev                 # run with hot reload
npx tauri build               # installer in target/release/bundle/nsis
npx tauri build --no-bundle   # just target/release/dasidm.exe
```

`npm run dev` alone serves the UI in a normal browser with sample data (no Rust needed), for design work. `?welcome` there shows the first-start tour.

Tests:

```powershell
cargo test --workspace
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

Your downloads list and settings live in `%APPDATA%\dev.dasidm.app`.

### Contributing

Issues and pull requests are welcome. Work goes on a branch, one commit per step with tests passing, and commit messages follow Conventional Commits (`feat:`, `fix:`, `docs:`…).

## Licence

Apache License 2.0; see [LICENSE](LICENSE) and [NOTICE](NOTICE). DasIDM was written from scratch, inspired by the feature set of [Prism Download Manager](https://github.com/FortoGraphy/prism-download-manager). It is not affiliated with Internet Download Manager or Tonec Inc.
