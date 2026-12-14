// node --test extension/firefox
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const R = createRequire(import.meta.url)('./rules.js');
const on = { enabled: true, minMb: 0, privateToo: false };
const ok = (r, s = on) => R.shouldGrab({ url: 'https://example.org/f', method: 'GET', status: 200, ...r }, s);

test('files are grabbed, pages are not', () => {
  assert.equal(ok({ contentType: 'application/x-msdownload' }).grab, true);
  assert.equal(ok({ contentType: 'application/zip' }).grab, true);
  assert.equal(ok({ contentType: 'application/octet-stream' }).grab, true);
  assert.equal(ok({ contentType: 'text/html; charset=utf-8' }).grab, false);
  assert.equal(ok({ contentType: 'application/pdf' }).grab, false);
  assert.equal(ok({ contentType: 'image/png' }).grab, false);
  assert.equal(ok({ contentType: 'video/mp4' }).grab, false);
});

test('anything sent as an attachment is grabbed, even a type Firefox could show', () => {
  assert.equal(ok({ contentType: 'application/pdf', disposition: 'attachment; filename="a.pdf"' }).grab, true);
  assert.equal(ok({ contentType: 'text/html', disposition: 'Attachment' }).grab, true);
  assert.equal(ok({ contentType: 'application/pdf', disposition: 'inline; filename="a.pdf"' }).grab, false);
});

test('Firefox add-ons stay with Firefox, even as attachments', () => {
  assert.equal(ok({ contentType: 'application/x-xpinstall' }).grab, false);
  assert.equal(ok({ contentType: 'application/x-xpinstall', disposition: 'attachment; filename="dasidm-0.3.0.xpi"' }).grab, false);
  assert.equal(ok({ url: 'https://addons.mozilla.org/firefox/downloads/file/1/dasidm-0.3.0.xpi', contentType: 'application/octet-stream' }).grab, false);
  assert.equal(ok({ url: 'https://example.org/xpi-guide.zip', contentType: 'application/zip' }).grab, true);
});

test('switches and limits', () => {
  assert.equal(ok({ contentType: 'application/zip' }, { ...on, enabled: false }).grab, false);
  assert.equal(ok({ contentType: 'application/zip', incognito: true }).grab, false);
  assert.equal(ok({ contentType: 'application/zip', incognito: true }, { ...on, privateToo: true }).grab, true);
  assert.equal(ok({ contentType: 'application/zip', bypassed: true }).grab, false);
  assert.equal(ok({ contentType: 'application/zip', size: 500_000 }, { ...on, minMb: 1 }).grab, false);
  assert.equal(ok({ contentType: 'application/zip', size: 5_000_000 }, { ...on, minMb: 1 }).grab, true);
  assert.equal(ok({ contentType: 'application/zip', size: 0 }, { ...on, minMb: 1 }).grab, true, 'unknown size: grab');
  assert.equal(ok({ contentType: 'application/zip', method: 'POST' }).grab, false);
  assert.equal(ok({ contentType: 'application/zip', status: 404 }).grab, false);
  assert.equal(ok({ contentType: 'application/zip', url: 'blob:https://x/1' }).grab, false);
});

test('file names', () => {
  assert.equal(R.filenameFromDisposition('attachment; filename="report q3.pdf"'), 'report q3.pdf');
  assert.equal(R.filenameFromDisposition('attachment; filename=setup.exe'), 'setup.exe');
  assert.equal(R.filenameFromDisposition(`attachment; filename="x.bin"; filename*=UTF-8''%E0%A4%B9%E0%A4%BF.zip`), 'हि.zip');
  assert.equal(R.filenameFromDisposition('attachment; filename="..\\..\\evil.exe"'), 'evil.exe');
  assert.equal(R.filenameFromDisposition('attachment; filename="a:b?.txt"'), 'a_b_.txt');
  assert.equal(R.filenameFromDisposition('attachment'), undefined);
  assert.equal(R.filenameFromUrl('https://cdn.example.org/files/Big%20File.iso?x=1'), 'Big File.iso');
  assert.equal(R.filenameFromUrl('https://example.org/'), undefined);
  // A page's own name for a link (<a download="…">) is cleaned the same way.
  assert.equal(R.cleanName('Q3 report.pdf'), 'Q3 report.pdf');
  assert.equal(R.cleanName('../../evil.exe'), 'evil.exe');
  assert.equal(R.cleanName('a|b.zip'), 'a_b.zip');
  assert.equal(R.cleanName('..'), undefined);
});

