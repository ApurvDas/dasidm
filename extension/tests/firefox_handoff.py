"""Windows integration check for a DasIDM Firefox XPI. See docs/firefox-testing.md."""
import http.server
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import threading
import time
import uuid
import zipfile

from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.firefox.service import Service
from selenium.webdriver.support.ui import WebDriverWait

HERE = Path(__file__).resolve().parent
ADDON = "dasidm@dasidm.local"
PAYLOAD = bytes(range(256)) * 4096
INDEX = b"""<!doctype html><title>DasIDM test</title>
<a id="direct" href="/direct.bin">Attachment</a>
<a id="redirect" href="/redirect">Redirect</a>
<a id="repeat" href="/repeat.bin" download="repeat.bin">Download attribute</a>
<a id="retry" href="/retry.bin" download="retry.bin">Retry</a>
<a id="fallback" href="/fallback.bin">Fallback</a>
<a id="redirectfallback" href="/redirectfallback">Redirect fallback</a>
<a id="off" href="/off.bin">Capture disabled</a>
<a id="small" href="/small.bin">Below minimum size</a>
<a id="blank" target="_blank" href="/blank.bin">New tab</a>
<a id="page" href="/page">Web page</a>
<button id="script" onclick="const a=document.createElement('a');
a.href='/script.bin';a.download='script.bin';a.click()">Script</button>
<form method="post" action="/form.bin"><button id="post">Submit</button></form>"""


