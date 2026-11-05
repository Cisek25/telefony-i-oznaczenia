// Ciemniejsze kolory kafelków w kalendarzu panelu IdoBooking (/panel/app/calendar), z wyłącznikiem i własną paletą
// per status (Przyjęta, Oczekująca, Trwająca…). Ustawienia zapisują się w przeglądarce na stałe (chrome.storage).
// Kafelki rozpoznajemy po klasach panelu, więc wtyczka nie zmienia danych - tylko wygląd.
(function () {
  'use strict';
  if (window.__vbKolory) return;
  window.__vbKolory = true;

  var CAL_RE = /^\/panel\/app\/calendar/;
  var SKEY = 'vbKolory';
  var ext = typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id ? chrome : null;
  var settings = { on: true, colors: {} };
  var open = false;

  function load() {
    return new Promise(function (ok) {
      if (ext && ext.storage) ext.storage.local.get(SKEY, function (v) { ok(v[SKEY] || {}); });
      else { try { ok(JSON.parse(localStorage.getItem(SKEY) || '{}')); } catch (e) { ok({}); } }
    }).then(function (v) { settings = Object.assign(settings, v); });
  }
  function save() {
    var o = {}; o[SKEY] = settings;
    if (ext && ext.storage) ext.storage.local.set(o); else localStorage.setItem(SKEY, JSON.stringify(settings));
  }

  var style = document.createElement('style');
  style.id = 'vb-kolory-css';
  function applyCss() {
    style.textContent = VBLogic.tileCss(settings.colors);
    if (!style.isConnected) (document.head || document.documentElement).appendChild(style);
  }
  function applyRoute() {
    var on = CAL_RE.test(location.pathname);
    if (on && settings.on) document.documentElement.setAttribute('data-vb-kolory', '');
    else document.documentElement.removeAttribute('data-vb-kolory');
    if (on && !host.isConnected) document.body.appendChild(host);
    if (!on && host.isConnected) host.remove();
  }

  // ---------- przycisk i panel (shadow DOM - style panelu go nie ruszają) ----------
  var host = document.createElement('div');
  host.id = 'vb-kolory';
  var root = host.attachShadow({ mode: 'open' });
  var CSS = ':host{all:initial;position:fixed;left:16px;bottom:16px;z-index:2147483000;font:13px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1d2433}'
    + 'button,input{font:inherit}'
    + '.fab{border:1px solid #d0d5dd;background:#fff;border-radius:999px;padding:7px 14px;cursor:pointer;box-shadow:0 2px 8px rgba(16,24,40,.12);display:flex;gap:8px;align-items:center}'
    + '.dots{display:flex;gap:3px}.dots i{width:10px;height:10px;border-radius:50%;display:block}'
    + '.box{position:absolute;left:0;bottom:46px;width:290px;background:#fff;border:1px solid #e3e6ec;border-radius:12px;box-shadow:0 8px 24px rgba(16,24,40,.16);padding:12px 14px}'
    + 'h3{margin:0 0 8px;font-size:14px}.row{display:flex;align-items:center;gap:10px;padding:4px 0}.row span{flex:1}'
    + 'input[type=color]{width:42px;height:26px;padding:0;border:1px solid #d0d5dd;border-radius:6px;background:#fff;cursor:pointer}'
    + '.sw{width:70px;height:22px;border-radius:5px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700}'
    + '.ft{display:flex;justify-content:space-between;align-items:center;margin-top:10px;padding-top:10px;border-top:1px solid #eef0f4}'
    + '.btn{border:1px solid #d0d5dd;background:#fff;border-radius:8px;padding:4px 10px;cursor:pointer;color:#344054}.btn:hover{background:#f5f6f8}'
    + '.muted{color:#667085;font-size:12px}label{display:flex;gap:8px;align-items:center;cursor:pointer;font-weight:600}';
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var colorOf = function (t) { return /^#[0-9a-f]{6}$/i.test(settings.colors[t.key] || '') ? settings.colors[t.key] : t.color; };

  function render() {
    var T = VBLogic.TILES;
    var h = '<style>' + CSS + '</style><button class="fab" data-a="open" title="Kolory kafelków w kalendarzu"><span class="dots">'
      + T.slice(0, 4).map(function (t) { return '<i style="background:' + (settings.on ? colorOf(t) : '#d0d5dd') + '"></i>'; }).join('') + '</span>Kolory</button>';
    if (open) {
      h += '<div class="box"><h3>Kolory kalendarza</h3>'
        + '<label><input type="checkbox" data-a="on"' + (settings.on ? ' checked' : '') + '> Ciemniejsze kolory kafelków</label>'
        + '<div class="muted" style="margin:2px 0 8px">Odznacz, żeby wrócić do kolorów IdoBooking.</div>';
      T.forEach(function (t) {
        var c = colorOf(t);
        h += '<div class="row"><span>' + esc(t.label) + '</span><span class="sw" style="flex:none;background:' + c + ';color:' + VBLogic.textOn(c) + '">Gość</span>'
          + '<input type="color" data-k="' + t.key + '" value="' + c.toLowerCase() + '"' + (settings.on ? '' : ' disabled') + ' title="Zmień kolor: ' + esc(t.label) + '"></div>';
      });
      h += '<div class="ft"><button class="btn" data-a="reset">Przywróć domyślne</button><button class="btn" data-a="close">Zamknij</button></div></div>';
    }
    root.innerHTML = h;
    root.querySelectorAll('[data-a]').forEach(function (el) {
      var a = el.dataset.a;
      if (a === 'on') el.addEventListener('change', function () { settings.on = el.checked; save(); applyRoute(); render(); });
      else el.addEventListener('click', function () {
        if (a === 'open') open = !open;
        else if (a === 'close') open = false;
        else if (a === 'reset') { settings.colors = {}; save(); applyCss(); }
        render();
      });
    });
    root.querySelectorAll('input[type=color]').forEach(function (el) {
      el.addEventListener('input', function () { settings.colors[el.dataset.k] = el.value; applyCss(); });
      el.addEventListener('change', function () { settings.colors[el.dataset.k] = el.value; save(); applyCss(); render(); });
    });
  }

  // zmiana ustawień w innej karcie panelu
  if (ext && ext.storage && ext.storage.onChanged) ext.storage.onChanged.addListener(function (ch) {
    if (ch[SKEY]) { settings = Object.assign({ on: true, colors: {} }, ch[SKEY].newValue || {}); applyCss(); applyRoute(); render(); }
  });

  load().then(function () {
    applyCss(); render(); applyRoute();
    // panel to aplikacja jednostronicowa - trasa zmienia się bez przeładowania
    var last = location.pathname;
    setInterval(function () { if (location.pathname !== last) { last = location.pathname; applyRoute(); } }, 700);
  });
})();
