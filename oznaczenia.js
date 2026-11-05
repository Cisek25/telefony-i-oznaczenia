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
    + '.bar{display:flex;flex-direction:column;align-items:center;min-width:120px;color:#b54708;font-weight:600;font-size:12px}'
    + '.bar i{display:block;width:100%;height:4px;border-radius:2px;background:linear-gradient(90deg,#f79009,#12b76a);margin-top:3px}'
    + '.bar.tight{color:#b42318}.bar.tight i{background:#f04438}'
    + '.list{display:flex;flex-wrap:wrap;gap:6px}.it{border:1px solid #e3e6ec;border-radius:8px;padding:4px 9px;background:#fcfcfd}'
    + 'a{color:#155eef;text-decoration:none}a:hover{text-decoration:underline}'
    + '.k{display:inline-block;margin-left:6px;padding:0 7px;border-radius:999px;font-size:12px;font-weight:700}'
    + '.k.y{background:#e7f6ec;color:#067647}.k.n{background:#f2f4f7;color:#667085}.k.x{background:#fef3f2;color:#b42318}'
    + '.set{padding:10px 14px;border-top:1px solid #eef0f4;display:flex;flex-wrap:wrap;gap:8px;align-items:center}.set input{border:1px solid #d0d5dd;border-radius:8px;padding:3px 8px;min-width:240px}.set input[type=checkbox]{min-width:0;padding:0;vertical-align:middle}'
    + '@media (max-width:900px){.sw-card{grid-template-columns:1fr 1fr}.sw-card .pl{grid-column:1/-1}.bar{grid-column:1/-1;order:3}}';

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
        var tight = s.oknoMin != null && s.oknoMin < 240;
        h += '<div class="sw-card"><div class="pl">' + esc(s.place) + '</div>'
          + '<div class="end"><small>wyjazd</small><span class="t">' + esc(s.wyjazd) + '</span><small>' + rezLink(s.out) + (s.osobyOut ? ' · ' + osob(s.osobyOut) : '') + '</small></div>'
          + '<div class="bar' + (tight ? ' tight' : '') + '">' + (s.oknoMin == null ? 'okno ?' : esc(VBLogic.fmtDur(Math.max(0, s.oknoMin))) + ' na sprzątanie') + '<i></i></div>'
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
