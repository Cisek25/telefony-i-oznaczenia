// Wygenerowane z tools/rozliczenia-klient/src/sprzatanie.js przez build.mjs - nie edytuj recznie.
var VBPlan = (function () {
const DAY = 864e5;
const d10 = (s) => String(s || '').slice(0, 10);
const addDays = (s, n) => new Date(Date.parse(d10(s) + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(d10(b) + 'T00:00:00Z') - Date.parse(d10(a) + 'T00:00:00Z')) / DAY);
const DEFAULT_SETTINGS = { wyjazd: '11:00', przyjazd: '15:00', stawki: '1-2:70, 3:90, 4:110, 5:130, 6-:150', lokaleStawki: {}, dostawka: 0,
  tryb: 'lokal', kategorie: { A: 30, B: 33, C: 35 }, niedziela: 5,
  testowy: true };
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
