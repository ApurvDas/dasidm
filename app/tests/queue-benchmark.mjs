// Run with node tests/queue-benchmark.mjs [dist directory] after npm run build.
// Serve only the built UI and a deterministic synthetic queue, entirely inside Playwright.
import { chromium } from '@playwright/test';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';

const dir = resolve(process.argv[2] ?? 'dist');
const browser = await chromium.launch({ channel: process.env.DASIDM_BROWSER || 'msedge' });
const size = 5000;
const trials = [];
try {
  for (let trial = 0; trial < 3; trial++) {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    const cdp = await page.context().newCDPSession(page);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const path = new URL(route.request().url()).pathname;
      if (/^\/assets\/mock-.*\.js$/.test(path)) {
        return route.fulfill({ contentType: 'text/javascript', body: `
          export async function listen(cb) { window.dispatchCore = cb; }
          export async function invoke(cmd) {
            if (cmd === 'get_settings') return { connections: 16, maxConcurrent: 8 };
            if (cmd === 'speed_history') return Array(240).fill(0);
            if (cmd !== 'list_downloads') return null;
            return Array.from({length: ${size}}, (_, n) => ({
              id: 'row' + n, fileName: 'file' + ((n * 7919) % ${size}) + '.zip',
              url: 'https://example.org/' + n, saveDir: 'Downloads', kind: 'http',
              status: 'done', category: 'archives', connections: 16,
              size: 1000000000, downloaded: 1000000000,
              finishedAt: 1700000000000 - n, addedAt: 1699999999000 - n
            }));
          }` });
      }
      if (path !== '/' && !/^\/assets\/[\w.\-]+$/.test(path)) return route.abort();
      return route.fulfill({ path: join(dir, path === '/' ? 'index.html' : path) });
    });
    await page.addInitScript(() => {
      const original = window.setInterval;
      window.ranking = new Set();
      const clear = window.clearInterval;
      window.setInterval = (fn, ms, ...args) => {
        const id = original(fn, ms, ...args);
        if (ms === 2000) window.ranking.add(id);
        return id;
      };
      window.clearInterval = id => { window.ranking.delete(id); clear(id); };
      new MutationObserver((_, observer) => {
        if (!document.querySelector('.shell.ready [data-row]')) return;
        window.readyAt = performance.now();
        observer.disconnect();
      }).observe(document, { childList: true, subtree: true, attributes: true });
    });
    await page.goto('http://127.0.0.1/?chrome');
    await page.waitForSelector('.shell.ready [data-row]');
    await cdp.send('HeapProfiler.collectGarbage');
    const heap = (await cdp.send('Runtime.getHeapUsage')).usedSize;
    const sample = await page.evaluate(async () => {
      const idleIntervals = window.ranking.size;
      const sort = document.querySelector('[aria-label="Sort by File"]');
      const start = performance.now();
      sort.click();
      await new Promise(queueMicrotask);
      const sortMs = performance.now() - start;
      document.querySelector('[aria-label="Sort by Finish"]').click();
      const ids = Array.from({ length: 8 }, (_, n) => 'row' + n);
      for (const id of ids) window.dispatchCore({ type: 'upsert', item: {
        id, kind: 'http', fileName: id + '.zip', url: 'https://example.org/' + id,
        category: 'archives', status: 'downloading', size: 1e9, downloaded: 0, connections: 16, addedAt: 1
      }});
      await new Promise(queueMicrotask);
      const times = [];
      for (let frame = 0; frame < 130; frame++) {
        const event = { type: 'progress', totals: { speed: 8e6 + frame, active: 8, queued: 0, remainingBytes: 8e9, eta: 1000 },
          items: ids.map((id, n) => ({ id, size: 1e9, downloaded: frame * 250000, speed: 1e6 + frame, eta: 1000 + n,
            activeConnections: 16, gaps: [], heads: [], partsTotal: 16,
            parts: Array.from({ length: 16 }, (_, j) => ({start: j * 1e6, end: (j + 1) * 1e6, pos: j * 1e6 + frame, speed: 100}))
          })) };
        const t = performance.now();
        window.dispatchCore(event);
        await new Promise(queueMicrotask);
        if (frame >= 10) times.push(performance.now() - t);
      }
      if (document.querySelectorAll('.tr.downloading').length !== 8) throw Error('Missing active rows');
      return { idleIntervals, readyMs: window.readyAt, sortMs, progressMs: times.reduce((a,b) => a+b,0) };
    });
    assert.deepEqual(errors, []);
    trials.push({ ...sample, heapMiB: heap / 1048576 });
    await page.close();
  }
  console.table(trials);
  console.log('Median', Object.fromEntries(Object.keys(trials[0]).map(k =>
    [k, +trials.map(t => t[k]).sort((a,b) => a-b)[1].toFixed(2)])));
} finally {
  await browser.close();
}
