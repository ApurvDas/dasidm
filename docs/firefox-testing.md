# Firefox download tests

13 December 2026 · Windows · Firefox 162.0 · DasIDM 0.8.0

## 0.4.4 icon update

Version 0.4.4 brings the desktop app's orange logo to the Firefox toolbar, popup and add-on icon. The Mozilla-signed unlisted build passed all 19 browser cases again. Firefox loaded it as a permanent extension, and the popup displayed the new icon.

## 0.4.3 verification

The packaged 0.4.3 extension passed **19 of 19 cases in each of two fresh Firefox profiles**. Both profiles ran concurrently. The 12 JavaScript unit tests passed, and Mozilla's linter reported zero errors, warnings or notices. The test XPI and the ZIP built by Mozilla's web-ext contained the same ten files with identical bytes. This verifies the build before signing.

Mozilla signed the unlisted 0.4.3 package on 13 December 2026. Firefox accepted the signed XPI as a permanent extension in a fresh test profile, and all 19 cases passed again. The signed package has the same manifest values, permissions and add-on ID. Its scripts, styles, HTML and icons match the tested build byte for byte. The six Windows native helper tests also passed.

Signed file `9c9e5ee628b94892b981-0.4.3.xpi` has SHA-256 `f03769b2f576b364a701d0d3895f546db9b23ba3ed66afb50a34300c65c7be89`.

| Check | Result |
| --- | --- |
| 13 original cases below | All passed, including refusal, retry and minimum size |
| Redirect followed by a refusal | One handoff and an intact Firefox save |
| Two distinct URLs, one refused | One handoff per link, one Firefox file |
| Same URL, one accepted and one refused | Two handoffs, one Firefox file |
| Same URL, both accepted | Two handoffs, no Firefox files |
| Same URL, both refused | Two handoffs, two intact Firefox files |
| Same URL, both below the 2 MiB minimum | No handoffs, two intact Firefox files |

The server waits for two requests before responding to either. Initially Firefox serialized requests to the same URL and the overlap check timed out. Disabling memory and disk caching in the test profiles let those requests reach the server together. Each Firefox save was compared against all 1,048,576 expected bytes. The installed Windows helper communicated with a controlled receiver so it could accept and refuse simultaneous requests deterministically.

The background script tracks one Firefox save per response by request ID. Firefox's later download event has no request ID, so it consumes one matching decision by URL, private browsing state and container when available. This can only leave a file in Firefox. Successful requests create no such record. A new header handoff always runs independently. A separate download with the same URL and context that arrives without a header event could consume a pending decision. Unmatched decisions expire after 30 seconds and the map is capped at 512 entries.

For downloads seen only after Firefox starts saving, the extension leaves the original running until DasIDM accepts. If Firefox already finished by then, the completed copy stays on disk. The tests simulate out-of-order replies, container separation, private window separation and late acceptance in JavaScript.

## Earlier results on 0.4.1 and 0.4.2

The active Firefox add-on on this PC was signed 0.4.1. The local 0.4.2 build was unsigned. A normal first click on a local attachment worked with the installed desktop app both minimized and fully closed. Each click brought up **Add a download** with **From Firefox** and the correct link. The server saw DasIDM probe the file. These two tests stopped at the confirmation dialog to avoid adding test files to the user's queue.

A separate test controlled whether the desktop accepted the link. Firefox sometimes lost the download when the desktop declined it. This reproduces the reported symptom under specific conditions. The original site and its response are unknown.

| Browser action | Signed 0.4.1 | Local 0.4.2 | Experiment |
| --- | --- | --- | --- |
| Direct attachment, redirect, script-created link, new tab | Pass | Pass | Pass |
| Same download link twice, both accepted | Pass | Pass | Pass |
| Accept a link, then decline the same link within 30 seconds | Canceled and erased | Duplicate attempt, save unreliable | Pass |
| Decline the first click on a different attachment | Duplicate attempt, save unreliable | Duplicate attempt, save unreliable | Pass |
| POST attachment saved by Firefox and ordinary HTML page opened | Pass | Pass | Pass |
| Grab downloads switched off | Pass | Pass | Pass |
| 1 MiB file with a verified 2 MiB minimum | Captured incorrectly | Captured incorrectly | Pass |
| **Checks passed with popup tests** | **10/13** | **10/13** | **13/13** |

**Workaround.** In the DasIDM Firefox popup, switch **Grab downloads** off, then click the link again. Firefox saved the complete 1 MiB fixture with capture off. Turn the switch back on to resume capture. For a direct file link, another option is to paste the URL into DasIDM's Add URL dialog.

## What failed

- On 0.4.1, a successful handoff marks the URL as taken for 30 seconds. When the next handoff failed, Firefox reported `interrupted`, then `USER_CANCELED`, then an erase event. The file was absent. No user canceled the download.
- Both versions can ask twice for one click. After `webRequest.onHeadersReceived` lets a declined request proceed, `downloads.onCreated` pauses Firefox and tries the same link again. A second refusal leads to a resume call. Some runs recovered, others ended with `USER_CANCELED` and no file. The popup can say Firefox took over even if no file was saved.
- The server supplied a content length of 1,048,576 bytes. After the size filter left the file to Firefox, the download observer saw `totalBytes: -1`. The add-on treats an unknown size as eligible and took the file anyway. Reloading the popup confirmed that the 2 MiB setting persisted.
- A disposable variant of 0.4.2 skipped the next interception for a URL declined or excluded by size in the last five seconds. Both refusal cases produced a single call and a byte-for-byte match. This was a diagnostic experiment only. A URL alone cannot disambiguate concurrent downloads of the same file. Before shipping a fix, test simultaneous requests, redirects and separate browsing contexts.

The original six extension unit tests and the native helper's six tests passed. The old unit test checked a resume call. The browser test also checks the outcome on disk.

## Reproducing the checks

Use Windows with Firefox, Node.js, Python, the installed DasIDM native host at its default per-user location and a trusted DasIDM XPI. Tests used Selenium 4.55.0 and geckodriver 0.37.1. Set `GECKODRIVER` to the executable path if Selenium Manager cannot locate it. From the repository root with the extension dependencies installed, run

```powershell
npm test --prefix extension
npm run lint --prefix extension
npm run pack --prefix extension
cargo test -p dasidm --locked browser_host::tests
python -m pip install selenium==4.55.0
python extension/tests/firefox_handoff.py extension/dist/dasidm-firefox.xpi --popup
```

Pass a different XPI path to compare packages. The optional `--popup` flag enables geckodriver's system access in the disposable test session to open the extension's own settings page. It adds the capture switch and minimum size cases. Use it only with trusted packages.

The [test runner](../extension/tests/firefox_handoff.py) creates a fresh headless profile, a local HTTP site, a download observer and a temporary save directory. The [test receiver](../extension/tests/receiver.cjs) answers on a unique Windows pipe selected through the child process environment. The installed helper handles real Firefox messages. A ping checks isolation before the clicks. No registry or personal Firefox settings are changed.

Success requires one native message per eligible click, no Firefox copy on acceptance in the fixtures, and exact file contents for browser saves. A failed case returns a nonzero exit status. Alt-click was inconclusive in headless Firefox. Live private windows, site-specific authentication and transfers through the real desktop queue were outside this run.
