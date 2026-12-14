// ==UserScript==
// @name         Telefony i oznaczenia dla IdoBooking
// @namespace    https://github.com/Cisek25/telefony-i-oznaczenia
// @version      1.5.0
// @description  Telefony gości z Booking.com w rezerwacjach, plan dnia na liście rezerwacji, listy obsługi do druku, kolory kalendarza. Dziennik diagnostyczny (Dziennik / menu Tampermonkey).
// @author       Damian Cisowski
// @match        https://*.idobooking.com/panel/*
// @match        https://admin.booking.com/*
// @match        https://account.booking.com/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_addValueChangeListener
// @grant        GM_openInTab
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @grant        GM_setClipboard
// @grant        GM_info
// @connect      visitbaltic.netlify.app
// @run-at       document-idle
// @noframes
// @updateURL    https://raw.githubusercontent.com/Cisek25/telefony-i-oznaczenia/main/telefony-i-oznaczenia.user.js
// @downloadURL  https://raw.githubusercontent.com/Cisek25/telefony-i-oznaczenia/main/telefony-i-oznaczenia.user.js
// @supportURL   https://github.com/Cisek25/telefony-i-oznaczenia
// ==/UserScript==
// Źródło: jarvis/tools/visitbaltic-skrypty (nie edytuj tego pliku - zbuduj: node build.mjs).
// RODO: skrypt działa tylko w przeglądarce użytkownika, nie wysyła danych gości nigdzie poza panel IdoBooking
// i Extranet Booking.com; dziennik nie zawiera imion, nazwisk, telefonów ani e-maili.
(function (__gmSet) {
'use strict';
// ---- vb-dziennik.js ----
// Dziennik diagnostyczny „Telefony i oznaczenia” (od 1.5.0).
// Każdy krok i każdy błąd z godziną, wspólny dla karty panelu IdoBooking i karty Extranetu Booking.com
// (pamięć Tampermonkey). Okno „Dziennik” - podgląd, Kopiuj raport, Pobierz plik, Wyczyść, tryb szczegółowy.
// RODO: do dziennika nie trafiają imiona, nazwiska, telefony ani e-maile. Każdy wpis przechodzi przez maskę,
// która zamienia numery telefonów i adresy e-mail na [numer] / [e-mail] - także gdyby trafiły tu przez pomyłkę.
var VBLog = (function () {
  'use strict';
  var KEY = 'vbDziennik', DBG = 'vbDziennikSzczegoly', MAX = 1000;
  var gmGet = typeof GM_getValue === 'function' ? GM_getValue : function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  var gmSet = typeof __gmSet === 'function' ? __gmSet : function (k, v) { localStorage.setItem(k, JSON.stringify(v)); };
  var where = /(^|\.)booking\.com$/.test(location.hostname) ? 'Booking' : 'panel';

  function mask(s) {
    return String(s == null ? '' : s)
      .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[e-mail]')
      .replace(/tel:[^\s"'<>)]+/gi, 'tel:[numer]')
      .replace(/\+\s?\d[\d\s\-()]{6,}\d/g, '[numer]')
      .replace(/\b\d{3}[\s-]\d{3}[\s-]\d{3}\b/g, '[numer]')
      .replace(/\b(48)?\d{9}\b/g, function (m) { return m.length === 9 || m.length === 11 ? '[numer]' : m; });
  }
  function stamp() {
    var d = new Date(), p = function (n, l) { return String(n).padStart(l || 2, '0'); };
    return p(d.getDate()) + '.' + p(d.getMonth() + 1) + '.' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  }
  function list() { var l = gmGet(KEY, []); return Array.isArray(l) ? l : []; }
  function detailed() { return gmGet(DBG, true) !== false; }
  function add(mod, text, lvl) {
    lvl = lvl || 'info';
    if (lvl === 'debug' && !detailed()) return;
    var l = list();
    l.push({ t: stamp(), w: where, m: String(mod || ''), l: lvl, s: mask(text).slice(0, 900) });
    if (l.length > MAX) l = l.slice(-MAX);
    gmSet(KEY, l);
    if (lvl === 'error') refreshPill();
  }
  function error(mod, e) {
    var msg = e && e.message ? e.message : String(e);
    var where1 = e && e.stack ? String(e.stack).split('\n').slice(1, 3).map(function (x) { return x.trim().replace(/\(?(https?|chrome-extension|userscript)[^)]*\/([^/)]+)\)?/g, '$2'); }).join(' < ') : '';
    add(mod, 'BŁĄD: ' + msg + (where1 ? ' [' + where1 + ']' : ''), 'error');
  }
  function clear() { gmSet(KEY, []); refreshPill(); }

  // ---------------------------------------------------------------- raport
  var extraInfo = [];
  function info(fn) { extraInfo.push(fn); }
  function report() {
    var tm = typeof GM_info === 'object' && GM_info ? GM_info : null;
    var head = [
      '=== Telefony i oznaczenia - raport dziennika ===',
      'Wersja skryptu: ' + (tm && tm.script ? tm.script.version : '?') + ' | Tampermonkey: ' + (tm ? (tm.scriptHandler || '') + ' ' + (tm.version || '') : 'brak'),
      'Utworzono: ' + stamp() + ' | strona: ' + location.hostname + location.pathname,
      'Przeglądarka: ' + (navigator.userAgent.match(/(Chrome|Edg|Firefox|Safari)\/[\d.]+/g) || []).join(' '),
    ];
    extraInfo.forEach(function (fn) { try { head.push(mask(fn())); } catch (e) { head.push('(informacja niedostępna: ' + e.message + ')'); } });
    var rows = list().map(function (e) { return e.t + ' [' + e.w + '/' + e.m + '] ' + (e.l === 'info' ? '' : e.l.toUpperCase() + ': ') + e.s; });
    return head.join('\n') + '\n--- wpisy (' + rows.length + ', najnowsze na dole) ---\n' + rows.join('\n') + '\n=== koniec raportu ===';
  }

  // ---------------------------------------------------------------- okno
  var host = null, pill = null;
  function show() {
    if (host) { host.remove(); host = null; }
    host = document.createElement('div');
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483646';
    var sh = host.attachShadow({ mode: 'open' });
    sh.innerHTML = '<style>'
      + '.bg{position:fixed;inset:0;background:rgba(15,23,42,.45)}'
      + '.w{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(980px,94vw);height:min(720px,90vh);background:#fff;border-radius:12px;'
      + 'box-shadow:0 20px 60px rgba(0,0,0,.35);display:flex;flex-direction:column;font:14px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;color:#1f2937}'
      + '.h{display:flex;align-items:center;gap:8px;padding:12px 16px;border-bottom:1px solid #e5e7eb;flex-wrap:wrap}'
      + '.h b{font-size:16px;color:#0d4f4c;margin-right:auto}'
      + 'button{font:inherit;border:1px solid #cbd5e1;background:#f8fafc;border-radius:8px;padding:7px 12px;cursor:pointer;min-height:36px}'
      + 'button.p{background:#0d4f4c;border-color:#0d4f4c;color:#fff}button:focus-visible{outline:3px solid #f59e0b;outline-offset:2px}'
      + 'label{display:flex;align-items:center;gap:6px;font-size:13px}'
      + 'pre{flex:1;margin:0;overflow:auto;padding:12px 16px;font:12px/1.5 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;word-break:break-word;background:#f8fafc}'
      + '.f{padding:8px 16px;border-top:1px solid #e5e7eb;font-size:12px;color:#475569}'
      + '.e{color:#b91c1c}.wn{color:#92400e}'
      + '</style><div class="bg"></div><div class="w" role="dialog" aria-label="Dziennik wtyczki">'
      + '<div class="h"><b>Dziennik - Telefony i oznaczenia</b>'
      + '<label><input type="checkbox" id="d"> szczegółowe logi</label>'
      + '<button class="p" id="c">Kopiuj raport</button><button id="s">Pobierz plik</button><button id="x">Wyczyść</button><button id="z">Zamknij</button></div>'
      + '<pre id="o"></pre><div class="f" id="f">Raport nie zawiera imion, nazwisk, telefonów ani e-maili gości. Aby przesłać: „Kopiuj raport” i wklej w e-mail.</div></div>';
    var $ = function (id) { return sh.getElementById(id); };
    function paint() {
      var txt = report(), o = $('o');
      o.textContent = '';
      txt.split('\n').forEach(function (line) {
        var sp = document.createElement('div');
        sp.textContent = line;
        if (/ERROR: |BŁĄD/.test(line)) sp.className = 'e'; else if (/WARN: /.test(line)) sp.className = 'wn';
        o.appendChild(sp);
      });
      o.scrollTop = o.scrollHeight;
    }
    var note = function (t) { $('f').textContent = t; };
    $('d').checked = detailed();
    $('d').addEventListener('change', function () { gmSet(DBG, $('d').checked); add('dziennik', 'szczegółowe logi: ' + ($('d').checked ? 'włączone' : 'wyłączone')); paint(); });
    $('c').addEventListener('click', function () {
      var t = report();
      var ok = function () { note('Raport skopiowany - wklej go (Ctrl+V) w odpowiedzi e-mail.'); };
      if (typeof GM_setClipboard === 'function') { GM_setClipboard(t, 'text'); ok(); }
      else if (navigator.clipboard) navigator.clipboard.writeText(t).then(ok, function () { note('Nie udało się skopiować - użyj „Pobierz plik”.'); });
    });
    $('s').addEventListener('click', function () {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([report()], { type: 'text/plain;charset=utf-8' }));
      a.download = 'dziennik-telefony-i-oznaczenia-' + new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-') + '.txt';
      document.body.appendChild(a); a.click(); a.remove();
      note('Plik zapisany w folderze Pobrane - można go dołączyć do e-maila.');
    });
    $('x').addEventListener('click', function () { clear(); add('dziennik', 'dziennik wyczyszczony'); paint(); });
    var close = function () { if (host) { host.remove(); host = null; } };
    $('z').addEventListener('click', close);
    sh.querySelector('.bg').addEventListener('click', close);
    sh.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    document.body.appendChild(host);
    paint();
    $('c').focus();
  }

  // Mały przycisk „Dziennik” w lewym dolnym rogu panelu (nad przyciskiem „Kolory” kalendarza). Czerwona kropka =
  // błąd w ostatnich 24 h.
  function recentError() {
    var l = list(), lim = Date.now() - 864e5;
    for (var i = l.length - 1; i >= 0; i--) {
      if (l[i].l !== 'error') continue;
      var m = l[i].t.match(/(\d{2})\.(\d{2})\.(\d{4}) (\d{2}):(\d{2})/);
      if (m && new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]).getTime() > lim) return true;
    }
    return false;
  }
  function refreshPill() {
    if (!pill) return;
    var err = recentError();
    pill.title = err ? 'Wtyczka zapisała błąd - kliknij, aby zobaczyć dziennik' : 'Dziennik wtyczki Telefony i oznaczenia';
    pill.querySelector('i').style.display = err ? 'inline-block' : 'none';
  }
  function mountPill() {
    if (pill || !document.body || !/\.idobooking\.com$/.test(location.hostname)) return;
    pill = document.createElement('button');
    pill.type = 'button';
    pill.setAttribute('aria-label', 'Dziennik wtyczki Telefony i oznaczenia');
    pill.style.cssText = 'position:fixed;left:12px;bottom:64px;z-index:2147483000;display:flex;align-items:center;gap:6px;min-height:36px;padding:6px 12px;'
      + 'border:1px solid #0d4f4c;border-radius:999px;background:#fff;color:#0d4f4c;font:600 12px system-ui,sans-serif;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.15)';
    pill.innerHTML = '<span>Dziennik</span><i style="display:none;width:8px;height:8px;border-radius:50%;background:#dc2626"></i>';
    pill.addEventListener('click', show);
    document.body.appendChild(pill);
    refreshPill();
  }

  if (typeof GM_registerMenuCommand === 'function') GM_registerMenuCommand('Pokaż dziennik (logi)', show);
  document.addEventListener('keydown', function (e) { if (e.altKey && e.shiftKey && (e.key === 'L' || e.key === 'l')) show(); });
  if (document.body) mountPill(); else document.addEventListener('DOMContentLoaded', mountPill);

  return { add: add, error: error, debug: function (m, t) { add(m, t, 'debug'); }, clear: clear, show: show, report: report, info: info, mask: mask };
})();
if (typeof window !== 'undefined') window.VBLog = VBLog;

// ---- tm-nakladka.js ----
// Nakładka Tampermonkey: moduły rozszerzenia Chrome (chrome.storage, chrome.runtime.sendMessage) działają
// bez zmian na pamięci Tampermonkey (GM_*), a każdy ważny krok trafia do dziennika (VBLog).
// Wstawiana przez build.mjs na początek skryptu - zmienne poniżej są widoczne dla wszystkich modułów.
var VB_VERSION = (typeof GM_info === 'object' && GM_info && GM_info.script) ? GM_info.script.version : 'dev';
var VB_IS_PANEL = /\.idobooking\.com$/.test(location.hostname) && location.pathname.indexOf('/panel') === 0;
var VB_IS_BOOKING = /(^|\.)booking\.com$/.test(location.hostname);

// ---------- dziennik: zmiany stanu automatu telefonów (klucze bt_* z core.js) ----------
var GM_setValue = (function (orig) {
  var prev = {};
  function watch(k, v) {
    try {
      if (k === 'bt_state' && v) {
        var p = prev.state || {};
        var parts = [];
        if (!!v.running !== !!p.running) parts.push(v.running ? 'START przebiegu (kolejka od pozycji ' + ((v.idx || 0) + 1) + ', tryb ' + (v.mode || '?') + ', przerwa ' + v.minS + '-' + v.maxS + ' s)' : 'przebieg zatrzymany');
        if (v.stopReason && v.stopReason !== p.stopReason) parts.push('powód zatrzymania: ' + v.stopReason);
        if (v.paused !== p.paused && v.running) parts.push(v.paused ? 'pauza' : 'wznowiono');
        if (v.waitingLogin && !p.waitingLogin) parts.push('czeka na zalogowanie do Extranetu Booking.com');
        if (v.stuckWarned && !p.stuckWarned) parts.push('karta Extranetu nie odpowiada od 2,5 min');
        if (v.errorsInRow && v.errorsInRow !== p.errorsInRow) parts.push('rezerwacje bez numeru z rzędu: ' + v.errorsInRow);
        prev.state = JSON.parse(JSON.stringify(v));
        if (parts.length) VBLog.add('automat', parts.join(' | '), /zatrzym|nie odpowiada|z rzędu/.test(parts.join()) && v.stopReason && !/kolejka przerobiona|ręcznie|limit/.test(v.stopReason) ? 'warn' : 'info');
      } else if (k === 'bt_log' && Array.isArray(v) && v.length) {
        var last = v[v.length - 1];
        var sig = last.at + last.rid + last.status;
        if (sig !== prev.log) { prev.log = sig; VBLog.add('telefony', 'rezerwacja ' + last.rid + ' (Booking ' + last.bookingId + '): ' + last.status, /^zapisano|ma juz telefon/i.test(last.status) ? 'info' : 'warn'); }
      } else if (k === 'bt_result' && v) {
        VBLog.add('telefony', 'Extranet -> panel: Booking ' + v.bookingId + ' - ' + (v.phone ? 'numer odczytany' : 'BEZ numeru (' + (v.status || 'brak powodu') + ')'), v.phone ? 'info' : 'warn');
      } else if (k === 'bt_settings' && v) {
        var w = !!v.watch;
        if (prev.watch !== undefined && prev.watch !== w) VBLog.add('telefony', 'automatyczne uzupełnianie: ' + (w ? 'WŁĄCZONE' : 'wyłączone'));
        prev.watch = w;
      } else if (k === 'bt_queue' && Array.isArray(v)) {
        VBLog.add('telefony', 'kolejka do odsłonięcia w Booking.com: ' + v.length + ' rezerwacji');
      }
    } catch (e) { /* dziennik nigdy nie psuje działania */ }
  }
  return function (k, v) { watch(k, v); return orig(k, v); };
})(__gmSet); // __gmSet = oryginalne GM_setValue (parametr z build.mjs)

