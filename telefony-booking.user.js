// ==UserScript==
// @name         Telefony gości z Booking.com dla IdoBooking
// @namespace    https://github.com/Cisek25/telefony-i-oznaczenia
// @version      2.7.0
// @description  Uzupełnia telefony gości w rezerwacjach z Booking.com w panelu IdoBooking. Dziennik diagnostyczny (Dziennik / menu Tampermonkey).
// @author       Damian Cisowski
// @match        https://*.idobooking.com/panel/*
// @match        https://admin.booking.com/*
// @match        https://account.booking.com/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_addValueChangeListener
// @grant        GM_openInTab
// @grant        GM_registerMenuCommand
// @grant        GM_setClipboard
// @grant        GM_info
// @run-at       document-idle
// @noframes
// @updateURL    https://raw.githubusercontent.com/Cisek25/telefony-i-oznaczenia/main/telefony-booking.user.js
// @downloadURL  https://raw.githubusercontent.com/Cisek25/telefony-i-oznaczenia/main/telefony-booking.user.js
// @supportURL   https://github.com/Cisek25/telefony-i-oznaczenia
// ==/UserScript==
// Źródło: jarvis/tools/visitbaltic-skrypty (nie edytuj tego pliku - zbuduj: node build.mjs).
// RODO: skrypt działa tylko w przeglądarce użytkownika, nie wysyła danych gości nigdzie poza panel IdoBooking
// i Extranet Booking.com; dziennik nie zawiera imion, nazwisk, telefonów ani e-maili.
(function (__gmSet) {
'use strict';
// ---- vb-dziennik.js ----
// Dziennik diagnostyczny „Telefony z Booking.com” (od 1.5.0).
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
      '=== Telefony z Booking.com - raport dziennika ===',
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
      + '<div class="h"><b>Dziennik - Telefony z Booking.com</b>'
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
    pill.title = err ? 'Wtyczka zapisała błąd - kliknij, aby zobaczyć dziennik' : 'Dziennik wtyczki Telefony z Booking.com';
    pill.querySelector('i').style.display = err ? 'inline-block' : 'none';
  }
  function mountPill() {
    if (pill || !document.body || !/\.idobooking\.com$/.test(location.hostname)) return;
    pill = document.createElement('button');
    pill.type = 'button';
    pill.setAttribute('aria-label', 'Dziennik wtyczki Telefony z Booking.com');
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
})(GM_setValue);
