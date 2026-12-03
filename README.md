# Zolf Mods Grab To Pan

Version 1.6.0

Przytrzymaj wybrany klawisz (domyślnie Alt) + lewy przycisk myszy i przeciągnij, aby przesuwać stronę ("złap i przesuń").

## Co naprawiono względem 1.5.0

- Nasłuchiwanie było podpięte do `content`/`document` w momencie startu frame scriptu (zwykle puste `about:blank`). Po przejściu na prawdziwą stronę listenery znikały. Teraz są podpięte do samej ramki karty i przetrwają nawigację.
- Klawisz modyfikujący jest odczytywany bezpośrednio ze zdarzenia myszy (`altKey`/`ctrlKey`/`shiftKey`), więc nie ma już "zawieszonego" stanu po Alt+Tab.
- Nowe karty dostają aktualne ustawienia (handshake), a nie tylko domyślne.
- Kursor "łapki" przez arkusz stylów agenta (nie blokuje go CSP strony).
- Po przeciągnięciu nie odpala się przypadkowy klik na stronie.
- Przewijanie natychmiastowe (bez opóźnienia przy `scroll-behavior: smooth`).

## Instalacja

1. Podmień pliki moda (lub zainstaluj ponownie przez Sine).
2. Całkowicie zrestartuj Zen.
3. Otwórz zwykłą stronę, przytrzymaj Alt i przeciągnij lewym przyciskiem.

## Diagnostyka

Konsola przeglądarki (`Ctrl+Shift+J`):

```js
ZolfGrabToPanDebug.status()
```

`frameScriptLoaded: true` oraz `stats.contentReady > 0` oznaczają, że skrypt działa w kartach. `stats.panStarted` rośnie przy udanym chwyceniu strony, `stats.errors` powinno być 0.

## Uwagi

- Linux: wiele menedżerów okien przechwytuje Alt+przeciągnięcie. Wybierz wtedy Ctrl, Shift lub Space.
- Przy ustawieniu "Ignore interactive elements" linki, przyciski itp. nie są łapane (Alt+klik na linku w Firefoksie pobiera plik).
- Nie działa na stronach `about:` i w osadzonych ramkach z innej domeny.
