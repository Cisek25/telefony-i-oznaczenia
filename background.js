// Telefony gości z Booking.com dla IdoBooking - autor: Damian Cisowski
// Otwieranie i zamykanie karty Extranetu na prosbe karty panelu.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return undefined;

  if (msg.type === 'bt-open') {
    // tylko karta Extranetu Booking.com - nic innego to rozszerzenie nie otwiera
    if (!/^https:\/\/admin\.booking\.com\/hotel\/hoteladmin\/extranet_ng\/manage\/booking\.html\?/.test(String(msg.url))) {
      sendResponse({ tabId: null });
      return undefined;
    }
    const opts = { url: msg.url, active: !!msg.active };
    if (sender.tab) { opts.index = sender.tab.index + 1; opts.openerTabId = sender.tab.id; opts.windowId = sender.tab.windowId; }
    chrome.tabs.create(opts).then((t) => sendResponse({ tabId: t.id }), () => sendResponse({ tabId: null }));
    return true; // odpowiedz asynchroniczna
  }

  if (msg.type === 'bt-focus') {
    // karta Booking.com sama (sender) albo wskazana przez panel karta Booking.com
    const id = Number.isInteger(msg.tabId) ? msg.tabId : (sender.tab && sender.tab.id);
    if (Number.isInteger(id)) {
      chrome.tabs.get(id).then((t) => {
        if (!t || !/^https:\/\/(admin|account)\.booking\.com\//.test(t.url || t.pendingUrl || '')) return;
        chrome.tabs.update(t.id, { active: true });
        chrome.windows.update(t.windowId, { focused: true });
      }, () => {});
    }
    return undefined;
  }

  if (msg.type === 'bt-close' && Number.isInteger(msg.tabId)) {
    chrome.tabs.get(msg.tabId).then((t) => {
      if (t && /^https:\/\/(admin|account)\.booking\.com\//.test(t.url || t.pendingUrl || '')) chrome.tabs.remove(t.id);
    }, () => {});
  }
  return undefined;
});

// ===== Plan dnia (oznaczenia) =====
// Pobranie statusów kart meldunkowych z serwisu karty (Netlify). Robimy to tutaj, a nie na stronie panelu,
// żeby nie zależeć od zasad bezpieczeństwa (CSP) panelu. Adres musi być w host_permissions manifestu.
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (!msg || msg.type !== 'karta-status') return false;
  let url;
  try { url = new URL('/api/karta-status', msg.base); } catch { reply({ error: 'zły adres karty' }); return false; }
  url.searchParams.set('ids', (msg.ids || []).join(','));
  fetch(url, { headers: msg.key ? { 'X-Karta-Key': msg.key } : {}, cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
    .then((j) => reply({ statuses: j.statuses || {} }))
    .catch((e) => reply({ error: String(e && e.message) }));
  return true; // odpowiedź asynchroniczna
});

// ===== Aktualizacja z repozytorium GitHub =====
// Raz na 6 godzin porównuje wersję z manifest.json w repozytorium z wersją zainstalowaną. Nowsza wersja = plakietka
// „!” na ikonie rozszerzenia i informacja w okienku rozszerzenia (pobranie ZIP, podmiana plików, „Odśwież”).
(function () {
  var REPO = 'Cisek25/telefony-i-oznaczenia';
  var MANIFEST = 'https://raw.githubusercontent.com/' + REPO + '/main/manifest.json';
  var KEY = 'vbAktualizacja';
  var newer = function (a, b) { // a > b dla wersji „1.2.3”
    var x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
    for (var i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
    return false;
  };
  function check() {
    var mine = chrome.runtime.getManifest().version;
    return fetch(MANIFEST + '?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (m) {
        var info = { checkedAt: Date.now(), latest: m.version, current: mine, newer: newer(m.version, mine), error: '' };
        chrome.action.setBadgeText({ text: info.newer ? '!' : '' });
        chrome.action.setBadgeBackgroundColor({ color: '#d92d20' });
        var o = {}; o[KEY] = info; chrome.storage.local.set(o);
        return info;
      })
      .catch(function (e) {
        var o = {}; o[KEY] = { checkedAt: Date.now(), current: mine, newer: false, error: String(e.message || e) };
        chrome.storage.local.set(o);
        return o[KEY];
      });
  }
  chrome.alarms.create('vb-aktualizacja', { delayInMinutes: 1, periodInMinutes: 360 });
  chrome.alarms.onAlarm.addListener(function (a) { if (a.name === 'vb-aktualizacja') check(); });
  chrome.runtime.onMessage.addListener(function (msg, _s, reply) {
    if (!msg || msg.type !== 'vb-aktualizacja') return;
    check().then(reply);
    return true;
  });
})();
