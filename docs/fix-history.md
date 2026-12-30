# Windows and Firefox fix history

Updated 30 December 2026.

## 0.8.5 Recheck torrent files on demand

**Recheck files** in the torrent header verifies the pieces on disk. Completed and active torrents fetch the pieces they need when peers are available. Paused torrents update their verified progress and remain paused.

The torrent tests check that a same-size file with damaged contents is repaired and that verification keeps paused torrents paused. The desktop test checks the button and its busy state at the minimum window size. All 65 Rust tests and 29 desktop UI tests passed for this release.

## 0.8.4 Recover missing torrent files

Completed torrents are checked at startup and periodically while DasIDM runs. A missing or shortened selected file triggers a full piece check, and the torrent resumes downloading the pieces it needs. The torrent keeps its file selection and trackers. Verified pieces are reused, and a torrent that had stopped seeding stays stopped after recovery.

Loopback swarm tests cover a file deleted while seeding and a missing selected file at startup. The tests compare the recovered bytes and check that the intact file, skipped file selection and stopped-seeding state are preserved.

## 0.8.3 Force start

Use **Force start** on a queued, paused or failed file or media download to start it when the normal slots are full. Other downloads keep running and the saved concurrency limit stays in effect for automatic starts. Force start uses the existing resume data, bandwidth settings and pause controls. It applies to the current start. Torrents and local conversions use their own scheduling.

A local HTTP test fills the only normal slot, force-starts a later item, pauses it, then starts it again from the saved progress. The test compares every byte of the completed file.

## 0.8.2 sidebar selection

Switching from Torrents to a status filter could leave both sidebar items highlighted and restrict the new view to torrents. The sidebar now selects the new filter and clears the Torrents shortcut. Settings temporarily takes the active highlight and restores the previous filter when closed. The queue's File type menu still lets users combine a category with a status.

The UI regression test switches between Torrents, Settings, Active and All, and checks which rows and highlights are visible.

## 0.8.1 desktop performance

The queue reuses status counts, uses a single locale-aware filename comparator and reranks only while multiple downloads can overtake each other. Live snapshots update individual rows. The parts view uses browser animations and retains reduced-motion support. Torrent views keep the last file tree when a refresh returns the same data.

The tray keeps tracking downloads and writing resume checkpoints while skipping display-only work. When idle, the manager waits for a job notification or its next maintenance pass. Torrent status reads omit per-file progress unless the file list requests it.

The benchmark used production UI bundles in Edge on the same Windows machine. Each result is the median of three runs with 5,000 synthetic items. Startup here measures when the queue first renders in the browser. The heap figures measure the JavaScript heap after garbage collection.

| Measurement | 0.8.0 | 0.8.1 |
| --- | ---: | ---: |
| JavaScript heap | 11.32 MiB | 4.87 MiB |
| First queue render | 318 ms | 176 ms |
| Sort by filename | 432 ms | 29.7 ms |
| Process 120 measured progress updates for eight transfers | 828 ms | 69 ms |
| Idle queue ranking timers | 1 | 0 |
| Main JavaScript bundle | 227.63 kB | 198.86 kB |

To repeat the browser benchmark, run `npm run build` from `app`, then `node tests/queue-benchmark.mjs`. Pass a different build directory as the first argument to run the same benchmark against another build.

All 63 Rust tests and 26 UI tests passed. Svelte reported zero errors and warnings. The tray regression test verified job wake-up, history, restored live parts and exact downloaded bytes. The release executable also relayed Firefox ping and download messages through an isolated test pipe. Windows installer SHA-256 is `7c93e31ab0cec63da73ddfb3f975f22b24d65998e373501b0d604b4576c37e1d`.

## 0.8.0 interface regression checks

The first grid could grow beyond the available height, putting file actions and the tracker editor outside the window. The workspace now constrains the scrollable list. Layout tests check the dock, tracker controls, Add URL and Parts at the minimum window size and two larger sizes.

The Add URL dialog previously treated Enter on a focused button as an instruction to download immediately. Buttons now keep their own actions. The Firefox queue test activates Add paused with Enter and checks for Resume.

The live connection map initialized the part counter through a chained assignment. The first update could use an object outside Svelte’s reactive state. The map now reads that object back before assigning numbers. A regression test checks all eight initial connection labels.