class Site(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        if self.path == "/observe":
            size = int(self.headers["Content-Length"])
            print("  Firefox " + self.rfile.read(size).decode()[:320])
            self.send_response(204)
            self.end_headers()
        elif self.path == "/form.bin":
            self.do_GET()
        else:
            self.send_error(404)

    def do_GET(self):
        name = self.path.split("?")[0].strip("/")
        if name in ("redirect", "redirectfallback"):
            self.send_response(302)
            self.send_header("Location", "/redirected.bin" if name == "redirect" else "/redirectedfallback.bin")
            self.end_headers()
            return
        if not name or name == "page":
            body = INDEX if not name else b"<title>View in Firefox</title>"
            self.send_response(200)
            self.send_header("Content-Type", "text/html")
        elif name.endswith(".bin") and name[:-4].isalpha():
            if name in ("shared.bin", "parallel.bin", "refused.bin", "twice.bin", "tiny.bin", "accepted.bin"):
                # Do not send headers until both requests are actually in flight.
                try:
                    self.server.pair.wait(timeout=8)
                except threading.BrokenBarrierError:
                    print("FAIL overlap timeout", name)
                    self.send_error(503)
                    return
            # Firefox can issue a range request when the add-on resumes a download.
            partial = self.headers.get("Range")
            start = int(partial[6:].split("-")[0]) if partial else 0
            body = PAYLOAD[start:]
            self.send_response(206 if partial else 200)
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("ETag", '"dasidm-test"')
            if partial:
                self.send_header("Content-Range", f"bytes {start}-{len(PAYLOAD)-1}/{len(PAYLOAD)}")
            self.send_header("Content-Type", "application/octet-stream")
            if name not in ("script.bin", "repeat.bin", "retry.bin"):
                self.send_header("Content-Disposition", f'attachment; filename="{name}"')
        else:
            self.send_error(404)
            return
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            for i in range(0, len(body), 32768):
                self.wfile.write(body[i:i+32768])
                time.sleep(0.015)
        except ConnectionError:
            pass  # Expected when the extension accepts a transfer.


def observe(driver, directory, origin):
    """Log cancellations and erasures even if the downloads panel hides them."""
    observer = directory / "observer.xpi"
    with zipfile.ZipFile(observer, "w") as package:
        package.writestr("manifest.json", json.dumps({
            "manifest_version": 2, "name": "DasIDM test file states", "version": "1.0",
            "permissions": ["downloads", "http://127.0.0.1/*"],
            "background": {"scripts": ["watch.js"]},
        }))
        package.writestr("watch.js", "const url=" + json.dumps(origin + "/observe") + ";\n" + """
            const report = d => fetch(url, {method: 'POST', body: JSON.stringify(d)});
            browser.downloads.onCreated.addListener(({id,url,state,totalBytes}) =>
              report({id,name:new URL(url).pathname,state,totalBytes}));
            browser.downloads.onChanged.addListener(({id,paused,state,error}) =>
              report({id,paused,state,error}));
            browser.downloads.onErased.addListener(id => report({id,erased:true}));
        """)
    driver.install_web_extension(path=str(observer), permanent=False)


def check(driver, directory, log, origin, popup):
    def events():
        return [json.loads(line) for line in log.read_text().splitlines() if line]

    def saved():
        return {f.name for f in directory.glob("*.bin")}

    failures = []
    wait = WebDriverWait(driver, 10)
    home = driver.current_window_handle

    def configure(enabled, minimum):
        driver.get(popup)
        wait.until(lambda p: p.current_url == popup and
                   "test-receiver" in p.find_element(By.ID, "state").text)
        toggle = driver.find_element(By.ID, "enabled")
        if toggle.is_selected() != enabled:
            toggle.click()
        field = driver.find_element(By.ID, "minMb")
        field.click()
        field.clear()
        field.send_keys(str(minimum))
        field.send_keys(Keys.TAB)
        time.sleep(0.5)
        driver.get(popup + "?verify")
        wait.until(lambda p: p.current_url == popup + "?verify" and
                   "test-receiver" in p.find_element(By.ID, "state").text)
        saved_enabled = driver.find_element(By.ID, "enabled").is_selected()
        saved_min = driver.find_element(By.ID, "minMb").get_property("value")
        print(f"  Popup capture={saved_enabled} minimum={saved_min}")
        if saved_enabled != enabled or saved_min != str(minimum):
            raise RuntimeError("Popup did not persist the requested settings")

    # Each accepted click must have exactly one handoff and no Firefox copy.
    # A refusal must result in one complete file, without a second handoff.
    for button, filename, accepted in [
        ("direct", "direct.bin", True),
        ("redirect", "redirected.bin", True),
        ("repeat", "repeat.bin", True),
        ("repeat", "repeat.bin", True),
        ("script", "script.bin", True),
        ("retry", "retry.bin", True),
        ("retry", "retry.bin", False),
        ("fallback", "fallback.bin", False),
        ("redirectfallback", "redirectedfallback.bin", False),
        ("post", "form.bin", None),
        ("page", None, None),
        *([("off", "off.bin", None), ("small", "small.bin", None)] if popup else []),
        ("blank", "blank.bin", True),
    ]:
        driver.switch_to.window(home)
        if button == "off":
            configure(False, 0)
        elif button == "small":
            configure(True, 2)
        elif button == "blank" and popup:
            configure(True, 0)
        target = origin + "/?case=" + str(time.time_ns())
        driver.get(target)
        wait.until(lambda p: p.current_url == target and
                   p.execute_script("return document.readyState") == "complete")
        offset, previous = len(events()), saved()
        driver.find_element(By.ID, button).click()
        if button == "page":
            wait.until(lambda p: p.title == "View in Firefox")
        expect_file = filename is not None and not accepted
        if expect_file:
            deadline = time.monotonic() + 5
            while time.monotonic() < deadline:
                try:
                    if (directory / filename).read_bytes() == PAYLOAD:
                        break
                except OSError:
                    pass
                time.sleep(0.1)
        elif accepted:
            deadline = time.monotonic() + 5
            while len(events()) == offset and time.monotonic() < deadline:
                time.sleep(0.1)
        time.sleep(0.8)  # Let late Firefox saves or duplicate handoffs surface.
        calls, files = events()[offset:], saved() - previous
        expected = [] if accepted is None else [[filename, accepted]]
        errors = []
        if calls != expected:
            errors.append(f"expected native calls {expected}")
        if files != ({filename} if expect_file else set()):
            errors.append("missing or unexpected Firefox file")
        elif expect_file and (directory / filename).read_bytes() != PAYLOAD:
            errors.append("incorrect bytes")
        if errors:
            failures.append(button)
        print("FAIL" if errors else "PASS", button, "calls", calls, "saved", sorted(files), *errors)

    pairs = [
        ("different URLs", ["parallel.bin", "refused.bin"], [True, False]),
        ("same URL, mixed replies", ["shared.bin"] * 2, [True, False]),
        ("same URL, both accepted", ["accepted.bin"] * 2, [True, True]),
        ("same URL, both declined", ["twice.bin"] * 2, [False, False]),
    ]
    if popup:
        pairs.append(("same URL, below minimum", ["tiny.bin"] * 2, [None, None]))
    for label, names, replies in pairs:
        driver.switch_to.window(home)
        if replies == [None, None]:
            configure(True, 2)
        target = origin + "/?parallel=" + str(time.time_ns())
        driver.get(target)
        wait.until(lambda p: p.current_url == target and
                   p.execute_script("return document.readyState") == "complete")
        offset, previous = len(events()), saved()
        driver.execute_script("""
            for (const name of arguments[0]) {
                const frame = document.createElement('iframe');
                frame.src = '/' + name;
                document.body.append(frame);
            }
        """, names)
        expected = sorted([n, r] for n, r in zip(names, replies) if r is not None)
        wanted = sorted(n for n, r in zip(names, replies) if not r)
        deadline = time.monotonic() + 12
        while time.monotonic() < deadline:
            files = saved() - previous
            try:
                if (len(events()) - offset >= len(expected) and len(files) >= len(wanted)
                        and all((directory / f).read_bytes() == PAYLOAD for f in files)):
                    break
            except OSError:
                pass
            time.sleep(0.1)
        time.sleep(1)
        calls, files = sorted(events()[offset:]), sorted(saved() - previous)
        # Firefox appends a number for the second copy of the same attachment.
        ok = (calls == expected and len(files) == len(wanted) and
              all(f.startswith(Path(n).stem) and (directory / f).read_bytes() == PAYLOAD
                  for f, n in zip(files, wanted)))
        if not ok:
            failures.append(label)
        print("PASS" if ok else "FAIL", label, "calls", calls, "saved", files)
    if failures:
        raise SystemExit("Failed cases: " + ", ".join(failures))


def run(directory, xpi, test_popup):
    with zipfile.ZipFile(xpi) as package:
        version = json.loads(package.read("manifest.json"))["version"]
        signed = any(n.startswith("META-INF/") for n in package.namelist())
    print("DasIDM add-on", version, xpi.name)
    pipe = "ffcheck" + uuid.uuid4().hex
    log = directory / "events.ndjson"
    log.touch()
    # Only the test browser and its native helper inherit this unique pipe suffix.
    env = {**os.environ, "USERNAME": pipe}
    opts = webdriver.FirefoxOptions()
    opts.add_argument("-headless")
    opts.add_argument("-no-remote")
    opts.page_load_strategy = "none"
    addon_uuid = str(uuid.uuid4())
    for key, value in {
        "extensions.webextensions.uuids": json.dumps({ADDON: addon_uuid}),
        # Avoid Firefox serializing same-URL channels behind a pending cache entry.
        "browser.cache.disk.enable": False, "browser.cache.memory.enable": False,
        "browser.download.folderList": 2, "browser.download.dir": str(directory),
        "browser.download.useDownloadDir": True, "browser.download.alwaysOpenPanel": False,
        "browser.helperApps.neverAsk.saveToDisk": "application/octet-stream",
        "browser.shell.checkDefaultBrowser": False, "extensions.update.enabled": False,
    }.items():
        opts.set_preference(key, value)
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), Site) as server:
        server.pair = threading.Barrier(2)
        origin = f"http://127.0.0.1:{server.server_port}"
        threading.Thread(target=server.serve_forever, daemon=True).start()
        receiver = subprocess.Popen(
            ["node", str(HERE / "receiver.cjs"), pipe, str(log), origin], stdout=subprocess.PIPE
        )
        try:
            if receiver.stdout.readline().strip() != b"ready":
                raise RuntimeError("Could not start test receiver")
            exe = Path(os.environ["LOCALAPPDATA"]) / "DasIDM" / "dasidm.exe"
            msg = b'{"type":"ping"}'
            reply = subprocess.run(
                [str(exe), "dev.dasidm.host.json", ADDON], env=env, timeout=5,
                input=struct.pack("<I", len(msg)) + msg, stdout=subprocess.PIPE, check=True,
            )
            if json.loads(reply.stdout[4:]).get("version") != "test-receiver":
                raise RuntimeError("Native host is not connected to the test receiver")
            # Firefox restricts WebDriver navigation to moz-extension: popup pages.
            service = Service(executable_path=os.getenv("GECKODRIVER"), env=env,
                              service_args=["--allow-system-access"] if test_popup else [])
            with webdriver.Firefox(options=opts, service=service) as driver:
                print("Firefox", driver.capabilities["browserVersion"])
                driver.install_web_extension(path=str(xpi), permanent=signed)
                observe(driver, directory, origin)
                time.sleep(0.5)
                popup = f"moz-extension://{addon_uuid}/popup.html" if test_popup else None
                check(driver, directory, log, origin, popup)
        finally:
            receiver.terminate()
            receiver.wait()
            server.shutdown()


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("xpi", type=Path, nargs="?", default=HERE.parent / "dist/dasidm-firefox.xpi")
    parser.add_argument("--popup", action="store_true", help="Allow geckodriver system access to test popup controls")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="dasidm-ff-") as temp:
        run(Path(temp), args.xpi.resolve(), args.popup)
