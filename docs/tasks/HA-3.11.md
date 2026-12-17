---
id: HA-3.11
title: Wygląd sklepu — ekran ładowania, nagłówek, układ kasy
status: done
difficulty: M
model: claude-opus-5-5
effort: medium
branch: fix/ha-3.11-shop-layout
due: 2026-12-18
depends_on: []
blocked_by_questions: []
touches_db: false
touches_prod: false
pr: https://github.com/tj0517/hydra_arms/pull/86
---

## Cel
Klient ogląda sklep na prezentacji 18.12.2026. Ekran ładowania przeszkadza w zakupach, także przy powrocie z płatności. Przy oknie ok. 1070 px nagłówek łamie się na trzy linie, a treść kasy wychodzi na linie ramki. Sukces: sklep otwiera się od razu i wygląda dobrze przy każdej szerokości.

## Jak to ma wyglądać
- Ekran ładowania: tylko na stronach firmowych (strona główna, usługi, o nas, blog, kontakt i podobne). Nigdy w sklepie, koszyku, kasie, na stronach zamówienia i powrotu z płatności, logowaniu, rejestracji i koncie. Kto wejdzie przez sklep, a potem przejdzie na stronę firmową, nie dostaje go w środku wizyty.
- Nagłówek: zawsze jedna linia. Gdy wszystko się nie mieści, zwija się do istniejącego menu z ikoną i ikony wyszukiwarki, jak na telefonie. Żadna pozycja się nie zawija, a logo nigdy nie jest ściśnięte.
- Kasa: treść zostaje między pionowymi liniami ramki. Cena pozycji w podsumowaniu kończy się na „PLN”, jak każda inna kwota. Przycisk „Koszyk” i żółty pasek trybu testowego nie zasłaniają treści, kwot ani przycisków: strona zostawia dość miejsca, żeby wszystko dało się spod nich wysunąć.
- Cała reszta wygląda tak jak dziś.

## Zakres
- [x] stan obecny: zrzuty nagłówka, kasy i strony produktu przy 1068 px
- [x] ekran ładowania zależny od ścieżki, decyzja w renderze (nie w efekcie), żeby nie mignął z HTML serwera; strony czekające na `loadingDone` / `loading-active` działają dalej
- [x] nagłówek: zmierzona szerokość, przy której nagłówek sklepu mieści się w jednej linii (wylogowany i zalogowany); linki, wyszukiwarka, ikona menu i panel mobilny przełączają się w tym samym punkcie; strony firmowe zostają przy swoim
- [x] kasa: linie ramki, „PLN”, miejsce na przyklejone elementy; pozostałe strony /sklep i /konto sprawdzone pod kątem tej samej przyczyny
- [x] testy do każdej zmiany

## Gotowe, gdy
- ekranu ładowania nie ma na /sklep, stronie produktu, /sklep/zamowienie, stronie zamówienia i /konto/login; jest na / i /uslugi — **jak sprawdzić:** test, także na HTML z serwera; red proof: test pada przed zmianą
- wejście na /sklep, potem klik do /uslugi → bez ekranu ładowania — **jak sprawdzić:** test
- nagłówek w jednej linii, nic się nie zawija przy 1024, 1068, 1280, 1366, 1440 i 1920 px na /sklep, wylogowany — **jak sprawdzić:** test mierzący wysokości, pada przed zmianą przy 1068; zalogowany: opisany sposób sprawdzenia
- menu z ikoną i wyszukiwarka otwierają się i działają tuż poniżej szerokości przełączenia — **jak sprawdzić:** test
- `nav-regression.spec.ts` zielony bez odświeżania wzorca
- kasa przy 1024, 1068, 1280 i 390 px: nic poza liniami ramki, bez poziomego przewijania — **jak sprawdzić:** test
- cena pozycji z „PLN” — **jak sprawdzić:** test
- CI: `ci` zielone; w `shop-tests` jedyna dopuszczalna porażka to `listing.spec.ts:545` (znana na main)

## Poza zakresem
- teksty i ekrany płatności, dostęp do zamówienia → HA-3.05 (też zmienia `CheckoutClient.tsx`: pole płatności nietykane)
- mapa Paczkomatów → HA-3.14
- oznaczenia „tylko odbiór” → HA-3.09; porządki lint → HA-3.08
- jakikolwiek inny restyling

## Bramki STOP
- przed zmianą env na Vercel, `vercel.json`, `.github/` i każdym zapisem na produkcję
- podgląd na żywo: link do Preview i uwagi tj przed zamknięciem; bez pushu na `demo` przed akceptacją wyglądu

## Kontekst
- `src/app/(main)/layout.tsx`, `src/components/LoadingScreen.tsx`, `src/components/TypewriterTitle.tsx`
- `src/components/Nav.tsx`, `src/components/shop/HeaderSearch.tsx`
- `src/components/shop/CheckoutClient.tsx`, `CartTrigger.tsx`, `TestModeBanner.tsx`, `src/app/globals.css` (`.lines-grid`)