The accessibility pass corrected shortcut contrast, the name of the sound toggle and invalid table roles on standalone column headings. See the [verification record](design/0.8.0-testing.md).

| Issue | Fix | Status |
| --- | --- | --- |
| Setup from a completed torrent reports that its folder is in use | DasIDM 0.6.4 | Included in the locally installed 0.6.5 |
| Firefox download never starts when DasIDM is fully closed | DasIDM 0.6.5 | Installed locally and confirmed by the user in Firefox |
| Lost retries, failed fallback and ignored file-size limits | Firefox add-on 0.4.3 | Mozilla signed the unlisted build. [All 19 Firefox cases passed](firefox-testing.md) before and after signing, including simultaneous downloads. |

## A completed torrent keeps its setup folder locked

DasIDM kept writable file handles open after a torrent finished, including while seeding. Windows could then reject an installer's request for exclusive file access or a folder rename with a sharing violation.

Starting with 0.6.4, the torrent engine releases cached file handles when the selected download finishes, including when it restores a completed torrent after restart. Seeding opens files only for each read.

The Windows regression test reproduced error 32 before the fix. After the fix it opened the completed files exclusively and renamed their folder, both immediately after completion and after restarting the session. A second peer downloaded the files from DasIDM and matched the original bytes. The full Rust workspace test suite passed. [Torrent swarm regression test](../crates/das-torrent/tests/swarm.rs)

## Firefox cannot hand off a download when DasIDM is fully closed

The user reported that clicking a download in Firefox left it waiting, especially when DasIDM was closed. The native helper started the desktop app inside the same Windows job that Firefox uses to manage the helper. When Firefox cleaned up the job, it could close DasIDM just after the desktop accepted the link. [Mozilla's native messaging documentation](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Native_messaging#closing_the_native_app)

Starting with 0.6.5, the helper starts the desktop outside that Windows job and keeps the browser's messaging streams with the helper. The installed Firefox add-on works with this desktop fix. With capture enabled, a qualifying download opens DasIDM's **Add URL** sheet. Press **Enter** or click **Download** to start the transfer.

A Windows test reproduced the failure in 0.6.4. Version 0.6.5 accepted the same handoff from a fully stopped state and still answered after the test closed the helper's job. All six native helper tests passed, and the user confirmed automatic launch worked in Firefox after updating. [Native helper implementation](../app/src-tauri/src/browser_host.rs)

## Retrying the same Firefox link can discard a new download

The add-on remembered a URL for 30 seconds after a successful handoff. It could treat a new download of that URL as a duplicate, then cancel and erase the new Firefox download without asking DasIDM to accept it.

The 0.4.2 source removes that URL-based shortcut. Firefox cancels a download only after DasIDM accepts that attempt. If the helper is unavailable and Firefox was paused for the handoff, the add-on asks Firefox to resume.

The regression test simulates a successful first handoff followed by a retry of the same URL when DasIDM is unavailable. It reproduced the cancellation on 0.4.1 and verified that the patched add-on calls Firefox's resume API for the retry. All six extension tests passed, and Mozilla's linter reported zero warnings and errors. The local 0.4.2 package is unsigned. [Add-on regression test](../extension/firefox/rules.test.mjs)

## Firefox can lose a download after DasIDM declines it

On 13 December 2026, Firefox 162.0 reproduced another failure on both 0.4.1 and 0.4.2. A single click can trigger a handoff when response headers arrive and another when Firefox creates the download. The second attempt can interrupt Firefox's save. Calling resume did not reliably restore the file. The [Windows browser test](../extension/tests/firefox_handoff.py) checks the saved bytes and counts handoffs. See the [test report](firefox-testing.md) for results and remaining work.

Version 0.4.3 preserves the decision to let Firefox save each refused file. The second event consumes that decision once. Downloads seen only by the download listener keep running until DasIDM accepts, so a refusal never depends on resuming the file.

## Firefox ignores a minimum size after checking the response

Firefox could report an unknown size at download creation even after the server supplied a known length. Version 0.4.3 preserves the earlier size exclusion. With the threshold set to 2 MiB, Firefox saved both concurrent 1 MiB files and DasIDM received neither.
