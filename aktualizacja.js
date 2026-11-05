// Okienko rozszerzenia: stan aktualizacji (wersja zainstalowana vs. w repozytorium) i przycisk „Sprawdź teraz”.
(function () {
  var ZIP = 'https://github.com/Cisek25/telefony-i-oznaczenia/releases/latest/download/telefony-i-oznaczenia.zip';
  var box = document.getElementById('upd');
  var esc = function (v) { return String(v).replace(/[^0-9.]/g, ''); }; // wersja to tylko cyfry i kropki
  function show(i) {
    var mine = chrome.runtime.getManifest().version;
    if (i && i.newer) {
      box.className = 'upd new';
      box.innerHTML = '<b>Dostępna nowa wersja ' + esc(i.latest) + '</b> (masz ' + esc(mine) + ').'
        + '<ol><li><a href="' + ZIP + '" target="_blank">Pobierz ZIP</a> i rozpakuj go do <b>tego samego folderu</b>, z którego wtyczka jest załadowana (zastąp pliki).</li>'
        + '<li>Wejdź w <b>chrome://extensions</b> i przy „Telefony i oznaczenia” kliknij strzałkę <b>Odśwież</b>.</li>'
        + '<li>Przeładuj kartę panelu.</li></ol>';
    } else {
      box.className = 'upd';
      box.textContent = i && i.error ? 'Nie udało się sprawdzić aktualizacji (' + i.error + ').'
        : 'Masz najnowszą wersję' + (i && i.checkedAt ? ' (sprawdzono ' + new Date(i.checkedAt).toLocaleString('pl-PL') + ').' : '.');
    }
    var b = document.createElement('button');
    b.textContent = 'Sprawdź teraz';
    b.addEventListener('click', function () { b.disabled = true; b.textContent = 'Sprawdzam…'; chrome.runtime.sendMessage({ type: 'vb-aktualizacja' }, show); });
    box.appendChild(b);
  }
  chrome.storage.local.get('vbAktualizacja', function (v) { show(v.vbAktualizacja); });
})();
