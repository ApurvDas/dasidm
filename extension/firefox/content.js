// Alt+click on a link leaves that one download to Firefox. A link that names its file
// (<a download="name">, same site only, as Firefox itself honours it) passes that name on, since
// the request DasIDM sees doesn't carry it.
document.addEventListener(
  'click',
  (e) => {
    const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
    if (!a) return;
    if (e.altKey) {
      browser.runtime.sendMessage({ type: 'bypass', url: a.href }).catch(() => {});
      return;
    }
    const name = a.getAttribute('download');
    if (name && name.trim() && a.origin === location.origin) {
      browser.runtime.sendMessage({ type: 'name', url: a.href, name: name.trim() }).catch(() => {});
    }
  },
  true,
);
