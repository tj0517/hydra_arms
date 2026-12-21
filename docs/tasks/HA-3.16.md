---
id: HA-3.16
title: Sklep i kasa bez potknięć — wyszukiwanie, koszyk wszędzie, widoczne błędy na telefonie, spójne informacje o magazynie
status: done
difficulty: XL
model: claude-fable-5-2
model_approved: fable by tj 2026-12-21
effort: xhigh
branch: feat/ha-3.16-shop-checkout-flow
due: null
depends_on: [HA-3.15]
blocked_by_questions: []
touches_db: true
touches_prod: false
pipe: A
conflicts_with: [HA-3.15, HA-3.17, HA-3.08]
pr: 93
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
- **Waluta (audyt 24):** ceny wszędzie zapisane tak samo („PLN”).

**Czego nie będzie:** zmiany ścieżki płatności i ekranów po P24 (HA-3.17), zmiany reguł odbioru osobistego, nowego wyglądu koszyka, poprawki uciętego napisu o koszyku mieszanym (tj 2026-12-21: zostaje — **zmienione** w review rundzie 1, tj 2026-12-21: napis odbioru osobistego, także o koszyku mieszanym, pokazywany w całości, patrz notatki).

**Moje założenia (zatwierdzone razem z planem):** limit sztuk zostaje 20; zapis waluty „PLN”, bo tak jest w większości miejsc.

## Zakres
- [x] odczyt stanu bieżącego: każdy punkt z „Jak to ma wyglądać” odtworzony lokalnie (zrzut „przed”) albo oznaczony jako już działający, z dowodem; skąd sklep bierze `source_warehouse` (dziś NULL we wszystkich wierszach, `shopSync.ts`) i czy `cartAnalysis.ts` routuje po nim fulfillment
- [x] wyszukiwanie: przewinięcie do wyników i fraza w polu (audyt 1)
- [x] szuflada koszyka zamontowana raz dla całego serwisu, nie tylko w `SklepClient` i `ProductDetailClient` (audyt 2)
- [x] kasa: przewinięcie do błędu, oznaczenie pola, stan „w toku”, walidacja spacji i długości po obu stronach, zachowanie danych formularza po odświeżeniu (audyt 3, 4, 19, 28, 31)
- [x] limit ilości widoczny w koszyku i nazwany w komunikacie serwera (audyt 18)
- [x] spójna dostępność: źródło magazynu w lustrze sklepu albo wyliczenie z danych, które są (audyt 10)
- [x] „Więcej z kategorii” i informacja o pozwoleniu na stronie produktu (audyt 16, deferred HA-3.09)
- [x] zasłanianie, krawędź „Koszyka”, waluta (audyt 9, 22, 24, deferred HA-3.11)
- [x] wpisy deferred, które zadanie zamyka, oznaczone „**zamknięte przez HA-3.16**”

## Gotowe, gdy
- **Wyszukiwanie i koszyk:** test Playwright (1440 i 390 px): po Enterze pierwsza karta wyniku jest w widoku i pole ma frazę; „Koszyk” otwiera szufladę w kasie, na `/konto/zamowienia` i na stronie firmowej, a zmiana ilości w kasie zmienia sumę — **jak sprawdzić:** nazwy testów + wynik; red proof: te same testy padają na `origin/main`
- **Błędy w kasie:** test na 390 px: kod `30001` i telefon `abc` → komunikat i pole w widoku, pole ma `aria-invalid`; po kliknięciu „Złóż zamówienie” w widoku jest „Tworzenie zamówienia…”; same spacje, 201+ znaków i 21 sztuk dostają komunikat z serwera także przy wysłaniu z pominięciem przeglądarki (żądanie z testu) — **jak sprawdzić:** nazwy testów + wynik; red proof dla walidacji serwera na `origin/main`
- **Dostępność:** produkt seedowy z magazynu Hydry ma w koszyku i kasie ten sam stan co na stronie produktu; produkt dostawcy ma „Zamówienie u dostawcy” — **jak sprawdzić:** test + wklejony SELECT z lokalnej bazy pokazujący źródło magazynu tych produktów
- **Strona produktu:** „Więcej z kategorii” zawiera tylko produkty tej kategorii, a przy braku nie renderuje się; produkt z pozwoleniem ma „Wymaga pozwolenia” — **jak sprawdzić:** test + zrzut
- **Zasłanianie:** skrypt na 320, 360, 375, 390, 414 px dla `/sklep`, kategorii, produktu i kasy: ani baner, ani „Koszyk” nie przykrywają wymienionych elementów — **jak sprawdzić:** wynik skryptu + zrzuty w `.playwright-mcp/`
- **Całość:** `npm run test:shop` zielone na torze, CI zielone, podgląd u tj — **jak sprawdzić:** podsumowanie testów, link CI, „widziałem” tj

