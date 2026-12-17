---
id: HA-3.11
title: Wygląd sklepu — ekran ładowania, nagłówek, układ kasy
status: in_progress
difficulty: M
model: claude-opus-5-5
effort: medium
branch: fix/ha-3.11-shop-layout
due: 2026-12-18
depends_on: []
blocked_by_questions: []
touches_db: false
touches_prod: false
pr: —
---

## Cel
Klient ogląda sklep na prezentacji 18.12.2026. Ekran ładowania przeszkadza w zakupach, także przy powrocie z płatności. Przy oknie ok. 1070 px nagłówek łamie się na trzy linie, a treść kasy wychodzi na linie ramki. Sukces: sklep otwiera się od razu i wygląda dobrze przy każdej szerokości.

## Jak to ma wyglądać
- Ekran ładowania: tylko na stronach firmowych (strona główna, usługi, o nas, blog, kontakt i podobne). Nigdy w sklepie, koszyku, kasie, na stronach zamówienia i powrotu z płatności, logowaniu, rejestracji i koncie. Kto wejdzie przez sklep, a potem przejdzie na stronę firmową, nie dostaje go w środku wizyty.
- Nagłówek: zawsze jedna linia. Gdy wszystko się nie mieści, zwija się do istniejącego menu z ikoną i ikony wyszukiwarki, jak na telefonie. Żadna pozycja się nie zawija, a logo nigdy nie jest ściśnięte.
- Kasa: treść zostaje między pionowymi liniami ramki. Cena pozycji w podsumowaniu kończy się na „PLN”, jak każda inna kwota. Przycisk „Koszyk” i żółty pasek trybu testowego nie zasłaniają treści, kwot ani przycisków: strona zostawia dość miejsca, żeby wszystko dało się spod nich wysunąć.
- Cała reszta wygląda tak jak dziś.

## Zakres
- [ ] stan obecny: zrzuty nagłówka, kasy i strony produktu przy 1068 px
- [ ] ekran ładowania zależny od ścieżki, decyzja w renderze (nie w efekcie), żeby nie mignął z HTML serwera; strony czekające na `loadingDone` / `loading-active` działają dalej
- [ ] nagłówek: zmierzona szerokość, przy której nagłówek sklepu mieści się w jednej linii (wylogowany i zalogowany); linki, wyszukiwarka, ikona menu i panel mobilny przełączają się w tym samym punkcie; strony firmowe zostają przy swoim
- [ ] kasa: linie ramki, „PLN”, miejsce na przyklejone elementy; pozostałe strony /sklep i /konto sprawdzone pod kątem tej samej przyczyny
- [ ] testy do każdej zmiany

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
- mapa Paczkomatów → HA-3.12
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

## Decyzje techniczne
