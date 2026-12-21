---
id: HA-3.16
title: Sklep i kasa bez potknięć — wyszukiwanie, koszyk wszędzie, widoczne błędy na telefonie, spójne informacje o magazynie
status: todo
difficulty: XL
model: null
model_approved: null
effort: null
branch: null
due: null
depends_on: [HA-3.15]
blocked_by_questions: []
touches_db: true
touches_prod: false
pipe: null
conflicts_with: [HA-3.15, HA-3.17, HA-3.08]
pr: null
---

## Cel
Audyt HA-3.13 (`docs/audits/HA-3.13.md`, PR #87) przeszedł całą ścieżkę sklep → koszyk → kasa → P24 i nie znalazł blokera, ale klient potyka się na niej kilka razy: wyniki wyszukiwania są poza ekranem, „Koszyk” w kasie nic nie robi, na telefonie nie widać błędów, a koszyk podaje inną dostępność niż strona produktu. Do tego dochodzą drobniejsze usterki z deferred z tych samych ekranów. Sukces: ścieżka zakupu na 320–1920 px nie ma żadnego z problemów wymienionych niżej, a każdy jest przypięty testem albo zrzutem.

## Jak to ma wyglądać
Uzgodnione z tj 2026-12-21. Wygląd: istniejące komponenty i styl, każda widoczna zmiana na podglądzie u tj.
- **Wyszukiwanie (audyt 1):** po Enterze w nagłówku klient od razu widzi wyniki (strona przewija się do listy), a wpisana fraza zostaje widoczna w polu.
- **Koszyk wszędzie (audyt 2):** przycisk „Koszyk” otwiera szufladę na każdej stronie, na której jest widoczny: kasa, „Moje zamówienia”, strona zamówienia, strony firmowe. W kasie zmiana ilości lub usunięcie produktu od razu przelicza podsumowanie.
- **Błędy w kasie (audyt 3, 4):** po odrzuceniu zamówienia ekran przewija się do pierwszego błędnego pola, pole jest oznaczone, a komunikat stoi przy nim. Po „Złóż zamówienie” klient widzi stan „Tworzenie zamówienia…” zamiast stopki.
- **Ilość (audyt 18):** limit sztuk na pozycję jest widoczny już w koszyku; koszyk nie pozwala przekroczyć limitu, a komunikat kasy podaje nazwę produktu i limit.
- **Dane w kasie (audyt 19, 31, 28):** same spacje w imieniu, nazwisku, ulicy i mieście dają komunikat przy polu; pola mają rozsądny limit długości (w przeglądarce i na serwerze); odświeżenie kasy nie kasuje wpisanych danych.
- **Dostępność (audyt 10, deferred 2026-11-30 `source_warehouse`):** koszyk i kasa mówią to samo co strona produktu („W magazynie…”); napis „Zamówienie u dostawcy” tylko dla produktów, które rzeczywiście idą od dostawcy.
- **Strona produktu (audyt 16, deferred 2026-12-17 HA-3.09):** „Więcej z kategorii X” pokazuje produkty z kategorii X, a gdy ich nie ma, sekcji nie ma; produkt wymagający pozwolenia ma na stronie istniejącą informację „Wymaga pozwolenia” (tekst jak na kafelku).
- **Zasłanianie (audyt 9, 22, deferred 2026-12-17 HA-3.11):** baner testowy i przycisk „Koszyk” nie zasłaniają „Pokaż N produktów”, nazw produktów, przycisku zamówienia ani ostatnich linii stopki w żadnej części sklepu; prawa krawędź przycisku „Koszyk” nie wychodzi za ramkę strony.
- **Nagłówek na telefonie (deferred 2026-12-17 HA-3.09, `Nav.tsx`):** nagłówek ma właściwą wysokość od razu po wczytaniu, także gdy klient przewinął stronę przed załadowaniem skryptów.
- **Waluta (audyt 24):** ceny wszędzie zapisane tak samo („PLN”).

**Czego nie będzie:** zmiany ścieżki płatności i ekranów po P24 (HA-3.17), zmiany reguł odbioru osobistego, nowego wyglądu koszyka, poprawki uciętego napisu o koszyku mieszanym (tj 2026-12-21: zostaje).

**Moje założenia (zatwierdzone razem z planem):** limit sztuk zostaje 20; zapis waluty „PLN”, bo tak jest w większości miejsc.

## Zakres
- [ ] odczyt stanu bieżącego: każdy punkt z „Jak to ma wyglądać” odtworzony lokalnie (zrzut „przed”) albo oznaczony jako już działający, z dowodem; skąd sklep bierze `source_warehouse` (dziś NULL we wszystkich wierszach, `shopSync.ts`) i czy `cartAnalysis.ts` routuje po nim fulfillment
- [ ] wyszukiwanie: przewinięcie do wyników i fraza w polu (audyt 1)
- [ ] szuflada koszyka zamontowana raz dla całego serwisu, nie tylko w `SklepClient` i `ProductDetailClient` (audyt 2)
- [ ] kasa: przewinięcie do błędu, oznaczenie pola, stan „w toku”, walidacja spacji i długości po obu stronach, zachowanie danych formularza po odświeżeniu (audyt 3, 4, 19, 28, 31)
- [ ] limit ilości widoczny w koszyku i nazwany w komunikacie serwera (audyt 18)
- [ ] spójna dostępność: źródło magazynu w lustrze sklepu albo wyliczenie z danych, które są (audyt 10)
- [ ] „Więcej z kategorii” i informacja o pozwoleniu na stronie produktu (audyt 16, deferred HA-3.09)
- [ ] zasłanianie, krawędź „Koszyka”, nagłówek na telefonie, waluta (audyt 9, 22, 24, deferred HA-3.11 i HA-3.09)
- [ ] wpisy deferred, które zadanie zamyka, oznaczone „**zamknięte przez HA-3.16**”

## Gotowe, gdy
- **Wyszukiwanie i koszyk:** test Playwright (1440 i 390 px): po Enterze pierwsza karta wyniku jest w widoku i pole ma frazę; „Koszyk” otwiera szufladę w kasie, na `/konto/zamowienia` i na stronie firmowej, a zmiana ilości w kasie zmienia sumę — **jak sprawdzić:** nazwy testów + wynik; red proof: te same testy padają na `origin/main`
- **Błędy w kasie:** test na 390 px: kod `30001` i telefon `abc` → komunikat i pole w widoku, pole ma `aria-invalid`; po kliknięciu „Złóż zamówienie” w widoku jest „Tworzenie zamówienia…”; same spacje, 201+ znaków i 21 sztuk dostają komunikat z serwera także przy wysłaniu z pominięciem przeglądarki (żądanie z testu) — **jak sprawdzić:** nazwy testów + wynik; red proof dla walidacji serwera na `origin/main`
- **Dostępność:** produkt seedowy z magazynu Hydry ma w koszyku i kasie ten sam stan co na stronie produktu; produkt dostawcy ma „Zamówienie u dostawcy” — **jak sprawdzić:** test + wklejony SELECT z lokalnej bazy pokazujący źródło magazynu tych produktów
- **Strona produktu:** „Więcej z kategorii” zawiera tylko produkty tej kategorii, a przy braku nie renderuje się; produkt z pozwoleniem ma „Wymaga pozwolenia” — **jak sprawdzić:** test + zrzut
- **Zasłanianie i nagłówek:** skrypt na 320, 360, 375, 390, 414 px dla `/sklep`, kategorii, produktu i kasy: ani baner, ani „Koszyk” nie przykrywają wymienionych elementów; nagłówek po przewinięciu przed hydratacją ma wysokość „przewiniętą” — **jak sprawdzić:** wynik skryptu + zrzuty w `.playwright-mcp/`
- **Całość:** `npm run test:shop` zielone na torze, CI zielone, podgląd u tj — **jak sprawdzić:** podsumowanie testów, link CI, „widziałem” tj

## Poza zakresem
- ekrany po powrocie z P24, oczekiwanie na przelew, płatność według Regulaminu → HA-3.17
- wyszukiwanie wielu słów, bloki Nowości/Polecane, ukrycie hurtowni → HA-3.15
- strony firmowe, 404, cookies, fonty, drobny tekst → HA-3.18
- konto klienta → HA-3.19
- 10 wyłączonych reguł lint (w tym `CheckoutClient`, `SklepClient`, `Nav`) → HA-3.08; jeśli poprawka i tak dotyka tych linii, agent zostawia wyłączenie i odnotowuje to w raporcie
- waga 100 kg (audyt 15) → HA-3.08

## Bramki STOP
- zmiana sposobu ustalania magazynu, która zmienia trasę fulfillmentu w `cartAnalysis.ts` → bramka projektowa „zmiana tras fulfillmentu”; pokaż skutek po ludzku i czekaj
- nowa migracja: SQL na prod dla tj, „prod migration first, merge after”
- uruchomienie `/api/shop/sync` na prod, jeśli wypełnienie źródła magazynu tego wymaga
- STOP, podgląd: każda widoczna zmiana na działającym serwerze u tj

## Kontekst
- `docs/audits/HA-3.13.md` (gałąź `docs/ha-3.13-demo-audit`, PR #87) — kroki, zrzuty, szerokości
- `src/components/shop/CartDrawer.tsx`, `SklepClient.tsx`, `ProductDetailClient.tsx`, `CheckoutClient.tsx`, `src/components/Nav.tsx`
- `src/app/api/shop/checkout/route.ts`, `src/lib/shop/cartAnalysis.ts`, `src/lib/shop/shopSync.ts`
- `docs/deferred-tasks.md` — wpisy 2026-11-30 (HA-2.45, `source_warehouse`), 2026-12-17 (HA-3.09, HA-3.11)

## Decyzje techniczne
- 2026-12-21 · jedno duże zadanie zamiast kilku · tj chce jak najmniej, jak najszerszych zadań · odrzucono podział na wyszukiwanie / koszyk / kasę
- 2026-12-21 · kryteria zgrupowane po ekranach (6 bloków) · zadanie przekracza zwykłe ~6 kryteriów · odrzucono jedno kryterium na punkt audytu

## Notatki z realizacji
- 2026-12-21 tj: plan po audycie HA-3.13 zatwierdzony; ucięty napis o koszyku mieszanym zostaje bez zmian