## Notatki z realizacji
- 2026-12-17 · stan przed zmianą (kod z main, 1068 px): rząd nagłówka 72 px zamiast 44, logo ściśnięte z 92 do 76 px, kasa 24–1044 px przy liniach 32–1036. Po zmianie (Preview): rząd 44 px i logo 92 px przy każdej szerokości, kasa 53–1015 px
- 2026-12-17 · zalogowany: sprawdzone na Preview ze sztuczną sesją wpisaną tylko w przeglądarce (bez konta i bez zapisu) — przy 1024–1920 px jedna linia, od 1240 px „[ Konto ]” zamiast dwóch linków
- 2026-12-17 tj: numeracja wyjaśniona — HA-3.12 zostaje przy mailach (PR #85); mapa Paczkomatów to HA-3.14, zablokowana do decyzji klienta i tokenu InPost; HA-3.13 zarezerwowane na audyt końcowy
- 2026-12-17 tj (Preview 868e5e5; 1068, 1440, 375 px): nagłówek, linie ramki i „PLN” są dobre. Dwie poprawki przed akceptacją wyglądu: (1) przy 375 px dwuliniowy pasek testowy zasłania „Koszyk” — oba mają być w pełni widoczne i klikalne przy każdej szerokości, bez ukrywania i zmiany tekstu; bez paska przycisk zostaje tam, gdzie dziś; (2) cena pozycji ma kończyć się równo z sumami pod nią, długa lista nadal się przewija
- 2026-12-17 · błąd znaleziony przez CI po pierwszej wersji: przy pełnym wczytaniu strony firmowej ze sklepu ekran ładowania migał ok. 90 ms (styl w elemencie wygrywał z regułą CSS); poprawione w cbd2bf1
- 2026-12-17 tj: wygląd zaakceptowany (be9fa0c sprawdzone przez tj). Jeszcze jedna poprawka w tym zadaniu: strona produktu na telefonie szersza niż ekran (375 px, /sklep/710608273: 475 px) — długie nazwy w okruszkach mają się zawijać, bez ukrywania przez overflow-x; potem merge do `demo` bez ponownego podglądu
- 2026-12-17 · skan przed poprawką (9 stron produktów i 3 działy, 320/375/768 px): stronę poszerzały wyłącznie linki okruszków, do 477 px; 768 px i działy w porządku. Na produkcji nie ma jeszcze grup wariantów, więc ich stronę sprawdza test w CI
- 2026-12-17 · red proof: 74a11c1 (same testy) — padło wszystkie 10 pierwszych testów `shop-layout.spec.ts`; 7948540 — padły oba testy okruszków (477 zamiast 320 px). Po poprawkach 196d987: `ci` i `shop-tests` zielone, 390 testów. Scalone do `demo` (b684814)
- 2026-12-17 tj: odebrane, PR #86. Merge do `main` robi tj po prezentacji 18.12.2026

## Decyzje techniczne
- 2026-12-17 · nagłówek sklepu przełącza się w jednym punkcie 1240 px (`--breakpoint-shopnav`) dla wylogowanych i zalogowanych · wylogowany zestaw potrzebuje ok. 1220 px, zapas na inne czcionki systemowe; jeden punkt = brak przeskoku po wczytaniu sesji · odrzucone: `xl` (1280 — zwijałby okna, w których wszystko się mieści), osobny punkt dla zalogowanych, mierzenie w JS
- 2026-12-17 · linki i logo w sklepie nie mogą się zwężać ani łamać, ustępuje tylko pole wyszukiwarki · szerokość tekstu zależy od czcionki systemu · odrzucone: sam punkt przełączenia
- 2026-12-17 · ekran ładowania: pierwsza ścieżka w `useState`, bo layout nie odmontowuje się przy przejściach · HTML sklepu w ogóle go nie zawiera · odrzucone: sprawdzanie w efekcie (mignięcie)
- 2026-12-17 · strona firmowa otwarta ze sklepu w nowej karcie (Regulamin w kasie): skrypt przed pierwszym malowaniem czyta `document.referrer`; dwa linki w kasie mają `rel="noopener"` bez `noreferrer` · bez ciasteczek i zapisu w przeglądarce · odrzucone: ciasteczko/sessionStorage (polityka cookies, nowa karta)
- 2026-12-17 · miejsce na przyklejone elementy: pusty pas 80 px pod stopką, tylko w kasie, w `CartTrigger` · wyżej niż przycisk i dwuliniowy pasek · odrzucone: dopełnienie w `main` (zakryty zostawał dół stopki)
- 2026-12-17 · lokator panelu mobilnego w `product-detail.spec.ts` zmieniony z `lg:hidden` na `shopnav:hidden` · klasa się zmieniła, asercje bez zmian · odrzucone: —
- 2026-12-17 · „Koszyk” przy włączonym pasku: poniżej 1024 px stoi na niewidocznej kopii paska, więc zna jego wysokość przy dowolnym zawinięciu; od 1024 px zostaje w rogu (tam się nie stykają) · bez JS i bez przeskoku · odrzucone: stała wysokość, pomiar w JS
- 2026-12-17 · miejsce pod stopką w kasie z paskiem poniżej 1024 px: 128 px zamiast 80 · przycisk stoi wyżej · odrzucone: —
- 2026-12-17 · lista w podsumowaniu: pasek przewijania w marginesie po prawej, treść ma szerokość kolumny (`100cqw`) · ceny równo z sumami także przy przewijaniu · odrzucone: samo usunięcie odstępu (pasek przesuwałby ceny)
- 2026-12-17 · test paska na serwerze CI: nagłówek `x-ha-shop-fixture: test-mode-banner`, tylko `next dev` + `SHOP_TEST_FIXTURES=1` (wzorzec HA-2.44) · CI nie uruchamia serwera w trybie weryfikacji · odrzucone: atrapa paska w teście, zmiana `.github/`
- 2026-12-17 · długa nazwa w teście okruszków wpisywana do prawdziwych linków strony · seed ma tylko krótkie nazwy, a zmiana nazwy w bazie psułaby testy równoległe · odrzucone: zmiana seeda
