// Telefony gości z Booking.com dla IdoBooking - autor: Damian Cisowski
// Warstwa zgodnosci: udostepnia core.js te same funkcje GM_* co Tampermonkey, ale na chrome.storage.local
// (wspolna pamiec karty panelu i karty Extranetu) i na karcie otwieranej przez background.js.
// Dane zostaja w przegladarce uzytkownika - rozszerzenie niczego nie wysyla poza panel IdoBooking i Booking.com.
(function () {
  'use strict';

  const cache = {};
  const listeners = {};
  const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

  window.__btReady = chrome.storage.local.get(null).then((all) => { Object.assign(cache, all); });

  window.GM_getValue = (k, d) => (Object.prototype.hasOwnProperty.call(cache, k) ? clone(cache[k]) : d);
  window.GM_setValue = (k, v) => { cache[k] = clone(v); chrome.storage.local.set({ [k]: cache[k] }); };
  window.GM_deleteValue = (k) => { delete cache[k]; chrome.storage.local.remove(k); };
  window.GM_addValueChangeListener = (k, fn) => { (listeners[k] = listeners[k] || []).push(fn); };

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    for (const [k, c] of Object.entries(changes)) {
      // zmiana z innej karty = cache jeszcze jej nie zna
      const remote = JSON.stringify(cache[k]) !== JSON.stringify(c.newValue);
      if ('newValue' in c) cache[k] = c.newValue; else delete cache[k];
      (listeners[k] || []).forEach((fn) => { try { fn(k, c.oldValue, c.newValue, remote); } catch (e) { /* bez logowania danych */ } });
    }
  });

  // Karta Extranetu: otwiera i zamyka ja background.js (skrypt strony nie ma dostepu do chrome.tabs).
  window.GM_openInTab = (url, opts) => {
    let tabId = null;
    let closeRequested = false;
    chrome.runtime.sendMessage({ type: 'bt-open', url, active: !!(opts && opts.active) }).then((r) => {
      tabId = r && r.tabId;
      if (closeRequested && tabId) chrome.runtime.sendMessage({ type: 'bt-close', tabId });
    });
    return {
      close() {
        if (tabId) chrome.runtime.sendMessage({ type: 'bt-close', tabId });
        else closeRequested = true;
      },
      focus() { if (tabId) chrome.runtime.sendMessage({ type: 'bt-focus', tabId }); },
    };
  };

  // Karta Booking.com prosi o wyjscie na wierzch (np. strona logowania przy pracy w tle).
  window.__btFocus = () => chrome.runtime.sendMessage({ type: 'bt-focus' });
})();
