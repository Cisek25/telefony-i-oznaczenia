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

  // Wydruk list (/panel/reservations/print/...): zakres dat z adresu i wymiany do oznaczenia w wierszu.
  // section: 'in' = tabela przyjazdów, 'out' = tabela wyjazdów, null = obie strony wymiany.
  function printRange(path, today) {
    var f = String(path).match(/\/dateFrom\/(\d{4}-\d{2}-\d{2})/), t = String(path).match(/\/dateTo\/(\d{4}-\d{2}-\d{2})/);
    var from = f ? f[1] : today, to = t ? t[1] : from;
    return to < from ? { from: to, to: from } : { from: from, to: to };
  }
  function printSwaps(idx, rid, section, from, to) {
    return (idx[rid] || []).filter(function (s) { return (!section || s.kind === section) && s.day >= from && s.day <= to; });
  }

  // Kolory kafelków w kalendarzu: status -> wybór po klasach kafelka panelu (Tailwind) i domyślny ciemniejszy kolor.
  var TILES = [
    { key: 'oczekujaca', label: 'Oczekująca', sel: '[class~="bg-warning-pastel"][class~="border-warning/60"]', color: '#D9480F' },
    { key: 'przyjeta', label: 'Przyjęta', sel: '[class~="bg-success-pastel"][class~="border-success-dark/60"]', color: '#1B6E3C' },
    { key: 'trwajaca', label: 'Trwająca', sel: '[class~="bg-info-pastel"][class~="border-info/60"]', color: '#1D4FBF' },
    { key: 'zakonczona', label: 'Zakończona', sel: '[class~="bg-gray-100"][class~="border-gray-700/40"]', color: '#5F6672' },
    { key: 'anulowana', label: 'Anulowana', sel: '[class~="bg-danger-pastel"][class~="border-danger/60"]', color: '#C92A2A' },
    { key: 'nadmiarowa', label: 'Nadmiarowa', sel: '[class~="bg-danger/40"][class~="border-danger/40"]', color: '#8F1D1D' },
    { key: 'blokada', label: 'Blokada dostępności', sel: '[class~="bg-gray-300"][class~="border-dashed"]', color: '#8D939C' },
    { key: 'oferta', label: 'Oferta', sel: '[class~="bg-theme-pastel"][class~="border-theme"]', color: '#A16207' },
  ];
  var HEX_RE = /^#[0-9a-f]{6}$/i;
  // Kolor napisu na kafelku: biały na ciemnym tle, prawie czarny na jasnym (próg luminancji WCAG).
  function textOn(hex) {
    var c = [1, 3, 5].map(function (i) { var v = parseInt(hex.substr(i, 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    var L = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    return L > 0.36 ? '#1d2433' : '#ffffff';
  }
  // Arkusz dla kalendarza; działa tylko przy html[data-vb-kolory] (atrybut ustawia wtyczka na trasie kalendarza).
  function tileCss(colors) {
    return TILES.map(function (t) {
      var c = colors && HEX_RE.test(colors[t.key] || '') ? colors[t.key] : t.color, fg = textOn(c), s = 'html[data-vb-kolory] ' + t.sel;
      return s + '{background:' + c + '!important;background-image:none!important;border-color:' + c + '!important;color:' + fg + '!important;text-shadow:none!important}'
        // kropka płatności (pseudoelement z własnym tłem) dostaje obwódkę, żeby była widoczna na ciemnym kafelku
        + s + ' [class*="before:size-6"]::before{box-shadow:0 0 0 1.5px ' + fg + '}';
    }).join('\n');
  }

  return { printRange: printRange, printSwaps: printSwaps, TILES: TILES, textOn: textOn, tileCss: tileCss, noteLine: noteLine, noteWithCard: noteWithCard, todayPl: todayPl, hmMin: hmMin, toApiShape: toApiShape, dayView: dayView, nextArrival: nextArrival, swapIndex: swapIndex, fmtIn: fmtIn, fmtDur: fmtDur };
})();