// ---------- sieć: każde zapytanie do panelu z błędem trafia do dziennika (szczegółowo: także udane) ----------
var fetch = (function (orig) {
  return function (url, opts) {
    var t0 = Date.now();
    var u = String(url && url.href ? url.href : url);
    var path = u.replace(/^https?:\/\/[^/]+/, '').replace(/\?.*$/, '');
    var op = '';
    if (/graph-query/.test(u) && opts && typeof opts.body === 'string') {
      var m = opts.body.match(/reservationGate\s*\{\s*(\w+)|mutation|reservationAction/);
      op = m ? ' (' + (m[1] || m[0]) + ')' : '';
    }
    return orig(url, opts).then(function (r) {
      var ms = Date.now() - t0;
      if (!r.ok) VBLog.add('sieć', (opts && opts.method || 'GET') + ' ' + path + op + ' -> HTTP ' + r.status + ' (' + ms + ' ms)', 'error');
      else if (op) {
        r.clone().json().then(function (j) {
          if (j && j.errors) VBLog.add('sieć', 'GraphQL' + op + ' -> błąd: ' + j.errors.map(function (e) { return e.message; }).join('; '), 'error');
          else VBLog.debug('sieć', 'GraphQL' + op + ' -> OK (' + ms + ' ms)');
        }).catch(function () {});
      } else VBLog.debug('sieć', (opts && opts.method || 'GET') + ' ' + path + ' -> ' + r.status + ' (' + ms + ' ms)');
      return r;
    }, function (e) {
      VBLog.add('sieć', (opts && opts.method || 'GET') + ' ' + path + op + ' -> brak połączenia: ' + e.message, 'error');
      throw e;
    });
  };
})(window.fetch.bind(window));

// ---------- chrome.* dla modułów Planu dnia, list i kolorów ----------
var chrome = (function () {
  var listeners = [];
  var KEYS = ['vbPlanDnia', 'vbListy', 'vbWydrukNotatki', 'vbKalendarzKolory'];
  if (typeof GM_addValueChangeListener === 'function') {
    KEYS.forEach(function (k) {
      GM_addValueChangeListener(k, function (_n, oldV, newV, remote) {
        if (!remote) return;
        var c = {}; c[k] = { oldValue: oldV, newValue: newV };
        listeners.forEach(function (fn) { try { fn(c, 'local'); } catch (e) { VBLog.error('pamięć', e); } });
      });
    });
  }
  function get(key, cb) {
    var out = {};
    (key == null ? KEYS : [].concat(key)).forEach(function (k) { var v = GM_getValue(k); if (v !== undefined) out[k] = v; });
    if (cb) cb(out);
    return Promise.resolve(out);
  }
  function set(o, cb) { Object.keys(o).forEach(function (k) { GM_setValue(k, o[k]); }); if (cb) cb(); return Promise.resolve(); }
  function kartaStatus(msg, reply) {
    var url;
    try { url = new URL('/api/karta-status', msg.base); } catch (e) { reply({ error: 'zły adres karty' }); return; }
    url.searchParams.set('ids', (msg.ids || []).join(','));
    GM_xmlhttpRequest({
      method: 'GET', url: url.href, headers: msg.key ? { 'X-Karta-Key': msg.key } : {}, timeout: 20000,
      onload: function (r) {
        if (r.status < 200 || r.status >= 300) { VBLog.add('karty', 'statusy kart meldunkowych -> HTTP ' + r.status, 'error'); reply({ error: 'HTTP ' + r.status }); return; }
        try { var j = JSON.parse(r.responseText); VBLog.debug('karty', 'statusy kart: ' + Object.keys(j.statuses || {}).length); reply({ statuses: j.statuses || {} }); }
        catch (e) { VBLog.add('karty', 'statusy kart: zła odpowiedź serwisu', 'error'); reply({ error: 'zła odpowiedź' }); }
      },
      onerror: function () { VBLog.add('karty', 'statusy kart: brak połączenia z serwisem karty', 'error'); reply({ error: 'brak połączenia' }); },
      ontimeout: function () { VBLog.add('karty', 'statusy kart: przekroczony czas', 'error'); reply({ error: 'przekroczony czas' }); },
    });
  }
  return {
    runtime: {
      id: 'tampermonkey',
      getManifest: function () { return { version: VB_VERSION }; },
      sendMessage: function (msg, cb) {
        var p = new Promise(function (ok) {
          if (msg && msg.type === 'karta-status') kartaStatus(msg, ok);
          else ok(undefined);
        });
        if (cb) p.then(cb);
        return p;
      },
    },
    storage: {
      local: { get: get, set: set, remove: function (k) { [].concat(k).forEach(function (x) { GM_deleteValue(x); }); return Promise.resolve(); } },
      onChanged: { addListener: function (fn) { listeners.push(fn); } },
    },
  };
})();

// ---------- informacje do nagłówka raportu (bez danych gości) ----------
VBLog.info(function () {
  var st = GM_getValue('bt_state', {}) || {};
  var s = GM_getValue('bt_settings', {}) || {};
  var log = GM_getValue('bt_log', []) || [];
  var stat = {};
  log.forEach(function (l) { var k = String(l.status || '').replace(/\s*[(·].*$/, '').slice(0, 40); stat[k] = (stat[k] || 0) + 1; });
  return 'Automat: ' + (st.running ? 'pracuje (pozycja ' + ((st.idx || 0) + 1) + ')' : 'nie pracuje') + (st.stopReason ? ' | ostatni powód zatrzymania: ' + st.stopReason : '')
    + '\nUstawienia: czuwanie ' + (s.watch ? 'WŁ' : 'wył') + ', tryb ' + (s.mode || 'step') + ', przerwa ' + (s.minS || 15) + '-' + (s.maxS || 30) + ' s, karta w tle ' + (s.bgTab === false ? 'nie' : 'tak')
    + '\nDziennik telefonów (' + log.length + ' wpisów): ' + Object.keys(stat).map(function (k) { return k + ' x' + stat[k]; }).join(', ')
    + '\nZaległe zapisy (Ponów zapis): ' + Object.keys(GM_getValue('bt_pending', {}) || {}).length;
});
VBLog.add('start', 'wersja ' + VB_VERSION + ' uruchomiona na ' + location.hostname + location.pathname, 'debug');
window.addEventListener('unhandledrejection', function (e) {
  var r = e.reason;
  if (r && /Telefony|telefony-i-oznaczenia|userscript/i.test(String(r.stack || ''))) VBLog.error('nieobsłużony', r);
});

// ---- mapy-obiektow.js ----
try {
// Mapy obiektow Booking.com dolaczone do rozszerzenia - dla kont panelu bez dostepu do Channel managera.
// Zrodlo: Channel manager > Booking.com w danym panelu (hotel_id, nazwa, polaczone miejsca noclegowe).
// Bez danych gosci. Konto z dostepem i tak odswieza mape z panelu; recznie dopisane obiekty sa w pamieci przegladarki.
// Nowy panel: w rozszerzeniu (konto z dostepem) Obiekty Booking.com > Kopiuj mape i dopisz tutaj pod adresem panelu.
(function () {
  const L = (rows) => rows.map(([hotelId, name, units]) => ({ hotelId, name, units }));
  window.__btBundledMaps = Object.assign(window.__btBundledMaps || {}, {
    'client8990.idobooking.com': {
      at: '2026-10-29T12:06:17.401Z',
      list: L([
        ['11445709', 'Amber Q4Apartments', ['AMBER 4 os - Angielska Grobla']],
        ['6548541', 'Apartt99 by Q4 Apartments', ['LUNA Łeba Apartt99', 'ISLA Łeba Apartt99']],
        ['17288021', 'MilaBaltica Q4 Apartments', ['MILA BALTICA']],
        ['17501984', 'Apartament Bella Q4 Apartments', ['BELLA - Letnica']],
        ['3506926', 'Apartamenty "Bastion Wałowa\'\' Q4Apartments', ['SOPHIE - Bastion Wałowa', 'LENA 4 os- Bastion Wałowa', 'EVELYN - Bastion Wałowa', 'INEZ 6 os- Bastion Wałowa', 'GAJA - Bastion Wałowa', 'MIA - Bastion Wałowa', 'FREYA - Bastion Wałowa', 'KATE 6 os. - Bastion Wałowa', 'FRIDA- Bastion Wałowa', 'ARYNA 6 os. - Bastion Wałowa', 'NOMA 4 os- Bastion Wałowa']],
        ['3844507', 'Apartamenty Nadmorze Q4Apartments', ['MARGARET 4 os. - Nadmorze']],
        ['4784726', 'OLD NOVA Q4Apartments', ['DOROTHY 4 os - Old Nova']],
        ['5451043', 'Apartamenty Grobla III Q4Apartments', ['LILI - Stare Miasto']],
        ['6294068', 'Apartamenty Angielska Grobla Q4Apartments', ['MARINA 4 os. - Angielska Grobla', 'ELIZABETH - Angielska Grobla', 'ELIZABETH II 4 os- Angielska Grobla']],
        ['6399874', 'Hailey by Q4Apartments - przy plaży', ['HAILEY - Przy plaży']],
        ['6454242', 'Apartamenty AURA Q4Apartments', ['CLARA - Aura Gdańsk']],
        ['7441102', 'Apartamenty Wrzeszcz Q4Apartments', ['VERONICA - Wrzeszcz']],
        ['16698471', 'Audrey dom nad jeziorem Q4Apartments', ['Audrey - dom nad jeziorem Stężyckim']],
        ['7554485', 'Nadmotławie Q4Apartments', ['AURORA - Nadmotławie']],
        ['7557368', 'Apartamenty Portova Q4Apartments', ['SARAH - Portova Gdynia', 'IVORY - Portova Gdynia', 'DIANA - Portova', 'OLIVIA - Portova Gdynia', 'CAMERON - Portova Gdynia']],
        ['7573638', 'Penthouse Aura by Q4Apartments', ['PENTHOUSE - Aura Gdańsk']],
        ['7573687', 'Laura by Q4Apartments', ['LAURA - Morena']],
        ['7850600', 'Apartamenty Garnizon Q4Apartments', ['CASHMERE- Garnizon', 'ELSA- Garnizon', 'CLAIRE- Garnizon', 'SCARLET - Garnizon', 'CARMEN - Garnizon']],
        ['7854984', 'Apartament Roxy Q4Apartments', ['Roxy- Gdynia Centrum']],
        ['8415312', 'Nautica Resort Q4Apartments', ['Nautica Resort - Mazury']],
        ['8652436', 'Apartament Betty Q4Apartments', ['BETTY - Zaspa']],
        ['8713877', 'Apartament Caroline Q4Apartments', ['CAROLINE - Przymorze']],
        ['8743990', 'Apartamenty Latarników Q4Apartments', ['ROSE - Letnica']],
        ['17019489', 'Apartament Eleanor Q4 Apartments', ['ELEANOR - Gdynia Żeromskiego']],
        ['16697110', 'Łebska Osada- basen, parking', ['ŁEBSKA OSADA 9/8']],
        ['11972607', 'Nadmorska Florina Q4Apartments', ['Florina C3', 'Florina C14', 'Florina B4', 'Florina C20', 'Florina C16', 'Florina C11', 'Florina C13', 'Florina C18', 'Florina C8', 'Florina C15', 'Florina C17', 'Florina D21', 'Florina D5', 'Florina C4', 'Florina B17', 'Florina B2', 'Florina B8', 'Florina D13', 'Florina D14', 'Florina C10', 'Florina C12']],
        ['14517844', 'Apartment Venus Q4Apartments', ['VENUS - Front Park']],
        ['11978392', 'Apartament Suzanne Q4Apartments', ['SUZANNE - Władysławowo']],
        ['12097421', 'Apartamenty Portovo Q4Apartments', ['CAMILLA - Mostek', 'DEMI - Mostek', 'MARIAH - Mostek', 'BIANKA- Mostek', 'CHERYL - Mostek', 'CHANEL - Mostek']],
        ['12165373', 'Apartament Ciri Q4Apartments', ['CIRI - Letnica']],
        ['12217213', 'Osada Cetniewo by Q4Apartments', ['VICTORIA - Władysławowo']],
        ['12385670', 'Apartament Alexandra Q4Apartments', ['Alexandra- Gdynia Centrum']],
        ['13174814', 'Apartamenty Nexo Q4Apartments', ['Isabell - Nexo Puck', 'Blair - Nexo Puck', 'Nancy - Nexo Puck', 'Elva - Nexo Puck']],
        ['13401729', 'DOKI Living by Q4Apartments Parking & Foodhall', ['VALENTINE - Doki', 'ADELE- Doki', 'BONNIE - Doki', 'MONICA - Doki', 'CELINE- Doki', 'JUSTINE - Doki', 'ZARA - Doki']],
        ['14077512', 'Nadmorska Florina Apartamenty dwupoziomowe z tarasami', ['Florina C25', 'Florina B24', 'Florina D22', 'Florina B22', 'Florina C21', 'Florina B26', 'Florina C22']],
        ['14154269', 'Apartament Agnes Q4 Apartments', ['AGNES - Jelitkowski Dwór']],
        ['14359440', 'Apartamenty Na Klifie Q4 Apartments', ['NA KLIFIE F17 - Władysławowo', 'NA KLIFIE A16 - Władysławowo', 'NA KLIFIE C12 - Władysławowo', 'NA KLIFIE E32 - Władysławowo', 'NA KLIFIE F7 - Władysławowo', 'NA KLIFIE F14 - Władysławowo']],
        ['14518842', 'Bałtyckie Tarasy by Q4Apartments', ['ZENA - Bałtyckie Tarasy- Władysławowo', 'EMMA- Bałtyckie Tarasy- Władysławowo', 'NATALIE- Bałtyckie Tarasy- Władysławowo']],
        ['16673118', 'Apartament Nicole by Q4Apartments', ['Brak']],
        ['14607445', 'Louise Apartment Old Town Charm on Długa Street', ['LOUSIE - ul. Długa']],
        ['15277573', 'Apartament Grace Q4 Apartments', ['GRACE - Gdynia']],
        ['15399412', 'Apartamenty Żurawie Q4Apartments', ['RITA- Żurawie']],
        ['15648998', 'Sol Marina by Q4 Apartments', ['SOL MARINA II', 'SOL MARINA', 'SOL MARINA III']],
        ['16098953', 'Domki Slow Life Sarbsk', ['Arden domek w Sarbsku', 'Haven domek w Sarbsku']],
        ['16169985', 'Apartament Antonia Q4 Apartments', ['ANTONIA - Władysławowo']],
        ['16171320', 'Łebska Osada by Q4 Apartments - basen, parking', ['ŁEBSKA OSADA 4/2', 'ŁEBSKA OSADA 8/1', 'ŁEBSKA OSADA 4/1', 'ŁEBSKA OSADA 10/8', 'ŁEBSKA OSADA 8/5', 'ŁEBSKA OSADA 4/3', 'ŁEBSKA OSADA 4/9', 'ŁEBSKA OSADA 7/4', 'ŁEBSKA OSADA 9/1', 'ŁEBSKA OSADA 10/5']],
        ['16499438', 'Apartament Tamara Q4 Apartments', ['TAMARA']],
        ['16577002', 'Apartament Lido - basen, parking', ['LIDO- Łebska Osada 10/9']],
        ['16589595', 'Wydmove Łeba Q4 Apartments', ['Wydmove 307', 'Wydmove 210', 'Wydmove 212', 'Wydmove 110', 'Wydmove 8', 'Wydmove 16', 'Wydmove 102', 'Wydmove 216', 'Wydmove 6', 'Wydmove 106', 'Wydmove 108', 'Wydmove 202', 'Wydmove 10', 'Wydmove 214', 'Wydmove 11']],
        ['9960994', 'Apartamenty Aura 40 Q4Apartments', ['SUMMER - Aura 40', 'ARIA - Aura 40', 'MAYA - Aura 40 BRAK par.']],
      ]),
    },
  });
}());

} catch (e) { VBLog.error('mapy-obiektow', e); }
// ---- core.js ----
try {
// Telefony gości z Booking.com dla IdoBooking - autor: Damian Cisowski
// Zrodlo od 2.7.0: jarvis/tools/visitbaltic-skrypty/src/core.js (baza: rozszerzenie 1.4.1 z Dysku, logika 2.6.0).
/* eslint-disable no-console */
/*
 * Telefony gosci z Booking.com - autor: Damian Cisowski
 *
 * JAK TO DZIALA
 *  Uzytkownik (obiekt) jest zalogowany SAM w obu miejscach: w panelu IdoBooking i w Extranecie Booking.com.
 *  1. W panelu IdoBooking (prawy dolny rog) "Telefony z Booking.com" -> "1. Znajdz rezerwacje bez telefonu".
 *     Skrypt bierze rezerwacje z Booking.com (status przyjeta / w trakcie / oczekujaca, wyjazd od dzis),
 *     ktorych klient nie ma telefonu, czyta z karty rezerwacji numer rezerwacji Booking.com
 *     i dopasowuje hotel_id po nazwie miejsca noclegowego z listy obiektow Booking.com.
 *  2. "2. Start" otwiera karte Extranetu. Tam skrypt na kazdej rezerwacji klika "Pokaz numer telefonu",
 *     odczytuje numer, przekazuje go do karty panelu i po przerwie przechodzi do nastepnej rezerwacji.
 *  3. Karta panelu zapisuje telefon w kliencie i SPRAWDZA odczytem z serwera, ze sie zapisal.
 *
 * TRYB PROSTY (domyslny od 2.4.0)
 *  - jeden wlacznik "Uzupelniaj telefony automatycznie" = tryb czuwania: co minute nowe rezerwacje z Booking.com
 *    bez telefonu sa uzupelniane same (w tle, bez zaznaczania),
 *  - "SMS-y, ktore nie wyszly": historia rezerwacji (/panel/reservation/history/id/N) zapisuje kazda wysylke
 *    osobno ("Wysylka na numer ... szablonu wiadomosci SMS: <szablon> Status: wyslano|Blad"). Zalegly SMS =
 *    ostatnia proba danego szablonu nieudana (zwykle: automat wyslal, gdy klient nie mial telefonu).
 *    Jeden przycisk wysyla je ponownie przez "Wyslij wiadomosc" - panel wysyla wtedy SMS I e-mail,
 *    wiec e-mail dociera do goscia drugi raz (swiadomie, informujemy o tym w panelu).
 *  - przelacznik Prosty / Zaawansowany w naglowku; zaawansowany = pelne filtry, tryby pracy, wybor wiadomosci.
 *
 * BEZPIECZENSTWO KONTA BOOKING.COM
 *  - jedna rezerwacja naraz, przerwa losowa w zakresie z ustawien (domyslnie 15-30 s),
 *  - limit rezerwacji na jeden przebieg (domyslnie 30); limitu dziennego nie ma,
 *  - zatrzymanie od razu, gdy Booking pokaze logowanie, weryfikacje, blad albo strona nie odpowie,
 *  - 3 bledy z rzedu = pauza.
 *
 * RODO
 *  - numer telefonu nie trafia do konsoli ani do dziennika; w pamieci skryptu lezy tylko do chwili zapisu
 *    w panelu, potem jest kasowany,
 *  - dziennik zawiera wylacznie numery rezerwacji i status operacji.
 */
(function () {
  'use strict';

  const VERSION = '2.7.0';
  const K = {
    found: 'bt_found',       // wynik wyszukiwania z zaznaczeniem [{rid, clientId, bookingId, hotelId, object, dateFrom, dateTo, selected}]
    filters: 'bt_filters',   // ostatnio uzyte filtry
    pending: 'bt_pending',   // numery, ktorych zapis w panelu sie nie udal (do "Ponow zapis"), kasowane po sukcesie
    queue: 'bt_queue',       // zaznaczone pozycje biezacego przebiegu
    state: 'bt_state',       // {running, idx, limit, minS, maxS, startedAt, done, errorsInRow, stopReason}
    result: 'bt_result',     // {seq, bookingId, phone|null, status}
    log: 'bt_log',           // [{at, rid, bookingId, status}]
    daily: 'bt_daily',       // {day, count}
    settings: 'bt_settings', // {minS, maxS, limit, ui}
    resent: 'bt_resent',     // {rid: [szablon, ...]} - zalegle SMS-y juz ponowione z poziomu wtyczki
    hotelMaps: 'bt_hotel_maps', // {host: {at, list:[{hotelId,name,units}], manual:[{hotelId,name}], extra:{lokal: hotelId}}}
  };
  // Przerwa 15-30 s (losowa): tyle, ile Damian zaakceptowal jako minimum bezpieczne dla konta Booking.com.
  // Nizej nie schodzimy domyslnie - stale/krotkie odstepy to wzorzec, po ktorym Booking blokuje konta obiektow.
  const DEFAULTS = { minS: 15, maxS: 30, limit: 30, mode: 'step', batchSize: 5, bgTab: true, ui: 'simple' };
  const BOOKING_SOURCE = 'reservation-8';
  const ACTIVE_STATUSES = ['accepted', 'in_progress', 'waiting'];

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const today = () => new Date().toISOString().slice(0, 10);
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const getSettings = () => Object.assign({}, DEFAULTS, GM_getValue(K.settings, {}));
  const getState = () => GM_getValue(K.state, { running: false, idx: 0 });
  const setState = (patch) => { const s = Object.assign(getState(), patch); GM_setValue(K.state, s); return s; };

  function addLog(rid, bookingId, status) {
    const log = GM_getValue(K.log, []);
    log.push({ at: new Date().toLocaleString('pl-PL'), rid, bookingId, status });
    GM_setValue(K.log, log.slice(-500));
  }

  function bumpDaily() {
    const d = GM_getValue(K.daily, { day: today(), count: 0 });
    const cur = d.day === today() ? d : { day: today(), count: 0 };
    cur.count += 1;
    GM_setValue(K.daily, cur);
    return cur.count;
  }
  function dailyCount() {
    const d = GM_getValue(K.daily, { day: today(), count: 0 });
    return d.day === today() ? d.count : 0;
  }

  function extranetUrl(item) {
    return 'https://admin.booking.com/hotel/hoteladmin/extranet_ng/manage/booking.html?lang=pl'
      + '&res_id=' + encodeURIComponent(item.bookingId) + '&hotel_id=' + encodeURIComponent(item.hotelId);
  }

  // Numer kierunkowy: Booking podaje "+48 123 456 789" (spacja po kodzie kraju).
  // Gdy spacji brak - najdluzsze dopasowanie z listy kodow.
  const CC = ['1', '7', '20', '27', '30', '31', '32', '33', '34', '36', '39', '40', '41', '43', '44', '45', '46', '47', '48', '49',
    '51', '52', '53', '54', '55', '56', '57', '58', '60', '61', '62', '63', '64', '65', '66', '81', '82', '84', '86', '90', '91',
    '92', '93', '94', '95', '98', '212', '213', '216', '218', '234', '254', '351', '352', '353', '354', '355', '356', '357', '358',
    '359', '370', '371', '372', '373', '374', '375', '376', '377', '378', '380', '381', '382', '383', '385', '386', '387', '389',
    '420', '421', '423', '852', '886', '961', '962', '963', '964', '965', '966', '971', '972', '973', '974', '995', '996', '998'];
  function splitPhone(raw) {
    const s = String(raw || '').replace(/^tel:/i, '').trim();
    const m = s.match(/^\+(\d{1,3})[\s-]+(.+)$/);
    if (m) return { prefix: m[1], number: m[2].replace(/\D/g, '') };
    const digits = s.replace(/\D/g, '');
    if (s.startsWith('+') || s.startsWith('00')) {
      const d = s.startsWith('00') ? digits.slice(2) : digits;
      for (const len of [3, 2, 1]) {
        if (CC.includes(d.slice(0, len))) return { prefix: d.slice(0, len), number: d.slice(len) };
      }
    }
    // Bez kierunkowego: panel odrzuca numer z pustym kierunkowym. Polskie zapisy rozpoznajemy po dlugosci.
    if (digits.length === 9) return { prefix: '48', number: digits };
    if (digits.length === 11 && digits.startsWith('48')) return { prefix: '48', number: digits.slice(2) };
    return { prefix: '', number: digits };
  }

  // ======================================================================= PANEL IDOBOOKING
  function panelSide() {
    const gq = async (query, variables) => {
      const r = await fetch('/panel/graph-query/queryEntry', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, variables }),
      });
      const j = await r.json();
      if (j.errors) throw new Error(j.errors.map((e) => e.message).join('; '));
      return j.data;
    };
    const fetchDoc = async (url, opts) => {
      const r = await fetch(url, Object.assign({ credentials: 'include' }, opts || {}));
      if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
      return new DOMParser().parseFromString(await r.text(), 'text/html');
    };

    // Obiekty Booking.com: hotel_id, nazwa i polaczone miejsca noclegowe (po nazwie dopasowujemy rezerwacje).
    // Lista z Channel managera wymaga uprawnien, ktorych nie ma kazde konto. Dlatego zapamietujemy ja per panel
    // („mapa obiektow”): konto z dostepem zapisuje ja przy wczytaniu, konto bez dostepu uzywa zapisanej, mapy
    // dolaczonej do rozszerzenia (mapy-obiektow.js) albo obiektow dopisanych recznie. Do tego przypisania
    // recznie: lokal z panelu -> hotel_id (gdy dojdzie nowy lokal).
    let hotelsCache = null;
    const mapKey = () => location.hostname;
    const getMap = () => GM_getValue(K.hotelMaps, {})[mapKey()] || null;
    const saveMap = (patch) => {
      const all = GM_getValue(K.hotelMaps, {});
      all[mapKey()] = Object.assign({ list: [], manual: [], extra: {} }, all[mapKey()] || {}, patch);
      GM_setValue(K.hotelMaps, all);
      hotelsCache = null;
    };
    const bundledMap = () => ((typeof window !== 'undefined' && window.__btBundledMaps) || {})[mapKey()] || null;

    async function readPanelHotels() {
      const doc = await fetchDoc('/panel/booking-com-accounts/list/toplayer-content/true', {
        method: 'POST', headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      const list = [];
      doc.querySelectorAll('tr').forEach((tr) => {
        const tds = tr.querySelectorAll('td');
        const m = tr.textContent.match(/\((\d{6,10})\)/);
        if (!m || tds.length < 5) return;
        const name = tds[0].innerText.replace(/\(\d{6,10}\)/, '').replace(/\s+/g, ' ').trim();
        list.push({ hotelId: m[1], name, units: tds[4].innerText.split(',').map((u) => u.replace(/\s+/g, ' ').trim()).filter(Boolean) });
      });
      return list;
    }

    function buildHotels(base, source, at) {
      const saved = getMap() || {};
      const byUnit = new Map();
      const byId = new Map();
      for (const h of base || []) {
        byId.set(h.hotelId, { hotelId: h.hotelId, name: h.name || ('Obiekt ' + h.hotelId) });
        (h.units || []).map(norm).filter(Boolean).forEach((u) => byUnit.set(u, h.hotelId));
      }
      for (const h of saved.manual || []) if (!byId.has(h.hotelId)) byId.set(h.hotelId, { hotelId: h.hotelId, name: h.name || ('Obiekt ' + h.hotelId), manual: true });
      for (const [u, id] of Object.entries(saved.extra || {})) {
        byUnit.set(norm(u), id);
        if (!byId.has(id)) byId.set(id, { hotelId: id, name: 'Obiekt ' + id, manual: true });
      }
      const list = [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'pl'));
      return { byUnit, list, source, at };
    }

    async function loadHotels(force) {
      if (hotelsCache && !force) return hotelsCache;
      let panel = null;
      let err = '';
      try { panel = await readPanelHotels(); } catch (e) { err = e.message; }
      if (panel && panel.length) {
        saveMap({ at: new Date().toISOString(), list: panel });
        hotelsCache = buildHotels(panel, 'panel', getMap().at);
        return hotelsCache;
      }
      const saved = getMap();
      const bundled = bundledMap();
      if (saved && saved.list && saved.list.length) hotelsCache = buildHotels(saved.list, 'zapisana', saved.at);
      else if (bundled && bundled.list && bundled.list.length) hotelsCache = buildHotels(bundled.list, 'rozszerzenie', bundled.at);
      else if (saved && ((saved.manual || []).length || Object.keys(saved.extra || {}).length)) hotelsCache = buildHotels([], 'reczna', saved.at);
      else {
        throw new Error('to konto nie widzi listy obiektów Booking.com (Channel manager)' + (err ? ' [' + err + ']' : '')
          + '. Dodaj obiekty ręcznie albo wklej mapę zapisaną na koncie z dostępem.');
      }
      return hotelsCache;
    }

    // Zakres dat z gotowego wyboru albo z pol "od / do".
    const ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    function rangeFor(f) {
      const n = new Date();
      const t0 = new Date(n.getFullYear(), n.getMonth(), n.getDate());
      const add = (days) => new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() + days);
      switch (f.preset) {
        case 'from_today': return [ymd(t0), '2099-12-31'];
        case 'next_7': return [ymd(t0), ymd(add(6))];
        case 'next_14': return [ymd(t0), ymd(add(13))];
        case 'next_30': return [ymd(t0), ymd(add(29))];
        case 'this_month': return [ymd(new Date(n.getFullYear(), n.getMonth(), 1)), ymd(new Date(n.getFullYear(), n.getMonth() + 1, 0))];
        case 'next_month': return [ymd(new Date(n.getFullYear(), n.getMonth() + 1, 1)), ymd(new Date(n.getFullYear(), n.getMonth() + 2, 0))];
        case 'month_after': return [ymd(new Date(n.getFullYear(), n.getMonth() + 2, 1)), ymd(new Date(n.getFullYear(), n.getMonth() + 3, 0))];
        case 'last_7': return [ymd(add(-6)), ymd(t0)];
        case 'last_30': return [ymd(add(-29)), ymd(t0)];
        default: return [f.from || ymd(t0), f.to || '2099-12-31'];
      }
    }

    async function collect(f, onProgress) {
      onProgress('Pobieram listę obiektów Booking.com...');
      const hotels = await loadHotels();
      const [dFrom, dTo] = rangeFor(f);
      const hotelSet = new Set(f.hotels || []);
      const Q = `query q($p:Int,$st:[ReservationStatus!],$df:[DateFilter!],$s:ReservationSortOptions){ reservationGate {
        reservationList(page:$p, itemsPerPage:100, reservationStatus:$st, dateFilterList:$df, sortBy:$s, offerFilter: only_reservations) {
          id dateFrom dateTo dateAdd status sourceId client { id phone { number } } objectList { nameInPanel } }
        pageInfo { pageCount itemCount } } }`;
      const vars = { st: f.statuses, df: [{ dateFrom: dFrom, dateTo: dTo, type: f.dateType }], s: f.sort };
      const cands = [];
      let scanned = 0;
      for (let p = 1; ; p++) {
        const d = await gq(Q, Object.assign({ p }, vars));
        const g = d.reservationGate;
        onProgress('Rezerwacje w panelu: strona ' + p + ' / ' + g.pageInfo.pageCount + ' (pasujących do dat: ' + g.pageInfo.itemCount + ')');
        for (const r of g.reservationList) {
          scanned++;
          if (r.sourceId !== BOOKING_SOURCE || !r.client) continue;
          if (f.onlyNoPhone && r.client.phone && r.client.phone.number) continue;
          const objName = (r.objectList[0] || {}).nameInPanel || '';
          const hotelId = hotels.byUnit.get(norm(objName)) || '';
          if (hotelSet.size && !hotelSet.has(hotelId)) continue;
          cands.push({ r, objName, hotelId });
        }
        if (p >= g.pageInfo.pageCount) break;
        await sleep(300);
      }
      const seenClients = new Set();
      const found = [];
      const skipped = [];
      const max = Math.max(1, f.max || 200);
      for (let i = 0; i < cands.length && found.length < max; i++) {
        const { r, objName, hotelId } = cands[i];
        if (seenClients.has(r.client.id)) continue;
        onProgress('Karty rezerwacji: ' + (i + 1) + ' / ' + Math.min(cands.length, max) + ' (znaleziono ' + found.length + ')');
        if (f.skipRids && f.skipRids.has(String(r.id))) continue; // czuwanie: juz obsluzona
        if (!hotelId) { skipped.push({ rid: r.id, unit: objName, why: 'nie znaleziono obiektu Booking.com dla miejsca: ' + objName }); continue; }
        const doc = await fetchDoc('/panel/reservation/read/id/' + r.id);
        const m = doc.body.textContent.match(/Rezerwacja z serwisu Booking\.com \(ID = (\d+)\)/);
        if (!m) { skipped.push({ rid: r.id, why: 'brak numeru Booking.com na karcie' }); continue; }
        seenClients.add(r.client.id);
        found.push({
          rid: r.id, clientId: r.client.id, bookingId: m[1], hotelId, object: objName,
          dateFrom: r.dateFrom, dateTo: r.dateTo, status: r.status, selected: true,
        });
        await sleep(250);
      }
      if (window.VBLog) window.VBLog.add('panel', 'szukanie: przejrzano ' + scanned + ' rezerwacji, z Booking.com bez telefonu ' + cands.length
        + ', do uzupełnienia ' + found.length + ', pominięte ' + skipped.length
        + (skipped.length ? ' (' + [...new Set(skipped.map((x) => x.why.replace(/: .*/, '')))].join('; ') + ')' : '')
        + ', obiekty Booking.com: ' + hotels.byUnit.size + ' lokali', skipped.length ? 'warn' : 'info');
      return { found, skipped, scanned, range: [dFrom, dTo], more: cands.length > found.length + skipped.length };
    }

    // Zapis telefonu w kliencie. Cialo POST budowane recznie z pol formularza (bez new FormData(form)).
    async function writePhone(clientId, phone) {
      const doc = await fetchDoc('/panel/client/read/id/' + clientId);
      const form = [...doc.forms].find((f) => /\/panel\/client\/update/.test(f.getAttribute('action') || ''));
      if (!form) throw new Error('brak formularza klienta');
      if ((form.elements.phone && form.elements.phone.value.trim())) return 'klient ma juz telefon - pominieto';
      // Pola, ktore panel wylacza regulami formularza - przegladarka ich nie wysyla, wiec my tez nie.
      const val = (n) => { const e = form.elements[n]; if (!e) return ''; if (e.length && !e.tagName) { const c = [...e].find((x) => x.checked); return c ? c.value : ''; } return e.value; };
      const ruleDisabled = new Set();
      if (val('r_same') === '2') {
        ['guest_first_name', 'guest_last_name', 'guest_street', 'guest_zipcode', 'guest_city', 'guest_region_id',
          'guest_language_id', 'guest_email', 'guest_phone', 'guest_phone_prefix'].forEach((n) => ruleDisabled.add(n));
      }
      if (val('invoice_is_company') === '0') ['invoice_nip', 'invoice_company_name'].forEach((n) => ruleDisabled.add(n));
      const fd = new FormData();
      for (const el of form.elements) {
        if (!el.name || el.disabled || ruleDisabled.has(el.name)) continue;
        if ((el.type === 'radio' || el.type === 'checkbox') && !el.checked) continue;
        if (el.type === 'file' || el.type === 'submit' || el.type === 'button') continue;
        if (el.type === 'password') { fd.append(el.name, ''); continue; }
        if (el.tagName === 'SELECT' && el.multiple) { [...el.selectedOptions].forEach((o) => fd.append(el.name, o.value)); continue; }
        fd.append(el.name, el.value);
      }
      const { prefix, number } = splitPhone(phone);
      if (!number) throw new Error('nie udalo sie odczytac numeru');
      fd.set('phone_prefix', prefix ? '+' + prefix : ''); // panel trzyma kierunkowy z plusem, np. +48
      fd.set('phone', number);
      fd.set('r_pw', 'n');
      // Wysylka jak klikniecie "Zapisz zmiany" na karcie klienta: kodowanie formularza (zwykle urlencoded, nie multipart)
      // i strona odsylajaca = karta klienta. Panel 8990 odrzucal 403 zapis multipart wyslany z listy rezerwacji.
      const multipart = /multipart/i.test(form.getAttribute('enctype') || '');
      const body = multipart ? fd : new URLSearchParams([...fd.entries()].map(([k, v]) => [k, String(v)]));
      const r = await fetch(form.getAttribute('action'), {
        method: 'POST', credentials: 'include', body, referrer: location.origin + '/panel/client/read/id/' + clientId,
      });
      if (!r.ok) {
        // 403 = brak uprawnien konta do edycji klientow albo blokada zapory; tytul strony bledu mowi, ktore z nich
        const eDoc = new DOMParser().parseFromString(await r.text().catch(() => ''), 'text/html');
        const why = ((eDoc.querySelector('h1, h2, .alert, title') || {}).textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120);
        throw new Error('zapis HTTP ' + r.status + (r.status === 403 ? ' - panel odmówił zapisu klienta (uprawnienia konta lub zapora)' : '') + (why ? ': ' + why : ''));
      }
      // komunikat walidacji panelu z odpowiedzi (np. "Nieprawidlowy numer telefonu...")
      const resp = new DOMParser().parseFromString(await r.text(), 'text/html');
      const panelMsg = [...resp.querySelectorAll('.alert-danger, .help-block, .error, .has-error .help-inline')]
        .map((e) => e.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean)[0] || '';
      // ksztalt numeru bez cyfr - do diagnozy, bez danych osobowych
      const shape = (prefix ? '+' + prefix.replace(/\d/g, '9') + ' ' : '(bez kierunkowego) ') + number.replace(/\d/g, '9');
      // dowod = odczyt z serwera
      const check = await fetchDoc('/panel/client/read/id/' + clientId);
      const f2 = [...check.forms].find((f) => /\/panel\/client\/update/.test(f.getAttribute('action') || ''));
      const saved = f2 && f2.elements.phone ? f2.elements.phone.value.replace(/\D/g, '') : '';
      if (saved !== number) throw new Error('panel nie przyjal numeru ' + shape + (panelMsg ? ' - ' + panelMsg.slice(0, 140) : ''));
      return 'zapisano';
    }

    // Wynik obsluguje tylko karta panelu, ktora kliknela Start (inne otwarte karty panelu nic nie zapisuja).
    const tabToken = sessionStorage.getItem('bt_tab') || String(Date.now()) + Math.random().toString(36).slice(2);
    sessionStorage.setItem('bt_tab', tabToken);
    const isOwner = () => getState().ownerTab === tabToken;

    let lastSeq = 0;
    async function onResult(res) {
      if (!res || res.seq === lastSeq || !isOwner()) return;
      lastSeq = res.seq;
      const q = GM_getValue(K.queue, []);
      const item = q.find((x) => x.bookingId === res.bookingId);
      GM_deleteValue(K.result); // numer znika z pamieci skryptu
      if (!item) return;
      // przerobiona rezerwacja wypada z zaznaczenia - kolejny Start nie odslania jej drugi raz
      GM_setValue(K.found, GM_getValue(K.found, []).map((x) => (x.bookingId === item.bookingId ? Object.assign(x, { selected: false }) : x)));
      if (!res.phone) { addLog(item.rid, item.bookingId, res.status || 'brak numeru w Booking.com'); render(); return; }
      await saveOne(item, res.phone);
      render();
    }

    // Ponowna wysylka wiadomosci po dopisaniu telefonu - te same wiadomosci, co "Wyslij wiadomosc" na karcie
    // rezerwacji (POST /panel/reservation/send-email-ajax/id/<rez>/type/<typ>). Wysylamy tylko zaznaczone przez
    // uzytkownika i tylko te, ktore panel oferuje na karcie tej rezerwacji. Prosby o wplate nigdy.
    const RESEND = [
      { id: 'confirm', label: 'Potwierdzenie rezerwacji', short: 'potwierdzenie', match: (t) => /current_reservation/.test(t) },
      { id: 'directions', label: 'Instrukcja dojazdu', short: 'instrukcja', match: (t) => /directions/.test(t) },
      { id: 'codes', label: 'Kody do zamka', short: 'kody', match: (t, txt) => /pin|lock|passcode|code/i.test(t) || /kod|pin|zamk/i.test(txt) },
    ];
    // Te same wiadomosci co menu "Wyslij wiadomosc" w nowym widoku rezerwacji (2026-10-14, zmierzone w kodzie panelu):
    // co wolno wyslac = reservationList { messageOperationsData { userCanSend... } }, wysylka = mutacja
    // sendReservationMessage(reservationId, type: MailType) - wysyla e-mail i SMS. Prosby o wplate pomijamy zawsze.
    const MAIL_TYPES = [
      { type: 'current_reservation_state', flag: 'userCanSendCurrentReservationState', text: 'Bieżący stan rezerwacji' },
      { type: 'directions_info', flag: 'userCanSendDirectionsInfo', text: 'Instrukcja dojazdu' },
      { type: 'lock_pins', flag: 'userCanSendLockPins', text: 'Kody do zamka' },
    ];
    async function availableMessages(rid) {
      const d = await gq('query m($id:Int!){reservationGate{reservationList(reservationIds:[$id],offerFilter:both){id messageOperationsData{'
        + MAIL_TYPES.map((t) => t.flag).join(' ') + '}}}}', { id: Number(rid) });
      const r = (d.reservationGate.reservationList || [])[0];
      const ops = (r && r.messageOperationsData) || {};
      return MAIL_TYPES.filter((t) => ops[t.flag] === true).map((t) => ({ type: t.type, text: t.text }));
    }
    async function sendType(rid, type) {
      try {
        const d = await gq('mutation s($id:Int!,$t:MailType!){reservationAction{sendMessage(reservationId:$id,type:$t){status}}}', { id: Number(rid), t: type });
        const st = d && d.reservationAction && d.reservationAction.sendMessage && d.reservationAction.sendMessage.status;
        return !!st && !/err|fail|blad|błąd/i.test(String(st));
      } catch (e) { return false; }
    }
    async function resend(rid) {
      // tryb prosty nie wysyla nic sam - zalegle SMS-y ponawia uzytkownik jednym przyciskiem
      if (getSettings().ui !== 'advanced') return '';
      const want = RESEND.filter((r) => (getSettings().resend || []).includes(r.id));
      if (!want.length) return '';
      const avail = await availableMessages(rid);
      const sent = [];
      const missed = [];
      for (const w of want) {
        const hit = avail.find((a) => w.match(a.type, a.text));
        if (!hit) { missed.push(w.short + ' (brak na karcie)'); continue; }
        const ok = await sendType(rid, hit.type);
        (ok ? sent : missed).push(w.short);
        await sleep(500);
      }
      return (sent.length ? ' · wysłano ponownie: ' + sent.join(', ') : '') + (missed.length ? ' · NIE wysłano: ' + missed.join(', ') : '');
    }

    // Zalegle SMS-y: historia rezerwacji ma wiersz na kazda wysylke, np.
    // "Wysylka na numer <pusty> szablonu wiadomosci SMS: Kod i instrukcja otwarcia zamka Status: Blad".
    // Zalegly = ostatnia proba danego szablonu nieudana. Prosby o wplate pomijamy zawsze.
    const plTime = (s) => {
      const m = String(s).match(/(\d{2})\.(\d{2})\.(\d{4}),?\s*(\d{2}):(\d{2})/);
      return m ? new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]).getTime() : 0;
    };
    async function missedSms(rid) {
      const doc = await fetchDoc('/panel/reservation/history/id/' + rid);
      const last = new Map(); // szablon -> {at, ok}; historia jest od najnowszych, remis = pierwszy wiersz
      doc.querySelectorAll('table tr').forEach((tr) => {
        const tds = [...tr.children].filter((c) => c.tagName === 'TD');
        if (tds.length < 3) return;
        const op = tds[2].textContent.replace(/\s+/g, ' ');
        const m = op.match(/Wysyłka na numer\s*(\S*)\s*szablonu wiadomości SMS:\s*(.+?)\s*Status:\s*([^\s[]+)/i);
        if (!m) return;
        const at = plTime(tds[0].textContent);
        const prev = last.get(m[2]);
        if (!prev || at > prev.at) last.set(m[2], { at, ok: /wys[łl]ano/i.test(m[3]) });
      });
      return [...last.entries()].filter(([tpl, v]) => !v.ok && !/wp[łl]at|p[łl]atno/i.test(tpl)).map(([tpl]) => tpl);
    }
    const tplKey = (s) => norm(s).replace(/[^a-z0-9ąćęłńóśźż ]/g, '').trim();
    // szablon z historii (nazwa ustawiona przez obiekt) -> typ wiadomosci z menu "Wyslij wiadomosc"
    function matchTemplate(avail, tpl) {
      const t = tplKey(tpl);
      return avail.find((a) => (/kod|zamk|pin/.test(t) && /lock|pin/.test(a.type))
        || (/dojazd/.test(t) && /directions/.test(a.type))
        || (/potwierdz|stan rezerwacji|bieżąc/.test(t) && /current_reservation/.test(a.type))) || null;
    }
    // sprawdzamy rezerwacje, w ktorych telefon dopisala wtyczka (dziennik), najnowsze 40
    let missed = [];
    let missedAt = 0;
    let missedErr = 0; // rezerwacje, ktorych historii nie dalo sie odczytac - wtedy NIE mowimy "wszystko wyszlo"
    let missedNotOffered = 0; // zalegle SMS-y, ktorych panel nie pozwala wyslac ponownie (brak w "Wyslij wiadomosc")
    // Szybkosc: tylko rezerwacje uzupelnione w ostatnich 14 dniach, 4 naraz, wynik pamietany 10 min na rezerwacje
    // (wczesniej: 40 po kolei z przerwa 200 ms = kilkanascie-kilkadziesiat sekund przy kazdym wejsciu w "Prosty").
    const missedCache = new Map(); // rid -> { at, all }
    async function findMissed(force) {
      const resent = GM_getValue(K.resent, {});
      const since = Date.now() - 14 * 864e5;
      const rids = [...new Set(GM_getValue(K.log, []).filter((l) => /^zapisano/.test(l.status) && plTime(l.at) >= since)
        .map((l) => String(l.rid)))].slice(-40);
      const out = [];
      let err = 0;
      let notOffered = 0;
      const queue = rids.slice();
      const worker = async () => {
        while (queue.length) {
          const rid = queue.shift();
          try {
            let c = missedCache.get(rid);
            if (force || !c || Date.now() - c.at > 600000) {
              c = { at: Date.now(), all: await missedSms(rid) };
              missedCache.set(rid, c);
            }
            const all = c.all.filter((t) => !(resent[rid] || []).includes(t));
            if (all.length) {
              // pokazujemy tylko to, co panel pozwala wyslac tej rezerwacji (jak menu "Wyslij wiadomosc")
              const avail = await availableMessages(rid);
              const tpls = all.filter((t) => matchTemplate(avail, t));
              notOffered += all.length - tpls.length;
              if (tpls.length) out.push({ rid, tpls });
            }
          } catch (e) { err++; }
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
      out.sort((a, b) => Number(b.rid) - Number(a.rid));
      missed = out;
      missedErr = err;
      missedNotOffered = notOffered;
      missedAt = Date.now();
      return out;
    }
    async function sendMissed() {
      const resent = GM_getValue(K.resent, {});
      let ok = 0;
      let bad = 0;
      for (const x of missed) {
        const avail = await availableMessages(x.rid).catch(() => []);
        for (const tpl of x.tpls) {
          const hit = matchTemplate(avail, tpl);
          if (hit && await sendType(x.rid, hit.type)) { ok++; (resent[x.rid] = resent[x.rid] || []).push(tpl); } else bad++;
          await sleep(500);
        }
      }
      GM_setValue(K.resent, resent);
      return { ok, bad };
    }

    // Nieudany zapis: numer zostaje w pamieci skryptu (tylko do ponowienia), zeby nie odslaniac go w Booking.com drugi raz.
    async function saveOne(item, phone) {
      const pend = GM_getValue(K.pending, {});
      try {
        const st = await writePhone(item.clientId, phone);
        delete pend[item.bookingId];
        const extra = st === 'zapisano' ? await resend(item.rid).catch(() => ' · NIE wysłano: błąd ponownej wysyłki') : '';
        addLog(item.rid, item.bookingId, st + extra);
      } catch (e) {
        pend[item.bookingId] = { phone, rid: item.rid, clientId: item.clientId };
        addLog(item.rid, item.bookingId, 'BLAD zapisu: ' + e.message + ' (numer zachowany - "Ponów zapis")');
      }
      GM_setValue(K.pending, pend);
    }

    // ---------------------------------------------------------------- UI
    // Panel w Shadow DOM: style panelu IdoBooking (bootstrap, ace) nie przenikaja do srodka i odwrotnie.
    // Ikony: Lucide (https://lucide.dev), licencja ISC - darmowe, do uzytku komercyjnego.
    const PHONE = 'M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z';
    const ICON = {
      phone: '<path d="' + PHONE + '"/>',
      phoneIn: '<polyline points="16 2 16 8 22 8"/><line x1="22" x2="16" y1="2" y2="8"/><path d="' + PHONE + '"/>',
      search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
      play: '<polygon points="6 3 20 12 6 21 6 3"/>',
      pause: '<rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/>',
      stop: '<rect width="14" height="14" x="5" y="5" rx="2"/>',
      skip: '<polygon points="5 4 15 12 5 20 5 4"/><line x1="19" x2="19" y1="5" y2="19"/>',
      x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
      cal: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M3 10h18"/><path d="M8 2v4"/><path d="M17 14h-6"/><path d="M13 18H7"/><path d="M7 14h.01"/><path d="M17 18h.01"/>',
      building: '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/>',
      shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
      list: '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
      gauge: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
      layers: '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
      refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
      chev: '<path d="m9 18 6-6-6-6"/>',
      arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
      ext: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
      lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    };
    const ic = (n, cls) => '<svg class="i ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true">' + ICON[n] + '</svg>';

    const css = `
      :host{all:initial}
      *{box-sizing:border-box}
      /* Paleta "swit nad Tatrami": gleboki atrament, morska zielen (glowny), ciepla morela (akcent). */
      .app{--navy:#0d4f4c;--navy2:#13827a;--abyss:#081a22;--ink:#10202a;--ink2:#36505b;--mute:#6b8189;--line:#e1e8ea;--line2:#eef3f4;
        --bg:#f5f8f7;--amber:#ffb36b;--coral:#ff7a6b;--amber-ink:#7a3d12;--ok:#0f7a53;--ok-bg:#eafaf2;--err:#c0352b;--err-bg:#fff2f0;
        --warn:#b25a06;--warn-bg:#fff8ec;--info:#0f6f8f;--info-bg:#ecf8fb;
        --grad:linear-gradient(135deg,#0d4f4c 0%,#13827a 55%,#1aa58f 100%);
        --warm:linear-gradient(135deg,#ffc27a 0%,#ff9a6b 55%,#ff6f7d 100%);
        --sans:ui-sans-serif,-apple-system,"SF Pro Text","Segoe UI Variable Text","Segoe UI",Roboto,sans-serif;
        --mono:ui-monospace,"SF Mono","JetBrains Mono","Cascadia Mono",Menlo,monospace;
        font:13px/1.45 var(--sans);color:var(--ink);-webkit-font-smoothing:antialiased}
      .i{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;flex:none}
      .i.fill{fill:currentColor;stroke:none}
      button{font:inherit;color:inherit;cursor:pointer}
      button:disabled{cursor:not-allowed;opacity:.45}
      :focus-visible{outline:2px solid var(--info);outline-offset:2px}

      /* przycisk startowy */
      .fab{position:fixed;right:20px;bottom:20px;z-index:2147483000;display:flex;align-items:center;gap:10px;
        padding:4px;border:1px solid transparent;border-radius:999px;color:#fff;font-weight:600;letter-spacing:.01em;
        background:linear-gradient(135deg,#0b2730,#0d4f4c 60%,#13827a) padding-box,
          linear-gradient(120deg,rgba(255,194,122,.9),rgba(26,165,143,.6),rgba(255,111,125,.8)) border-box;
        box-shadow:0 14px 34px -10px rgba(8,26,34,.6),0 2px 6px rgba(8,26,34,.25);
        transition:transform .2s ease,box-shadow .2s ease}
      .fab:hover{transform:translateY(-2px);box-shadow:0 20px 40px -12px rgba(8,26,34,.65),0 3px 8px rgba(8,26,34,.25)}
      .fab .badge{display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:var(--warm);color:#3a1407;
        box-shadow:inset 0 1px 0 rgba(255,255,255,.5),0 4px 10px -3px rgba(255,111,125,.6)}
      .fab .badge .i{width:16px;height:16px;stroke-width:2.1}
      .fab{position:fixed}.fab .dot{position:absolute;top:2px;right:2px;border:2px solid #0d4f4c;width:8px;height:8px;border-radius:50%;background:#4ade80;box-shadow:0 0 0 0 rgba(74,222,128,.7);animation:pulse 1.6s infinite}
      .open .fab{opacity:0;pointer-events:none;transform:translateY(8px)}
      .app.nofab .fab{display:none}

      /* panel boczny */
      .drawer{position:fixed;top:12px;right:12px;bottom:12px;z-index:2147483001;width:min(600px,calc(100vw - 24px));
        display:flex;flex-direction:column;background:#fff;border-radius:18px;overflow:hidden;
        box-shadow:0 30px 80px -20px rgba(15,23,42,.45),0 0 0 1px rgba(15,23,42,.06);
        transform:translateX(calc(100% + 24px));transition:transform .32s cubic-bezier(.2,.8,.2,1)}
      .open .drawer{transform:none}

      /* naglowek: zorza (morska zielen + morela + koral) nad sylwetka grani */
      .hd{position:relative;padding:20px 20px 18px;color:#fff;overflow:hidden;background:
        url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 120' preserveAspectRatio='none'%3E%3Cpath d='M0 120V86l48-22 34 14 52-38 40 26 36-18 58 44 46-30 30 12 62-46 44 32 38-16 54 40 58-28v104z' fill='%23ffffff' fill-opacity='.05'/%3E%3Cpath d='M0 120v-18l70-20 46 12 64-26 52 22 74-30 60 26 48-12 66 22 50-16 70 24v36z' fill='%23ffffff' fill-opacity='.06'/%3E%3C/svg%3E") bottom/100% 70% no-repeat,
        radial-gradient(70% 120% at 0% 0%,rgba(26,165,143,.55),transparent 60%),
        radial-gradient(60% 110% at 100% 0%,rgba(255,154,107,.42),transparent 62%),
        radial-gradient(50% 90% at 70% 100%,rgba(255,111,125,.22),transparent 70%),
        linear-gradient(160deg,#0a2129 0%,#0c3438 55%,#0b2a33 100%)}
      .hd::after{content:"";position:absolute;inset:auto 0 0 0;height:1px;background:linear-gradient(90deg,transparent,rgba(255,194,122,.6),rgba(26,165,143,.6),transparent)}
      .hd-top{position:relative;z-index:1;display:flex;align-items:center;gap:12px}
      .logo{display:grid;place-items:center;width:42px;height:42px;border-radius:13px;background:var(--warm);color:#3a1407;
        box-shadow:inset 0 1px 0 rgba(255,255,255,.55),0 8px 20px -6px rgba(255,111,125,.65)}
      .logo .i{width:21px;height:21px;stroke-width:2}
      .ttl{flex:1;min-width:0}
      .ttl b{display:block;font-size:16px;letter-spacing:-.01em}
      .ttl span{display:flex;align-items:center;gap:6px;font-size:12px;color:rgba(255,255,255,.7)}
      .ttl span .i{width:12px;height:12px}
      .ver{font:11px var(--mono);padding:2px 7px;border-radius:6px;background:rgba(255,255,255,.1);color:rgba(255,255,255,.8)}
      .xbtn{display:grid;place-items:center;width:32px;height:32px;border:0;border-radius:9px;background:rgba(255,255,255,.08);color:#fff}
      .xbtn:hover{background:rgba(255,255,255,.18)}
      .pill{display:inline-flex;align-items:center;gap:7px;margin-top:14px;padding:5px 11px 5px 9px;border-radius:999px;
        font-size:12px;font-weight:600;background:rgba(255,255,255,.1);color:#fff}
      .pill i{width:8px;height:8px;border-radius:50%;background:#94a3b8}
      .pill.run i{background:#4ade80;animation:pulse 1.6s infinite}
      .pill.pause i,.pill.login i{background:var(--amber)}
      .pill.stop i{background:#f87171}
      .pill small{font-weight:500;color:rgba(255,255,255,.7)}

      .kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:1px;background:var(--line);border-bottom:1px solid var(--line)}
      .kpi{background:#fff;padding:12px 14px}
      .kpi b{display:block;font:600 22px/1.1 var(--sans);letter-spacing:-.02em;font-variant-numeric:tabular-nums}
      .kpi span{font-size:11px;color:var(--mute);text-transform:uppercase;letter-spacing:.07em}
      .kpi.ok b{color:var(--ok)}.kpi.err b{color:var(--err)}
      .meter{padding:10px 20px;background:var(--bg);border-bottom:1px solid var(--line);display:flex;align-items:center;gap:12px;font-size:12px;color:var(--mute)}
      .bar{flex:1;height:6px;border-radius:99px;background:#e2e8f0;overflow:hidden}
      .bar>i{display:block;height:100%;border-radius:99px;background:var(--grad);transition:width .4s ease}
      .bar.day>i{background:var(--warm)}
      .meter b{color:var(--ink);font-variant-numeric:tabular-nums}

      .body{flex:1;overflow:auto;padding:16px 20px 20px;background:var(--bg)}
      .card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:14px 16px;margin-bottom:12px;
        box-shadow:0 1px 2px rgba(15,23,42,.04)}
      .lbl{display:flex;align-items:center;gap:8px;margin:0 0 10px;font-size:11px;font-weight:700;color:var(--mute);
        text-transform:uppercase;letter-spacing:.08em}
      .lbl .i{width:14px;height:14px}
      .lbl em{margin-left:auto;font-style:normal;font-weight:600;text-transform:none;letter-spacing:0;color:var(--ink2)}
      .sub{margin:12px 0 8px;font-size:12px;font-weight:600;color:var(--ink2)}

      .seg{display:flex;padding:3px;border-radius:10px;background:#eef2f7;gap:2px}
      .seg button{flex:1;border:0;border-radius:8px;padding:7px 8px;background:transparent;font-weight:600;color:var(--ink2);font-size:12.5px}
      .seg button.on{background:#fff;color:var(--navy);box-shadow:0 1px 3px rgba(15,23,42,.12)}
      .chips{display:flex;flex-wrap:wrap;gap:6px}
      .chip{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line);border-radius:999px;padding:5px 11px;
        background:#fff;font-size:12.5px;font-weight:500;color:var(--ink2);cursor:pointer;user-select:none;transition:all .15s}
      .chip:hover{border-color:#cbd5e1}
      .chip.on{background:var(--grad);border-color:transparent;color:#fff;box-shadow:0 4px 10px -4px rgba(13,79,76,.6)}
      .chip input{display:none}
      .range{display:flex;align-items:center;gap:8px;margin-top:12px;padding:9px 12px;border-radius:10px;
        background:var(--info-bg);color:var(--info);font-weight:600;font-variant-numeric:tabular-nums}
      .range .i{width:15px;height:15px}
      .dates{display:flex;gap:10px;margin-top:12px}
      .field{display:flex;flex-direction:column;gap:5px;flex:1;font-size:12px;font-weight:600;color:var(--ink2)}
      .field input,.field select,.num,.srch{font:inherit;color:var(--ink);background:#fff;border:1px solid #d5dce6;
        border-radius:9px;padding:7px 10px;outline:none;transition:border-color .15s,box-shadow .15s}
      .field input:focus,.field select:focus,.num:focus,.srch:focus{border-color:#7aa2e3;box-shadow:0 0 0 3px rgba(23,92,211,.12)}
      .num{width:76px;font-variant-numeric:tabular-nums}
      .grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
      .grid4{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}

      .sw{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 0 0;cursor:pointer}
      .sw+.sw{border-top:1px solid var(--line2);margin-top:10px}
      .sw b{display:block;font-size:13px}
      .sw small{display:block;color:var(--mute);font-size:12px}
      .sw input{display:none}
      .tg{flex:none;width:38px;height:22px;border-radius:99px;background:#cbd5e1;position:relative;transition:background .2s}
      .tg::after{content:"";position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:#fff;
        box-shadow:0 1px 2px rgba(0,0,0,.25);transition:transform .2s}
      .sw input:checked+.tg{background:var(--grad)}
      .sw input:checked+.tg::after{transform:translateX(16px)}

      .picker{border:1px solid var(--line);border-radius:12px;overflow:hidden}
      .picker-top{display:flex;gap:8px;padding:8px;background:var(--bg);border-bottom:1px solid var(--line)}
      .srch{flex:1;padding-left:30px;background:#fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='2' stroke-linecap='round'%3E%3Ccircle cx='11' cy='11' r='7'/%3E%3Cpath d='m20 20-3.5-3.5'/%3E%3C/svg%3E") no-repeat 9px 50%/14px}
      .hl{max-height:190px;overflow:auto;padding:4px}
      .h{display:flex;align-items:center;gap:10px;padding:6px 8px;border-radius:8px;cursor:pointer}
      .h:hover{background:var(--bg)}
      .h span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .h code{font:11px var(--mono);color:var(--mute)}
      .hint{padding:8px 10px;font-size:12px;color:var(--mute);border-top:1px solid var(--line)}
      .cb{appearance:none;-webkit-appearance:none;flex:none;width:16px;height:16px;margin:0;border:1.5px solid #b6c2d2;border-radius:5px;
        background:#fff;display:grid;place-items:center;cursor:pointer;transition:all .12s}
      .cb:checked{background:var(--grad);border-color:var(--navy2)}
      .cb:checked::after{content:"";width:8px;height:4px;border:2px solid #fff;border-top:0;border-right:0;transform:translate(0,-1px) rotate(-45deg)}

      .modes{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
      .mode{position:relative;display:block;padding:11px 12px;border:1px solid var(--line);border-radius:12px;cursor:pointer;transition:all .15s}
      .mode:hover{border-color:#cbd5e1}
      .mode input{position:absolute;opacity:0}
      .mode b{display:block;font-size:13px}
      .mode small{display:block;margin-top:2px;color:var(--mute);font-size:11.5px;line-height:1.35}
      .mode.on{border-color:var(--navy2);background:linear-gradient(180deg,#effaf7,#fff 70%);box-shadow:inset 0 0 0 1px var(--navy2),0 6px 14px -8px rgba(19,130,122,.5)}
      .mode .num{width:56px;padding:3px 6px;margin-left:4px;font-size:12px}

      details.card>summary{list-style:none;cursor:pointer}
      details.card>summary::-webkit-details-marker{display:none}
      details.card>summary .lbl{margin:0}
      details.card>summary .lbl .chev{margin-left:8px;transition:transform .2s}
      details.card[open]>summary .lbl .chev{transform:rotate(90deg)}
      details.card[open]>summary{margin-bottom:12px}

      .alert{display:flex;gap:10px;align-items:flex-start;padding:11px 13px;border-radius:12px;margin-bottom:12px;font-size:12.5px;border:1px solid}
      .alert .i{margin-top:1px}
      .alert b{display:block}
      .alert.warn{background:var(--warn-bg);border-color:#fedf89;color:var(--warn)}
      .alert.err{background:var(--err-bg);border-color:#fecdca;color:var(--err)}
      .alert.info{background:var(--info-bg);border-color:#b2ddff;color:var(--info)}
      .alert .acts{display:flex;gap:6px;margin-top:8px}
      .note{font-size:12px;color:var(--mute);margin:0 0 12px}
      .skipped{font-size:12px;color:var(--warn);margin-bottom:12px}
      .skipped summary{cursor:pointer;font-weight:600}
      .skipped div{padding:3px 0 0 14px;color:var(--ink2)}

      .tcard{padding:0;overflow:hidden}
      .tbar{display:flex;align-items:center;gap:6px;padding:10px 12px;border-bottom:1px solid var(--line)}
      .tbar .lbl{margin:0 auto 0 4px}
      table{width:100%;border-collapse:separate;border-spacing:0;font-size:12.5px}
      th{position:sticky;top:0;z-index:1;background:#fafbfd;text-align:left;font-size:11px;font-weight:700;color:var(--mute);
        text-transform:uppercase;letter-spacing:.06em;padding:8px 10px;border-bottom:1px solid var(--line)}
      td{padding:9px 10px;border-bottom:1px solid var(--line2);vertical-align:middle}
      tr:last-child td{border-bottom:0}
      tbody tr{transition:background .2s}
      tbody tr:hover td{background:#fafbfd}
      tr.ok td{background:var(--ok-bg)!important}
      tr.err td{background:var(--err-bg)!important}
      tr.skip td{background:var(--warn-bg)!important}
      tr.cur td{background:var(--info-bg)!important}
      tr.ok td:first-child{box-shadow:inset 3px 0 0 var(--ok)}
      tr.err td:first-child{box-shadow:inset 3px 0 0 var(--err)}
      tr.skip td:first-child{box-shadow:inset 3px 0 0 #f79009}
      tr.cur td:first-child{box-shadow:inset 3px 0 0 var(--info)}
      .mono{font:12px var(--mono);font-variant-numeric:tabular-nums}
      a.rid{color:var(--navy2);font-weight:600;text-decoration:none}
      a.rid:hover{text-decoration:underline}
      .obj{max-width:150px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--ink2)}
      .stay{white-space:nowrap;color:var(--ink2);font-variant-numeric:tabular-nums}
      .bdg{display:inline-flex;align-items:center;gap:6px;padding:3px 9px 3px 7px;border-radius:999px;font-size:11.5px;font-weight:600;white-space:nowrap}
      .bdg::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor}
      .bdg.ok{background:#d1fadf;color:var(--ok)}
      .bdg.err{background:#fee4e2;color:var(--err)}
      .bdg.skip{background:#fef0c7;color:var(--warn)}
      .bdg.cur{background:#d1e9ff;color:var(--info)}
      .bdg.cur::before{animation:pulse 1.2s infinite}
      .bdg.wait{background:#f1f5f9;color:var(--mute)}
      .rs{margin-top:4px;font-size:11px;color:var(--ok);max-width:170px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .rs.bad{color:var(--err)}
      .empty{padding:28px 20px;text-align:center;color:var(--mute)}
      .empty .i{width:28px;height:28px;color:#94a3b8;margin-bottom:8px}

      .ft{display:flex;align-items:center;gap:8px;padding:12px 16px;border-top:1px solid var(--line);background:#fff}
      .ft .sp{flex:1}
      .btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:38px;padding:0 15px;border-radius:10px;
        border:1px solid #d5dce6;background:#fff;font-weight:600;font-size:13px;color:var(--ink);transition:all .15s;white-space:nowrap}
      .btn:hover:not(:disabled){background:var(--bg);border-color:#c3ccd9}
      .btn.pri{background:var(--grad);border-color:transparent;color:#fff;box-shadow:0 8px 18px -8px rgba(13,79,76,.75),inset 0 1px 0 rgba(255,255,255,.18)}
      .btn.pri:hover:not(:disabled){filter:brightness(1.08);transform:translateY(-1px)}
      .btn.go{padding:0 18px}
      .btn.go .cnt{min-width:22px;height:20px;padding:0 6px;border-radius:99px;background:var(--warm);color:#3a1407;font-size:12px;display:inline-grid;place-items:center}
      .btn.dng{color:var(--err);border-color:#fecdca}
      .btn.dng:hover:not(:disabled){background:var(--err-bg)}
      .btn.sm{height:28px;padding:0 10px;font-size:12px;border-radius:8px}
      .btn.ghost{border-color:transparent;background:transparent;color:var(--mute)}
      .btn.ghost:hover:not(:disabled){background:var(--bg);color:var(--ink)}
      .spin{animation:spin .9s linear infinite}
      @keyframes pulse{0%{box-shadow:0 0 0 0 rgba(74,222,128,.6)}70%{box-shadow:0 0 0 7px rgba(74,222,128,0)}100%{box-shadow:0 0 0 0 rgba(74,222,128,0)}}
      @keyframes spin{to{transform:rotate(360deg)}}
      @keyframes rise{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
      .anim .card{animation:rise .35s ease both}
      .anim .card:nth-child(2){animation-delay:.04s}.anim .card:nth-child(3){animation-delay:.08s}
      .anim .card:nth-child(4){animation-delay:.12s}.anim .card:nth-child(5){animation-delay:.16s}
      /* przelacznik Prosty / Zaawansowany + widok prosty */
      .hd-row{position:relative;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:14px}
      .hd-row .pill{margin-top:0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .uisw{flex:none;display:flex;padding:3px;border-radius:10px;background:rgba(255,255,255,.1)}
      .uisw button{border:0;border-radius:8px;padding:5px 11px;background:transparent;font-size:12px;font-weight:600;color:rgba(255,255,255,.75)}
      .uisw button.on{background:#fff;color:var(--navy);box-shadow:0 1px 3px rgba(0,0,0,.2)}
      .kpis.k3{grid-template-columns:repeat(3,1fr)}
      .kpi.warn b{color:var(--warn)}
      .card.auto.on{border-color:var(--navy2);background:linear-gradient(180deg,#effaf7,#fff 70%);box-shadow:inset 0 0 0 1px var(--navy2)}
      .sw.big b{font-size:15px}
      .sw.big .tg{width:46px;height:26px}.sw.big .tg::after{width:20px;height:20px}
      .sw.big input:checked+.tg::after{transform:translateX(20px)}
      .mlist{border:1px solid var(--line);border-radius:12px;padding:2px 12px;max-height:220px;overflow:auto}
      .mrow{display:flex;gap:12px;align-items:baseline;padding:8px 0;border-bottom:1px solid var(--line2);font-size:12.5px}
      .mrow:last-child,.lrow:last-child{border-bottom:0}
      .mrow span{color:var(--ink2)}
      .lrow{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:7px 0;border-bottom:1px solid var(--line2)}
      .lrow .rs{max-width:260px}
      .acts2{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:12px}
      .empty.sm{padding:14px 10px}
      @media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
    `;
    const host = document.createElement('div');
    host.id = 'idobooking-telefony-booking';
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<style>' + css + '</style><div class="app"><button class="fab" type="button"></button><aside class="drawer" role="dialog" aria-label="Telefony gości z Booking.com"></aside></div>';
    document.body.appendChild(host);
    const root = shadow.querySelector('.app');
    const box = shadow.querySelector('.drawer');
    const fab = shadow.querySelector('.fab');
    const toggleOpen = (open) => {
      root.classList.toggle('open', open);
      if (open) { root.classList.add('anim'); setTimeout(() => root.classList.remove('anim'), 700); }
      render();
      if (open && !hotelsCache && !busy) actions.loadHotels();
      if (open) maybeScan();
    };
    fab.addEventListener('click', () => toggleOpen(true));
    fab.title = 'Telefony z Booking.com';
    fab.setAttribute('aria-label', 'Telefony z Booking.com');
    // Słuchawka tylko na liście rezerwacji - na innych stronach (np. kalendarz) nie zasłania przycisków panelu.
    // Automatyczne uzupełnianie działa dalej w tle niezależnie od tego, czy przycisk jest widoczny.
    const fabPlace = () => root.classList.toggle('nofab', !/\/panel\/app\/reservation\/list/.test(location.pathname) && !root.classList.contains('open'));
    fabPlace();
    setInterval(fabPlace, 700);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && root.classList.contains('open')) toggleOpen(false); });

    let busy = false;
    let progress = '';
    let skipped = [];
    let hotelSearch = '';
    let hotelsOpen = false;
    let tempoOpen = false; // sekcja "Tempo i ochrona" zwijala sie po kazdym wpisaniu wartosci (render od nowa)
    let lastWatch = 0;
    let watchMsg = '';

    const FDEF = {
      dateType: 'start_date', preset: 'next_30', from: '', to: '',
      statuses: ['accepted', 'in_progress', 'waiting'], hotels: [], sort: 'date_from_asc', max: 200, onlyNoPhone: true,
    };
    const getFilters = () => Object.assign({}, FDEF, GM_getValue(K.filters, {}));
    const setFilters = (patch) => GM_setValue(K.filters, Object.assign(getFilters(), patch));
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const plDate = (s) => (s ? s.slice(8, 10) + '.' + s.slice(5, 7) + '.' + s.slice(0, 4) : '');
    const shortDate = (s) => (s ? s.slice(8, 10) + '.' + s.slice(5, 7) : '');
    const opt = (v, label, cur) => '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + label + '</option>';
    const STATUS_PL = { accepted: 'Przyjęta', in_progress: 'W trakcie', waiting: 'Oczekująca', completed: 'Zakończona', canceled: 'Anulowana', withdrawn: 'Wycofana' };
    const DATE_TYPES = [['start_date', 'Przyjazd'], ['end_date', 'Wyjazd'], ['period', 'Pobyt'], ['add_date', 'Utworzenie']];
    const PRESETS = [['next_7', '7 dni'], ['next_14', '14 dni'], ['next_30', '30 dni'], ['this_month', 'Ten miesiąc'],
      ['next_month', 'Następny miesiąc'], ['month_after', 'Za 2 miesiące'], ['from_today', 'Od dziś'],
      ['last_7', 'Ostatnie 7 dni'], ['last_30', 'Ostatnie 30 dni'], ['custom', 'Własny zakres']];

    // Kolor wiersza: zielony = telefon zapisany, czerwony = blad zapisu, zolty = pominieta, niebieski = w toku.
    function rowClass(status, current) {
      if (status && /^zapisano/.test(status)) return 'ok';
      if (status && /BLAD/.test(status)) return 'err';
      if (status) return 'skip';
      return current ? 'cur' : '';
    }
    function badge(status, current, selected) {
      if (status && /^zapisano/.test(status)) {
        const rs = status.replace(/^zapisano\s*·?\s*/, '');
        return '<span class="bdg ok">Zapisano</span>' + (rs ? '<div class="rs ' + (/NIE/.test(rs) ? 'bad' : '') + '" title="' + esc(rs) + '">' + esc(rs.replace(/^· /, '')) + '</div>' : '');
      }
      if (status && /BLAD/.test(status)) return '<span class="bdg err" title="' + esc(status) + '">Błąd zapisu</span>';
      if (status && /ma juz telefon/.test(status)) return '<span class="bdg skip" title="' + esc(status) + '">Miał już telefon</span>';
      if (status) return '<span class="bdg skip" title="' + esc(status) + '">Brak numeru</span>';
      if (current) return '<span class="bdg cur">W toku</span>';
      return selected ? '<span class="bdg wait">W kolejce</span>' : '<span class="bdg wait">Pominięta</span>';
    }

    // ---------------------------------------------------------------- widok PROSTY
    // Jeden wlacznik automatu (= tryb czuwania) i lista zaleglych SMS-ow z jednym przyciskiem ponowienia.
    let busySms = false;
    let smsMsg = '';
    // Pauza w trybie "Po jednej" / "Partiami" wygladala jak zawieszenie - teraz jest wprost opisana, z przyciskiem.
    function pauseAlert(st) {
      if (!st.running || !st.paused) return '';
      return '<div class="alert info">' + ic('pause') + '<div><b>Pauza - czeka na Ciebie</b>Przerobiono ' + (st.done || 0)
        + '. W trybie „Po jednej” / „Partiami” narzędzie celowo staje po rezerwacji. Kliknij „Kontynuuj”, aby przejść do następnej.'
        + '<div class="acts"><button class="btn sm pri" type="button" data-a="resume">' + ic('play', 'fill') + 'Kontynuuj</button></div></div></div>';
    }

    function simpleView(o) {
      const { s, st, log, watching, pend, runTotal, meter } = o;
      const todayPl = new Date().toLocaleDateString('pl-PL');
      const doneToday = log.filter((l) => /^zapisano/.test(l.status) && String(l.at || '').startsWith(todayPl)).length;
      const nMiss = missed.reduce((n, x) => n + x.tpls.length, 0);
      const lastTime = lastWatch ? new Date(lastWatch).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }) : '';
      let auto = '';
      if (s.watch && !watching) auto = 'Automat działa w innej karcie panelu - tam też go wyłączysz.';
      else if (watching && st.running) auto = 'Uzupełnia teraz: ' + (st.done || 0) + ' z ' + runTotal + '. Karta Booking.com pracuje w tle.';
      else if (watching) auto = lastTime ? 'Ostatnie sprawdzenie: ' + lastTime + (watchMsg ? ' · ' + watchMsg : '') : 'Pierwsze sprawdzenie za chwilę.';
      const missList = missed.map((x) => '<div class="mrow"><a class="rid mono" href="/panel/reservation/read/id/' + esc(x.rid) + '" target="_blank">#' + esc(x.rid)
        + '</a><span>' + x.tpls.map(esc).join(', ') + '</span></div>').join('');
      let sms;
      if (busySms) sms = '<div class="empty sm">' + ic('refresh', 'spin') + '<div>Sprawdzam historię rezerwacji...</div></div>';
      else if (missed.length) {
        sms = '<div class="mlist">' + missList + '</div><div class="acts2"><button class="btn pri" type="button" data-a="resendMissed">' + ic('refresh')
          + 'Wyślij ponownie (' + nMiss + ')</button></div><p class="note" style="margin:10px 0 0">Panel wyśle te wiadomości jeszcze raz, SMS-em i e-mailem - '
          + 'gość dostanie więc e-mail drugi raz. Prośby o wpłatę nie są nigdy ponawiane.</p>';
      } else {
        sms = '<p class="note" style="margin:0">' + (missedAt && !missedErr ? 'Wszystkie SMS-y z systemu wyszły - nie ma nic do ponowienia.'
          : missedAt ? 'Nie znalazłem zaległych SMS-ów.' : 'Po każdym dopisanym telefonie sprawdzam w historii rezerwacji, czy SMS z systemu wyszedł.') + '</p>';
      }
      if (missedNotOffered && !busySms) sms += '<p class="note" style="margin:10px 0 0">Pominięto ' + missedNotOffered
        + ' - tej wiadomości panel nie oferuje w „Wyślij wiadomość” dla danej rezerwacji (np. brak kodów do zamka).</p>';
      if (missedErr && !busySms) sms += '<div class="alert warn" style="margin:12px 0 0">' + ic('shield') + '<div><b>Nie udało się sprawdzić historii: ' + missedErr
        + ' rez.</b>Kliknij „Sprawdź teraz” za chwilę. Jeśli problem wraca, konto może nie mieć dostępu do historii rezerwacji.</div></div>';
      const lastRows = log.slice(-5).reverse().map((l) => '<div class="lrow"><a class="rid mono" href="/panel/reservation/read/id/' + esc(l.rid) + '" target="_blank">#'
        + esc(l.rid) + '</a>' + badge(l.status, false, true) + '</div>').join('');
      return `
        <div class="kpis k3">
          <div class="kpi ok"><b>${doneToday}</b><span>Uzupełnione dziś</span></div>
          <div class="kpi warn"><b>${missedAt ? nMiss : '–'}</b><span>SMS do ponowienia</span></div>
          <div class="kpi err"><b>${pend}</b><span>Błędy zapisu</span></div>
        </div>
        ${meter}
        <div class="body">
          ${pauseAlert(st)}
          ${st.running && st.waitingLogin ? '<div class="alert warn">' + ic('shield') + '<div><b>Zaloguj się do Extranetu Booking.com</b>Karta logowania jest otwarta obok. Po zalogowaniu uzupełnianie ruszy dalej samo.</div></div>' : ''}
          ${!st.running && st.stopReason && !/kolejka przerobiona/.test(st.stopReason) ? '<div class="alert warn">' + ic('stop') + '<div><b>Automat się zatrzymał</b>' + esc(st.stopReason) + '</div></div>' : ''}
          ${pend ? '<div class="alert err">' + ic('refresh') + '<div><b>Nieudane zapisy: ' + pend + '</b>Numer jest zachowany, ponowienie nie odsłania go w Booking.com drugi raz.'
            + '<div class="acts"><button class="btn sm pri" type="button" data-a="retry" ' + (busy ? 'disabled' : '') + '>' + ic('refresh') + 'Ponów zapis</button></div></div></div>' : ''}
          <section class="card auto ${watching ? 'on' : ''}">
            <label class="sw big" style="padding-top:0"><span><b>Uzupełniaj telefony automatycznie</b><small>Co minutę sprawdza nowe rezerwacje z Booking.com bez telefonu i sam dopisuje numery - w tle, nic nie trzeba zaznaczać. Działa, dopóki ta karta panelu jest otwarta.</small></span>
              <input type="checkbox" data-watch ${watching ? 'checked' : ''}><span class="tg"></span></label>
            ${auto ? '<p class="note" style="margin:10px 0 0">' + esc(auto) + '</p>' : ''}
          </section>
          <section class="card">
            <p class="lbl">${ic('refresh')}SMS-y, które nie wyszły<em>${missedAt && !busySms ? nMiss : ''}</em></p>
            ${sms}
            ${smsMsg ? '<div class="alert info" style="margin:12px 0 0">' + ic('refresh') + '<div>' + esc(smsMsg) + '</div></div>' : ''}
            <div class="acts2"><button class="btn sm ghost" type="button" data-a="scanMissedNow" ${busySms ? 'disabled' : ''}>${ic('search')}Sprawdź teraz</button></div>
          </section>
          ${lastRows ? '<section class="card"><p class="lbl">' + ic('list') + 'Ostatnio uzupełnione</p>' + lastRows + '</section>' : ''}
        </div>
        <footer class="ft">
          ${st.running
            ? (st.paused
              ? '<button class="btn pri" type="button" data-a="resume">' + ic('play', 'fill') + 'Kontynuuj</button>'
              : '<button class="btn" type="button" data-a="pause">' + ic('pause') + 'Pauza</button>')
              + '<span class="sp"></span><button class="btn dng" type="button" data-a="stop">' + ic('stop') + 'Zatrzymaj</button>'
            : '<span class="note" style="margin:0">Filtry, tryby pracy i starsze rezerwacje: widok „Zaawansowany”.</span>'}
        </footer>`;
    }
    const maybeScan = () => {
      if (getSettings().ui !== 'advanced' && !busySms && Date.now() - missedAt > 120000) actions.scanMissed();
    };

    function render() {
      const watching = getSettings().watch && getSettings().watchOwner === tabToken;
      fab.innerHTML = '<span class="badge">' + ic('phoneIn') + '</span>' + (getState().running || watching ? '<span class="dot" title="Automatyczne uzupełnianie włączone"></span>' : '');
      if (!root.classList.contains('open')) return;
      const keepScroll = { body: (box.querySelector('.body') || {}).scrollTop || 0, hl: (box.querySelector('.hl') || {}).scrollTop || 0 };
      // pole, w ktorym uzytkownik wlasnie pisze - po przerysowaniu wracamy do niego (inaczej "ucieka" kursor)
      const act = box.getRootNode().activeElement;
      const keepFocus = act && act.dataset ? act.dataset.k : null;
      const s = getSettings();
      const f = getFilters();
      const st = getState();
      const found = GM_getValue(K.found, []);
      const q = GM_getValue(K.queue, []);
      const log = GM_getValue(K.log, []);
      const lastLog = new Map(log.map((l) => [l.bookingId, l.status]));
      const sel = found.filter((x) => x.selected).length;
      const nOk = found.filter((x) => /^zapisano/.test(lastLog.get(x.bookingId) || '')).length;
      const nErr = found.filter((x) => /BLAD/.test(lastLog.get(x.bookingId) || '')).length;
      const [rFrom, rTo] = rangeFor(f);
      const hotels = hotelsCache ? hotelsCache.list : [];
      const hotelSet = new Set(f.hotels);
      const locked = busy || st.running ? 'disabled' : '';
      const pend = Object.keys(GM_getValue(K.pending, {})).length;
      const curId = st.running ? (q[st.idx] || {}).bookingId : null;
      const runTotal = Math.min(q.length, st.limit || q.length);
      const day = dailyCount();

      let pill = '<span class="pill"><i></i>Gotowy <small>· wybierz zakres i kliknij Szukaj</small></span>';
      if (watching) pill = '<span class="pill run"><i></i>Czuwa <small>· sprawdza nowe rezerwacje co minutę</small></span>';
      if (busy) pill = '<span class="pill run"><i></i>' + esc(progress || 'Pracuję...') + '</span>';
      else if (st.running && st.waitingLogin) pill = '<span class="pill login"><i></i>Czeka na zalogowanie do Booking.com</span>';
      else if (st.running && st.paused) pill = '<span class="pill pause"><i></i>Pauza <small>· ' + (st.done || 0) + ' z ' + runTotal + '</small></span>';
      else if (st.running) pill = '<span class="pill run"><i></i>Pracuje <small>· ' + (st.done || 0) + ' z ' + runTotal + '</small></span>';
      else if (st.stopReason) pill = '<span class="pill stop"><i></i>Zatrzymany <small>· ' + esc(st.stopReason) + '</small></span>';

      const hotelsLbl = hotelSet.size ? hotelSet.size + ' z ' + hotels.length : 'wszystkie' + (hotels.length ? ' (' + hotels.length + ')' : '');

      const simple = s.ui !== 'advanced';
      if (simple && !watching && !busy && !busySms && !st.running && !st.stopReason) pill = '<span class="pill"><i></i>Automat wyłączony <small>· włącz go poniżej</small></span>';
      const head = `
        <header class="hd">
          <div class="hd-top">
            <div class="logo">${ic('phoneIn')}</div>
            <div class="ttl"><b>Telefony gości</b><span>Booking.com ${ic('chev')} IdoBooking</span></div>
            <span class="ver">v${VERSION}</span>
            <button class="xbtn" type="button" data-a="close" aria-label="Zamknij">${ic('x')}</button>
          </div>
          <div class="hd-row">${pill}<div class="uisw" role="group" aria-label="Tryb widoku">`
            + `<button type="button" data-ui="simple" class="${simple ? 'on' : ''}">Prosty</button>`
            + `<button type="button" data-ui="advanced" class="${simple ? '' : 'on'}">Zaawansowany</button></div></div>
        </header>`;
      const meter = `<div class="meter">
          ${st.running
            ? 'Przebieg <div class="bar"><i style="width:' + (runTotal ? Math.round(100 * (st.done || 0) / runTotal) : 0) + '%"></i></div><b>' + (st.done || 0) + ' / ' + runTotal + '</b>'
            : 'Dziś odsłonięto <b>' + day + '</b>'}
        </div>`;

      box.innerHTML = simple ? head + simpleView({ s, st, log, watching, pend, runTotal, meter }) : head + `
        <div class="kpis">
          <div class="kpi"><b>${found.length}</b><span>Znalezione</span></div>
          <div class="kpi"><b>${sel}</b><span>Zaznaczone</span></div>
          <div class="kpi ok"><b>${nOk}</b><span>Zapisane</span></div>
          <div class="kpi err"><b>${nErr}</b><span>Błędy</span></div>
        </div>
        ${meter}

        <div class="body">
          ${pauseAlert(st)}
          ${st.running && st.waitingLogin ? '<div class="alert warn">' + ic('shield') + '<div><b>Zaloguj się do Extranetu Booking.com</b>Karta logowania jest otwarta obok. Po zalogowaniu uzupełnianie ruszy dalej samo.</div></div>' : ''}
          ${st.running && !isOwner() ? '<div class="alert info">' + ic('ext') + '<div><b>Przebieg prowadzi inna karta panelu</b>Ta karta tylko podgląda postęp.</div></div>' : ''}
          ${!st.running && st.stopReason && !/kolejka przerobiona/.test(st.stopReason) ? '<div class="alert warn">' + ic('stop') + '<div><b>Przebieg zatrzymany</b>' + esc(st.stopReason) + '</div></div>' : ''}
          ${progress && !busy ? '<div class="alert info">' + ic('search') + '<div>' + esc(progress) + '</div></div>' : ''}
          ${pend ? '<div class="alert err">' + ic('refresh') + '<div><b>Nieudane zapisy: ' + pend + '</b>Numer jest zachowany, więc ponowienie nie odsłania go w Booking.com drugi raz.'
            + '<div class="acts"><button class="btn sm pri" type="button" data-a="retry" ' + (busy ? 'disabled' : '') + '>' + ic('refresh') + 'Ponów zapis</button>'
            + '<button class="btn sm" type="button" data-a="dropPending">Usuń zapamiętane numery</button></div></div></div>' : ''}

          <section class="card">
            <p class="lbl">${ic('cal')}Zakres dat</p>
            <div class="seg">${DATE_TYPES.map(([v, l]) => '<button type="button" data-set="dateType:' + v + '" class="' + (f.dateType === v ? 'on' : '') + '" ' + locked + '>' + l + '</button>').join('')}</div>
            <div class="sub">Okres</div>
            <div class="chips">${PRESETS.map(([v, l]) => '<button type="button" class="chip ' + (f.preset === v ? 'on' : '') + '" data-set="preset:' + v + '" ' + locked + '>' + l + '</button>').join('')}</div>
            ${f.preset === 'custom'
              ? '<div class="dates"><label class="field">Od<input type="date" data-f="from" value="' + esc(f.from) + '" ' + locked + '></label>'
                + '<label class="field">Do<input type="date" data-f="to" value="' + esc(f.to) + '" ' + locked + '></label></div>'
              : '<div class="range">' + ic('cal') + plDate(rFrom) + ' – ' + (rTo === '2099-12-31' ? 'bez końca' : plDate(rTo)) + '</div>'}
          </section>

          <section class="card">
            <p class="lbl">${ic('shield')}Status rezerwacji</p>
            <div class="chips">${['accepted', 'in_progress', 'waiting', 'completed'].map((k) => '<label class="chip ' + (f.statuses.includes(k) ? 'on' : '') + '"><input type="checkbox" data-st="' + k + '" '
              + (f.statuses.includes(k) ? 'checked' : '') + ' ' + locked + '>' + STATUS_PL[k] + '</label>').join('')}</div>
            <div class="grid2" style="margin-top:12px">
              <label class="field">Kolejność<select data-f="sort" ${locked}>
                ${opt('date_from_asc', 'Najbliższy przyjazd', f.sort)}${opt('date_from_desc', 'Najdalszy przyjazd', f.sort)}
                ${opt('date_add_desc', 'Najnowsze rezerwacje', f.sort)}${opt('date_add_asc', 'Najstarsze rezerwacje', f.sort)}
              </select></label>
              <label class="field">Maks. wyników<input type="number" min="1" data-f="max" value="${f.max}" ${locked}></label>
            </div>
            <label class="sw"><span><b>Tylko klienci bez telefonu</b><small>Pomija rezerwacje, w których telefon już jest.</small></span>
              <input type="checkbox" data-f="onlyNoPhone" ${f.onlyNoPhone ? 'checked' : ''} ${locked}><span class="tg"></span></label>
          </section>

          <details class="card" ${hotelsOpen ? 'open' : ''} data-hotels>
            <summary><p class="lbl">${ic('building')}Obiekty Booking.com<em>${hotelsLbl}</em>${ic('chev', 'chev')}</p></summary>
            ${hotels.length ? `<div class="picker">
              <div class="picker-top">
                <input type="search" class="srch" placeholder="Szukaj obiektu lub ID..." value="${esc(hotelSearch)}">
                <button class="btn sm" type="button" data-a="hotelsAll" ${locked}>Zaznacz widoczne</button>
                <button class="btn sm ghost" type="button" data-a="hotelsNone" ${locked}>Wyczyść</button>
              </div>
              <div class="hl">${hotels.map((h) => '<label class="h" data-n="' + esc(norm(h.name + ' ' + h.hotelId)) + '"><input class="cb" type="checkbox" data-h="'
                + h.hotelId + '" ' + (hotelSet.has(h.hotelId) ? 'checked' : '') + ' ' + locked + '><span>' + esc(h.name)
                + '</span><code>' + h.hotelId + '</code></label>').join('')}</div>
              <div class="hint">Nic nie zaznaczone = wszystkie obiekty.</div>
            </div>` : '<button class="btn sm" type="button" data-a="loadHotels" ' + locked + '>' + ic('refresh') + 'Wczytaj listę obiektów</button>'}
            <div class="hint">${hotelsCache ? ({ panel: 'Lista z panelu (Channel manager), zapamiętana na tym komputerze.',
              zapisana: 'To konto nie widzi Channel managera - używana jest mapa zapisana ' + esc(plDate(String(hotelsCache.at || '').slice(0, 10))) + '.',
              rozszerzenie: 'To konto nie widzi Channel managera - używana jest mapa dołączona do rozszerzenia (' + esc(plDate(String(hotelsCache.at || '').slice(0, 10))) + ').',
              reczna: 'Tylko obiekty dodane ręcznie.' })[hotelsCache.source] || '' : ''}</div>
            <div class="picker-top" style="margin-top:8px;flex-wrap:wrap">
              <button class="btn sm" type="button" data-a="hotelAdd" ${locked}>Dodaj obiekt ręcznie</button>
              <button class="btn sm ghost" type="button" data-a="mapCopy" ${locked}>Kopiuj mapę</button>
              <button class="btn sm ghost" type="button" data-a="mapPaste" ${locked}>Wklej mapę</button>
              ${hotels.length ? '<button class="btn sm ghost" type="button" data-a="hotelsReload" ' + locked + '>Odśwież z panelu</button>' : ''}
            </div>
          </details>

          <section class="card">
            <p class="lbl">${ic('play')}Tryb pracy</p>
            <div class="modes">
              <label class="mode ${s.mode === 'step' ? 'on' : ''}"><input type="radio" name="btmode" data-mode="step" ${s.mode === 'step' ? 'checked' : ''} ${locked}>
                <b>Po jednej</b><small>Pauza po każdej rezerwacji, dalej klikasz sam.</small></label>
              <label class="mode ${s.mode === 'batch' ? 'on' : ''}"><input type="radio" name="btmode" data-mode="batch" ${s.mode === 'batch' ? 'checked' : ''} ${locked}>
                <b>Partiami<input class="num" type="number" min="1" data-k="batchSize" value="${s.batchSize}" ${locked}></b><small>Pauza co tyle rezerwacji.</small></label>
              <label class="mode ${s.mode === 'auto' ? 'on' : ''}"><input type="radio" name="btmode" data-mode="auto" ${s.mode === 'auto' ? 'checked' : ''} ${locked}>
                <b>Ciągle</b><small>Bez pauz, do limitu przebiegu.</small></label>
            </div>
            <label class="sw"><span><b>Extranet w tle</b><small>Karta Booking.com otwiera się obok bez przełączania i zamyka po zakończeniu.</small></span>
              <input type="checkbox" data-bg ${s.bgTab ? 'checked' : ''} ${locked}><span class="tg"></span></label>
          </section>

          <section class="card">
            <p class="lbl">${ic('refresh')}Po dopisaniu telefonu wyślij ponownie<em>${(s.resend || []).length ? (s.resend || []).length + ' zaznaczone' : 'nic'}</em></p>
            <div class="chips">${RESEND.map((r) => '<label class="chip ' + ((s.resend || []).includes(r.id) ? 'on' : '') + '"><input type="checkbox" data-rs="' + r.id + '" '
              + ((s.resend || []).includes(r.id) ? 'checked' : '') + ' ' + locked + '>' + r.label + '</label>').join('')}</div>
            <p class="note" style="margin:10px 0 0">Tak samo jak „Wyślij wiadomość” na karcie rezerwacji. Wysyła tylko zaznaczone i tylko te, które panel oferuje dla danej rezerwacji. Nic nie zaznaczone = nic nie wysyła.</p>
          </section>

          <section class="card">
            <p class="lbl">${ic('gauge')}Tryb czuwania - rezerwacje last minute</p>
            <label class="sw" style="padding-top:0"><span><b>Sprawdzaj nowe rezerwacje co minutę</b><small>Nowa rezerwacja z Booking.com bez telefonu jest obsługiwana od razu (w tle, bez pauz), razem z ponowną wysyłką. Działa, dopóki ta karta panelu jest otwarta.</small></span>
              <input type="checkbox" data-watch ${s.watch && s.watchOwner === tabToken ? 'checked' : ''}><span class="tg"></span></label>
            ${s.watch && s.watchOwner !== tabToken ? '<p class="note" style="margin:8px 0 0">Czuwanie działa w innej karcie panelu.</p>' : ''}
            ${s.watch && s.watchOwner === tabToken && lastWatch ? '<p class="note" style="margin:8px 0 0">Ostatnie sprawdzenie: ' + new Date(lastWatch).toLocaleTimeString('pl-PL') + (watchMsg ? ' · ' + esc(watchMsg) : '') + '</p>' : ''}
          </section>

          <details class="card" ${tempoOpen ? 'open' : ''} data-tempo>
            <summary><p class="lbl">${ic('shield')}Tempo i ochrona konta Booking.com<em>${s.minS}–${s.maxS} s · ${s.limit}/przebieg</em>${ic('chev', 'chev')}</p></summary>
            <div class="grid4">
              <label class="field">Przerwa od (s)<input class="num" type="number" min="8" data-k="minS" value="${s.minS}"></label>
              <label class="field">Przerwa do (s)<input class="num" type="number" min="8" data-k="maxS" value="${s.maxS}"></label>
              <label class="field">Na przebieg<input class="num" type="number" min="1" data-k="limit" value="${s.limit}"></label>
            </div>
            <p class="note" style="margin:10px 0 0">Skrypt zatrzymuje się sam, gdy Booking.com poprosi o logowanie, pokaże weryfikację albo ograniczy dostęp.</p>
          </details>

          ${skipped.length ? '<details class="skipped"><summary>Pominięte przy wyszukiwaniu: ' + skipped.length + '</summary>'
            + skipped.map((x) => '<div>#' + x.rid + ' – ' + esc(x.why)
              + (x.unit ? ' <button class="btn sm ghost" type="button" data-assign="' + esc(x.unit) + '" ' + locked + '>Przypisz ID obiektu</button>' : '')
              + '</div>').join('') + '</details>' : ''}

          <section class="card tcard">
            <div class="tbar">
              <p class="lbl">Rezerwacje<em></em></p>
              ${found.length ? '<button class="btn sm ghost" type="button" data-a="selAll" ' + locked + '>Wszystkie</button>'
                + '<button class="btn sm ghost" type="button" data-a="selNone" ' + locked + '>Żadne</button>'
                + '<button class="btn sm" type="button" data-a="selTodo" ' + locked + '>Tylko nieprzerobione</button>' : ''}
            </div>
            ${found.length ? `<table>
              <thead><tr><th></th><th>Rezerwacja</th><th>Booking.com</th><th>Pobyt</th><th>Miejsce</th><th>Status</th></tr></thead>
              <tbody>${found.map((x, i) => {
                const lg = lastLog.get(x.bookingId);
                const cur = curId === x.bookingId;
                return '<tr class="' + rowClass(lg, cur) + '"><td><input class="cb" type="checkbox" data-sel="' + i + '" ' + (x.selected ? 'checked' : '') + ' ' + locked + '></td>'
                  + '<td><a class="rid mono" href="/panel/reservation/read/id/' + x.rid + '" target="_blank">#' + x.rid + '</a></td>'
                  + '<td class="mono">' + x.bookingId + '</td>'
                  + '<td class="stay">' + shortDate(x.dateFrom) + ' – ' + shortDate(x.dateTo) + '</td>'
                  + '<td><div class="obj" title="' + esc(x.object) + '">' + esc(x.object) + '</div></td>'
                  + '<td>' + badge(lg, cur, x.selected) + '</td></tr>';
              }).join('')}</tbody></table>`
              : '<div class="empty">' + ic('search') + '<div>Ustaw zakres i kliknij <b>Szukaj</b>, aby zobaczyć rezerwacje z Booking.com bez telefonu.</div></div>'}
          </section>
        </div>

        <footer class="ft">
          ${st.running
            ? (st.paused
              ? '<button class="btn pri" type="button" data-a="resume">' + ic('play', 'fill') + 'Kontynuuj</button>'
              : '<button class="btn" type="button" data-a="pause">' + ic('pause') + 'Pauza</button>')
              + '<button class="btn" type="button" data-a="stopAfter" ' + (st.stopAfter ? 'disabled' : '') + '>' + ic('skip') + (st.stopAfter ? 'Zatrzyma się po bieżącej' : 'Stop po bieżącej') + '</button>'
              + '<span class="sp"></span><button class="btn dng" type="button" data-a="stop">' + ic('stop') + 'Zatrzymaj</button>'
            : '<button class="btn" type="button" data-a="collect" ' + locked + '>' + (busy ? ic('refresh', 'spin') : ic('search')) + 'Szukaj</button>'
              + '<button class="btn ghost" type="button" data-a="clearlog" title="Czyści kolumnę Status">Wyczyść dziennik</button>'
              + '<span class="sp"></span><button class="btn pri go" type="button" data-a="start" ' + (locked || !sel ? 'disabled' : '') + '>' + ic('play', 'fill') + 'Start<span class="cnt">' + sel + '</span></button>'}
        </footer>`;

      const body = box.querySelector('.body');
      if (body) body.scrollTop = keepScroll.body;
      if (keepFocus) {
        const back = box.querySelector('[data-k="' + keepFocus + '"]');
        if (back) { back.focus(); try { back.select(); } catch (e) { /* pole bez zaznaczania */ } }
      }
      const tp = box.querySelector('[data-tempo]');
      if (tp) tp.addEventListener('toggle', () => { tempoOpen = tp.open; });
      const hlEl = box.querySelector('.hl');
      if (hlEl) hlEl.scrollTop = keepScroll.hl;

      const hd = box.querySelector('[data-hotels]');
      if (hd) hd.addEventListener('toggle', () => { hotelsOpen = hd.open; });
      const hs = box.querySelector('.srch');
      const applyHotelSearch = () => {
        const t = norm(hotelSearch);
        box.querySelectorAll('label.h').forEach((l) => { l.style.display = !t || l.dataset.n.includes(t) ? '' : 'none'; });
      };
      if (hs) { hs.addEventListener('input', () => { hotelSearch = hs.value; applyHotelSearch(); }); applyHotelSearch(); }

      box.querySelectorAll('[data-set]').forEach((el) => el.addEventListener('click', () => {
        const [k, v] = el.dataset.set.split(':');
        setFilters({ [k]: v }); render();
      }));
      box.querySelectorAll('[data-f]').forEach((el) => el.addEventListener('change', () => {
        const k = el.dataset.f;
        const v = el.type === 'checkbox' ? el.checked : (el.type === 'number' ? Math.max(1, parseInt(el.value, 10) || FDEF[k]) : el.value);
        setFilters({ [k]: v }); render();
      }));
      box.querySelectorAll('[data-rs]').forEach((el) => el.addEventListener('change', () => {
        const set = new Set(getSettings().resend || []);
        if (el.checked) set.add(el.dataset.rs); else set.delete(el.dataset.rs);
        GM_setValue(K.settings, Object.assign(getSettings(), { resend: [...set] })); render();
      }));
      const wt = box.querySelector('[data-watch]');
      if (wt) wt.addEventListener('change', () => {
        GM_setValue(K.settings, Object.assign(getSettings(), { watch: wt.checked, watchOwner: wt.checked ? tabToken : '' }));
        render();
        if (wt.checked) watchTick();
      });
      const bg = box.querySelector('[data-bg]');
      if (bg) bg.addEventListener('change', () => { GM_setValue(K.settings, Object.assign(getSettings(), { bgTab: bg.checked })); render(); });
      box.querySelectorAll('[data-mode]').forEach((el) => el.addEventListener('change', () => {
        if (!el.checked) return;
        GM_setValue(K.settings, Object.assign(getSettings(), { mode: el.dataset.mode })); render();
      }));
      box.querySelectorAll('[data-st]').forEach((el) => el.addEventListener('change', () => {
        const set = new Set(getFilters().statuses);
        if (el.checked) set.add(el.dataset.st); else set.delete(el.dataset.st);
        setFilters({ statuses: [...set] }); render();
      }));
      box.querySelectorAll('[data-h]').forEach((el) => el.addEventListener('change', () => {
        const set = new Set(getFilters().hotels);
        if (el.checked) set.add(el.dataset.h); else set.delete(el.dataset.h);
        setFilters({ hotels: [...set] }); render();
      }));
      box.querySelectorAll('[data-sel]').forEach((el) => el.addEventListener('change', () => {
        const fl = GM_getValue(K.found, []);
        fl[+el.dataset.sel].selected = el.checked;
        GM_setValue(K.found, fl); render();
      }));
      box.querySelectorAll('input[data-k]').forEach((i) => i.addEventListener('change', () => {
        const ns = getSettings(); ns[i.dataset.k] = Math.max(Number(i.min) || 1, parseInt(i.value, 10) || DEFAULTS[i.dataset.k]);
        if (ns.maxS < ns.minS) ns.maxS = ns.minS;
        GM_setValue(K.settings, ns); render();
      }));
      box.querySelectorAll('button[data-a]').forEach((b) => b.addEventListener('click', () => actions[b.dataset.a]()));
      box.querySelectorAll('button[data-assign]').forEach((b) => b.addEventListener('click', () => actions.hotelAssign(b.dataset.assign)));
      box.querySelectorAll('button[data-ui]').forEach((b) => b.addEventListener('click', () => {
        GM_setValue(K.settings, Object.assign(getSettings(), { ui: b.dataset.ui }));
        render();
        maybeScan();
      }));
    }

    const setAllSelected = (fn) => { GM_setValue(K.found, GM_getValue(K.found, []).map((x) => Object.assign(x, { selected: fn(x) }))); render(); };

    const actions = {
      async loadHotels() {
        busy = true; progress = 'Pobieram listę obiektów Booking.com...'; render();
        try { await loadHotels(); progress = ''; } catch (e) { progress = 'Błąd: ' + e.message; }
        busy = false; render();
      },
      hotelsAll() {
        const t = norm(hotelSearch);
        const ids = (hotelsCache ? hotelsCache.list : []).filter((h) => !t || norm(h.name + ' ' + h.hotelId).includes(t)).map((h) => h.hotelId);
        setFilters({ hotels: [...new Set(getFilters().hotels.concat(ids))] }); render();
      },
      hotelsNone() { setFilters({ hotels: [] }); render(); },
      async hotelsReload() {
        busy = true; progress = 'Pobieram listę obiektów Booking.com...'; render();
        try { await loadHotels(true); progress = ''; } catch (e) { progress = 'Błąd: ' + e.message; }
        busy = false; render();
      },
      // Obiekt dopisany recznie: hotel_id z Extranetu (adres karty rezerwacji ma hotel_id=...), nazwa opcjonalna.
      hotelAdd() {
        const id = String(window.prompt('ID obiektu w Booking.com (6-10 cyfr, np. z adresu Extranetu: hotel_id=...):', '') || '').replace(/\D/g, '');
        if (!/^\d{6,10}$/.test(id)) { if (id) window.alert('To nie wygląda na ID obiektu Booking.com (6-10 cyfr).'); return; }
        const name = String(window.prompt('Nazwa obiektu (opcjonalnie):', '') || '').trim().slice(0, 80);
        const unitsTxt = String(window.prompt('Miejsca noclegowe z panelu dla tego obiektu, rozdzielone przecinkami (dokładnie jak w panelu; można pominąć i przypisać później):', '') || '');
        const m = getMap() || {};
        const manual = (m.manual || []).filter((h) => h.hotelId !== id).concat([{ hotelId: id, name }]);
        const extra = Object.assign({}, m.extra || {});
        unitsTxt.split(',').map((u) => u.replace(/\s+/g, ' ').trim()).filter(Boolean).forEach((u) => { extra[u] = id; });
        saveMap({ manual, extra });
        loadHotels().catch(() => {}).then(render);
      },
      // Lokal z panelu bez obiektu Booking.com (pominiety przy wyszukiwaniu) -> przypisanie do hotel_id.
      hotelAssign(unit) {
        const list = hotelsCache ? hotelsCache.list : [];
        const hint = list.slice(0, 12).map((h) => h.hotelId + ' ' + h.name).join('\n');
        const id = String(window.prompt('Do którego obiektu Booking.com należy lokal „' + unit + '”? Wpisz ID (6-10 cyfr).'
          + (hint ? '\n\nZnane obiekty:\n' + hint + (list.length > 12 ? '\n…' : '') : ''), '') || '').replace(/\D/g, '');
        if (!/^\d{6,10}$/.test(id)) { if (id) window.alert('To nie wygląda na ID obiektu Booking.com (6-10 cyfr).'); return; }
        const m = getMap() || {};
        saveMap({ extra: Object.assign({}, m.extra || {}, { [unit]: id }) });
        skipped = skipped.filter((x) => x.unit !== unit);
        loadHotels().catch(() => {}).then(render);
      },
      // Mapa do przeniesienia na inny komputer / konto (bez danych gosci: tylko ID i nazwy obiektow, nazwy lokali).
      async mapCopy() {
        let m = getMap();
        if (!m || !(m.list || []).length) { try { await loadHotels(); } catch (e) { /* zostaja reczne */ } m = getMap() || bundledMap(); }
        if (!m) { window.alert('Brak mapy do skopiowania - wczytaj listę obiektów albo dodaj obiekt ręcznie.'); return; }
        const txt = JSON.stringify({ panel: mapKey(), at: m.at, list: m.list || [], manual: m.manual || [], extra: m.extra || {} });
        try { await navigator.clipboard.writeText(txt); window.alert('Mapa obiektów skopiowana. Na drugim komputerze: Obiekty Booking.com → Wklej mapę.'); }
        catch (e) { window.prompt('Skopiuj ten tekst (Cmd+C):', txt); }
      },
      mapPaste() {
        const txt = window.prompt('Wklej mapę obiektów (tekst z „Kopiuj mapę”):', '');
        if (!txt) return;
        let m;
        try { m = JSON.parse(txt); } catch (e) { window.alert('To nie jest mapa obiektów (zły format).'); return; }
        if (m.panel && m.panel !== mapKey() && !window.confirm('Ta mapa jest z panelu ' + m.panel + ', a jesteś w ' + mapKey() + '. Wczytać mimo to?')) return;
        const ok = (h) => h && /^\d{6,10}$/.test(String(h.hotelId));
        saveMap({ at: m.at || new Date().toISOString(), list: (m.list || []).filter(ok), manual: (m.manual || []).filter(ok), extra: m.extra || {} });
        loadHotels().catch(() => {}).then(render);
      },
      close() { toggleOpen(false); },
      selAll() { setAllSelected(() => true); },
      selNone() { setAllSelected(() => false); },
      selTodo() {
        const done = new Set(GM_getValue(K.log, []).map((l) => l.bookingId));
        setAllSelected((x) => !done.has(x.bookingId));
      },
      async collect() {
        const f = getFilters();
        if (!f.statuses.length) { progress = 'Zaznacz co najmniej jeden status.'; render(); return; }
        if (f.preset === 'custom' && f.from && f.to && f.from > f.to) { progress = 'Data "od" jest późniejsza niż "do".'; render(); return; }
        busy = true; skipped = []; render();
        try {
          const res = await collect(f, (t) => { progress = t; render(); });
          GM_setValue(K.found, res.found);
          skipped = res.skipped;
          setState({ running: false, idx: 0, stopReason: '' });
          progress = 'Zakres ' + plDate(res.range[0]) + ' - ' + (res.range[1] === '2099-12-31' ? 'bez końca' : plDate(res.range[1]))
            + ': znaleziono ' + res.found.length + ' rezerwacji z Booking.com do uzupełnienia'
            + (res.more ? ' (osiągnięty limit wyników - są kolejne)' : '') + '.';
        } catch (e) {
          progress = 'Błąd: ' + e.message;
        }
        busy = false; render();
      },
      start(fromWatch) {
        const s = Object.assign(getSettings(), fromWatch === true ? { mode: 'auto', bgTab: true } : {});
        const q = GM_getValue(K.found, []).filter((x) => x.selected);
        if (!q.length) { progress = 'Nic nie jest zaznaczone.'; render(); return; }
        GM_setValue(K.queue, q);
        setState({
          running: true, paused: false, stopAfter: false, waitingLogin: false, stuckWarned: false,
          startedAt: Date.now(), beat: 0, ownerTab: tabToken, idx: 0, limit: s.limit,
          minS: s.minS, maxS: s.maxS, mode: s.mode, batchSize: s.batchSize, done: 0, errorsInRow: 0, stopReason: '',
        });
        extranetTab = GM_openInTab(extranetUrl(q[0]), { active: !s.bgTab, insert: true, setParent: true });
        render();
      },
      stop() { setState({ running: false, paused: false, stopAfter: false, stopReason: 'zatrzymano ręcznie' }); render(); },
      async retry() {
        busy = true; render();
        const pend = GM_getValue(K.pending, {});
        for (const [bookingId, p] of Object.entries(pend)) {
          progress = 'Ponawiam zapis rezerwacji ' + p.rid + '...'; render();
          await saveOne({ bookingId, rid: p.rid, clientId: p.clientId }, p.phone);
        }
        progress = 'Ponowienie zakończone.';
        busy = false; render();
      },
      dropPending() { GM_deleteValue(K.pending); progress = 'Zapamiętane numery usunięte.'; render(); },
      pause() { setState({ paused: true }); render(); },
      resume() { setState({ paused: false }); render(); },
      stopAfter() { setState({ stopAfter: true }); render(); },
      clearlog() { GM_setValue(K.log, []); render(); },
      async scanMissed(force) {
        if (busySms) return;
        busySms = true; smsMsg = ''; render();
        await findMissed(force === true).catch(() => {});
        busySms = false; render();
      },
      async resendMissed() {
        if (busySms || !missed.length) return;
        busySms = true; render();
        const r = await sendMissed();
        smsMsg = 'Wysłano ponownie: ' + r.ok + (r.bad ? ' · nie udało się: ' + r.bad + ' (panel odrzucił wysyłkę - sprawdź rezerwację ręcznie)' : '') + '.';
        await sleep(3000); // historia rezerwacji dopisuje wysylke z opoznieniem
        await findMissed(true).catch(() => {});
        busySms = false; render();
      },
      scanMissedNow() { return actions.scanMissed(true); },
    };

    // Tryb czuwania: co minute rezerwacje z Booking.com bez telefonu, ktorych POBYT wypada od dzis do 30 dni
    // naprzod (trwajace, przyjazdy dzis i last minute), pomijajac juz obsluzone (dziennik). Wczesniej okno
    // "utworzone wczoraj/dzis" gubilo rezerwacje zrobione wczesniej z bliskim przyjazdem (7529, rez. 7951).
    // Sprawdza tylko karta, ktora wlaczyla czuwanie.
    const WATCH_DAYS = 30;
    function watchSkipSet(log) {
      const by = new Map();
      for (const l of log) { const k = String(l.rid); (by.get(k) || by.set(k, []).get(k)).push(l); }
      const skip = new Set();
      const now = Date.now();
      for (const [rid, list] of by) {
        if (list.some((l) => /^(zapisano|klient ma juz telefon)/i.test(String(l.status)))) { skip.add(rid); continue; }
        const last = plTime(list[list.length - 1].at);
        if (list.length >= 3 || (last && now - last < 6 * 3600000)) skip.add(rid);
      }
      return skip;
    }
    async function watchTick() {
      const s = getSettings();
      const st = getState();
      if (!s.watch || s.watchOwner !== tabToken || st.running || busy) return;
      lastWatch = Date.now();
      // 2.7.0: wcześniej KAŻDY wpis w dzienniku (także „brak przycisku numeru”) wykluczał rezerwację na zawsze -
      // jedna zła sesja w Booking.com = telefon nigdy nie uzupełniony. Teraz pomijamy tylko obsłużone (zapisano /
      // klient ma telefon) oraz nieudane, które miały już 3 próby albo ostatnią próbę mniej niż 6 h temu.
      const done = watchSkipSet(GM_getValue(K.log, []));
      const n = new Date();
      const f = Object.assign({}, getFilters(), {
        dateType: 'period', preset: 'custom', from: ymd(n), to: ymd(new Date(n.getFullYear(), n.getMonth(), n.getDate() + WATCH_DAYS)),
        sort: 'date_from_asc', max: 10, onlyNoPhone: true, skipRids: done,
      });
      try {
        const res = await collect(f, () => {});
        if (res.found.length) {
          GM_setValue(K.found, res.found);
          watchMsg = 'nowe rezerwacje bez telefonu: ' + res.found.length + ', uzupełniam';
          actions.start(true);
        } else {
          watchMsg = 'brak nowych rezerwacji bez telefonu';
        }
      } catch (e) {
        watchMsg = 'błąd sprawdzania: ' + e.message;
      }
      render();
    }
    setInterval(watchTick, 60000);
    setTimeout(watchTick, 3000);

    // Znaczniki na liscie rezerwacji panelu (/panel/app/reservation/list): w kolumnie "Telefon" widac, co z dana
    // rezerwacja zrobilo rozszerzenie. Lista jest w React i przerysowuje sie sama, wiec znaczniki nakladamy
    // ponownie po kazdej zmianie (obserwator + debounce). Bez numerow - tylko status z dziennika.
    const LM = 'btp-mark';
    function listMarks() {
      if (!/\/panel\/app\/reservation\/list/.test(location.pathname)) return;
      const ths = [...document.querySelectorAll('thead th')].map((e) => e.textContent.trim());
      const iId = ths.indexOf('ID');
      if (iId < 0) return;
      const last = new Map(GM_getValue(K.log, []).map((l) => [String(l.rid), l.status]));
      const st = getState();
      const q = GM_getValue(K.queue, []);
      const cur = st.running && q[st.idx] ? String(q[st.idx].rid) : '';
      document.querySelectorAll('tbody tr').forEach((tr) => {
        const td = tr.children[iId]; // maly znaczek obok numeru ID rezerwacji
        const idTxt = ((td || {}).textContent || '').match(/\d+/);
        if (!td || !idTxt) return;
        const rid = idTxt[0];
        const status = last.get(rid) || '';
        let kind = '';
        let text = '';
        if (rid === cur) { kind = 'cur'; text = 'w toku'; }
        else if (/^zapisano/.test(status)) { kind = 'ok'; text = 'uzupełniono'; }
        else if (/BLAD/.test(status)) { kind = 'err'; text = 'błąd zapisu'; }
        else if (status) { kind = 'skip'; text = 'brak numeru w Booking'; }
        const old = td.querySelector('.' + LM);
        if (old && old.dataset.k === kind) return;
        td.querySelectorAll('.' + LM + ', .' + LM + '-br').forEach((e) => e.remove());
        if (!kind) return;
        const color = { ok: '#12a150', err: '#d92d20', skip: '#f79009', cur: '#1570ef' }[kind];
        const b = document.createElement('span');
        b.className = LM;
        b.dataset.k = kind;
        b.title = 'Telefony z Booking.com: ' + text + (status && kind !== 'cur' ? ' (' + status + ')' : '');
        b.setAttribute('aria-label', b.title);
        b.innerHTML = '<svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">'
          + '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>';
        b.style.cssText = 'display:inline-grid;place-items:center;width:17px;height:17px;flex:none;vertical-align:middle;border-radius:50%;'
          + 'background:' + color + ';box-shadow:0 0 0 2px #fff,0 1px 3px rgba(0,0,0,.25);cursor:help';
        const anchor = td.firstElementChild && td.firstElementChild.children.length ? td.firstElementChild : td;
        anchor.appendChild(b);
      });
    }
    let lmTimer = null;
    const lmSchedule = () => { clearTimeout(lmTimer); lmTimer = setTimeout(() => { lmObs.disconnect(); try { listMarks(); } finally { lmObserve(); } }, 300); };
    const lmObs = new MutationObserver(lmSchedule);
    const lmObserve = () => lmObs.observe(document.body, { childList: true, subtree: true });
    lmObserve();
    lmSchedule();
    GM_addValueChangeListener(K.log, () => lmSchedule());
    GM_addValueChangeListener(K.state, () => lmSchedule());

    render(); // rysuje przycisk startowy
    GM_addValueChangeListener(K.result, (_n, _o, v) => { onResult(v); });
    // Po zakonczeniu przebiegu zamykamy karte Extranetu otwarta przez skrypt. Zostaje otwarta, gdy Booking
    // pokazal logowanie / weryfikacje / blad - wtedy uzytkownik musi ja zobaczyc.
    let extranetTab = null;
    GM_addValueChangeListener(K.state, (_n, _o, v) => {
      render();
      // tryb prosty: po zakonczonym przebiegu sprawdz, czy SMS-y z systemu wyszly do nowo uzupelnionych
      if (_o && _o.running && v && !v.running && isOwner() && getSettings().ui !== 'advanced') {
        missedAt = 0;
        setTimeout(maybeScan, 4000);
      }
      if (!extranetTab || !v || v.running || !isOwner()) return;
      if (/kolejka przerobiona|limit|zatrzymano/i.test(v.stopReason || '') && !/Booking\.com (wymaga|pokaza|ograniczy)/.test(v.stopReason || '')) {
        const t = extranetTab; extranetTab = null;
        setTimeout(() => { try { t.close(); } catch (e) { /* karta juz zamknieta */ } }, 3000);
      } else {
        progress = 'Karta Extranetu została otwarta - sprawdź ją (powód zatrzymania niżej).';
      }
    });
    GM_addValueChangeListener(K.found, (_n, _o, _v, remote) => { if (remote) render(); });

    // Straznik: karta Extranetu nie daje znaku zycia (logowanie na innej stronie, weryfikacja, zamknieta karta)
    // -> komunikat w panelu i karta na wierzch, zeby uzytkownik zobaczyl, co sie dzieje.
    setInterval(() => {
      const s = getState();
      if (!s.running || s.paused || s.waitingLogin || !isOwner() || s.stuckWarned) return;
      if (Date.now() - (s.beat || s.startedAt || Date.now()) < 150000) return;
      setState({ stuckWarned: true });
      progress = 'Karta Extranetu nie odpowiada od 2,5 minuty - sprawdź ją (logowanie? weryfikacja? zamknięta karta?).';
      if (extranetTab && extranetTab.focus) extranetTab.focus();
      render();
    }, 5000);

    const pending = GM_getValue(K.result, null);
    if (pending) onResult(pending);
  }

  // ======================================================================= EXTRANET BOOKING.COM
  // Strona logowania Booking.com: przebieg czeka, karta wychodzi na wierzch, po zalogowaniu wraca do rezerwacji.
  function loginSide() {
    const st = getState();
    if (!st.running) return;
    setState({ waitingLogin: true, beat: Date.now() });
    const bar = document.createElement('div');
    bar.style.cssText = 'position:fixed;left:50%;top:8px;transform:translateX(-50%);z-index:99999;background:#92400e;color:#fff;'
      + 'font:14px system-ui,sans-serif;padding:10px 16px;border-radius:8px;box-shadow:0 4px 14px rgba(0,0,0,.25);max-width:90vw';
    bar.textContent = 'IdoBooking - telefony gości: zaloguj się do Extranetu Booking.com. '
      + 'Po zalogowaniu wrócisz do rezerwacji, a uzupełnianie ruszy dalej samo.';
    document.body.appendChild(bar);
    if (window.__btFocus) window.__btFocus();
  }

  function bookingSide() {
    const st = getState();
    if (!st.running) return;
    const q = GM_getValue(K.queue, []);
    const item = q[st.idx];
    const isCard = /\/extranet_ng\/manage\/booking\.html$/.test(location.pathname);
    const resId = new URLSearchParams(location.search).get('res_id');
    // Po zalogowaniu Booking czesto laduje strone glowna Extranetu zamiast rezerwacji - wracamy do biezacej pozycji.
    if (st.waitingLogin && item && (!isCard || item.bookingId !== resId)) { location.href = extranetUrl(item); return; }
    if (!isCard || !item || item.bookingId !== resId) return; // ta karta nie jest z kolejki - nic nie robimy
    setState({ waitingLogin: false, beat: Date.now(), stuckWarned: false });

    const bar = document.createElement('div');
    bar.style.cssText = 'position:fixed;left:50%;top:8px;transform:translateX(-50%);z-index:99999;background:#003580;color:#fff;'
      + 'font:13px system-ui,sans-serif;padding:8px 14px;border-radius:8px;box-shadow:0 4px 14px rgba(0,0,0,.25)';
    const mkBtn = (label) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.style.cssText = 'margin-left:8px;border:0;border-radius:5px;padding:3px 8px;cursor:pointer';
      return b;
    };
    const txt = document.createElement('span');
    const nextBtn = mkBtn('Następna rezerwacja');
    const afterBtn = mkBtn('Zatrzymaj po tej');
    const stopBtn = mkBtn('Zatrzymaj teraz');
    nextBtn.style.display = 'none';
    nextBtn.style.background = '#febb02';
    bar.append(txt, nextBtn, afterBtn, stopBtn);
    document.body.appendChild(bar);
    const say = (t) => { txt.textContent = 'IdoBooking (' + (st.idx + 1) + '/' + q.length + '): ' + t; };
    stopBtn.addEventListener('click', () => { setState({ running: false, paused: false, stopReason: 'zatrzymano ręcznie' }); say('zatrzymano'); });
    afterBtn.addEventListener('click', () => { setState({ stopAfter: true }); afterBtn.textContent = 'Zatrzyma się po tej'; afterBtn.disabled = true; });
    nextBtn.addEventListener('click', () => setState({ paused: false }));

    const halt = (reason) => {
      setState({ running: false, paused: false, stopAfter: false, stopReason: reason });
      say('ZATRZYMANO - ' + reason); bar.style.background = '#b91c1c';
      nextBtn.style.display = afterBtn.style.display = stopBtn.style.display = 'none';
    };
    const stillRunning = () => getState().running;

    function blockedPage() {
      const href = location.href;
      if (/sign-in|login|account\.booking\.com/i.test(href)) return 'Booking.com wymaga zalogowania';
      if (document.querySelector('iframe[src*="captcha" i], iframe[title*="captcha" i], #px-captcha, [class*="captcha" i]')) return 'Booking.com pokazał weryfikację (captcha)';
      const t = document.body.innerText || '';
      if (/zbyt wiele|too many requests|access denied|odmowa dostępu/i.test(t)) return 'Booking.com ograniczył dostęp';
      return '';
    }

    async function waitFor(fn, ms) {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        const v = fn();
        if (v) return v;
        await sleep(400);
      }
      return null;
    }

    async function run() {
      say('czekam na kartę rezerwacji...');
      const block = blockedPage();
      if (block) return halt(block);

      // 2.7.0: Booking.com zmienia napisy i układ karty rezerwacji. Zamiast jednego napisu i jednej klasy:
      // kilka wariantów napisu (PL/EN), button / a / [role=button], numer z linku tel: przy przycisku albo z tekstu
      // obok niego. Przy porażce do dziennika idzie OPIS STRONY (napisy przycisków, liczba linków tel:), bez numerów.
      const log = (t, lvl) => { if (window.VBLog) window.VBLog.add('booking', t, lvl); };
      log('karta rezerwacji ' + (st.idx + 1) + '/' + q.length + ' (Booking ' + item.bookingId + ', hotel ' + item.hotelId + ')');
      const BTN_RE = /(poka[zż]|wy[sś]wietl|zobacz|odkryj|ods[lł]o[nń])\w*\s+(numer\s+|nr\s+)?telefon|show\s+(the\s+)?(phone|number)|reveal\s+(phone|number)|view\s+(phone|number)|display\s+phone/i;
      const visible = (el) => !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length));
      const clickables = () => [...document.querySelectorAll('button, a, [role="button"]')].filter(visible);
      const labelOf = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim() || el.getAttribute('aria-label') || '';
      const findBtn = () => clickables().find((b) => BTN_RE.test(labelOf(b)));
      const outsideChrome = (a) => !a.closest('header, footer, nav, [role="banner"], [role="navigation"], [class*="help" i], [class*="support" i], [class*="footer" i]');
      const PHONE_TXT = /\+\d{1,3}[\s\-()]*\d[\d\s\-()]{5,}\d/;
      let btnBox = null; // kontener przycisku - tam pojawia się numer
      let telBefore = null; // linki tel: sprzed kliknięcia - numer gościa to link, który pojawił się PO kliknięciu
      const telHrefs = () => [...document.querySelectorAll('a[href^="tel:"]')].filter(outsideChrome).map((a) => a.getAttribute('href'));
      function findPhone() {
        const sec = document.querySelector('.res-secured-phone-link a[href^="tel:"]');
        if (sec) return { href: sec.getAttribute('href'), how: 'link w .res-secured-phone-link' };
        if (!btnBox) return null; // przed kliknięciem nie zgadujemy (na stronie bywa np. numer obiektu)
        const inBox = btnBox.querySelector('a[href^="tel:"]');
        if (inBox && !(telBefore || []).includes(inBox.getAttribute('href'))) return { href: inBox.getAttribute('href'), how: 'link tel: przy przycisku' };
        const fresh = [...new Set(telHrefs().filter((h) => !(telBefore || []).includes(h)))];
        if (fresh.length === 1) return { href: fresh[0], how: 'nowy link tel: po kliknięciu' };
        if (fresh.length > 1) { log('po kliknięciu pojawiło się ' + fresh.length + ' numerów - nie zgaduję', 'warn'); return null; }
        const m = (btnBox.innerText || '').match(PHONE_TXT);
        if (m) return { href: 'tel:' + m[0].replace(/[()]/g, '').trim(), how: 'tekst przy przycisku' };
        return null;
      }
      function describePage(stage) {
        const words = clickables().map(labelOf).filter((t) => /telefon|phone|numer|number|kontakt|contact|go[sś][cć]|guest/i.test(t))
          .map((t) => t.replace(/\+?\d[\d\s\-()]{5,}\d/g, '[numer]').slice(0, 60));
        const tel = document.querySelectorAll('a[href^="tel:"]').length;
        const telOut = [...document.querySelectorAll('a[href^="tel:"]')].filter(outsideChrome).length;
        log(stage + ' | adres: ' + location.pathname + ' | tytuł: ' + (document.title || '').slice(0, 60)
          + ' | przyciski o telefonie/gościu: ' + (words.length ? '"' + [...new Set(words)].slice(0, 8).join('", "') + '"' : 'brak')
          + ' | linki tel: ' + tel + ' (poza nagłówkiem/stopką ' + telOut + ')'
          + ' | .res-secured-phone-link: ' + (document.querySelector('.res-secured-phone-link') ? 'jest' : 'brak')
          + ' | długość tekstu strony: ' + (document.body.innerText || '').length, 'warn');
      }

      let found = findPhone();
      let status = '';
      if (found) log('numer widoczny od razu (' + found.how + ')');
      if (!found) {
        const btn = await waitFor(findBtn, 20000);
        if (!stillRunning()) return;
        if (!btn) {
          const b2 = blockedPage();
          if (b2) { log('strona zablokowana: ' + b2, 'error'); return halt(b2); }
          status = 'brak przycisku numeru w Booking.com';
          describePage('BRAK PRZYCISKU po 20 s');
        } else {
          log('przycisk znaleziony: "' + labelOf(btn).slice(0, 50) + '" (' + btn.tagName.toLowerCase() + ')');
          // kontener 3 poziomy nad przyciskiem (sam przycisk znika po kliknięciu, kontener zostaje)
          btnBox = btn.parentElement || document.body;
          for (let i = 0; i < 2 && btnBox.parentElement && btnBox.parentElement !== document.body; i++) btnBox = btnBox.parentElement;
          telBefore = telHrefs();
          await sleep(800 + Math.random() * 1200);
          btn.click();
          bumpDaily();
          found = await waitFor(findPhone, 15000);
          if (found) log('numer odczytany (' + found.how + ')');
          else { status = 'Booking.com nie pokazał numeru'; describePage('PO KLIKNIĘCIU brak numeru'); }
        }
      }
      const link = found ? { getAttribute: () => found.href } : null;

      const s = getState();
      const errorsInRow = link ? 0 : (s.errorsInRow || 0) + 1;
      GM_setValue(K.result, {
        seq: Date.now(), bookingId: item.bookingId,
        phone: link ? link.getAttribute('href') : null, status,
      });
      say(link ? 'numer przekazany do panelu' : status);

      const next = s.idx + 1;
      const done = (s.done || 0) + 1;
      const revealedAt = Date.now();
      setState({ idx: next, done, errorsInRow });
      if (getState().stopAfter) return halt('zatrzymano po bieżącej rezerwacji (' + done + ' przerobionych)');
      if (errorsInRow >= 3) return halt('3 rezerwacje z rzędu bez numeru - sprawdź Extranet ręcznie');
      if (next >= q.length) return halt('kolejka przerobiona');
      if (done >= (s.limit || DEFAULTS.limit)) return halt('osiągnięty limit przebiegu (' + done + ')');

      // Tryb pracy: po jednej = pauza po kazdej rezerwacji; partiami = pauza co N; ciagle = tylko przerwa.
      const mode = s.mode || DEFAULTS.mode;
      const batch = Math.max(1, s.batchSize || DEFAULTS.batchSize);
      if (mode === 'step' || (mode === 'batch' && done % batch === 0)) setState({ paused: true });

      const MIN_GAP = 15000; // nawet przy recznym "Nastepna" nie szybciej niz co 15 s
      const autoEnd = revealedAt + Math.round((s.minS + Math.random() * (s.maxS - s.minS)) * 1000);
      for (;;) {
        const cur = getState();
        if (!cur.running) { say('zatrzymano'); return; }
        if (cur.stopAfter) return halt('zatrzymano po bieżącej rezerwacji (' + done + ' przerobionych)');
        if (cur.paused) {
          nextBtn.style.display = '';
          bar.style.background = '#92400e';
          say('PAUZA - przerobiono ' + done + '. Kliknij "Następna rezerwacja" albo "Kontynuuj" w panelu');
          await sleep(500);
          continue;
        }
        nextBtn.style.display = 'none';
        bar.style.background = '#003580';
        const manual = mode === 'step' || (mode === 'batch' && done % batch === 0);
        const end = manual ? revealedAt + MIN_GAP : autoEnd;
        if (Date.now() >= end) break;
        if (Date.now() - (cur.beat || 0) > 10000) setState({ beat: Date.now() }); // znak zycia dla panelu
        say('następna rezerwacja za ' + Math.ceil((end - Date.now()) / 1000) + ' s');
        await sleep(1000);
      }
      if (!stillRunning()) return;
      location.href = extranetUrl(q[next]);
    }

    run().catch((e) => { if (window.VBLog) window.VBLog.error('booking', e); halt('błąd skryptu: ' + e.message); });
  }

  // W rozszerzeniu Chrome pamiec ladowana jest asynchronicznie (compat.js ustawia __btReady); w Tampermonkey od razu.
  (window.__btReady || Promise.resolve()).then(() => {
    if (location.hostname === 'account.booking.com') loginSide();
    else if (location.hostname === 'admin.booking.com') bookingSide();
    else if (window.__btPreview || (/\.idobooking\.com$/.test(location.hostname) && location.pathname.startsWith('/panel') && document.body)) panelSide();
  });
})();

} catch (e) { VBLog.error('core', e); }
// ---- oznaczenia-plan.js ----
if (VB_IS_PANEL) try {
// Wygenerowane z tools/rozliczenia-klient/src/sprzatanie.js przez build.mjs - nie edytuj recznie.
var VBPlan = (function () {
const DAY = 864e5;
const d10 = (s) => String(s || '').slice(0, 10);
const addDays = (s, n) => new Date(Date.parse(d10(s) + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(d10(b) + 'T00:00:00Z') - Date.parse(d10(a) + 'T00:00:00Z')) / DAY);
const DEFAULT_SETTINGS = { wyjazd: '11:00', przyjazd: '15:00', stawki: '1-2:70, 3:90, 4:110, 5:130, 6-:150', lokaleStawki: {} };
const hhmm = (v) => { const m = String(v ?? '').match(/(?:^|[ T])(\d{1,2}):(\d{2})/); return m && !(m[1] === '00' && m[2] === '00') ? `${m[1].padStart(2, '0')}:${m[2]}` : null; };
// Rezerwacje -> pobyty per egzemplarz (bez danych gości: tylko daty, lokal, liczba osób, dodatki).
function staysOf(reservations) {
  const out = [];
  for (const r of reservations || []) {
    const d = r.reservationDetails || {};
    for (const it of r.items || d.items || []) {
      out.push({ rid: r.id, unit: String(it.objectItemId ?? it.objectId), objectId: Number(it.objectId), place: it.objectName || `#${it.objectId}`,
        from: d10(it.dateFrom || d.dateFrom), to: d10(it.dateTo || d.dateTo),
        persons: (Number(it.numberOfAdults) || 0) + (Number(it.numberOfSmallChildren) || 0) + (Number(it.numberOfBigChildren) || 0),
        // godziny, jeśli API je zwraca (nazwy pól do potwierdzenia w /?diag=1); inaczej domyślne z ustawień
        tIn: hhmm(it.checkInTime ?? it.arrivalTime ?? it.timeFrom ?? d.checkInTime ?? d.arrivalTime ?? d.timeFrom ?? it.dateFrom ?? d.dateFrom),
        tOut: hhmm(it.checkOutTime ?? it.departureTime ?? it.timeTo ?? d.checkOutTime ?? d.departureTime ?? d.timeTo ?? it.dateTo ?? d.dateTo) });
    }
  }
  return out.filter((s) => s.from && s.to).sort((a, b) => a.from.localeCompare(b.from));
}

// Plan sprzątań dla dni [from..to]: zadanie = wyjazd gości z egzemplarza. Następny przyjazd w tym samym
// egzemplarzu tego samego dnia = pilne („zmiana tego samego dnia”), komplety = liczba osób następnych gości.
function buildPlan(reservations, from, to, settings = DEFAULT_SETTINGS) {
  const stays = staysOf(reservations);
  const byUnit = new Map();
  for (const s of stays) (byUnit.get(s.unit) || byUnit.set(s.unit, []).get(s.unit)).push(s);
  const tasks = [], arrivals = [];
  for (const [, list] of byUnit) {
    list.sort((a, b) => a.from.localeCompare(b.from));
    list.forEach((s, i) => {
      if (s.to >= from && s.to <= to) {
        const next = list.slice(i + 1).find((n) => n.from >= s.to) || null;
        tasks.push({ key: `${s.rid}:${s.unit}`, day: s.to, objectId: s.objectId, place: s.place, rid: s.rid,
          wyjazd: s.tOut || settings.wyjazd, osoby: s.persons, noce: daysBetween(s.from, s.to),
          nastepny: next ? { dzien: next.from, przyjazd: next.tIn || settings.przyjazd, osoby: next.persons, rid: next.rid } : null,
          pilne: !!next && next.from === s.to, pusteDni: next ? daysBetween(s.to, next.from) : null, komplety: next ? next.persons : s.persons });
      }
      if (s.from >= from && s.from <= to) {
        const prev = list.slice(0, i).reverse().find((p) => p.to <= s.from);
        arrivals.push({ day: s.from, objectId: s.objectId, place: s.place, osoby: s.persons, poSprzataniu: !!prev && prev.to === s.from, rid: s.rid });
      }
    });
  }
  const order = (a, b) => a.day.localeCompare(b.day) || Number(b.pilne) - Number(a.pilne) || String(a.place).localeCompare(String(b.place), 'pl');
  return { tasks: tasks.sort(order), arrivals: arrivals.sort((a, b) => a.day.localeCompare(b.day) || String(a.place).localeCompare(String(b.place), 'pl')) };
}

return { staysOf, buildPlan, addDays, daysBetween, d10, DEFAULT_SETTINGS };
})();

} catch (e) { VBLog.error('oznaczenia-plan', e); }
// ---- oznaczenia-logika.js ----
if (VB_IS_PANEL) try {
// Logika „Planu dnia” bez DOM (testowana w test/logic.test.mjs). Wymiany liczy VBPlan.buildPlan z modułu sprzątania.
var VBLogic = (function () {
  'use strict';

  var todayPl = function (d) { return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(d || new Date()); };
  var nowHmPl = function (d) { return new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit', hour12: false }).format(d || new Date()); };
  var GRACE_MIN = 60;
  var hmMin = function (hm) { var m = String(hm || '').match(/^(\d{1,2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

  // Rezerwacja z GraphQL panelu -> kształt z API (jak w rozliczenia-klient), którego oczekuje buildPlan.
  // Etykieta lokalu: nazwa z panelu; gdy miejsce ma kilka egzemplarzy, dopisujemy numer egzemplarza.
  function toApiShape(list) {
    var names = {}, units = {};
    list.forEach(function (r) {
      (r.objectList || []).forEach(function (o) { names[o.id] = o.nameInPanel; });
      (r.reservationItemList || []).forEach(function (it) { (units[it.objectId] = units[it.objectId] || {})[it.objectItemId] = 1; });
    });
    return list.map(function (r) {
      return {
        id: r.id,
        reservationDetails: { dateFrom: r.dateFrom, dateTo: r.dateTo },
        items: (r.reservationItemList || []).map(function (it) {
          var multi = Object.keys(units[it.objectId] || {}).length > 1;
          return {
            objectItemId: it.objectItemId, objectId: it.objectId,
            objectName: (names[it.objectId] || ('#' + it.objectId)) + (multi ? ' · egz. ' + it.objectItemId : ''),
            numberOfAdults: it.adultCount || 0, numberOfBigChildren: it.bigChildCount || 0, numberOfSmallChildren: it.smallChildCount || 0,
            dateFrom: r.dateFrom, dateTo: r.dateTo, checkInTime: r.arrivalHour, checkOutTime: r.departureHour,
          };
        }),
      };
    });
  }

  // Widok jednego dnia: wymiany (wyjazd + przyjazd w tym samym egzemplarzu), pozostałe wyjazdy i przyjazdy.
  function dayView(apiList, day, settings) {
    var p = VBPlan.buildPlan(apiList, day, day, settings || VBPlan.DEFAULT_SETTINGS);
    var swaps = p.tasks.filter(function (t) { return t.pilne; }).map(function (t) {
      var okno = hmMin(t.nastepny.przyjazd) - hmMin(t.wyjazd);
      return { place: t.place, objectId: t.objectId, day: t.day, wyjazd: t.wyjazd, out: t.rid, osobyOut: t.osoby,
        przyjazd: t.nastepny.przyjazd, in: t.nastepny.rid, osobyIn: t.nastepny.osoby, oknoMin: isNaN(okno) ? null : okno };
    });
    var swapIn = {};
    swaps.forEach(function (s) { swapIn[s.in] = 1; });
    return {
      day: day, swaps: swaps,
      departures: p.tasks.filter(function (t) { return !t.pilne; }),
      arrivals: p.arrivals.filter(function (a) { return !swapIn[a.rid]; }),
      allArrivals: p.arrivals,
    };
  }

  // Najbliższy przyjazd od teraz: dziś tylko goście jeszcze niezameldowani, potem kolejne dni.
  function nextArrival(rawList, apiList, now) {
    var today = todayPl(now), nowMin = hmMin(nowHmPl(now));
    var status = {};
    rawList.forEach(function (r) { status[r.id] = r.checkInStatus; });
    var to = VBPlan.addDays(today, 60);
    var arr = VBPlan.buildPlan(apiList, today, to).arrivals.filter(function (a) { return status[a.rid] === 'awaiting' || status[a.rid] == null; });
    var hour = {};
    rawList.forEach(function (r) { hour[r.id] = r.arrivalHour || VBPlan.DEFAULT_SETTINGS.przyjazd; });
    var inMin = function (a) { return VBPlan.daysBetween(today, a.day) * 1440 + hmMin(hour[a.rid]) - nowMin; };
    // Obsługa nie zawsze klika „zameldowano” - przyjazd, którego godzina minęła ponad GRACE minut temu, pomijamy.
    arr = arr.filter(function (a) { return inMin(a) >= -GRACE_MIN; });
    arr.sort(function (a, b) { return inMin(a) - inMin(b) || a.place.localeCompare(b.place, 'pl'); });
    var first = arr[0];
    if (!first) return null;
    return { place: first.place, day: first.day, hour: hour[first.rid], rid: first.rid, osoby: first.osoby, inMin: inMin(first), poSprzataniu: first.poSprzataniu };
  }

  // Znaczniki wierszy listy: rid -> [{ kind: 'out'|'in', day }]
  function swapIndex(apiList, from, to) {
    var idx = {};
    VBPlan.buildPlan(apiList, from, to).tasks.forEach(function (t) {
      if (!t.pilne) return;
      (idx[t.rid] = idx[t.rid] || []).push({ kind: 'out', day: t.day, place: t.place });
      (idx[t.nastepny.rid] = idx[t.nastepny.rid] || []).push({ kind: 'in', day: t.day, place: t.place });
    });
    return idx;
  }

  function fmtIn(min) {
    if (min == null) return '';
    if (min < 0) return 'godzina przyjazdu minęła ' + fmtDur(-min) + ' temu';
    return 'za ' + fmtDur(min);
  }
  function fmtDur(min) {
    var d = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60), m = min % 60;
    if (d) return d + ' d' + (h ? ' ' + h + ' h' : '');
    if (h) return h + ' h' + (m ? ' ' + m + ' min' : '');
    return m + ' min';
  }

  // Linia w „Notatce” rezerwacji (notatka wewnętrzna, gość jej nie widzi). Reszta notatki zostaje bez zmian,
  // poprzednia linia karty jest podmieniana (bez dublowania). null = nic do zmiany.
  var NOTE_PREFIX = 'Karta meldunkowa online: wypełniona ';
  var NOTE_RE = /^Karta meldunkowa online: wypełniona .*$/m;
  function noteLine(filledAt) {
    var d = new Date(filledAt);
    if (isNaN(d)) return null;
    return NOTE_PREFIX + d.toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
  function noteWithCard(note, filledAt) {
    var line = noteLine(filledAt);
    if (!line) return null;
    var cur = String(note || '');
    if (cur.indexOf(line) >= 0) return null;
    if (NOTE_RE.test(cur)) return cur.replace(NOTE_RE, line);
    return cur.replace(/\s+$/, '') ? cur.replace(/\s+$/, '') + '\n' + line : line;
  }

  return { noteLine: noteLine, noteWithCard: noteWithCard, todayPl: todayPl, hmMin: hmMin, toApiShape: toApiShape, dayView: dayView, nextArrival: nextArrival, swapIndex: swapIndex, fmtIn: fmtIn, fmtDur: fmtDur };
})();

} catch (e) { VBLog.error('oznaczenia-logika', e); }
// ---- vb-wspolne.js ----
if (VB_IS_PANEL) try {
// Wspólne narzędzia modułów wydruków i kalendarza: GraphQL panelu, pamięć ustawień, statusy kart meldunkowych.
// Bez danych gości - tylko numery rezerwacji, lokale, daty, statusy płatności i kart.
var VBShared = (function () {
  'use strict';
  var ext = typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id ? chrome : null;
  var DEFAULT_KARTA = { 'client16580.idobooking.com': 'https://visitbaltic.netlify.app' };
  var STATUSES = ['accepted', 'in_progress', 'completed', 'waiting'];

  function load(key, defaults) {
    return new Promise(function (ok) {
      if (ext && ext.storage) ext.storage.local.get(key, function (v) { ok(v[key] || {}); });
      else { try { ok(JSON.parse(localStorage.getItem(key) || '{}')); } catch (e) { ok({}); } }
    }).then(function (v) { return deepMerge(JSON.parse(JSON.stringify(defaults || {})), v); });
  }
  function save(key, value) {
    var o = {}; o[key] = value;
    if (ext && ext.storage) ext.storage.local.set(o); else localStorage.setItem(key, JSON.stringify(value));
  }
  function onChange(key, fn) {
    if (ext && ext.storage) ext.storage.onChanged.addListener(function (c, area) { if (area === 'local' && c[key]) fn(c[key].newValue || {}); });
  }
  function deepMerge(a, b) {
    Object.keys(b || {}).forEach(function (k) {
      if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) deepMerge(a[k], b[k]);
      else a[k] = b[k];
    });
    return a;
  }

  function gq(query, variables) {
    return fetch('/panel/graph-query/queryEntry', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: query, variables: variables }) })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) { if (j.errors) throw new Error(j.errors.map(function (e) { return e.message; }).join('; ')); return j.data; });
  }

  // Rezerwacje z okresu (do liczenia wymian) - ten sam kształt co w Planie dnia.
  var Q_PERIOD = 'query q($p:Int,$st:[ReservationStatus!],$df:[DateFilter!]){ reservationGate { reservationList(page:$p, itemsPerPage:100, reservationStatus:$st, dateFilterList:$df, offerFilter: only_reservations) {'
    + ' id dateFrom dateTo arrivalHour departureHour status checkInStatus reservationItemList { objectItemId objectId adultCount bigChildCount smallChildCount } objectList { id nameInPanel } }'
    + ' pageInfo { pageCount itemCount } } }';
  function loadPeriod(from, to) {
    var all = [];
    function page(p) {
      return gq(Q_PERIOD, { p: p, st: STATUSES, df: [{ dateFrom: from, dateTo: to, type: 'period' }] }).then(function (d) {
        var g = d.reservationGate;
        all = all.concat(g.reservationList);
        return p < g.pageInfo.pageCount && p < 30 ? page(p + 1) : all;
      });
    }
    return page(1);
  }

  // Szczegóły wybranych rezerwacji: płatność, saldo, karta meldunkowa panelu.
  var Q_IDS = 'query q($ids:[Int!]){ reservationGate { reservationList(reservationIds:$ids, itemsPerPage:100, offerFilter: both) {'
    + ' id status paymentStatus checkInStatus dateFrom dateTo arrivalHour departureHour totalPrice { value currencyCode }'
    + ' balance { balance { value currencyCode } confirmedSum { value } waitingSum { value } }'
    + ' registrationCardForm { status dateFilled dateVerified } } } }';
  function loadDetails(ids) {
    var chunks = [];
    for (var i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
    return Promise.all(chunks.map(function (c) { return gq(Q_IDS, { ids: c }).then(function (d) { return d.reservationGate.reservationList; }); }))
      .then(function (rs) { var out = {}; rs.forEach(function (l) { l.forEach(function (r) { out[r.id] = r; }); }); return out; });
  }

  // Karty meldunkowe z serwisu karty (Netlify) - te same ustawienia co w Planie dnia (klucz vbPlanDnia).
  function loadKarty(ids) {
    return load('vbPlanDnia', { karta: {}, keys: {} }).then(function (s) {
      var h = location.hostname;
      var base = s.karta[h] != null ? s.karta[h] : (DEFAULT_KARTA[h] || '');
      if (!base || !ids.length) return null;
      var key = s.keys[h] || '';
      var chunks = [];
      for (var i = 0; i < ids.length; i += 200) chunks.push(ids.slice(i, i + 200));
      return Promise.all(chunks.map(function (c) {
        if (ext) return new Promise(function (ok) { ext.runtime.sendMessage({ type: 'karta-status', base: base, ids: c, key: key }, function (r) { ok(r || { error: 'brak odpowiedzi' }); }); });
        var u = new URL('/api/karta-status', base); u.searchParams.set('ids', c.join(','));
        return fetch(u, { headers: key ? { 'X-Karta-Key': key } : {} }).then(function (r) { return r.json(); }).catch(function (e) { return { error: String(e.message) }; });
      })).then(function (rs) {
        var out = {}, err = '';
        rs.forEach(function (r) { if (r.error) err = r.error; Object.assign(out, r.statuses || {}); });
        return { statuses: out, error: err };
      });
    });
  }

  // Jeden status karty z trzech źródeł: serwis karty (Netlify), karta panelu IdoBooking, linia w notatce.
  // -> { kind: 'ok'|'warn'|'none'|'partial', text, title }
  var NATIVE = { verified: ['ok', 'zweryfikowana'], filled: ['ok', 'wypełniona'], partial: ['partial', 'częściowo'], pending: ['none', 'wysłana, czeka'], empty: ['none', 'brak'], overdue: ['warn', 'po terminie'], locked: ['ok', 'zamknięta'] };
  function kartaStatus(rid, detail, karty, noteText) {
    var fmt = function (iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
    var s = karty && karty.statuses ? karty.statuses[rid] : null;
    if (s) {
      if (detail && s.od && s.od !== String(detail.dateFrom).slice(0, 10)) return { kind: 'warn', text: 'sprawdź', title: 'Karta wysłana, ale data przyjazdu z linku (' + s.od + ') nie zgadza się z rezerwacją' };
      return { kind: 'ok', text: '✓ ' + fmt(s.filledAt), title: 'Karta meldunkowa online wypełniona' };
    }
    var f = detail && detail.registrationCardForm;
    if (f && NATIVE[f.status]) {
      var n = NATIVE[f.status];
      return { kind: n[0], text: (n[0] === 'ok' ? '✓ ' : '') + n[1] + (f.dateFilled && n[0] === 'ok' ? ' ' + fmt(f.dateFilled) : ''), title: 'Karta meldunkowa IdoBooking: ' + n[1] };
    }
    var m = String(noteText || '').match(/Karta meldunkowa online: wypełniona ([\d.]+,? [\d:]+)/);
    if (m) return { kind: 'ok', text: '✓ ' + m[1], title: 'Z notatki rezerwacji' };
    if (karty && karty.error) return { kind: 'warn', text: '?', title: 'Brak połączenia z serwisem karty meldunkowej (' + karty.error + ')' };
    return { kind: 'none', text: 'brak', title: 'Gość nie wypełnił jeszcze karty meldunkowej' };
  }

  // Płatność -> { kind: 'paid'|'part'|'unpaid', label, due, cur }
  function payment(detail) {
    if (!detail) return null;
    var bal = detail.balance && detail.balance.balance ? detail.balance.balance.value : null;
    var cur = (detail.totalPrice && detail.totalPrice.currencyCode) || (detail.balance && detail.balance.balance && detail.balance.balance.currencyCode) || '';
    var due = bal != null && bal < 0 ? Math.round(-bal * 100) / 100 : 0;
    var kind = detail.paymentStatus === 'fully_paid' ? 'paid' : detail.paymentStatus === 'not_fully_paid' ? 'part' : 'unpaid';
    if (detail.paymentStatus == null) kind = due > 0 ? 'unpaid' : 'paid';
    return { kind: kind, label: { paid: 'OPŁACONA', part: 'CZĘŚCIOWO', unpaid: 'NIEOPŁACONA' }[kind], due: due, cur: cur };
  }
  var money = function (v, cur) { return v.toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + (cur ? ' ' + cur : ''); };

  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  return { ext: ext, load: load, save: save, onChange: onChange, gq: gq, loadPeriod: loadPeriod, loadDetails: loadDetails, loadKarty: loadKarty, kartaStatus: kartaStatus, payment: payment, money: money, esc: esc };
})();

} catch (e) { VBLog.error('vb-wspolne', e); }
// ---- oznaczenia.js ----
if (VB_IS_PANEL) try {
// Plan dnia na liście rezerwacji panelu IdoBooking (/panel/app/reservation/list):
// pas nad tabelą (wymiany wybranego dnia, najbliższy przyjazd, karty meldunkowe) + znaczniki w wierszach.
// Dane: GraphQL panelu (sesja użytkownika). Bez danych gości - tylko numery rezerwacji, lokale, godziny, liczba osób.
(function () {
  'use strict';
  if (window.__vbPlanDnia) return;
  window.__vbPlanDnia = true;

  var LIST_RE = /\/panel\/app\/reservation\/list/;
  var DEFAULT_KARTA = { 'client16580.idobooking.com': 'https://visitbaltic.netlify.app' };
  var REFRESH_MS = 5 * 60 * 1000;
  var STATUSES = ['accepted', 'in_progress', 'completed', 'waiting'];
  var ext = typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id ? chrome : null;

  // ---------- ustawienia (chrome.storage albo localStorage przy wstrzyknięciu testowym) ----------
  var SKEY = 'vbPlanDnia';
  var settings = { collapsed: false, karta: {}, keys: {}, noteSync: true };
  var settingsOpen = false;
  function loadSettings() {
    return new Promise(function (ok) {
      if (ext && ext.storage) ext.storage.local.get(SKEY, function (v) { ok(v[SKEY] || {}); });
      else { try { ok(JSON.parse(localStorage.getItem(SKEY) || '{}')); } catch (e) { ok({}); } }
    }).then(function (v) { settings = Object.assign(settings, v); });
  }
  function saveSettings() {
    var o = {}; o[SKEY] = settings;
    if (ext && ext.storage) ext.storage.local.set(o); else localStorage.setItem(SKEY, JSON.stringify(settings));
  }
  var kartaBase = function () { var h = location.hostname; return settings.karta[h] != null ? settings.karta[h] : (DEFAULT_KARTA[h] || ''); };

  // ---------- dane ----------
  function gq(query, variables) {
    return fetch('/panel/graph-query/queryEntry', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: query, variables: variables }) })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) { if (j.errors) throw new Error(j.errors.map(function (e) { return e.message; }).join('; ')); return j.data; });
  }
  var Q = 'query q($p:Int,$st:[ReservationStatus!],$df:[DateFilter!]){ reservationGate { reservationList(page:$p, itemsPerPage:100, reservationStatus:$st, dateFilterList:$df, offerFilter: only_reservations) {'
    + ' id dateFrom dateTo arrivalHour departureHour status checkInStatus internalNote reservationItemList { objectItemId objectId adultCount bigChildCount smallChildCount } objectList { id nameInPanel } }'
    + ' pageInfo { pageCount itemCount } } }';
  function loadReservations(from, to) {
    var all = [];
    function page(p) {
      return gq(Q, { p: p, st: STATUSES, df: [{ dateFrom: from, dateTo: to, type: 'period' }] }).then(function (d) {
        var g = d.reservationGate;
        all = all.concat(g.reservationList);
        return p < g.pageInfo.pageCount && p < 30 ? page(p + 1) : all;
      });
    }
    return page(1);
  }
  function loadKarty(ids) {
    var base = kartaBase();
    if (!base || !ids.length) return Promise.resolve(null);
    var key = settings.keys[location.hostname] || '';
    var chunks = [];
    for (var i = 0; i < ids.length; i += 200) chunks.push(ids.slice(i, i + 200));
    return Promise.all(chunks.map(function (c) {
      if (ext) return new Promise(function (ok) { ext.runtime.sendMessage({ type: 'karta-status', base: base, ids: c, key: key }, function (r) { ok(r || { error: 'brak odpowiedzi' }); }); });
      var u = new URL('/api/karta-status', base); u.searchParams.set('ids', c.join(','));
      return fetch(u, { headers: key ? { 'X-Karta-Key': key } : {} }).then(function (r) { return r.json(); }).catch(function (e) { return { error: String(e.message) }; });
    })).then(function (rs) {
      var out = {}, err = '';
      rs.forEach(function (r) { if (r.error) err = r.error; Object.assign(out, r.statuses || {}); });
      return { statuses: out, error: err };
    });
  }

  // ---------- stan ----------
  var state = { day: VBLogic.todayPl(), raw: [], api: [], karty: null, loadedAt: 0, loading: false, error: '', window: null };
  function refresh(force) {
    var today = VBLogic.todayPl();
    var lo = state.day < today ? state.day : today, hi = state.day > today ? state.day : today;
    var from = VBPlan.addDays(lo, -1), to = VBPlan.addDays(hi, 60);
    if (!force && state.window && state.window[0] <= from && state.window[1] >= to && Date.now() - state.loadedAt < REFRESH_MS) { render(); return; }
    state.loading = true; state.error = ''; render();
    loadReservations(from, to).then(function (raw) {
      state.raw = raw; state.api = VBLogic.toApiShape(raw); state.window = [from, to]; state.loadedAt = Date.now();
      var ids = raw.filter(function (r) { return r.dateFrom >= VBPlan.addDays(today, -1); }).map(function (r) { return r.id; });
      return loadKarty(ids);
    }).then(function (k) { state.karty = k; return syncNotes(); })
      .catch(function (e) { state.error = 'Nie udało się pobrać rezerwacji: ' + e.message; })
      .then(function () { state.loading = false; render(); marks(); });
  }

  // ---------- linia „Karta meldunkowa online: wypełniona …” w Notatce rezerwacji ----------
  // Zapis przez API panelu na sesji osoby z obsługi, tylko pole internalNote. Po każdym zapisie sprawdzamy, czy
  // reszta rezerwacji się nie zmieniła - przy jakiejkolwiek różnicy zapis wyłącza się do odświeżenia strony.
  var NOTE_MAX = 10;
  var noteState = { written: 0, error: '', off: false };
  var M_NOTE = 'mutation n($id:Int!,$note:String){ editReservation { general(reservationId:$id, internalNote:$note) { id internalNote clientNote externalNote status toClarify dateFrom dateTo } } }';
  var Q_ONE = 'query o($id:Int!){ reservationGate { reservationList(reservationIds:[$id], offerFilter: both) { id internalNote clientNote externalNote status toClarify dateFrom dateTo } } }';
  function syncNotes() {
    if (settings.noteSync === false || noteState.off || !state.karty) return Promise.resolve();
    var today = VBLogic.todayPl();
    var todo = state.raw.filter(function (r) {
      var s = state.karty.statuses[r.id];
      return s && r.dateFrom >= VBPlan.addDays(today, -1) && VBLogic.noteWithCard(r.internalNote, s.filledAt) !== null;
    }).slice(0, NOTE_MAX);
    var chain = Promise.resolve();
    todo.forEach(function (r) {
      chain = chain.then(function () {
        if (noteState.off) return;
        return gq(Q_ONE, { id: r.id }).then(function (d) {
          var before = d.reservationGate.reservationList[0];
          if (!before) return;
          var note = VBLogic.noteWithCard(before.internalNote, state.karty.statuses[r.id].filledAt);
          if (note === null) { r.internalNote = before.internalNote; return; }
          return gq(M_NOTE, { id: r.id, note: note }).then(function (m) {
            var after = m.editReservation.general;
            var same = ['clientNote', 'externalNote', 'status', 'toClarify', 'dateFrom', 'dateTo'].every(function (k) { return String(after[k]) === String(before[k]); });
            if (!same || after.internalNote !== note) { noteState.off = true; noteState.error = 'zapis notatki wyłączony - panel zmienił inne pola rezerwacji #' + r.id + ', sprawdź ją'; return; }
            r.internalNote = after.internalNote;
            noteState.written++;
          });
        }).catch(function (e) { noteState.off = true; noteState.error = 'zapis notatki: ' + e.message; });
      });
    });
    return chain;
  }

  // ---------- pas nad tabelą (shadow DOM - style panelu go nie ruszają) ----------
  var host = document.createElement('div');
  host.id = 'vb-plan-dnia';
  var root = host.attachShadow({ mode: 'open' });
  var CSS = ''
    + ':host{all:initial;display:block;margin:0 0 12px;font:14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1d2433}'
    + '.box{border:1px solid #e3e6ec;border-radius:12px;background:#fff;box-shadow:0 1px 2px rgba(16,24,40,.05)}'
    + '.hd{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 14px;border-bottom:1px solid #eef0f4}'
    + '.hd h3{margin:0 8px 0 0;font-size:15px;font-weight:700}'
    + 'button,input{font:inherit}'
    + '.btn{border:1px solid #d0d5dd;background:#fff;border-radius:8px;padding:4px 10px;cursor:pointer;color:#344054}'
    + '.btn:hover{background:#f5f6f8}.btn.on{background:#1d2433;color:#fff;border-color:#1d2433}'
    + 'input[type=date]{border:1px solid #d0d5dd;border-radius:8px;padding:3px 8px}'
    + '.sp{flex:1}.muted{color:#667085}.err{color:#b42318}'
    + '.chips{display:flex;flex-wrap:wrap;gap:8px;padding:10px 14px}'
    + '.chip{border-radius:999px;padding:3px 11px;font-weight:600;background:#f2f4f7;color:#344054}'
    + '.chip.sw{background:#fff1e6;color:#b54708}.chip.ok{background:#e7f6ec;color:#067647}.chip.warn{background:#fef3f2;color:#b42318}'
    + '.next{margin:0 14px 10px;padding:10px 12px;border-radius:10px;background:#eef4ff;border:1px solid #d1e0ff;display:flex;flex-wrap:wrap;gap:4px 14px;align-items:center}'
    + '.next b{font-size:15px}.lbl{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#3538cd}'
    + '.sec{padding:0 14px 12px}.sec h4{margin:4px 0 8px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#667085}'
    + '.sw-card{display:grid;grid-template-columns:minmax(140px,1.2fr) 1fr auto 1fr;gap:10px;align-items:center;padding:10px 12px;border:1px solid #fbd5b5;background:#fffaf5;border-radius:10px;margin-bottom:8px}'
    + '.sw-card .pl{font-weight:700}.end{display:flex;flex-direction:column}.end .t{font-size:16px;font-weight:700}.end small{color:#667085}'
    + '.bar{display:flex;align-items:center;justify-content:center;min-width:40px;color:#b54708;font-weight:700;font-size:20px}'
    + '.list{display:flex;flex-wrap:wrap;gap:6px}.it{border:1px solid #e3e6ec;border-radius:8px;padding:4px 9px;background:#fcfcfd}'
    + 'a{color:#155eef;text-decoration:none}a:hover{text-decoration:underline}a.btn{color:#344054;text-decoration:none}'
    + '.k{display:inline-block;margin-left:6px;padding:0 7px;border-radius:999px;font-size:12px;font-weight:700}'
    + '.k.y{background:#e7f6ec;color:#067647}.k.n{background:#f2f4f7;color:#667085}.k.x{background:#fef3f2;color:#b42318}'
    + '.set{padding:10px 14px;border-top:1px solid #eef0f4;display:flex;flex-wrap:wrap;gap:8px;align-items:center}.set input{border:1px solid #d0d5dd;border-radius:8px;padding:3px 8px;min-width:240px}.set input[type=checkbox]{min-width:0;padding:0;vertical-align:middle}'
    + '@media (max-width:900px){.sw-card{grid-template-columns:1fr auto 1fr}.sw-card .pl{grid-column:1/-1}}';

  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var pl = function (iso) { var p = String(iso).split('-'); return p[2] + '.' + p[1]; };
  var plW = function (iso) { var d = new Date(iso + 'T12:00:00Z'); return ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'][d.getUTCDay()] + ' ' + pl(iso); };
  var rezLink = function (id) { return '<a href="/panel/reservation/read/id/' + encodeURIComponent(id) + '" target="_blank" rel="noopener">#' + esc(id) + '</a>'; };
  var osob = function (n) { return n ? n + ' os.' : ''; };
  var rawById = function (id) { for (var i = 0; i < state.raw.length; i++) if (state.raw[i].id === id) return state.raw[i]; return null; };

  function kartaBadge(id) {
    if (!state.karty) return '';
    var s = state.karty.statuses[id];
    if (!s) return '<span class="k n" title="Karta meldunkowa: gość jeszcze jej nie wysłał">karta: brak</span>';
    var r = rawById(id);
    if (r && s.od && s.od !== String(r.dateFrom).slice(0, 10)) return '<span class="k x" title="Karta wysłana, ale data przyjazdu z linku (' + esc(s.od) + ') nie zgadza się z rezerwacją">karta: sprawdź</span>';
    return '<span class="k y" title="Karta meldunkowa wysłana ' + esc(new Date(s.filledAt).toLocaleString('pl-PL')) + '">karta ✓</span>';
  }

  function render() {
    var today = VBLogic.todayPl();
    var h = '<style>' + CSS + '</style><div class="box"><div class="hd"><h3>Plan dnia</h3>'
      + '<button class="btn" data-a="prev" title="Poprzedni dzień">‹</button><input type="date" value="' + state.day + '" data-a="date">'
      + '<button class="btn" data-a="next" title="Następny dzień">›</button>'
      + '<button class="btn' + (state.day === today ? ' on' : '') + '" data-a="today">Dziś</button>'
      + '<span class="muted">' + esc(plW(state.day)) + '</span><span class="sp"></span>'
      + (state.loading ? '<span class="muted">Wczytuję…</span>' : '<button class="btn" data-a="reload" title="Pobierz ponownie">Odśwież</button>')
      + '<a class="btn" href="/panel/reservations/prepare-to-print#listy/' + state.day + '/' + state.day + '" target="_blank" rel="noopener" title="Lista przyjazdów i wyjazdów tego dnia do druku">Lista do druku</a>'
      + '<button class="btn' + (settingsOpen ? ' on' : '') + '" data-a="settings" title="Adres karty meldunkowej">Ustawienia</button>'
      + '<button class="btn" data-a="toggle">' + (settings.collapsed ? 'Pokaż' : 'Zwiń') + '</button></div>';
    if (state.error) h += '<div class="chips err">' + esc(state.error) + '</div>';
    if (!state.raw.length && state.loading) { root.innerHTML = h + '</div>'; bind(); return; }

    var v = VBLogic.dayView(state.api, state.day);
    var arrIds = v.allArrivals.map(function (a) { return a.rid; });
    var kOk = state.karty ? arrIds.filter(function (id) { return state.karty.statuses[id]; }).length : null;
    h += '<div class="chips"><span class="chip sw">Wymiany: ' + v.swaps.length + '</span><span class="chip">Wyjazdy: ' + (v.swaps.length + v.departures.length) + '</span>'
      + '<span class="chip">Przyjazdy: ' + v.allArrivals.length + '</span>'
      + (kOk == null ? '' : '<span class="chip ' + (kOk === arrIds.length ? 'ok' : 'warn') + '" title="Karty meldunkowe wysłane przez gości przyjeżdżających tego dnia">Karty: ' + kOk + ' / ' + arrIds.length + '</span>')
      + (state.karty && state.karty.error ? '<span class="chip warn" title="' + esc(state.karty.error) + '">karty: brak połączenia</span>' : '')
      + (noteState.written ? '<span class="chip ok" title="Dopisano „Karta meldunkowa online: wypełniona …” w kolumnie Notatka">Notatka: dopisano ' + noteState.written + '</span>' : '')
      + (noteState.error ? '<span class="chip warn" title="' + esc(noteState.error) + '">Notatka: błąd</span>' : '') + '</div>';

    var n = VBLogic.nextArrival(state.raw, state.api);
    if (n) {
      h += '<div class="next"><span class="lbl">Najbliższy przyjazd</span><b>' + esc(n.place) + '</b><span>' + (n.day === today ? 'dziś' : esc(plW(n.day))) + ', ' + esc(n.hour) + '</span>'
        + '<span class="muted">' + esc(VBLogic.fmtIn(n.inMin)) + '</span><span>' + rezLink(n.rid) + (n.osoby ? ' · ' + osob(n.osoby) : '') + kartaBadge(n.rid) + '</span>'
        + (n.poSprzataniu ? '<span class="k x" title="Tego dnia z tego lokalu wyjeżdżają poprzedni goście">po wymianie</span>' : '') + '</div>';
    }

    if (!settings.collapsed) {
      h += '<div class="sec"><h4>Wymiany ' + esc(pl(state.day)) + ' - wyjazd i przyjazd w tym samym lokalu</h4>';
      if (!v.swaps.length) h += '<div class="muted">Brak wymian tego dnia.</div>';
      v.swaps.forEach(function (s) {
        h += '<div class="sw-card"><div class="pl">' + esc(s.place) + '</div>'
          + '<div class="end"><small>wyjazd</small><span class="t">' + esc(s.wyjazd) + '</span><small>' + rezLink(s.out) + (s.osobyOut ? ' · ' + osob(s.osobyOut) : '') + '</small></div>'
          + '<div class="bar" aria-hidden="true">⟶</div>'
          + '<div class="end"><small>przyjazd</small><span class="t">' + esc(s.przyjazd) + '</span><small>' + rezLink(s.in) + (s.osobyIn ? ' · ' + osob(s.osobyIn) : '') + kartaBadge(s.in) + '</small></div></div>';
      });
      h += '</div>';
      if (v.departures.length) {
        h += '<div class="sec"><h4>Pozostałe wyjazdy</h4><div class="list">' + v.departures.map(function (t) {
          return '<span class="it"><b>' + esc(t.place) + '</b> ' + esc(t.wyjazd) + ' ' + rezLink(t.rid) + ' <span class="muted">' + (t.nastepny ? 'następni: ' + esc(pl(t.nastepny.dzien)) : 'brak kolejnej rezerwacji') + '</span></span>';
        }).join('') + '</div></div>';
      }
      if (v.arrivals.length) {
        h += '<div class="sec"><h4>Pozostałe przyjazdy</h4><div class="list">' + v.arrivals.map(function (a) {
          var r = rawById(a.rid);
          return '<span class="it"><b>' + esc(a.place) + '</b> ' + esc((r && r.arrivalHour) || '') + ' ' + rezLink(a.rid) + (a.osoby ? ' · ' + osob(a.osoby) : '') + kartaBadge(a.rid) + '</span>';
        }).join('') + '</div></div>';
      }
    }
    if (settingsOpen) {
      h += '<div class="set"><span class="muted">Adres karty meldunkowej:</span><input data-a="karta" placeholder="https://… (puste = bez kart)" value="' + esc(kartaBase()) + '">'
        + '<input data-a="key" type="password" placeholder="klucz odczytu (opcjonalnie)" value="' + esc(settings.keys[location.hostname] || '') + '" style="min-width:160px">'
        + '<label class="muted"><input type="checkbox" data-a="note"' + (settings.noteSync === false ? '' : ' checked') + '> Dopisuj „karta wypełniona” w Notatce rezerwacji</label></div>';
    }
    root.innerHTML = h + '</div>';
    bind();
  }

  function setDay(d) { state.day = d; refresh(false); marks(); }
  function bind() {
    root.querySelectorAll('[data-a]').forEach(function (el) {
      var a = el.dataset.a;
      if (a === 'date') el.addEventListener('change', function () { if (el.value) setDay(el.value); });
      else if (a === 'note') el.addEventListener('change', function () { settings.noteSync = el.checked; saveSettings(); if (el.checked) syncNotes().then(render); });
      else if (a === 'karta' || a === 'key') el.addEventListener('change', function () {
        if (a === 'karta') settings.karta[location.hostname] = el.value.trim(); else settings.keys[location.hostname] = el.value.trim();
        saveSettings(); refresh(true);
      });
      else el.addEventListener('click', function () {
        if (a === 'prev') setDay(VBPlan.addDays(state.day, -1));
        else if (a === 'next') setDay(VBPlan.addDays(state.day, 1));
        else if (a === 'today') setDay(VBLogic.todayPl());
        else if (a === 'reload') refresh(true);
        else if (a === 'toggle') { settings.collapsed = !settings.collapsed; saveSettings(); render(); }
        else if (a === 'settings') { settingsOpen = !settingsOpen; render(); }
      });
    });
  }

  // ---------- znaczniki w wierszach listy ----------
  var MK = 'vb-pd-mark';
  function badge(text, bg, fg, title) {
    var b = document.createElement('span');
    b.className = MK;
    b.textContent = text;
    b.title = title;
    b.style.cssText = 'display:inline-block;margin:3px 4px 0 0;padding:1px 7px;border-radius:999px;font:700 11px/16px system-ui,sans-serif;white-space:nowrap;background:' + bg + ';color:' + fg;
    return b;
  }
  function marks() {
    if (!LIST_RE.test(location.pathname) || !state.api.length) return;
    var ths = [].map.call(document.querySelectorAll('thead th'), function (e) { return e.textContent.trim(); });
    var iId = ths.indexOf('ID'), iDates = ths.indexOf('Zakres dat');
    if (iId < 0) return;
    var idx = VBLogic.swapIndex(state.api, state.window[0], state.window[1]);
    var n = VBLogic.nextArrival(state.raw, state.api);
    document.querySelectorAll('tbody tr').forEach(function (tr) {
      var tdId = tr.children[iId], tdD = tr.children[iDates >= 0 ? iDates : iId];
      var m = ((tdId || {}).textContent || '').match(/\d+/);
      if (!tdId || !tdD || !m) return;
      var rid = Number(m[0]);
      var sig = JSON.stringify([idx[rid] || 0, n && n.rid === rid, state.karty && state.karty.statuses[rid] ? 1 : 0, state.day]);
      if (tr.dataset.vbPd === sig) return;
      tr.dataset.vbPd = sig;
      tr.querySelectorAll('.' + MK).forEach(function (e) { e.remove(); });
      var box = document.createElement('div');
      box.className = MK;
      (idx[rid] || []).forEach(function (s) {
        var same = s.day === state.day;
        box.appendChild(badge((s.kind === 'out' ? 'WYMIANA ⟶ wyjazd ' : 'WYMIANA ⟵ przyjazd ') + pl(s.day), same ? '#f79009' : '#fff1e6', same ? '#fff' : '#b54708',
          'Tego dnia w tym samym lokalu (' + s.place + ') jedni goście wyjeżdżają, a drudzy przyjeżdżają'));
      });
      if (n && n.rid === rid) box.appendChild(badge('NAJBLIŻSZY PRZYJAZD', '#155eef', '#fff', 'Najbliższy przyjazd niezameldowanych gości: ' + VBLogic.fmtIn(n.inMin)));
      if (box.childNodes.length) tdD.appendChild(box);
      tr.style.boxShadow = (idx[rid] || []).some(function (s) { return s.day === state.day; }) ? 'inset 4px 0 0 #f79009' : (n && n.rid === rid ? 'inset 4px 0 0 #155eef' : '');
      if (state.karty) {
        var r = rawById(rid);
        if (r && r.dateFrom >= VBPlan.addDays(VBLogic.todayPl(), -1)) {
          var s = state.karty.statuses[rid];
          var kb = s ? badge('karta ✓', '#e7f6ec', '#067647', 'Karta meldunkowa wysłana ' + new Date(s.filledAt).toLocaleString('pl-PL'))
            : badge('karta: brak', '#f2f4f7', '#667085', 'Gość jeszcze nie wysłał karty meldunkowej');
          var w = document.createElement('div'); w.className = MK; w.appendChild(kb);
          tdId.appendChild(w);
        }
      }
    });
  }

  // ---------- osadzenie i obserwacja (lista to React - przerysowuje się sama) ----------
  function mount() {
    if (!LIST_RE.test(location.pathname)) { if (host.isConnected) host.remove(); return; }
    var table = document.querySelector('table');
    if (!table) return;
    var anchor = table.closest('[class*="overflow"]') || table.parentElement;
    if (!host.isConnected || host.nextElementSibling !== anchor) anchor.parentElement.insertBefore(host, anchor);
    if (!state.loadedAt && !state.loading) refresh(true);
  }
  var timer = null;
  var obs = new MutationObserver(function () {
    clearTimeout(timer);
    timer = setTimeout(function () { obs.disconnect(); try { mount(); marks(); } finally { observe(); } }, 250);
  });
  var observe = function () { obs.observe(document.body, { childList: true, subtree: true }); };
  loadSettings().then(function () { mount(); observe(); });
  setInterval(function () { if (host.isConnected && document.visibilityState === 'visible') refresh(true); }, REFRESH_MS);
})();

} catch (e) { VBLog.error('oznaczenia', e); }
// ---- listy.js ----
if (VB_IS_PANEL) try {
// Listy obsługi - własny generator list przyjazdów i wyjazdów do druku (zastępuje doklejanie oznaczeń do wydruku panelu).
// Strona: Rezerwacje → Drukowanie list (/panel/reservations/prepare-to-print). Dane: GraphQL panelu na sesji użytkownika.
// Wtyczka sama liczy wymiany (wyjazd i przyjazd w tym samym lokalu tego samego dnia) i sama składa arkusz A4.
(function () {
  'use strict';
  if (window.__vbListy) return;
  window.__vbListy = true;

  var VERSION = (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getManifest) ? chrome.runtime.getManifest().version : 'dev';
  var PREP_RE = /\/panel\/reservations\/prepare-to-print/;
  var PRINT_RE = /\/panel\/reservations\/(print|reservations-to-print)\//;
  if (!PREP_RE.test(location.pathname) && !PRINT_RE.test(location.pathname)) return;

  var S = VBShared, esc = S.esc;
  var A = VBPlan.addDays, DB = VBPlan.daysBetween;
  var SKEY = 'vbListy', NKEY = 'vbWydrukNotatki';
  var today = VBLogic.todayPl();

  // ---------- kolumny ----------
  var COLS = [
    { k: 'tick', n: 'Odhaczenie', h: '' },
    { k: 'place', n: 'Lokal', h: 'Lokal' },
    { k: 'time', n: 'Godzina', h: 'Godz.' },
    { k: 'guest', n: 'Gość', h: 'Gość' },
    { k: 'phone', n: 'Telefon', h: 'Telefon' },
    { k: 'lang', n: 'Język', h: 'Jęz.' },
    { k: 'persons', n: 'Osoby', h: 'Os.' },
    { k: 'nights', n: 'Noce', h: 'Noce' },
    { k: 'pay', n: 'Płatność', h: 'Płatność' },
    { k: 'karta', n: 'Karta meldunkowa', h: 'Karta' },
    { k: 'addons', n: 'Dodatki', h: 'Dodatki' },
    { k: 'notes', n: 'Uwagi', h: 'Uwagi' },
    { k: 'extra', n: 'Pusta kolumna do wpisania', h: '' },
    { k: 'rid', n: 'Nr rezerwacji', h: 'Nr' },
  ];
  var PRESETS = {
    recepcja: { n: 'Recepcja', cols: ['tick', 'place', 'time', 'guest', 'phone', 'lang', 'persons', 'pay', 'karta', 'notes', 'rid'] },
    sprzatanie: { n: 'Sprzątanie', cols: ['tick', 'place', 'time', 'persons', 'nights', 'addons', 'notes', 'extra'] },
    pelna: { n: 'Wszystko', cols: ['tick', 'place', 'time', 'guest', 'phone', 'lang', 'persons', 'nights', 'pay', 'karta', 'addons', 'notes', 'extra', 'rid'] },
  };
  var DEF = {
    kind: 'both',            // arr | dep | both
    layout: 'days',          // days | table
    preset: 'recepcja',
    cols: PRESETS.recepcja.cols.slice(),
    swapSection: true,       // wymiany jako osobna sekcja na początku dnia
    emptyDays: false,
    hideFees: true,          // bez opłaty uzdrowiskowej/klimatycznej w dodatkach
    hideCardLine: true,      // bez linii „Karta meldunkowa online: wypełniona…” w uwagach (jest kolumna Karta)
    payAmount: true,
    extraName: 'Do dopisania',
    landscape: true,
    fontPt: 9,
    dense: false,
    panelOpen: true,
  };
  var cfg = null, notes = {};

  // ---------- zakres (adres #listy/od/do, potem pamięć karty, potem dziś) ----------
  var st = { from: today, to: today, view: null, pick: null, hover: null, data: null, karty: null, loading: false, err: '', reqId: 0 };
  (function initRange() {
    var m = location.hash.match(/listy\/(\d{4}-\d{2}-\d{2})\/(\d{4}-\d{2}-\d{2})/);
    if (m) { st.from = m[1]; st.to = m[2] < m[1] ? m[1] : m[2]; return; }
    try { var sv = JSON.parse(sessionStorage.getItem('vbListyRange') || 'null'); if (sv && sv.from) { st.from = sv.from; st.to = sv.to; } } catch (e) { /* bez pamięci */ }
  }());

  // ---------- daty ----------
  var MON = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
  var MONG = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
  var DOWL = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];
  var DOW = ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'];
  var dow = function (iso) { return new Date(iso + 'T12:00:00Z').getUTCDay(); };
  var dd = function (iso) { return iso.slice(8) + '.' + iso.slice(5, 7); };
  var plD = function (iso) { return DOW[dow(iso)] + ' ' + dd(iso) + '.' + iso.slice(0, 4); };
  var longD = function (iso) { return DOWL[dow(iso)] + ', ' + Number(iso.slice(8)) + ' ' + MONG[Number(iso.slice(5, 7)) - 1]; };
  var monthStart = function (iso) { return iso.slice(0, 8) + '01'; };
  var addMonths = function (iso, n) { var d = new Date(iso.slice(0, 8) + '01T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };
  var monthEnd = function (iso) { return A(addMonths(iso, 1), -1); };
  var weekStart = function (iso) { return A(iso, -((dow(iso) + 6) % 7)); };
  var rangeTitle = function (f, t) {
    if (f === t) return longD(f) + ' ' + f.slice(0, 4);
    var sameM = f.slice(0, 7) === t.slice(0, 7);
    return (sameM ? Number(f.slice(8)) : Number(f.slice(8)) + ' ' + MONG[Number(f.slice(5, 7)) - 1]) + '–' + Number(t.slice(8)) + ' ' + MONG[Number(t.slice(5, 7)) - 1] + ' ' + t.slice(0, 4);
  };
  st.view = monthStart(st.from);
  function presets() {
    return [
      ['Dzień', [['Wczoraj', A(today, -1), A(today, -1)], ['Dziś', today, today], ['Jutro', A(today, 1), A(today, 1)], ['Pojutrze', A(today, 2), A(today, 2)]]],
      ['Najbliższe', [['3 dni', today, A(today, 2)], ['7 dni', today, A(today, 6)], ['14 dni', today, A(today, 13)], ['30 dni', today, A(today, 29)]]],
      ['Ostatnie', [['7 dni', A(today, -6), today], ['30 dni', A(today, -29), today]]],
      ['Okres', [['Ten tydzień', weekStart(today), A(weekStart(today), 6)], ['Następny tydzień', A(weekStart(today), 7), A(weekStart(today), 13)],
        ['Ten miesiąc', monthStart(today), monthEnd(today)], ['Następny miesiąc', addMonths(today, 1), monthEnd(addMonths(today, 1))]]],
    ];
  }

  // ---------- dane ----------
  var STATUSES = ['accepted', 'in_progress', 'completed', 'waiting'];
  var Q = 'query q($p:Int,$st:[ReservationStatus!],$df:[DateFilter!]){ reservationGate { reservationList(page:$p, itemsPerPage:100, reservationStatus:$st, dateFilterList:$df, offerFilter: only_reservations) {'
    + ' id dateFrom dateTo arrivalHour departureHour status paymentStatus checkInStatus totalPrice { value currencyCode } balance { balance { value currencyCode } }'
    + ' registrationCardForm { status dateFilled } client { firstName lastName companyName language phone { prefix number } } guest { firstName lastName language phone { prefix number } }'
    + ' reservationItemList { objectItemId objectId adultCount bigChildCount smallChildCount reservationAddonList { quantity nightMultiplier addon { id descriptionList { language name } } } }'
    + ' objectList { id nameInPanel } clientNote internalNote } pageInfo { pageCount } } }';
  function fetchBy(type, from, to) {
    var all = [];
    function page(p) {
      return S.gq(Q, { p: p, st: STATUSES, df: [{ dateFrom: from, dateTo: to, type: type }] }).then(function (d) {
        var g = d.reservationGate;
        all = all.concat(g.reservationList);
        return p < g.pageInfo.pageCount && p < 40 ? page(p + 1) : all;
      });
    }
    return page(1);
  }
  var timeout = function (pr, ms, label) { return Promise.race([pr, new Promise(function (_, no) { setTimeout(function () { no(new Error(label + ': brak odpowiedzi')); }, ms); })]); };

  function load() {
    var id = ++st.reqId;
    st.loading = true; st.err = ''; renderAll();
    Promise.all([timeout(fetchBy('start_date', st.from, st.to), 30000, 'przyjazdy'), timeout(fetchBy('end_date', st.from, st.to), 30000, 'wyjazdy')])
      .then(function (r) {
        if (id !== st.reqId) return;
        var byId = {};
        r[0].concat(r[1]).forEach(function (x) { byId[x.id] = x; });
        st.data = build(Object.keys(byId).map(function (k) { return byId[k]; }));
        st.loading = false; renderAll();
        var ids = Object.keys(byId).map(Number);
        return timeout(S.loadKarty(ids), 12000, 'karty').then(function (k) { if (id === st.reqId) { st.karty = k || { statuses: {}, error: 'brak adresu karty' }; renderAll(); } })
          .catch(function (e) { if (id === st.reqId) { st.karty = { statuses: {}, error: e.message }; renderAll(); } });
      })
      .catch(function (e) { if (id !== st.reqId) return; st.loading = false; st.err = 'Nie udało się pobrać rezerwacji: ' + e.message; renderAll(); });
  }

  var FEE_RE = /uzdrowisk|klimatyczn|miejscow|turystyczn|kurtaxe|tourist/i;
  var CARD_RE = /^\s*Karta meldunkowa online: wypełniona[^\n/]*\/?\s*/gm;
  function fmtPhone(p) {
    if (!p || !p.number) return '';
    var n = String(p.number).replace(/\D/g, '');
    return (p.prefix ? '+' + p.prefix + ' ' : '') + n.replace(/(\d{3})(?=\d{3,})/g, '$1 ');
  }
  // Rezerwacje -> wiersze (jeden na lokal), wymiany i dni.
  function build(list) {
    var rows = [];
    var units = {};
    list.forEach(function (r) { (r.reservationItemList || []).forEach(function (it) { (units[it.objectId] = units[it.objectId] || {})[it.objectItemId] = 1; }); });
    list.forEach(function (r) {
      var names = {};
      (r.objectList || []).forEach(function (o) { names[o.id] = String(o.nameInPanel || '').trim(); });
      var g = r.guest && (r.guest.firstName || r.guest.lastName) ? r.guest : (r.client || {});
      var c = r.client || {};
      var phone = fmtPhone(g.phone) || fmtPhone(c.phone);
      (r.reservationItemList || []).forEach(function (it) {
        var multi = Object.keys(units[it.objectId] || {}).length > 1;
        rows.push({
          rid: r.id, unit: String(it.objectItemId || it.objectId),
          place: (names[it.objectId] || '#' + it.objectId) + (multi ? ' · ' + it.objectItemId : ''),
          from: r.dateFrom.slice(0, 10), to: r.dateTo.slice(0, 10), tIn: r.arrivalHour || '', tOut: r.departureHour || '',
          guest: [String(g.lastName || '').trim(), String(g.firstName || '').trim()].filter(Boolean).join(' ') || String(c.companyName || '').trim(),
          phone: phone, lang: String(g.language || c.language || '').toUpperCase(),
          adults: it.adultCount || 0, kids: (it.bigChildCount || 0) + (it.smallChildCount || 0),
          nights: DB(r.dateFrom, r.dateTo),
          addons: (it.reservationAddonList || []).map(function (a) {
            var d = (a.addon && a.addon.descriptionList) || [];
            var pl = d.filter(function (x) { return x.language === 'pl'; })[0] || d[0] || {};
            return { name: String(pl.name || '').trim(), qty: a.quantity || 1 };
          }).filter(function (a) { return a.name; }),
          clientNote: String(r.clientNote || '').trim(), internalNote: String(r.internalNote || '').trim(),
          status: r.status, checkIn: r.checkInStatus,
          det: r,
        });
      });
    });
    return rows;
  }
  function dayModel(d) {
    var rows = st.data || [];
    var arr = rows.filter(function (r) { return r.from === d; });
    var dep = rows.filter(function (r) { return r.to === d; });
    var swaps = [];
    dep.forEach(function (o) { arr.forEach(function (i) { if (i.unit === o.unit && i.rid !== o.rid) swaps.push({ out: o, inn: i }); }); });
    var swapRid = {};
    swaps.forEach(function (s) { swapRid[s.out.rid + ':' + s.out.unit] = s; swapRid[s.inn.rid + ':' + s.inn.unit] = s; });
    var byTime = function (k) { return function (a, b) { return String(a[k]).localeCompare(String(b[k])) || a.place.localeCompare(b.place, 'pl'); }; };
    return { day: d, arr: arr.sort(byTime('tIn')), dep: dep.sort(byTime('tOut')), swaps: swaps.sort(function (a, b) { return a.out.place.localeCompare(b.out.place, 'pl'); }), swapRid: swapRid };
  }
  function allDays() {
    var out = [];
    for (var d = st.from; d <= st.to; d = A(d, 1)) out.push(dayModel(d));
    return out;
  }

  // ---------- arkusz (to samo HTML na ekranie i na wydruku) ----------
  var CUR = { EUR: '€', PLN: 'zł' };
  var money = function (v, cur) { return v.toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + (CUR[cur] || cur || ''); };
  function payCell(r) {
    var p = S.payment(r.det);
    if (!p) return '';
    var lab = { paid: 'opłacona', part: 'częściowo', unpaid: 'nieopłacona' }[p.kind];
    return '<span class="pay ' + p.kind + '"><i></i>' + lab + '</span>' + (cfg.payAmount && p.due > 0 ? '<span class="due">' + esc(money(p.due, p.cur)) + '</span>' : '');
  }
  function kartaCell(r) {
    var k = S.kartaStatus(r.rid, r.det, st.karty, r.internalNote);
    if (!st.karty && k.kind === 'none') return '<span class="k wait">…</span>';
    var txt = k.text.replace(/(\d{2}\.\d{2})\.\d{4},?/, '$1').replace(/,/, '');
    return '<span class="k ' + k.kind + '" title="' + esc(k.title + (k.kind === 'ok' ? ' ' + k.text.replace('✓ ', '') : '')) + '">' + esc(txt) + '</span>';
  }
  function notesCell(r) {
    var a = r.clientNote, b = r.internalNote;
    if (cfg.hideCardLine) { a = a.replace(CARD_RE, '').trim(); b = b.replace(CARD_RE, '').trim(); }
    var h = '';
    if (a) h += '<div class="n">' + esc(a) + '</div>';
    if (b && b !== a) h += '<div class="n in" title="Notatka wewnętrzna">' + esc(b) + '</div>';
    return h;
  }
  function addonsCell(r) {
    return r.addons.filter(function (a) { return !(cfg.hideFees && FEE_RE.test(a.name)); })
      .map(function (a) { return '<div class="ad">' + esc(a.name.replace(/\s*-\s*$/, '')) + (a.qty > 1 ? ' ×' + a.qty : '') + '</div>'; }).join('');
  }
  function cell(k, r, kind, swap) {
    switch (k) {
      case 'tick': return '<td class="c-tick"><span class="box"></span></td>';
      case 'place': return '<td class="c-place">' + (swap ? '<b class="sw" title="Wymiana tego samego dnia">!</b>' : '') + esc(r.place) + '</td>';
      case 'nothing': return '';
      case 'time': return '<td class="c-time">' + esc(kind === 'dep' ? r.tOut : r.tIn) + '</td>';
      case 'guest': return '<td class="c-guest"><span class="gn">' + esc(r.guest) + '</span>' + (on('lang') && r.lang ? ' <span class="lg">' + esc(r.lang) + '</span>' : '')
        + (on('phone') && r.phone ? '<span class="ph">' + esc(r.phone) + '</span>' : '') + '</td>';
      case 'phone': return on('guest') ? '' : '<td class="c-guest">' + (r.phone ? '<span class="ph">' + esc(r.phone) + '</span>' : '') + (on('lang') && r.lang ? ' <span class="lg">' + esc(r.lang) + '</span>' : '') + '</td>';
      case 'lang': return on('guest') || on('phone') ? '' : '<td class="c-lang">' + esc(r.lang) + '</td>';
      case 'persons': return '<td class="c-num" title="dorośli' + (r.kids ? ' + dzieci' : '') + '">' + r.adults + (r.kids ? '+' + r.kids : '') + '</td>';
      case 'nights': return '<td class="c-num">' + r.nights + '</td>';
      case 'pay': return '<td class="c-pay">' + payCell(r) + (on('karta') && kind !== 'dep' ? '<span class="kl">karta ' + kartaCell(r) + '</span>' : '') + '</td>';
      case 'karta': return on('pay') ? '' : '<td class="c-karta">' + (kind === 'dep' ? '' : kartaCell(r)) + '</td>';
      case 'addons': return '<td class="c-addons">' + addonsCell(r) + '</td>';
      case 'notes': return '<td class="c-notes">' + notesCell(r) + '</td>';
      case 'extra': return '<td class="c-extra" contenteditable="true" data-rid="' + r.rid + '">' + esc((notes[r.rid] || {}).t || '') + '</td>';
      case 'rid': return '<td class="c-rid">' + r.rid + '</td>';
    }
    return '<td></td>';
  }
  var on = function (k) { return cfg.cols.indexOf(k) >= 0; };
  // Kolumny łączone: telefon i język w komórce gościa, karta w komórce płatności - mieści się też w pionie.
  function visCols() {
    return cfg.cols.filter(function (k) {
      if (k === 'phone') return !on('guest');
      if (k === 'lang') return !on('guest') && !on('phone');
      if (k === 'karta') return !on('pay');
      return true;
    });
  }
  var HEADS = function (k) {
    if (k === 'guest') return 'Gość' + (on('phone') ? ', telefon' : '');
    if (k === 'phone') return 'Telefon';
    if (k === 'pay') return 'Płatność' + (on('karta') ? ', karta' : '');
    return null;
  };
  var colHead = function (k) { var x = HEADS(k); if (x) return x; var c = COLS.filter(function (x) { return x.k === k; })[0]; return k === 'extra' ? cfg.extraName : (c ? c.h : ''); };
  function table(rows, kind, swapRid, withDay) {
    var cols = visCols();
    var h = '<table class="t ' + kind + '"><colgroup>' + (withDay ? '<col class="cc-day">' : '') + cols.map(function (k) { return '<col class="cc-' + k + '">'; }).join('') + '</colgroup><thead><tr>'
      + (withDay ? '<th>Dzień</th>' : '') + cols.map(function (k) { return '<th class="h-' + k + '">' + esc(colHead(k)) + '</th>'; }).join('') + '</tr></thead><tbody>';
    rows.forEach(function (r) {
      var sw = swapRid[r.rid + ':' + r.unit];
      h += '<tr class="' + (sw ? 'is-swap' : '') + '">' + (withDay ? '<td class="c-day">' + esc(dd(kind === 'dep' ? r.to : r.from)) + '</td>' : '') + cols.map(function (k) { return cell(k, r, kind, sw); }).join('') + '</tr>';
    });
    return h + '</tbody></table>';
  }
  function swapBlock(m) {
    if (!m.swaps.length) return '';
    var g = cfg.cols.indexOf('guest') >= 0, p = cfg.cols.indexOf('pay') >= 0, k = cfg.cols.indexOf('karta') >= 0;
    return '<div class="swaps"><div class="sh"><b class="sw">!</b>Wymiany: wyjazd i przyjazd w tym samym lokalu</div><table class="st"><colgroup><col class="cc-tick"><col class="cc-place"><col class="cs-t"><col><col class="cs-a"><col class="cs-t"><col><col class="cs-o">'
      + (p ? '<col class="cc-pay">' : '') + (k ? '<col class="cc-karta">' : '') + '</colgroup><tbody>'
      + m.swaps.map(function (s) {
        return '<tr><td><span class="box"></span></td><td class="c-place">' + esc(s.out.place) + '</td>'
          + '<td class="c-time">' + esc(s.out.tOut) + '</td><td class="io">wyjazd' + (g ? ' · ' + esc(s.out.guest) : '') + '</td>'
          + '<td class="arrow">→</td>'
          + '<td class="c-time">' + esc(s.inn.tIn) + '</td><td class="io">przyjazd' + (g ? ' · ' + esc(s.inn.guest) : '') + '</td>'
          + '<td class="c-num">' + s.inn.adults + (s.inn.kids ? '+' + s.inn.kids : '') + ' os.</td>'
          + (p ? '<td>' + payCell(s.inn) + '</td>' : '') + (k ? '<td>' + kartaCell(s.inn) + '</td>' : '') + '</tr>';
      }).join('') + '</tbody></table></div>';
  }
  function paperHtml(editable) {
    var kinds = cfg.kind === 'both' ? ['arr', 'dep'] : [cfg.kind];
    var title = { arr: 'Przyjazdy', dep: 'Wyjazdy', both: 'Przyjazdy i wyjazdy' }[cfg.kind];
    var days = allDays();
    var tot = { arr: 0, dep: 0, sw: 0, unpaid: 0, due: {} };
    days.forEach(function (m) {
      tot.arr += m.arr.length; tot.dep += m.dep.length; tot.sw += m.swaps.length;
      (kinds.indexOf('arr') >= 0 ? m.arr : []).forEach(function (r) { var p = S.payment(r.det); if (p && p.kind !== 'paid') { tot.unpaid++; if (p.due) tot.due[p.cur] = (tot.due[p.cur] || 0) + p.due; } });
    });
    var now = new Date().toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    var h = '<div class="paper' + (cfg.dense ? ' dense' : '') + (editable ? ' edit' : '') + '" style="--fs:' + cfg.fontPt + 'pt">'
      + '<header class="phd"><div><h1>' + title + '</h1><div class="range">' + esc(rangeTitle(st.from, st.to)) + '</div></div>'
      + '<dl class="tot">' + (kinds.indexOf('arr') >= 0 ? '<div><dt>przyjazdy</dt><dd>' + tot.arr + '</dd></div>' : '') + (kinds.indexOf('dep') >= 0 ? '<div><dt>wyjazdy</dt><dd>' + tot.dep + '</dd></div>' : '')
      + '<div class="' + (tot.sw ? 'hot' : '') + '"><dt>wymiany</dt><dd>' + tot.sw + '</dd></div>'
      + (kinds.indexOf('arr') >= 0 && cfg.cols.indexOf('pay') >= 0 ? '<div><dt>do pobrania</dt><dd>' + (Object.keys(tot.due).map(function (c) { return esc(money(tot.due[c], c)); }).join(' + ') || '—') + '</dd></div>' : '') + '</dl>'
      + '<div class="stamp">wydrukowano ' + esc(now) + '<br>' + esc(location.hostname.replace('.idobooking.com', '')) + '</div></header>'
      + '<div class="legend"><span><b class="sw">!</b> wymiana tego samego dnia</span>' + (cfg.cols.indexOf('pay') >= 0 ? '<span class="pay paid"><i></i>opłacona</span><span class="pay part"><i></i>częściowo</span><span class="pay unpaid"><i></i>nieopłacona</span>' : '') + '</div>';
    if (st.loading && !st.data) return h + '<p class="empty">Wczytuję rezerwacje…</p></div>';
    if (st.err) return h + '<p class="empty err">' + esc(st.err) + '</p></div>';
    if (cfg.layout === 'table') {
      kinds.forEach(function (kd) {
        var rows = [], sr = {};
        days.forEach(function (m) { rows = rows.concat(kd === 'arr' ? m.arr : m.dep); Object.assign(sr, m.swapRid); });
        h += '<section class="block"><h2 class="sec">' + (kd === 'arr' ? 'Przyjazdy' : 'Wyjazdy') + ' <span>' + rows.length + '</span></h2>'
          + (rows.length ? table(rows, kd, sr, st.from !== st.to) : '<p class="none">Brak.</p>') + '</section>';
      });
    } else {
      var any = false;
      days.forEach(function (m) {
        var has = (kinds.indexOf('arr') >= 0 && m.arr.length) || (kinds.indexOf('dep') >= 0 && m.dep.length);
        if (!has && !cfg.emptyDays) return;
        any = true;
        h += '<section class="day"><h2 class="dh"><span class="dn">' + esc(longD(m.day)) + '</span><span class="dc">'
          + (kinds.indexOf('arr') >= 0 ? m.arr.length + ' przyj.' : '') + (kinds.length > 1 ? ' / ' : '') + (kinds.indexOf('dep') >= 0 ? m.dep.length + ' wyj.' : '')
          + (m.swaps.length ? ' / <b class="hotc">' + m.swaps.length + ' ' + (m.swaps.length === 1 ? 'wymiana' : 'wymiany') + '</b>' : '') + '</span></h2>';
        if (cfg.swapSection) h += swapBlock(m);
        kinds.forEach(function (kd) {
          var rows = kd === 'arr' ? m.arr : m.dep;
          if (!rows.length) return;
          h += '<h3 class="sub">' + (kd === 'arr' ? 'Przyjazdy' : 'Wyjazdy') + '</h3>' + table(rows, kd, m.swapRid, false);
        });
        if (!has) h += '<p class="none">Brak przyjazdów i wyjazdów.</p>';
        h += '</section>';
      });
      if (!any) h += '<p class="empty">W tym zakresie nie ma ' + { arr: 'przyjazdów', dep: 'wyjazdów', both: 'przyjazdów ani wyjazdów' }[cfg.kind] + '.</p>';
    }
    return h + '</div>';
  }

  // Styl arkusza: papier, czytelny także w czerni i bieli (płatność = symbol + słowo, wymiana = „!” + pasek).
  var PAPER_CSS = ''
    + '.paper{--ink:#17202b;--mute:#5d6878;--rule:#c5ccd6;--soft:#eef1f5;--red:#c8102e;--green:#1d7a4c;--amber:#a86200;'
    + 'font:var(--fs,9pt)/1.3 "Segoe UI",system-ui,-apple-system,Roboto,Arial,sans-serif;color:var(--ink);background:#fff;font-variant-numeric:tabular-nums}'
    + '.paper *{box-sizing:border-box}'
    + '.phd{display:grid;grid-template-columns:1fr auto auto;gap:18px;align-items:end;border-bottom:2.5px solid var(--ink);padding-bottom:6px}'
    + '.phd h1{margin:0;font-size:calc(var(--fs) * 2);line-height:1.05;font-weight:800;letter-spacing:-.01em}'
    + '.phd .range{font-size:calc(var(--fs) * 1.25);font-weight:600;margin-top:2px}'
    + '.tot{display:flex;gap:16px;margin:0}.tot div{text-align:right}.tot dt{font-size:calc(var(--fs) * .85);color:var(--mute)}.tot dd{margin:0;font-size:calc(var(--fs) * 1.6);font-weight:800;line-height:1.1}'
    + '.tot .hot dd{color:var(--red)}.stamp{font-size:calc(var(--fs) * .8);color:var(--mute);text-align:right;line-height:1.35}'
    + '.legend{display:flex;flex-wrap:wrap;gap:4px 16px;font-size:calc(var(--fs) * .85);color:var(--mute);padding:4px 0 2px}'
    + 'b.sw{display:inline-grid;place-items:center;width:1.35em;height:1.35em;margin-right:5px;border-radius:50%;background:var(--red);color:#fff;font-weight:900;font-size:.95em;line-height:1;vertical-align:-.15em}'
    + '.day{margin-top:10px;break-inside:auto}'
    + '.dh{display:flex;justify-content:space-between;align-items:baseline;margin:0;padding:5px 0 3px;border-bottom:1px solid var(--ink);break-after:avoid}'
    + '.dh .dn{font-size:calc(var(--fs) * 1.45);font-weight:800}.dh .dn::first-letter{text-transform:uppercase}.dh .dc{color:var(--mute);font-weight:600}.hotc{color:var(--red)}'
    + '.sub{margin:6px 0 2px;font-size:calc(var(--fs) * 1.05);font-weight:700;color:var(--mute);break-after:avoid}'
    + '.sec{margin:12px 0 4px;font-size:calc(var(--fs) * 1.45);font-weight:800;border-bottom:1px solid var(--ink);break-after:avoid}.sec span{color:var(--mute);font-weight:600}'
    + '.swaps{margin:5px 0 2px;border:1.5px solid var(--red);border-left-width:5px;border-radius:3px;padding:3px 8px;break-inside:avoid}'
    + '.swaps .sh{font-weight:700;color:var(--red);margin-bottom:2px}'
    + 'table.st{width:100%;border-collapse:collapse;table-layout:fixed}.st td{padding:3px 5px;border-top:1px solid #f0c9cf;vertical-align:middle}.st tr:first-child td{border-top:0}'
    + '.st .arrow{color:var(--red);font-weight:800;text-align:center}.st .io{overflow-wrap:break-word}.cs-t{width:3.6em}.cs-a{width:1.8em}.cs-o{width:3.6em}'
    + 'table.t{width:100%;border-collapse:collapse;margin:0 0 2px;table-layout:fixed}'
    + '.cc-tick{width:2em}.cc-place{width:9em}.cc-time{width:3.4em}.cc-phone{width:9.6em}.cc-lang{width:2.6em}.cc-persons{width:2.8em}.cc-nights{width:2.8em}'
    + '.cc-pay{width:9em}.cc-karta{width:7.4em}.cc-rid{width:4.2em}.cc-day{width:3.4em}.cc-extra{width:10em}'
    + '.c-guest .gn{font-weight:600}.c-guest .lg{display:inline-block;padding:0 .3em;border:1px solid var(--rule);border-radius:3px;font-size:.8em;font-weight:700;color:var(--mute);vertical-align:.08em}'
    + '.c-guest .ph{display:block;white-space:nowrap;font-size:.92em;color:#2d3846}.kl{display:block;font-size:.88em;color:var(--mute);white-space:nowrap}'
    + '.t td{overflow-wrap:break-word}.c-place{white-space:normal!important}.c-phone{white-space:nowrap;font-size:.92em;letter-spacing:-.01em}.c-lang,.c-rid,.c-day,.c-time,.c-num{white-space:nowrap}'
    + '.t th{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.c-pay .pay{white-space:nowrap}'
    + '.t thead{display:table-header-group}.t th{font-size:calc(var(--fs) * .85);font-weight:600;color:var(--mute);text-align:left;padding:3px 5px;border-bottom:1px solid var(--rule)}'
    + '.t td{padding:4px 5px;border-bottom:1px solid var(--rule);vertical-align:top}.t tr{break-inside:avoid}'
    + '.dense .t td{padding:2px 4px}.dense .day{margin-top:6px}'
    + '.t tr.is-swap td{background:#fff3f4}.t tr.is-swap td:first-child{box-shadow:inset 4px 0 0 var(--red)}'
    + '.c-place{font-weight:700;font-size:calc(var(--fs) * 1.08);white-space:nowrap}.c-time{font-weight:800;white-space:nowrap}.c-num{text-align:center;white-space:nowrap}'
    + '.c-phone,.c-rid,.c-day{white-space:nowrap}.c-rid{color:var(--mute)}.c-lang{color:var(--mute);font-weight:600}.c-guest{min-width:0}'
    + '.c-notes{min-width:140px;max-width:300px}.n{white-space:pre-line;overflow-wrap:break-word}.n.in{color:var(--mute)}.n.in::before{content:"wewn.: ";font-weight:600}'
    + '.c-addons .ad{white-space:normal}.c-addons{color:#2d3846}'
    + '.box{display:inline-block;width:1.15em;height:1.15em;border:1.3px solid var(--ink);border-radius:2px;vertical-align:middle}.c-tick{width:1%}'
    + '.c-extra{min-width:110px;outline:none}.c-extra:empty{background:repeating-linear-gradient(transparent,transparent calc(1.3em - 1px),#d7dce3 calc(1.3em - 1px),#d7dce3 1.3em)}'
    + '.c-extra:focus{box-shadow:inset 0 0 0 2px #2f6fed}'
    + '.edit .c-extra{cursor:text;outline:1.5px dashed #9fb3d1;outline-offset:-3px;background-color:#f7faff}.edit .c-extra:empty::after{content:"kliknij i wpisz";color:#9aa3b0;font-style:italic}'
    + '.pay{display:inline-flex;gap:5px;align-items:center;font-weight:700;white-space:nowrap}.pay i{display:inline-block;width:.8em;height:.8em;border-radius:50%;border:1.5px solid currentColor;flex:none}'
    + '.pay.paid i{background:currentColor}.pay.part i{background:linear-gradient(90deg,currentColor 50%,transparent 50%)}.pay.unpaid i{background:transparent}'
    + '.pay.paid{color:var(--green)}.pay.part{color:var(--amber)}.pay.unpaid{color:var(--red)}.due{display:block;font-weight:700;white-space:nowrap}'
    + '.k{font-weight:600;white-space:nowrap}.k.ok{color:var(--green)}.k.warn{color:var(--red)}.k.none,.k.wait{color:var(--mute)}.k.partial{color:var(--amber)}'
    + '.none{color:var(--mute);margin:4px 0}.empty{padding:30px 0;text-align:center;color:var(--mute);font-size:calc(var(--fs) * 1.3)}.empty.err{color:var(--red)}'
    + '.paper,.paper *{-webkit-print-color-adjust:exact;print-color-adjust:exact}';

  // ---------- UI na stronie „Drukowanie list” ----------
  var app = null, root = null, printHost = null;
  var UI_CSS = ':host{all:initial;display:block;margin:20px 0 10px;font:14px/1.45 "Segoe UI",system-ui,-apple-system,Roboto,sans-serif;color:#17202b}'
    + '*{box-sizing:border-box}button,input,select{font:inherit;color:inherit}'
    + '.shell{border:1px solid #d9dee6;border-radius:16px;background:#fff;overflow:hidden}'
    + '.top{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center;padding:14px 18px;border-bottom:1px solid #e8ecf1}'
    + '.top h2{margin:0;font-size:19px;font-weight:800;letter-spacing:-.01em}.ver{color:#8a94a3;font-size:12px}.sp{flex:1}'
    + '.seg{display:inline-flex;border:1px solid #cfd5de;border-radius:10px;overflow:hidden}.seg button{border:0;background:#fff;padding:7px 13px;cursor:pointer}.seg button+button{border-left:1px solid #cfd5de}'
    + '.seg button.on{background:#17202b;color:#fff}.seg button:focus-visible,.b:focus-visible,.chip:focus-visible,.d:focus-visible{outline:2px solid #2f6fed;outline-offset:2px}'
    + '.b{display:inline-flex;gap:6px;align-items:center;border:1px solid #cfd5de;background:#fff;border-radius:10px;padding:7px 13px;cursor:pointer;text-decoration:none;color:#17202b}.b:hover{border-color:#17202b}'
    + '.b.p{background:#17202b;color:#fff;border-color:#17202b;font-weight:700;padding:9px 18px}.b.p:hover{background:#2c3846}'
    + '.cfg{display:grid;grid-template-columns:minmax(300px,1.05fr) 1fr;border-bottom:1px solid #e8ecf1}'
    + '.pane{padding:14px 18px}.pane+.pane{border-left:1px solid #e8ecf1}.pane h3{margin:0 0 8px;font-size:13px;font-weight:700;color:#5d6878}'
    + '.chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px}.chip{border:1px solid #dde2e9;background:#f7f8fa;border-radius:999px;padding:4px 11px;cursor:pointer;font-size:13px}.chip:hover{border-color:#8a94a3}.chip.on{background:#17202b;border-color:#17202b;color:#fff}'
    + '.grp{display:grid;grid-template-columns:86px 1fr;gap:4px 8px;align-items:start}.grp>span{font-size:12px;color:#8a94a3;padding-top:5px}'
    + '.rng{display:flex;align-items:center;gap:8px;margin:6px 0 10px}.rng .v{flex:1;text-align:center;font-weight:700;padding:8px;border:1px solid #dde2e9;border-radius:10px;background:#f7f8fa}.rng .v small{color:#5d6878;font-weight:500;margin-left:6px}'
    + '.nav{width:38px;justify-content:center;font-size:18px;padding:6px 0}'
    + '.cals{display:grid;grid-template-columns:1fr 1fr;gap:16px}.mh{display:flex;justify-content:space-between;align-items:center;font-weight:700;margin-bottom:4px;text-transform:capitalize}'
    + '.mh button{border:0;background:none;font-size:18px;cursor:pointer;padding:0 6px;color:#5d6878}.mh button.hid{visibility:hidden}'
    + '.g{display:grid;grid-template-columns:repeat(7,1fr);gap:2px}.g .h{font-size:11px;color:#9aa3b0;text-align:center}'
    + '.d{border:0;background:none;height:30px;border-radius:7px;cursor:pointer;font-size:13px}.d:hover{background:#eef1f5}.d.o{visibility:hidden}.d.t{box-shadow:inset 0 0 0 1.5px #e98b00;font-weight:700}.d.we{color:#b4232f}'
    + '.d.in{background:#e6ecf5;border-radius:0}.d.s,.d.e{background:#17202b!important;color:#fff!important;font-weight:700}.d.s{border-radius:7px 0 0 7px}.d.e{border-radius:0 7px 7px 0}.d.s.e{border-radius:7px}'
    + '.hint{font-size:12px;color:#8a94a3;margin-top:6px}'
    + '.opts{display:grid;gap:12px}.cols{display:flex;flex-wrap:wrap;gap:4px 12px}label{display:inline-flex;gap:6px;align-items:center;cursor:pointer;font-size:13px}'
    + 'input[type=text],select{border:1px solid #cfd5de;border-radius:8px;padding:4px 8px}input[type=checkbox]{width:15px;height:15px;accent-color:#17202b}'
    + '.bar{display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;padding:12px 18px;background:#f7f8fa;border-bottom:1px solid #e8ecf1}'
    + '.bar .s{font-weight:600}.bar .s b{font-size:17px}.bar .hot{color:#c8102e}.bar .m{color:#5d6878;font-size:13px}.err{color:#c8102e;font-weight:600}'
    + '.stage{background:#e9ecf1;padding:22px;overflow:auto;max-height:none}'
    + '.sheet{margin:0 auto;background:#fff;box-shadow:0 1px 2px rgba(23,32,43,.08),0 8px 28px rgba(23,32,43,.12);padding:9mm 8mm;width:281mm;max-width:100%}'
    + '.sheet.portrait{width:194mm}'
    + '@media (max-width:980px){.cfg{grid-template-columns:1fr}.pane+.pane{border-left:0;border-top:1px solid #e8ecf1}.cals{grid-template-columns:1fr}}'
    + PAPER_CSS;

  function calHtml(m, idx) {
    var first = monthStart(m), last = monthEnd(m), off = (dow(first) + 6) % 7;
    var lo = st.pick ? (st.hover && st.hover < st.pick ? st.hover : st.pick) : st.from;
    var hi = st.pick ? (st.hover && st.hover > st.pick ? st.hover : st.pick) : st.to;
    var h = '<div><div class="mh"><button data-m="-1" class="' + (idx ? 'hid' : '') + '" aria-label="Poprzedni miesiąc">‹</button><span>' + MON[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4) + '</span><button data-m="1" class="' + (idx ? '' : 'hid') + '" aria-label="Następny miesiąc">›</button></div><div class="g">'
      + ['pn', 'wt', 'śr', 'cz', 'pt', 'sb', 'nd'].map(function (d) { return '<span class="h">' + d + '</span>'; }).join('');
    for (var i = 0; i < off; i++) h += '<button class="d o" tabindex="-1"></button>';
    for (var d = first; d <= last; d = A(d, 1)) {
      var c = 'd' + (d === today ? ' t' : '') + (dow(d) === 0 || dow(d) === 6 ? ' we' : '') + (d > lo && d < hi ? ' in' : '') + (d === lo ? ' s' : '') + (d === hi ? ' e' : '');
      h += '<button class="' + c + '" data-d="' + d + '">' + Number(d.slice(8)) + '</button>';
    }
    return h + '</div></div>';
  }

  function controlsHtml() {
    var len = DB(st.from, st.to) + 1;
    var seg = function (key, opts) { return '<div class="seg" role="group">' + opts.map(function (o) { return '<button data-seg="' + key + '" data-v="' + o[0] + '" class="' + (cfg[key] === o[0] ? 'on' : '') + '" aria-pressed="' + (cfg[key] === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>'; };
    var ck = function (k, l) { return '<label><input type="checkbox" data-ck="' + k + '"' + (cfg[k] ? ' checked' : '') + '> ' + l + '</label>'; };
    var h = '<div class="top"><h2>Listy obsługi</h2><span class="ver">wtyczka ' + esc(VERSION) + '</span>'
      + seg('kind', [['arr', 'Przyjazdy'], ['dep', 'Wyjazdy'], ['both', 'Przyjazdy i wyjazdy']])
      + '<span class="sp"></span><button class="b" data-a="panel" aria-expanded="' + cfg.panelOpen + '">' + (cfg.panelOpen ? 'Zwiń ustawienia' : 'Ustawienia') + '</button>'
      + '<button class="b p" data-a="print">Drukuj albo zapisz PDF</button></div>';
    if (cfg.panelOpen) {
      h += '<div class="cfg"><div class="pane"><h3>Zakres dat</h3><div class="grp">' + presets().map(function (g) {
        return '<span>' + g[0] + '</span><div class="chips">' + g[1].map(function (p) { return '<button class="chip' + (p[1] === st.from && p[2] === st.to ? ' on' : '') + '" data-f="' + p[1] + '" data-t="' + p[2] + '">' + p[0] + '</button>'; }).join('') + '</div>';
      }).join('') + '</div>'
        + '<div class="rng"><button class="b nav" data-sh="-1" aria-label="Poprzednie ' + len + ' dni">‹</button><div class="v">' + esc(plD(st.from)) + (len > 1 ? ' – ' + esc(plD(st.to)) : '') + '<small>' + len + ' ' + (len === 1 ? 'dzień' : 'dni') + '</small></div><button class="b nav" data-sh="1" aria-label="Następne ' + len + ' dni">›</button></div>'
        + '<div class="cals">' + calHtml(st.view, 0) + calHtml(addMonths(st.view, 1), 1) + '</div>'
        + '<div class="hint">' + (st.pick ? 'Kliknij dzień końca.' : 'Kliknij dzień początku, potem dzień końca. Strzałki przesuwają zakres o tyle samo dni.') + '</div></div>'
        + '<div class="pane opts"><div><h3>Układ</h3>' + seg('layout', [['days', 'Po dniach'], ['table', 'Jedna tabela']]) + '</div>'
        + '<div><h3>Kolumny</h3><div class="chips">' + Object.keys(PRESETS).map(function (k) { return '<button class="chip' + (cfg.preset === k ? ' on' : '') + '" data-preset="' + k + '">' + PRESETS[k].n + '</button>'; }).join('') + '</div>'
        + '<div class="cols">' + COLS.map(function (c) { return '<label><input type="checkbox" data-col="' + c.k + '"' + (cfg.cols.indexOf(c.k) >= 0 ? ' checked' : '') + '> ' + c.n + '</label>'; }).join('') + '</div></div>'
        + '<div><h3>Szczegóły</h3><div class="cols">' + ck('swapSection', 'wymiany osobno na początku dnia') + ck('emptyDays', 'pokaż dni bez ruchu') + ck('payAmount', 'kwota do zapłaty')
        + ck('hideFees', 'bez opłaty uzdrowiskowej w dodatkach') + ck('hideCardLine', 'bez linii o karcie w uwagach') + ck('dense', 'gęściej') + '</div>'
        + '<div class="cols" style="margin-top:8px"><label>nazwa pustej kolumny <input type="text" data-txt="extraName" value="' + esc(cfg.extraName) + '" style="width:150px"></label></div></div>'
        + '<div><h3>Papier</h3><div class="cols">' + seg('landscape', [[true, 'Poziomo'], [false, 'Pionowo']]) + '<label>czcionka <select data-sel="fontPt">' + [7, 8, 9, 10, 11, 12].map(function (n) { return '<option' + (Number(cfg.fontPt) === n ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select> pt</label></div></div>'
        + '</div></div>';
    }
    var days = st.data ? allDays() : [];
    var sw = days.reduce(function (a, m) { return a + m.swaps.length; }, 0);
    h += '<div class="bar">' + (st.loading ? '<span class="m">Wczytuję rezerwacje…</span>' : st.err ? '<span class="err">' + esc(st.err) + '</span>'
      : '<span class="s"><b>' + days.reduce(function (a, m) { return a + m.arr.length; }, 0) + '</b> przyjazdów</span><span class="s"><b>' + days.reduce(function (a, m) { return a + m.dep.length; }, 0) + '</b> wyjazdów</span>'
      + '<span class="s ' + (sw ? 'hot' : '') + '"><b>' + sw + '</b> wymian</span>'
      + '<span class="m">karty: ' + (st.karty ? (st.karty.error ? 'brak połączenia z serwisem kart' : 'wczytane') : 'wczytuję…') + '</span>')
      + '<span class="sp"></span><span class="m">' + (cfg.cols.indexOf('extra') >= 0 ? 'Kolumnę „' + esc(cfg.extraName) + '” wypełnisz w podglądzie poniżej: kliknij w komórkę i pisz. Wpis trafi na wydruk i zostanie zapamiętany przy rezerwacji.' : 'Pustą kolumnę do wpisywania włączysz w Kolumnach.') + '</span></div>';
    return h;
  }

  function renderAll() {
    if (!root) return;
    var sc = root.querySelector('.stage') ? root.querySelector('.stage').scrollTop : 0;
    root.innerHTML = '<style>' + UI_CSS + '</style><div class="shell">' + controlsHtml() + '<div class="stage"><div class="sheet' + (cfg.landscape ? '' : ' portrait') + '">' + paperHtml(true) + '</div></div></div>';
    var stg = root.querySelector('.stage'); if (stg) stg.scrollTop = sc;
    bind();
    pageCss();
  }

  function bind() {
    var $$ = function (s) { return [].slice.call(root.querySelectorAll(s)); };
    $$('.chip[data-f]').forEach(function (b) { b.addEventListener('click', function () { setRange(b.dataset.f, b.dataset.t); }); });
    $$('[data-sh]').forEach(function (b) { b.addEventListener('click', function () { var n = (DB(st.from, st.to) + 1) * Number(b.dataset.sh); setRange(A(st.from, n), A(st.to, n)); }); });
    $$('[data-m]').forEach(function (b) { b.addEventListener('click', function () { st.view = addMonths(st.view, Number(b.dataset.m)); renderAll(); }); });
    $$('.d[data-d]').forEach(function (b) {
      b.addEventListener('click', function () { if (!st.pick) { st.pick = b.dataset.d; renderAll(); } else setRange(st.pick, b.dataset.d); });
      b.addEventListener('mouseenter', function () {
        if (!st.pick) return;
        var lo = b.dataset.d < st.pick ? b.dataset.d : st.pick, hi = b.dataset.d > st.pick ? b.dataset.d : st.pick;
        $$('.d[data-d]').forEach(function (x) { var d = x.dataset.d; x.classList.toggle('in', d > lo && d < hi); x.classList.toggle('s', d === lo); x.classList.toggle('e', d === hi); });
      });
    });
    $$('[data-seg]').forEach(function (b) { b.addEventListener('click', function () { var v = b.dataset.v; cfg[b.dataset.seg] = v === 'true' ? true : v === 'false' ? false : v; save(); renderAll(); }); });
    $$('[data-preset]').forEach(function (b) { b.addEventListener('click', function () { cfg.preset = b.dataset.preset; cfg.cols = PRESETS[cfg.preset].cols.slice(); save(); renderAll(); }); });
    $$('[data-col]').forEach(function (c) {
      c.addEventListener('change', function () {
        var k = c.dataset.col;
        cfg.cols = COLS.map(function (x) { return x.k; }).filter(function (x) { return x === k ? c.checked : cfg.cols.indexOf(x) >= 0; });
        cfg.preset = ''; save(); renderAll();
      });
    });
    $$('[data-ck]').forEach(function (c) { c.addEventListener('change', function () { cfg[c.dataset.ck] = c.checked; save(); renderAll(); }); });
    $$('[data-txt]').forEach(function (c) {
      c.addEventListener('change', function () {
        cfg[c.dataset.txt] = c.value.trim() || DEF[c.dataset.txt];
        if (c.dataset.txt === 'extraName' && cfg.cols.indexOf('extra') < 0) { cfg.cols = COLS.map(function (x) { return x.k; }).filter(function (x) { return x === 'extra' || cfg.cols.indexOf(x) >= 0; }); cfg.preset = ''; }
        save(); renderAll();
      });
    });
    $$('[data-sel]').forEach(function (c) { c.addEventListener('change', function () { cfg[c.dataset.sel] = Number(c.value); save(); renderAll(); }); });
    $$('[data-a]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.dataset.a === 'print') doPrint();
        if (b.dataset.a === 'panel') { cfg.panelOpen = !cfg.panelOpen; save(); renderAll(); }
      });
    });
    $$('.c-extra').forEach(function (td) { td.addEventListener('input', function () { saveNote(td.dataset.rid, td.textContent); }); });
  }

  function setRange(f, t) {
    if (t < f) { var x = f; f = t; t = x; }
    st.from = f; st.to = t; st.pick = null;
    if (f < st.view || f > monthEnd(addMonths(st.view, 1))) st.view = monthStart(f);
    try { sessionStorage.setItem('vbListyRange', JSON.stringify({ from: f, to: t })); } catch (e) { /* bez pamięci */ }
    history.replaceState(null, '', location.pathname + location.search + '#listy/' + f + '/' + t);
    load();
  }
  var saveT = null;
  function save() { clearTimeout(saveT); saveT = setTimeout(function () { S.save(SKEY, cfg); }, 200); }
  var noteT = null;
  function saveNote(rid, text) {
    var t = String(text || '').trim();
    if (t) notes[rid] = { t: t, at: Date.now() }; else delete notes[rid];
    clearTimeout(noteT);
    noteT = setTimeout(function () {
      var lim = Date.now() - 90 * 864e5;
      Object.keys(notes).forEach(function (k) { if (notes[k].at < lim) delete notes[k]; });
      S.save(NKEY, notes);
    }, 400);
  }

  // ---------- druk: osobny węzeł w <body>, cała reszta strony ukryta; numeracja stron w stopce ----------
  function pageCss() {
    var s = document.getElementById('vb-listy-page');
    if (!s) { s = document.createElement('style'); s.id = 'vb-listy-page'; document.head.appendChild(s); }
    s.textContent = '@page{size:A4 ' + (cfg.landscape ? 'landscape' : 'portrait') + ';margin:9mm 8mm 12mm 8mm;'
      + '@bottom-left{content:"Listy obsługi · ' + rangeTitle(st.from, st.to).replace(/"/g, '') + '";font:7.5pt "Segoe UI",Arial,sans-serif;color:#5d6878}'
      + '@bottom-right{content:"strona " counter(page) " z " counter(pages);font:7.5pt "Segoe UI",Arial,sans-serif;color:#5d6878}}'
      + '#vb-listy-print{display:none}'
      + '@media print{html,body{background:#fff!important;margin:0!important;padding:0!important;height:auto!important;overflow:visible!important}'
      + 'body>*:not(#vb-listy-print){display:none!important}#vb-listy-print{display:block!important}}';
  }
  function fillPrint() {
    if (!printHost) {
      printHost = document.createElement('div');
      printHost.id = 'vb-listy-print';
      printHost.attachShadow({ mode: 'open' });
      document.body.appendChild(printHost);
    }
    if (printHost.parentElement !== document.body) document.body.appendChild(printHost);
    printHost.shadowRoot.innerHTML = '<style>' + PAPER_CSS + ':host{display:block}.c-extra:empty{background:none}</style>' + paperHtml(false);
    pageCss();
  }
  function doPrint() { fillPrint(); setTimeout(function () { window.print(); }, 50); }
  window.addEventListener('beforeprint', function () { if (app && app.isConnected) fillPrint(); });

  // ---------- osadzenie ----------
  function mountPrep() {
    if (document.getElementById('vb-listy')) return true;
    var natives = [].slice.call(document.querySelectorAll('a.print_button[href*="reservations-to-print"]'));
    var anchor = natives.length ? natives[natives.length - 1] : document.querySelector('#main-container .col-md-12 .page-header');
    if (!anchor) return false;
    app = document.createElement('div');
    app.id = 'vb-listy';
    root = app.attachShadow({ mode: 'open' });
    anchor.parentElement.insertBefore(app, anchor.nextSibling);
    var old = document.getElementById('vb-prep'); if (old) old.remove();
    renderAll(); load();
    if (/#listy/.test(location.hash)) setTimeout(function () { app.scrollIntoView({ block: 'start' }); }, 50);
    return true;
  }
  // Stara strona wydruku panelu: tylko skrót do nowych list z tym samym zakresem.
  function bannerOnPrint() {
    if (document.getElementById('vb-listy-banner')) return true;
    var wrap = document.getElementById('fg_reservationsListsToPrint');
    if (!wrap) return false;
    var m = location.pathname.match(/dateFrom\/(\d{4}-\d{2}-\d{2})\/dateTo\/(\d{4}-\d{2}-\d{2})/);
    var f = m ? m[1] : today, t = m ? m[2] : today;
    var b = document.createElement('div');
    b.id = 'vb-listy-banner';
    b.innerHTML = '<a href="/panel/reservations/prepare-to-print#listy/' + f + '/' + t + '" style="display:inline-flex;gap:8px;align-items:center;margin:6px 0 12px;padding:9px 14px;border-radius:10px;background:#17202b;color:#fff;font:600 14px \'Segoe UI\',system-ui,sans-serif;text-decoration:none">'
      + '<span style="display:inline-grid;place-items:center;width:18px;height:18px;border-radius:50%;background:#c8102e;font-weight:900">!</span>Otwórz ten zakres w Listach obsługi (wymiany, płatności, karty, wydruk A4)</a>';
    var st2 = document.createElement('style'); st2.textContent = '@media print{#vb-listy-banner{display:none!important}}'; document.head.appendChild(st2);
    var pb = wrap.querySelector('#print-button');
    (pb || wrap.firstChild).parentNode.insertBefore(b, pb ? pb.nextSibling : wrap.firstChild);
    return true;
  }
  function waitFor(fn, ms) {
    if (fn()) return;
    var t0 = Date.now();
    var obs = new MutationObserver(function () { if (fn() || Date.now() - t0 > ms) obs.disconnect(); });
    obs.observe(document.documentElement, { childList: true, subtree: true });
    var iv = setInterval(function () { if (fn() || Date.now() - t0 > ms) { clearInterval(iv); obs.disconnect(); } }, 400);
  }

  var started = false;
  function start(v, n) {
    if (started) return; started = true;
    cfg = v; notes = n || {};
    if (!Array.isArray(cfg.cols) || !cfg.cols.length) cfg.cols = DEF.cols.slice();
    if (PREP_RE.test(location.pathname)) waitFor(mountPrep, 20000);
    else waitFor(bannerOnPrint, 20000);
  }
  Promise.all([S.load(SKEY, DEF), S.load(NKEY, {})]).then(function (r) { start(r[0], r[1]); }, function () { start(JSON.parse(JSON.stringify(DEF)), {}); });
  setTimeout(function () { start(JSON.parse(JSON.stringify(DEF)), {}); }, 3000);
})();

} catch (e) { VBLog.error('listy', e); }
// ---- kalendarz-kolory.js ----
if (VB_IS_PANEL) try {
// Kolory statusów w kalendarzu (/panel/app/calendar): własny kolor, intensywność tła, przezroczystość i paski
// dla każdego statusu oraz wspólne nasycenie. Edycja z przycisku obok „Pokaż legendę” i z wnętrza legendy.
// Zmieniamy tylko wygląd (CSS) w tej przeglądarce - nic nie trafia do panelu.
(function () {
  'use strict';
  if (window.__vbKolory) return;
  window.__vbKolory = true;

  var CAL_RE = /\/panel\/app\/calendar/;
  var S = VBShared, esc = S.esc;
  var KEY = 'vbKalendarzKolory';
  // Klasy kafelków panelu (te same w legendzie) -> status. Kolejność jak w legendzie panelu.
  var ST = [
    { k: 'waiting', name: 'Oczekująca', sel: '.bg-warning-pastel', def: '#f79009' },
    { k: 'accepted', name: 'Przyjęta', sel: '.bg-success-pastel', def: '#12b76a' },
    { k: 'in_progress', name: 'Trwająca', sel: '.bg-info-pastel', def: '#2e90fa' },
    { k: 'completed', name: 'Zakończona', sel: '.bg-gray-100', def: '#98a2b3', stripes: true },
    { k: 'canceled', name: 'Anulowana', sel: '.bg-danger-pastel', def: '#f04438' },
    { k: 'overbooked', name: 'Nadmiarowa', sel: '.bg-danger\\/40', def: '#d92d20' },
    { k: 'offer', name: 'Oferta', sel: '.bg-theme-pastel', def: '#7a5af8' },
    { k: 'block', name: 'Blokada dostępności', sel: '.bg-gray-300.border-dashed', def: '#667085' },
  ];
  var DEF = { saturate: 100, statuses: {} };
  ST.forEach(function (s) { DEF.statuses[s.k] = { on: false, color: s.def, fill: 22, opacity: 100, stripes: true, bold: false }; });
  var cfg = null;

  // ---------- kolory ----------
  var hex = function (h) { var m = String(h).replace('#', '').match(/^([0-9a-f]{6})$/i); var n = m ? parseInt(m[1], 16) : 0x999999; return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  var toHex = function (c) { return '#' + c.map(function (v) { return Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0'); }).join(''); };
  var mix = function (a, b, t) { return [0, 1, 2].map(function (i) { return a[i] * t + b[i] * (1 - t); }); };
  var lum = function (c) { var f = c.map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  function look(s) {
    var c = hex(s.color), bg = mix(c, [255, 255, 255], s.fill / 100);
    var dark = lum(bg) < 0.36;
    return { bg: toHex(bg), border: toHex(mix(c, [255, 255, 255], 0.75)), edge: toHex(c), text: dark ? '#ffffff' : toHex(mix(c, [0, 0, 0], 0.55)) };
  }

  // Kafelki kalendarza, podgląd po najechaniu i wzorce w legendzie - tylko na stronie kalendarza.
  var SCOPES = ['a[data-slot="preview-card-trigger"] > div', '[data-slot="sheet-content"] [data-slot="accordion-content"] > div'];
  function css() {
    var out = '';
    if (Number(cfg.saturate) !== 100) out += SCOPES[0] + '{filter:saturate(' + Number(cfg.saturate) + '%)}';
    ST.forEach(function (st) {
      var s = cfg.statuses[st.k];
      if (!s || !s.on) return;
      var L = look(s);
      var sel = SCOPES.map(function (sc) { return sc + st.sel; }).join(',');
      out += sel + '{background-color:' + L.bg + '!important;border-color:' + L.border + '!important;border-left-color:' + L.edge + '!important;color:' + L.text + '!important;text-shadow:none!important;opacity:' + (s.opacity / 100) + '!important'
        + (st.stripes && !s.stripes ? ';background-image:none!important' : '') + '}';
      if (s.bold) out += sel + '{border-left-width:5px!important;font-weight:700}';
      out += SCOPES.map(function (sc) { return sc + st.sel + ' .text-subtle'; }).join(',') + '{color:' + L.text + '!important}';
    });
    return out;
  }
  var style = document.createElement('style');
  style.id = 'vb-kolory-css';
  function apply() {
    var on = CAL_RE.test(location.pathname);
    style.textContent = on ? css() : '';
    if (!style.isConnected) document.head.appendChild(style);
  }

  // ---------- panel edycji (shadow DOM, prawy dolny róg nad przyciskiem legendy) ----------
  var host = document.createElement('div');
  host.id = 'vb-kolory';
  var root = host.attachShadow({ mode: 'open' });
  var open = false;
  function render() {
    if (!open) { host.remove(); return; }
    if (!host.isConnected) document.body.appendChild(host);
    var h = '<style>:host{all:initial}'
      + '.p{position:fixed;right:40px;bottom:96px;z-index:2147483000;width:380px;max-height:calc(100vh - 140px);overflow:auto;background:#fff;border:1px solid #d0d5dd;border-radius:16px;box-shadow:0 12px 32px rgba(16,24,40,.18);font:13px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1d2433}'
      + '.hd{position:sticky;top:0;background:#fff;display:flex;align-items:center;gap:8px;padding:14px 16px;border-bottom:1px solid #eef0f4;z-index:1}.hd b{font-size:16px;flex:1}'
      + '.btn{border:1px solid #d0d5dd;background:#fff;border-radius:10px;padding:5px 10px;cursor:pointer;font:inherit;color:#344054}.btn:hover{border-color:#1d2433}'
      + '.g{padding:10px 16px;border-bottom:1px solid #f2f4f7}.row{display:flex;align-items:center;gap:8px}'
      + '.sw{flex:1;min-width:0;border:1px solid;border-left-width:3px;border-radius:6px;padding:6px 8px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
      + 'input[type=color]{width:34px;height:30px;padding:0;border:1px solid #d0d5dd;border-radius:8px;background:#fff;cursor:pointer}'
      + '.ctl{display:grid;grid-template-columns:110px 1fr 42px;gap:4px 8px;align-items:center;margin-top:8px}.ctl span{color:#667085}.ctl output{text-align:right;color:#344054}'
      + 'input[type=range]{width:100%}label.ck{display:inline-flex;gap:5px;align-items:center;margin:6px 14px 0 0;color:#475467;cursor:pointer}'
      + '.off .ctl,.off label.ck{opacity:.45;pointer-events:none}.m{color:#667085;font-size:12px}.sw-d{opacity:.55}'
      + '.ft{display:flex;gap:8px;padding:12px 16px;flex-wrap:wrap}</style>'
      + '<div class="p"><div class="hd"><b>Kolory statusów</b><button class="btn" data-a="close" title="Zamknij">✕</button></div>'
      + '<div class="g"><div class="ctl" style="margin-top:0"><span>Nasycenie wszystkich</span><input type="range" min="0" max="200" step="5" value="' + cfg.saturate + '" data-g="saturate"><output>' + cfg.saturate + '%</output></div>'
      + '<div class="m">100% = jak w panelu, 0% = szarości, powyżej 100% = mocniejsze kolory.</div></div>';
    ST.forEach(function (st) {
      var s = cfg.statuses[st.k], L = look(s);
      var prev = s.on ? 'background:' + L.bg + ';border-color:' + L.border + ';border-left-color:' + L.edge + ';color:' + L.text + ';opacity:' + (s.opacity / 100) : '';
      h += '<div class="g' + (s.on ? '' : ' off') + '" data-st="' + st.k + '"><div class="row">'
        + '<input type="checkbox" data-f="on"' + (s.on ? ' checked' : '') + ' title="Własny kolor dla tego statusu">'
        + '<div class="sw' + (s.on ? '' : ' sw-d') + '" style="' + prev + '">' + esc(st.name) + (s.on ? '' : ' <span class="m">(kolor panelu)</span>') + '</div>'
        + '<input type="color" data-f="color" value="' + esc(s.color) + '" title="Kolor"></div>'
        + '<div class="ctl"><span>Intensywność tła</span><input type="range" min="5" max="100" value="' + s.fill + '" data-f="fill"><output>' + s.fill + '%</output>'
        + '<span>Widoczność</span><input type="range" min="15" max="100" step="5" value="' + s.opacity + '" data-f="opacity"><output>' + s.opacity + '%</output></div>'
        + '<label class="ck"><input type="checkbox" data-f="bold"' + (s.bold ? ' checked' : '') + '> grubszy pasek i pogrubienie</label>'
        + (st.stripes ? '<label class="ck"><input type="checkbox" data-f="stripes"' + (s.stripes ? ' checked' : '') + '> paski w tle</label>' : '')
        + '</div>';
    });
    h += '<div class="ft"><button class="btn" data-a="reset">Przywróć kolory panelu</button><span class="m" style="align-self:center">Zapisuje się samo, tylko w tej przeglądarce.</span></div></div>';
    root.innerHTML = h;
    bind();
  }
  var saveT = null;
  function changed(full) {
    apply();
    clearTimeout(saveT); saveT = setTimeout(function () { S.save(KEY, cfg); }, 300);
    if (full) render();
  }
  function bind() {
    root.querySelectorAll('[data-a]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.dataset.a === 'close') { open = false; render(); syncBtn(); }
        if (b.dataset.a === 'reset') { cfg = JSON.parse(JSON.stringify(DEF)); changed(true); }
      });
    });
    var g = root.querySelector('[data-g="saturate"]');
    g.addEventListener('input', function () { cfg.saturate = Number(g.value); g.nextElementSibling.value = g.value + '%'; changed(false); });
    root.querySelectorAll('[data-st]').forEach(function (box) {
      var s = cfg.statuses[box.dataset.st];
      box.querySelectorAll('[data-f]').forEach(function (el) {
        var f = el.dataset.f;
        var ev = el.type === 'range' || el.type === 'color' ? 'input' : 'change';
        el.addEventListener(ev, function () {
          if (el.type === 'checkbox') s[f] = el.checked;
          else if (el.type === 'range') { s[f] = Number(el.value); el.nextElementSibling.value = el.value + '%'; }
          else s[f] = el.value;
          if (f === 'color' || f === 'fill') s.on = true; // ruszenie koloru włącza własny kolor
          changed(false);
          updPreview(box, s);
        });
        if (el.type === 'range' || el.type === 'color') el.addEventListener('change', function () { render(); });
      });
      box.querySelector('[data-f="on"]').addEventListener('change', function () { render(); });
    });
  }
  function updPreview(box, s) {
    var sw = box.querySelector('.sw'), L = look(s);
    if (!s.on) return;
    box.classList.remove('off');
    sw.classList.remove('sw-d');
    sw.style.cssText = 'background:' + L.bg + ';border-color:' + L.border + ';border-left-color:' + L.edge + ';color:' + L.text + ';opacity:' + (s.opacity / 100);
  }

  // ---------- przyciski: obok „Pokaż legendę” i w legendzie ----------
  var BTN = 'vb-kolory-btn';
  function syncBtn() { var b = document.getElementById(BTN); if (b) b.setAttribute('aria-expanded', String(open)); }
  function toggle() { open = !open; render(); syncBtn(); }
  function injectButtons() {
    if (!CAL_RE.test(location.pathname)) { open = false; render(); return; }
    var leg = [].slice.call(document.querySelectorAll('button[data-slot="sheet-trigger"]')).filter(function (b) { return /legend/i.test(b.textContent); })[0];
    if (leg && !document.getElementById(BTN)) {
      var b = document.createElement('button');
      b.type = 'button';
      b.id = BTN;
      b.className = leg.className;
      b.title = 'Kolory statusów rezerwacji';
      b.innerHTML = '<span aria-hidden="true" style="font-size:14px">🎨</span> Kolory';
      b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); toggle(); });
      leg.parentElement.appendChild(b);
    }
    // w otwartej legendzie, przy sekcji „Statusy rezerwacji”
    var sheet = document.querySelector('[data-slot="sheet-content"]');
    if (sheet && /Legenda/.test((sheet.querySelector('[data-slot="sheet-title"]') || {}).textContent || '') && !sheet.querySelector('.vb-kolory-in')) {
      var hdr = [].slice.call(sheet.querySelectorAll('[data-slot="accordion-header"]')).filter(function (x) { return /Statusy rezerwacji/.test(x.textContent); })[0];
      if (hdr) {
        var w = document.createElement('div');
        w.className = 'vb-kolory-in';
        w.style.cssText = 'margin:8px 0 0;display:flex;gap:8px;align-items:center;flex-wrap:wrap';
        w.innerHTML = '<button type="button" style="border:1px solid #d0d5dd;background:#fff;border-radius:10px;padding:6px 12px;cursor:pointer;font:600 13px/1.2 inherit">🎨 Edytuj kolory statusów</button>'
          + '<span style="color:#667085;font-size:12px">' + (ST.some(function (s) { return cfg.statuses[s.k].on; }) || cfg.saturate !== 100 ? 'własne kolory włączone' : 'kolory panelu') + '</span>';
        w.querySelector('button').addEventListener('click', function () { open = true; render(); syncBtn(); });
        hdr.parentElement.insertBefore(w, hdr.nextSibling);
      }
    }
  }

  var lastPath = '';
  var timer = null;
  var obs = new MutationObserver(function () {
    clearTimeout(timer);
    timer = setTimeout(function () {
      if (location.pathname !== lastPath) { lastPath = location.pathname; apply(); }
      injectButtons();
    }, 200);
  });
  S.load(KEY, DEF).then(function (v) {
    cfg = v;
    lastPath = location.pathname;
    apply(); injectButtons();
    obs.observe(document.body, { childList: true, subtree: true });
  });
  S.onChange(KEY, function (v) { if (v && v.statuses) cfg = v; apply(); if (open && !root.activeElement) render(); });
})();

} catch (e) { VBLog.error('kalendarz-kolory', e); }
})(GM_setValue);