function fixture(replies, prefs = {}, state = 'in_progress') {
  const actions = [];
  const ignoreListener = { addListener() {} };
  let onCreated, headers;
  const calls = [];
  const cancelled = new Set();
  const browser = {
    storage: { local: { get: async (defaults) => ({ ...defaults, ...prefs }) }, onChanged: ignoreListener },
    webRequest: { onSendHeaders: ignoreListener, onHeadersReceived: { addListener(fn) { headers = fn; } } },
    downloads: {
      onCreated: { addListener(fn) { onCreated = fn; } },
      pause: async (id) => { actions.push(['pause', id]); },
      resume: async (id) => { actions.push(['resume', id]); },
      search: async ({ id }) => [{ state: cancelled.has(id) ? 'interrupted' : state }],
      cancel: async (id) => { actions.push(['cancel', id]); cancelled.add(id); },
      erase: async ({ id }) => { actions.push(['erase', id]); },
    },
    runtime: {
      id: 'dasidm@dasidm.local',
      onInstalled: ignoreListener,
      onStartup: ignoreListener,
      onMessage: ignoreListener,
      sendNativeMessage: async (_, msg) => {
        calls.push(msg.url);
        const reply = replies.shift();
        if (reply instanceof Error) throw reply;
        return { accepted: await reply };
      },
    },
    contextMenus: { onClicked: ignoreListener },
  };
  const source = readFileSync(new URL('./background.js', import.meta.url), 'utf8');
  runInNewContext(source, { browser, DasRules: R, navigator: { userAgent: 'Firefox' }, setTimeout, clearTimeout });
  const url = 'https://example.org/setup.exe';
  return {
    actions, calls,
    item: (id, extra) => onCreated({ url, id, state: 'in_progress', totalBytes: -1, ...extra }),
    response: (requestId, extra) => headers({
      url, requestId, method: 'GET', statusCode: 200,
      responseHeaders: [
        { name: 'Content-Type', value: 'application/octet-stream' },
        { name: 'Content-Length', value: '1048576' },
      ], ...extra,
    }),
  };
}

test('downloads-only retry never pauses, cancels or erases a refused item', async () => {
  const f = fixture([true, new Error('offline')]);
  await f.item(1);
  await f.item(2);
  assert.equal(f.calls.length, 2);
  assert.deepEqual(f.actions, [['cancel', 1], ['erase', 1]]);
});

test('decline or native failure leaves exactly one save with Firefox, even on a retry', async () => {
  for (const refusal of [false, new Error('offline')]) {
    const f = fixture([true, refusal, true]);
    assert.equal((await f.response('first')).cancel, true);
    assert.equal((await f.response('retry')).cancel, undefined);
    await f.item(1);
    assert.equal(f.calls.length, 2);
    assert.deepEqual(f.actions, []);
    assert.equal((await f.response('next')).cancel, true);
  }
});

test('two simultaneous refusals of the same URL are consumed once each', async () => {
  const f = fixture([false, false, true]);
  await Promise.all([f.response('a'), f.response('b')]);
  await Promise.all([f.item(1), f.item(2)]);
  assert.equal(f.calls.length, 2);
  assert.deepEqual(f.actions, []);
  await f.item(3);
  assert.deepEqual(f.actions, [['cancel', 3], ['erase', 3]]);
});

test('out-of-order acceptance cannot cancel the refused sibling', async () => {
  let finish;
  const f = fixture([new Promise(resolve => { finish = resolve; }), false]);
  const first = f.response('a');
  assert.equal((await f.response('b')).cancel, undefined);
  await f.item(22);
  finish(true);
  assert.equal((await first).cancel, true);
  assert.deepEqual(f.actions, []);
  assert.equal(f.calls.length, 2);
});

test('a known small file stays in Firefox when totalBytes becomes unknown', async () => {
  const f = fixture([true], { minMb: 2 });
  await f.response('small');
  await f.item(1);
  assert.deepEqual(f.calls, []);
  assert.deepEqual(f.actions, []);
  await f.item(2, { totalBytes: 2 * 1024 * 1024 });
  assert.equal(f.calls.length, 1);
});

test('Firefox saves are isolated between private and normal windows and containers', async () => {
  const f = fixture([false, true, true], { privateToo: true });
  await f.response('a', { cookieStoreId: 'a' });
  await f.item(1, { incognito: true });
  await f.item(2, { cookieStoreId: 'b' });
  await f.item(3, { cookieStoreId: 'a' });
  assert.deepEqual(f.actions, [['cancel', 1], ['erase', 1], ['cancel', 2], ['erase', 2]]);
});

test('late native acceptance leaves a completed Firefox download alone', async () => {
  const f = fixture([true], {}, 'complete');
  await f.item(4);
  assert.deepEqual(f.actions, []);
});
