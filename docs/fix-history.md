# Windows and Firefox fix history

Recorded 11 December 2026.

| Issue | Fix | Status |
| --- | --- | --- |
| Setup from a completed torrent reports that its folder is in use | DasIDM 0.6.4 | Included in the locally installed 0.6.5 |
| Firefox download never starts when DasIDM is fully closed | DasIDM 0.6.5 | Installed locally and confirmed by the user in Firefox |
| Retrying the same link can silently cancel the new download | Firefox add-on 0.4.2 | Tested and packaged locally. The package still needs Mozilla signing before it can replace the installed add-on. |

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
