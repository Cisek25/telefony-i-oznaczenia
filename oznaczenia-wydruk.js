// Wymiany na wydruku list panelu IdoBooking (Rezerwacje → Drukowanie list → /panel/reservations/print/...):
// wiersz rezerwacji, która tego dnia w tym samym lokalu wyjeżdża lub przyjeżdża po innych gościach, dostaje
// czerwony wykrzyknik przy ID (na papierze też). Przycisk „Drukuj czarno-białe” drukuje w skali szarości.
// Dane: GraphQL panelu (sesja użytkownika), tylko numery rezerwacji, lokale i daty - bez danych gości.
(function () {
  'use strict';
  if (window.__vbWydruk || !/^\/panel\/reservations\/print\//.test(location.pathname)) return;
  window.__vbWydruk = true;

  var STATUSES = ['accepted', 'in_progress', 'completed', 'waiting'];
  var Q = 'query q($p:Int,$st:[ReservationStatus!],$df:[DateFilter!]){ reservationGate { reservationList(page:$p, itemsPerPage:100, reservationStatus:$st, dateFilterList:$df, offerFilter: only_reservations) {'
    + ' id dateFrom dateTo arrivalHour departureHour status reservationItemList { objectItemId objectId adultCount bigChildCount smallChildCount } objectList { id nameInPanel } }'
    + ' pageInfo { pageCount } } }';
  function gq(variables) {
    return fetch('/panel/graph-query/queryEntry', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: Q, variables: variables }) })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) { if (j.errors) throw new Error(j.errors.map(function (e) { return e.message; }).join('; ')); return j.data.reservationGate; });
  }
  function load(from, to) {
    var all = [];
    var page = function (p) {
      return gq({ p: p, st: STATUSES, df: [{ dateFrom: from, dateTo: to, type: 'period' }] }).then(function (g) {
        all = all.concat(g.reservationList);
        return p < g.pageInfo.pageCount && p < 30 ? page(p + 1) : all;
      });
    };
    return page(1);
  }

  var CSS = ''
    + '.vb-wy-x{display:inline-block;min-width:18px;height:18px;margin-right:5px;border-radius:50%;background:#d92d20;color:#fff;font:700 13px/18px Arial,sans-serif;text-align:center;vertical-align:middle;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
    + '.vb-wy-bar{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;margin:6px 0 10px;color:#475467;font:13px/1.4 Arial,sans-serif}'
    + '.vb-wy-bar button{border:1px solid #98a2b3;background:#fff;border-radius:6px;padding:4px 10px;font:inherit;color:#1d2433;cursor:pointer}'
    + '.vb-wy-bar button:hover{background:#f2f4f7}'
    + '@media print{.vb-wy-bar{display:none!important}html.vb-bw body{filter:grayscale(1)}html.vb-bw .vb-wy-x{background:#000!important}}';
  // Druk czarno-biały: na czas drukowania cała strona w skali szarości, wykrzyknik czarny.
  function printBw() {
    document.documentElement.classList.add('vb-bw');
    var off = function () { document.documentElement.classList.remove('vb-bw'); window.removeEventListener('afterprint', off); };
    window.addEventListener('afterprint', off);
    window.print();
  }
  var pl = function (iso) { var p = iso.split('-'); return p[2] + '.' + p[1]; };

  function sectionOf(table) {
    // Nagłówek nad tabelą: „Nadchodzące przyjazdy …” albo „Nadchodzące wyjazdy …”.
    var before = [].filter.call(document.querySelectorAll('h1,h2,h3'), function (h) { return h.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING; });
    var t = before.length ? before[before.length - 1].textContent.toLowerCase() : '';
    return t.indexOf('przyjazd') >= 0 ? 'in' : t.indexOf('wyjazd') >= 0 ? 'out' : null;
  }

  // Pasek nad tabelą tylko na ekranie (nie drukuje się): opis wykrzyknika i przycisk druku czarno-białego.
  function bar(table, text, withButton) {
    var d = document.createElement('div');
    d.className = 'vb-wy-bar';
    if (withButton) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = 'Drukuj czarno-białe';
      b.addEventListener('click', printBw);
      d.appendChild(b);
    }
    var s = document.createElement('span'); s.textContent = text; d.appendChild(s);
    table.parentNode.insertBefore(d, table);
  }

  function run() {
    var tables = [].filter.call(document.querySelectorAll('table'), function (t) {
      return [].some.call(t.querySelectorAll('th'), function (th) { return th.textContent.trim() === 'ID'; });
    });
    if (!tables.length) return;
    var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    var r = VBLogic.printRange(location.pathname, VBLogic.todayPl());
    load(r.from, r.to).then(function (raw) {
      var idx = VBLogic.swapIndex(VBLogic.toApiShape(raw), r.from, r.to);
      tables.forEach(function (t, i) {
        var sec = sectionOf(t);
        var iId = [].map.call(t.querySelectorAll('th'), function (th) { return th.textContent.trim(); }).indexOf('ID');
        var n = 0;
        t.querySelectorAll('tbody tr').forEach(function (tr) {
          var td = tr.children[iId], m = td && td.textContent.match(/\d+/);
          if (!m) return;
          var sw = VBLogic.printSwaps(idx, Number(m[0]), sec, r.from, r.to);
          if (!sw.length) return;
          n++;
          var x = document.createElement('span'); x.className = 'vb-wy-x'; x.textContent = '!';
          x.title = sw.map(function (s) { return 'Wymiana ' + pl(s.day) + (s.kind === 'out' ? ': po wyjeździe przyjeżdżają kolejni goście' : ': przyjazd po wyjeździe poprzednich gości'); }).join('\n');
          td.insertBefore(x, td.firstChild);
        });
        bar(t, n ? '! = wymiana (tego dnia w tym samym lokalu wyjazd i przyjazd): ' + n : 'Brak wymian w tym zestawieniu.', i === 0);
      });
    }).catch(function (e) { bar(tables[0], 'Nie udało się sprawdzić wymian: ' + e.message, true); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
