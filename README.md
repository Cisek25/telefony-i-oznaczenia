# Telefony i oznaczenia dla IdoBooking

Skrypt do panelu IdoBooking (Tampermonkey):

- **Telefony gości z Booking.com** w rezerwacjach (słuchawka w prawym dolnym rogu listy rezerwacji),
- **Plan dnia** na liście rezerwacji: wymiany (wyjazd i przyjazd w tym samym lokalu), najbliższy przyjazd, karty meldunkowe,
- **Listy obsługi do druku** (Rezerwacje → Drukowanie list): wymiany, płatności, karty meldunkowe,
- **Kalendarz**: własne kolory statusów (przycisk „Kolory”),
- **Dziennik** (od 1.5.0): każdy krok i błąd z godziną; mały przycisk „Dziennik” w oknie słuchawki (lista rezerwacji)
  albo menu Tampermonkey → „Pokaż dziennik (logi)”. „Kopiuj raport” kopiuje go do wysłania e-mailem.

Działa tylko w przeglądarce osoby z obsługi, na jej sesji panelu i Extranetu Booking.com.
Nie wysyła danych gości nigdzie poza panel IdoBooking. Dziennik nie zawiera imion, nazwisk, telefonów ani e-maili.

## Instalacja (raz)

1. Zainstaluj w Chrome rozszerzenie **Tampermonkey** z Chrome Web Store.
2. Chrome → `chrome://extensions` → Tampermonkey → **Szczegóły** → włącz **„Zezwalaj na skrypty użytkownika”**
   (w starszym Chrome zamiast tego: **Tryb dewelopera** w prawym górnym rogu).
3. Usuń stare rozszerzenie „Telefony i oznaczenia”, jeśli jest (inaczej telefony będą uzupełniane podwójnie).
4. Otwórz [telefony-i-oznaczenia.user.js](https://raw.githubusercontent.com/Cisek25/telefony-i-oznaczenia/main/telefony-i-oznaczenia.user.js)
   i kliknij **Zainstaluj**.

## Aktualizacje

Same: Tampermonkey sprawdza nową wersję w tym repozytorium. Od razu: ikona Tampermonkey → Narzędzia →
„Sprawdź aktualizacje skryptów użytkownika” albo ponownie link z punktu 4.

Stare rozszerzenie Chrome (ZIP, do 1.4.x) nie jest już rozwijane.

## Wersja tylko z telefonami

[telefony-booking.user.js](https://raw.githubusercontent.com/Cisek25/telefony-i-oznaczenia/main/telefony-booking.user.js)
(od 2.7.0) - sama słuchawka z telefonami gości z Booking.com i Dziennik, bez planu dnia, list i kolorów.
Instalacja jak wyżej; w punkcie 3 usuń stare rozszerzenie „Telefony gości z Booking.com” (ZIP, do 2.6.0).
Nie instaluj obu skryptów naraz.