## Poza zakresem
- ekrany po powrocie z P24, oczekiwanie na przelew, płatność według Regulaminu → HA-3.17
- wyszukiwanie wielu słów, bloki Nowości/Polecane, ukrycie hurtowni → HA-3.15
- strony firmowe, 404, cookies, fonty, drobny tekst, nagłówek (`Nav.tsx`) → HA-3.18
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
- `src/components/shop/CartDrawer.tsx`, `SklepClient.tsx`, `ProductDetailClient.tsx`, `CheckoutClient.tsx`
- `src/app/api/shop/checkout/route.ts`, `src/lib/shop/cartAnalysis.ts`, `src/lib/shop/shopSync.ts`
- `docs/deferred-tasks.md` — wpisy 2026-11-30 (HA-2.45, `source_warehouse`), 2026-12-17 (HA-3.09, HA-3.11)

## Decyzje techniczne
- 2026-12-21 · jedno duże zadanie zamiast kilku · tj chce jak najmniej, jak najszerszych zadań · odrzucono podział na wyszukiwanie / koszyk / kasę
- 2026-12-21 · pipeline A z HA-3.17 i HA-3.08 (wspólne pliki kasy i listy); nagłówek (`Nav.tsx`) przeniesiony do HA-3.18, żeby 3.16 i 3.18 szły równolegle · odrzucono wspólny pipeline dla 3.16 i 3.18
- 2026-12-21 · kryteria zgrupowane po ekranach (6 bloków) · zadanie przekracza zwykłe ~6 kryteriów · odrzucono jedno kryterium na punkt audytu
- 2026-12-21 · reguła „własny magazyn” bez zmian (`source_warehouse = 'own'`, wszystko inne = dostawca), wydzielona do `isOwnStock()` w `cartAnalysis.ts` i użyta także na stronie produktu · trasy fulfillmentu zostają takie same (test jednostkowy „routes unchanged”), a strona produktu, koszyk i kasa czytają jedną regułę · odrzucono wyliczanie magazynu z prefiksu SKU, migrację wypełniającą kolumnę i synchronizację na prod
- 2026-12-21 · napis dostawcy na stronie produktu składany ze słów koszyka (`SOURCED_NAME`, `SOURCED_TIMING`): „ZAMÓWIENIE U DOSTAWCY · N SZT. · DŁUŻSZY CZAS REALIZACJI”, żółta kropka jak w koszyku · decyzja tj „wszędzie u dostawcy”; jeden zapis słów w kodzie · odrzucono osobny tekst na stronie produktu
- 2026-12-21 · reguły danych kasy w jednym module `src/lib/shop/checkoutValidation.ts`, używanym przez formularz i przez `/api/shop/checkout` · te same reguły i komunikaty po obu stronach, rozstrzyga serwer · odrzucono osobne reguły w przeglądarce
- 2026-12-21 · limity długości: imię 75, nazwisko 80, email 150, telefon 20, ulica 150, miasto 100, kod 10 · mieszczą się w polach zamówienia BaseLinkera (imię+nazwisko 156, adres 156, miasto 100, email 150) · odrzucono jeden limit 200 dla wszystkich pól (zamówienie nie weszłoby do BaseLinkera)
- 2026-12-21 · serwer zapisuje tylko 7 znanych pól adresu, przycięte ze spacji · do bazy i BaseLinkera nie trafia nic spoza formularza · odrzucono zapis treści żądania bez zmian
- 2026-12-21 · limit 20 szt. liczony na produkt (suma wszystkich linii żądania), komunikat z nazwą produktu; koszyk przycina też zapisane wcześniej ilości · dwie linie tego samego produktu nie obchodzą limitu · odrzucono limit na linię
- 2026-12-21 · szuflada koszyka montowana raz w układzie `(main)`; zamknięta ma `inert`, a blokadę przewijania strony zakłada tylko na czas otwarcia · „Koszyk” działa na każdej stronie, zamknięta szuflada nie łapie fokusu ani nie zdejmuje cudzej blokady przewijania · odrzucono montowanie osobno na każdej stronie
- 2026-12-21 · wyszukiwanie prowadzi do `/sklep?q=…#wyniki`, a formularze mają `action="/sklep#wyniki"` · lista jest w widoku także wtedy, gdy klient naciśnie Enter, zanim załadują się skrypty · odrzucono przewijanie skryptem po nawigacji
- 2026-12-21 · pola wyszukiwania w nagłówku stoją poza `Suspense`; frazę z adresu czyta osobny, niewidoczny komponent (`HeaderSearch.tsx`, bez zmian w `Nav.tsx`) · pole nie jest podmieniane w trakcie ładowania strony (pierwsza wersja gubiła wpisany tekst) · odrzucono `useSearchParams` w samym polu
- 2026-12-21 · dane kasy w `sessionStorage` (`hydra-checkout-form`): pola, sposób dostawy, paczkomat; bez zgód; czyszczone po złożeniu zamówienia · tylko ta karta przeglądarki, nic w cookies, adresie ani logach · odrzucono `localStorage`
- 2026-12-21 · dane z konta uzupełniają tylko puste pola kasy · nie nadpisują tego, co klient wpisał albo co wróciło po odświeżeniu · odrzucono nadpisywanie całego formularza
- 2026-12-21 · puste wymagane pola nadal zatrzymuje przeglądarka (jej własny dymek); komunikaty przy polu dotyczą spacji, formatu, długości i odmowy serwera · zachowanie sprzed zadania, poza listą uzgodnionych zmian · odrzucono `noValidate` z własnymi komunikatami dla wszystkiego (wpis w deferred) — *zastąpione w review rundzie 1, niżej*
- 2026-12-21 · „Więcej z kategorii” bez dobierania produktów z innych kategorii · sekcja pokazuje tylko kategorię z nagłówka, a gdy nie ma czego pokazać — znika · odrzucono dopełnianie do 4 produktów
- 2026-12-21 · wolne miejsce pod stopką na każdej stronie `/sklep*`; „Koszyk” na linii ramki od 1024 px; odstęp na dole arkuszy „Filtry” i „Sortuj”, gdy pasek trybu testowego jest włączony (`TestModeContext`) · nic nie zostaje pod paskiem ani pod „Koszykiem” · odrzucono podniesienie arkuszy ponad pasek
- 2026-12-21 · testy „zalogowanego klienta” logują się na konto A z seeda HA-3.19 (`konto-a@example.com`) i nie zakładają konta · lokalny serwer logowania (Supabase CLI 2.75.0, ten sam w CI) odrzuca klucz service-role w API administracyjnym (`403 bad_jwt`), a od HA-3.19 rejestracja wymaga maila potwierdzającego; konto z seeda jest potwierdzone i nie wymaga sprzątania · odrzucono `auth.admin.createUser` i rejestrację z testu (odstępstwo od brzmienia kryterium „konto założone z testu kluczem service-role”, opisane w raporcie)
- 2026-12-21 · pomiar zasłaniania (`tests/shop/shop-covering.spec.ts`): każdy tekst, pole i przycisk musi mieć pozycję przewinięcia, w której jest cały na ekranie i nie przecina go ani pasek, ani „Koszyk” (prostokąty, krok 40 px, po ustaleniu się wysokości strony); elementy nigdy nierysowane (celownik w banerze, widoczny tylko pod myszą) nie są liczone · ta sama metoda co w HA-3.11 · odrzucono porównywanie obrazów
- 2026-12-21 · po scaleniu `main` (HA-3.18, PR #92) nowe napisy tego zadania używają `font-mono` i 12 px · zgodność z konwencją wprowadzoną równolegle; w 4 plikach z konfliktem zachowane obie strony · odrzucono 9–10 px z pierwszej wersji
- 2026-12-21 · w koszyku nowy układ napisu o dostępności (nazwa zawijana, czas pod nią) tylko dla tras wysyłkowych; wiersz odbioru osobistego bez zmian · decyzja tj dotyczyła napisu o dostępności, a napis o koszyku mieszanym „zostaje” · odrzucono jeden układ dla wszystkich wierszy — *zastąpione w review rundzie 1, niżej*
- 2026-12-21 · pole wyszukiwania (`SearchSuggest.tsx`) przejmuje tekst wpisany, zanim załadowały się skrypty strony, a Enter wysyła to, co widać w polu · bez tego Enter po szybkim starcie nie robił nic (pole pokazywało frazę, stan komponentu był pusty) — wykryte przez chwiejny przebieg własnego testu, odtworzone 4/4 · odrzucono samo wydłużenie czekania w teście
- 2026-12-21 · (review runda 1) jeden układ wiersza dostępności w szufladzie dla wszystkich tras: pełny napis zawijany, czas realizacji pod nim — odbiór osobisty i koszyk mieszany też · decyzja tj w review („pełny tekst w kilku liniach, jak wiersz dostawcy”) · odrzucono osobny wiersz dla odbioru
- 2026-12-21 · (review runda 1) formularz kasy z `noValidate`; puste wymagane pola obsługuje ta sama walidacja co resztę (`validateShipping`), `required` zostaje na polach (gwiazdka, czytniki ekranu) · decyzja tj w review: bez dymka przeglądarki, komunikat przy polu, `aria-invalid`, przewinięcie do pierwszego pustego · odrzucono własną obsługę zdarzenia `invalid` przy zostawionej walidacji przeglądarki (dymek i tak by się pojawił)
- 2026-12-21 · (review runda 1) komunikat o pustym polu zapisany raz: `requiredMessage(field)` w `checkoutValidation.ts` → „Podaj imię”, „Podaj miasto”… (ten sam styl co dotąd); używa go formularz i serwer, a telefon dokłada do niego powód („— przewoźnik wysyła na niego powiadomienia”). Jedyny nowy tekst: pusty kod pocztowy dostaje „Podaj kod pocztowy” zamiast komunikatu o formacie · teksty zaakceptowane przez tj bez zmian · odrzucono jeden ogólny tekst „Pole wymagane” (inny styl niż zaakceptowane komunikaty)

## Notatki z realizacji
- 2026-12-21 tj: plan po audycie HA-3.13 zatwierdzony; ucięty napis o koszyku mieszanym zostaje bez zmian *(zastąpione w review rundzie 1: napis pokazywany w całości)*
- 2026-12-21 odczyt prod (tylko odczyt): `source_warehouse` i `connector` są NULL we wszystkich wierszach `shop_products` (5 171 aktywnych, 3 846 nieaktywnych); aktywne według prefiksu SKU: SHARG 2 156, KOLBA 1 997, SPECHURT 1 018 — wszystkie aktywne produkty pochodzą z hurtowni; wszystkie 12 zamówień ma trasę `sourced`. Lokalny seed: `own` 1 123, `sharg` 12
- 2026-12-21 tj (pytanie „Dostępność”, runda 1 z 2): **„Wszędzie »u dostawcy«”** — koszyk i kasa zostają przy „Zamówienie u dostawcy — dłuższy czas realizacji”, a strona produktu zamiast „W magazynie · N szt. dostępnych” mówi to samo; dziś dotyczy to wszystkich 5 171 produktów; „W magazynie” wraca dla produktów, które Hydra oznaczy jako własny magazyn. Skutek: bez zmiany tras fulfillmentu, bez migracji, bez synchronizacji na prod
- 2026-12-21 tj (pytanie „Koszyk”, runda 2 z 2): w szufladzie koszyka napis o dostępności był ucinany („ZAMÓWIEN… DŁUŻSZY CZAS REALIZACJI” na telefonie, tak samo na `main` od 12 px z HA-3.18) → **„Pełny napis, kilka linii”**: koszyk pokazuje cały tekst, czas realizacji stoi w osobnej linii pod nim. Wiersze odbioru osobistego (w tym napis o koszyku mieszanym) zostają w jednej linii, zgodnie z wcześniejszą decyzją
- 2026-12-21 gałąź scalona z `origin/main` po HA-3.18 (PR #92); konflikty w `CartDrawer`, `CartTrigger`, `CheckoutClient`, `ProductDetailClient` rozwiązane z zachowaniem obu stron
- 2026-12-21 lint (HA-3.08): wyłączenie `react-hooks/set-state-in-effect` przy `setDeliveryMode` w `CheckoutClient.tsx` zostaje — poprawki tego zadania dotykają sąsiednich linii, reguła jest nadal potrzebna
- 2026-12-21 gałąź scalona drugi raz z `origin/main` po HA-3.19 (PR #91): konflikt tylko w `docs/deferred-tasks.md` (obie strony dopisały wpisy). Lokalna baza toru A dostała blok kont testowych z nowego seeda (bez resetu bazy). Stos toru A nadal działa na ustawieniach sprzed HA-3.19 (bez lokalnej skrzynki pocztowej, rejestracja bez potwierdzenia), więc testów `tests/shop/account/` wymagających skrzynki nie da się tu uruchomić — biegną w CI na świeżym stosie
- 2026-12-21 red proof: `tests/shop/shop-flow.spec.ts` + `tests/shop/shop-covering.spec.ts` na źródłach `origin/main` @ 419b121 (ten sam serwer, port 3401): 40 padło, 3 przeszły (odczyt bazy, „Więcej z kategorii” dla kategorii z kilkoma produktami, PLN na stronie produktu/koszyku/kasie — te trzy rzeczy działały już wcześniej)
- 2026-12-21 pełny `test:shop:local` (port 3401): przebieg 1 — 461 zielonych, 6 za drugim razem, 14 czerwonych w testach płatności (liczniki atrapy BaseLinkera i maili trzymane w pamięci serwera rozjechały się po podmianie źródeł pod działającym serwerem przy red proofie; po restarcie mojego serwera te same pliki 52/52); przebieg 2 na świeżym serwerze — 504 zielone, 5 za drugim razem, 0 czerwonych. Jeden z tych pięciu był własnym testem wyszukiwania i ujawnił usterkę z tekstem wpisanym przed załadowaniem skryptów (naprawiona, test „typed before the page scripts are ready…”, bez poprawki pada)
- 2026-12-21 pełny `test:shop:local` po scaleniu z HA-3.19 (świeżo uruchomiony serwer, port 3401): 523 zielone, 2 za drugim razem, 11 czerwonych — 10 testów `tests/shop/account/` (`ECONNREFUSED 127.0.0.1:58324`: stos toru A nie ma lokalnej skrzynki pocztowej, patrz wyżej) i `listing.spec.ts:630` (zamówienie z seeda `…2034` zmienione na `cancelled` przez inny test w trakcie przebiegu — znany wpis w deferred z HA-3.15/HA-3.18). Oba nowe pliki testów tego zadania (44 testy) zielone bez ponowień
- 2026-12-21 CI na PR #93: `ci` i `shop-tests` zielone na scalonym kodzie (przebieg 50829986806: 535 zielonych + 3 za drugim razem; przebieg 50831868596: 538 zielonych, 0 ponowień, 1 pominięty). Po lokalnych przebiegach lokalna baza toru A posprzątana: usunięte 353 zamówienia testów z dzisiaj, zamówienia z seeda (`…2034`, `a3191002…`, `b3191001…`) przywrócone do `paid`, konto podglądowe usunięte — do podglądu służy konto A z seeda
- 2026-12-21 review runda 1 (tj, PR #93) — odpowiedzi na otwarte pytania:
  1. „Koszyk” przesuwający się nad treścią przy przewijaniu (np. nazwa produktu w podsumowaniu kasy): w porządku tak jak jest; „nic nie zostaje zasłonięte” to przyjęte rozumienie kryterium zasłaniania. Bez zmian
  2. Nowe teksty — „[ LIMIT W KOSZYKU ]” (w istniejącym stylu z nawiasami), „Maks. 20 szt. jednego produktu” i komunikaty przy polach kasy: zaakceptowane w obecnym brzmieniu
  3. Wiersz odbioru osobistego w szufladzie: pełny tekst w kilku liniach, jak wiersz dostawcy (cała nazwa, czas realizacji pod nią) — także napis o koszyku mieszanym, który nie jest już ucinany. **Zastępuje wcześniejszą notatkę „ucięty napis o koszyku mieszanym zostaje”**; wpis w deferred 2026-12-17 HA-3.09 zamknięty
  4. Puste wymagane pola w kasie: bez dymka przeglądarki; formularz pokazuje własny komunikat przy polu, pole jest oznaczone (`aria-invalid`, czerwona ramka jak przy złym kodzie pocztowym), ekran przewija się do pierwszego pustego pola — w dostawie i w odbiorze osobistym. Wpis w deferred (HA-3.16, dymek przeglądarki) zamknięty
- 2026-12-21 review runda 1 — red proof: 4 nowe testy w `tests/shop/shop-flow.spec.ts` na głowie gałęzi 942db01 przed poprawką: 4 padły — „delivery, empty city…” i „pickup, empty first name…” (`aria-invalid` puste: dymek przeglądarki zatrzymuje wysłanie formularza), „pickup-only product…” i „mixed cart…” (napis „Odbiór osobisty w Hydra Arms” / „Część produktów wymaga odbioru osobistego w Hydra Arms” nie mieści się: `scrollWidth > clientWidth`). Po poprawce: `shop-flow.spec.ts` + `shop-covering.spec.ts` 48/48, `npm run test:unit` zielone; sąsiednie pliki wysyłające formularz kasy (`shipping`, `pickup-compliance`, `shop-layout`, `verification/terms-and-banner`, `cart`) 71 zielonych, 1 za drugim razem (`cart.spec.ts:76`, znany klik przed hydratacją), 2 pominięte
- 2026-12-21 review runda 1 prowadzona na modelu claude-opus-5-5 (tj przełączył model przed rundą); wcześniejsza praca na claude-fable-5-2 — `model:` w nagłówku zostaje przy modelu, na którym powstała większość zmian
- 2026-12-21 review runda 1 — CI na 1d3bd64 (przebieg 50850037077): `ci` i `shop-tests` zielone, 539 zielonych, 3 za drugim razem (`listing.spec.ts:613`, `mobile-bar-back-nav.spec.ts:24`, `suggest.spec.ts:111`), 1 pominięty; 4 nowe testy zielone. `suggest.spec.ts:111` dotyka wyszukiwarki zmienianej w tym zadaniu, więc sprawdzone: lokalnie 2/8 padnięć na plikach gałęzi i 3/8 z `SearchSuggest.tsx` + `HeaderSearch.tsx` z `main` (podmienione na jeden przebieg i przywrócone) — usterka sprzed zadania (pole wypełnione przed hydratacją), dopisana do wpisu w deferred
- 2026-12-21 tj: odbiór PR #93 — wszystkie 6 bloków kryteriów udowodnione (testy shop-flow/shop-covering z red proof na origin/main i na 942db01, CI zielone na 7b2b21f, odczyt prod bez zapisu, bez migracji); podgląd 390 px obejrzany i przyjęty; „Podaj kod pocztowy” przyjęte
