---
id: HA-3.05
title: Test płatności na prawdziwym sandboxie P24
status: done
difficulty: M
model: claude-opus-5-5
model_approved: null
effort: null
branch: feat/ha-3.05-p24-sandbox
due: 2026-12-18
depends_on: [HA-2.08, HA-2.20]
blocked_by_questions: []
touches_db: false
touches_prod: true
pr: https://github.com/tj0517/hydra_arms/pull/83
---

## Cel
Adapter P24 był testowany tylko na mocku. Przed startem sprzedaży musi przejść pełną ścieżkę na sandboxie P24 z prawdziwymi danymi dostępu. Sukces: zamówienie przechodzi rejestrację, płatność, notify i weryfikację, a błędne podpisy są odrzucane.

## Jak to ma wyglądać
Uzgodnione z tj 2026-12-17. Kto: tj i klient na prezentacji 18.12. Ścieżka: sklep → koszyk → dane i dostawa → zamówienie → strona P24 (sandbox) → płatność → powrót na stronę zamówienia.

1. Kasa, sekcja „Płatność” — zamiast „TRYB SYMULACJI”: „Po złożeniu zamówienia przejdziesz do Przelewy24, gdzie zapłacisz BLIKIEM, kartą lub przelewem.”
2. Powrót, płatność potwierdzona: nagłówek „Płatność potwierdzona”, numer zamówienia, produkty, kwota, dostawa. Bez przycisku płatności.
3. Powrót, potwierdzenie w drodze: „Sprawdzamy płatność…”, strona odświeża się sama. Gdy trwa dłużej: „Czekamy na potwierdzenie z banku. Wyślemy je mailem.” Bez przycisku płatności.
4. Płatność odrzucona albo porzucona: „Płatność nie doszła do skutku. Zamówienie czeka na opłacenie.” i przycisk „Zapłać ponownie”. Ten klient nigdy nie widzi „Płatność potwierdzona” ani „Zamówienie złożone”.

5. Płatność na innym urządzeniu, np. z linku w mailu P24 (tj, 2026-12-17): powrót otwiera to samo zamówienie — te same ekrany 2–4, numer, produkty, kwota, sposób i koszt dostawy. Bez imienia i nazwiska, adresu, e-maila, telefonu i Paczkomatu. „Zapłać ponownie” działa. Link jest ważny 30 dni; bez linku albo ze złym lub wygasłym — „Nie znaleziono zamówienia”, jak dotąd.

Żółty baner „Tryb testowy — płatności nie są prawdziwe” zostaje. Zamówienia wysłane, dostarczone i anulowane wyglądają jak dotąd.

### Zmienione kryteria (tj, 2026-12-17)
- Zły podpis, niezgodna kwota i duplikat notify: dowodem są istniejące testy w `tests/shop/p24/p24.spec.ts` (licznik BL mock = 1), nie próby na Preview — tam filtr IP odrzuca podrobione wywołania wcześniej, a zamówienia testowe nie trafiają do BL.
- Nowe: nieopłacone zamówienie nigdy nie pokazuje potwierdzenia, także z `?status=success` (test); spóźnione notify zmienia stronę bez ręcznego odświeżenia (test); odrzucona płatność sandbox → ekran 4 i `pending_payment` (zrzut + SELECT).
- CI (tj, 2026-12-17): `ci` zielone, a w ostatnim przebiegu `shop-tests` na ostatnim commicie jedynym czerwonym testem jest `listing.spec.ts:545` (znana awaria na `main`, `docs/deferred-tasks.md`, wpisy z 2026-11-30 i 2026-12-08). Testy niestabilne wymienione z nazwy, żaden z `tests/shop/p24`.
- Testy Playwright tylko w CI (`shop-tests`); zrzuty z Preview gałęzi `demo`.

## Zakres
- [ ] odczyt stanu bieżącego: wartości sandbox w rejestrze inputów (status `confirmed`), `P24_MODE=sandbox`
- [x] tj wpisuje dane sandbox do env (lokalnie, potem po akceptacji w Vercelu)
- [x] `P24_NOTIFY_ALLOWED_IPS` = lista z dokumentacji P24 („Adresy IP serwerów”), sprawdzona przez tj na stronie P24 w dniu ustawiania; bez niej filtr z HA-2.20 odrzuca każde notify (403)
- [x] pełna ścieżka: checkout → rejestracja → płatność sandbox → notify → verify → `paid`
- [x] próby błędne: zły CRC / podpis, kwota niezgodna, duplikat notify

## Gotowe, gdy
- zamówienie ze statusem `paid` po prawdziwym notify sandbox — **jak sprawdzić:** wklejony SELECT i zrzuty z Playwright MCP każdego kroku
- red proof: notify ze złym podpisem → odrzucone, status bez zmian — **jak sprawdzić:** wklejony log i SELECT
- red proof: niezgodna kwota → odrzucone — **jak sprawdzić:** wklejony log
- red proof: duplikat notify nie dubluje zamówienia w BL — **jak sprawdzić:** wklejony SELECT i licznik BL (mock)
- red proof: notify spoza listy IP na środowisku Vercel → 403 — **jak sprawdzić:** log Vercela z `reason=ip_not_allowed`

## Poza zakresem
- przełączenie na produkcyjne klucze → HA-2.09
- weryfikacja P24 przez ich zespół → proces klienta

## Bramki STOP
- zmiana env Production w Vercelu — lista zmian i akceptacja tj
- zmiana ustawień webhooków P24

## Kontekst
- `src/lib/p24/`, `docs/tasks/HA-2.03.md`, `HA-2.08.md`

## Notatki z realizacji
- 2026-12-17 tj: zgoda na 2 zamówienia testowe (maks. 3) na Earmor M01 przez Preview `demo`; `listing.spec.ts:545` nie blokuje PR-a; anulowanie zamówień testowych dopiero po podglądzie tj i jego zgodzie.
- 2026-12-17 · dokumentacja P24 (`yaml/en_documentation_1.0.yaml`): odczyt po `sessionId` zwraca `status` 0 brak płatności, 1 przedpłata, 2 wpłacone, 3 zwrócone; nie odróżnia odmowy banku od rezygnacji klienta. Notify przychodzi tylko po udanej płatności.
- 2026-12-17 · sandbox, próba 1 (zamówienie 348D159D): BLIK → bank testowy P24 → „Zapłać” → „Płatność potwierdzona” po ok. 3 s; baza: `paid`, próba `verified`, `is_test = true`, `baselinker_order_id` NULL.
- 2026-12-17 · sandbox, próba 2 (zamówienie BCF571B1): „Błąd płatności” → „Sprawdzamy płatność…” → po ok. 4 s ekran 4; „Zapłać ponownie” otwiera nową płatność P24; baza: `pending_payment`, `verified_at` NULL. Stan o 11:50 UTC; o 12:04:48 tj opłacił to zamówienie z linku w mailu P24 → `paid`, pierwsza próba `verified`, druga `registered`.
- 2026-12-17 tj (podgląd): zamówienie B8FC37A7 złożone 12:01:17, notify dopiero 12:04:28 UTC — klient ok. 3 min na „Sprawdzamy płatność…” / „Czekamy na potwierdzenie z banku”. Nie przyjęte; tj chce potwierdzania także bez notify, jeśli dokumentacja P24 na to pozwala.
- 2026-12-17 · dokumentacja P24: kolejne notify po 3, 5, 15, 30, 60, 150 i 450 min (± 5 min), „chyba że wcześniej nastąpi prawidłowa weryfikacja”. Weryfikacja jest opisana jako krok po odebraniu powiadomienia; wprost nie ma ani zgody, ani zakazu wywołania jej wcześniej.
- 2026-12-17 tj: notify zostaje drogą główną, wcześniejsza weryfikacja jest rezerwą — najpierw próba na sandboxie, budowa tylko jeśli P24 ją przyjmie.
- 2026-12-17 · próba na sandboxie (zamówienie 152210EF, `is_test`): odczyt P24 → `status` 1, kwota i waluta zgodne; `transaction/verify` z numerem transakcji z odczytu, zanim nasze notify zostało przetworzone → HTTP 200, `success`. Pierwsze notify dotarło 3,5 s przed weryfikacją i zostało celowo wstrzymane (503) przez tymczasowy kod, który był tylko na `demo`. Po weryfikacji P24 nie przysłało kolejnego notify (logi do 12:31 UTC, ponad 15 min; pierwsza powtórka wypada po 3 ± 5 min).
- 2026-12-17 · drugie zamówienie na wdrożonym kodzie (02243C4B, `is_test`): powrót do sklepu → „Płatność potwierdzona” po 0,6 s; potwierdziło je notify (`verified_at` 12:33:47.440, powrót 12:33:48.179 UTC), więc rezerwa nie musiała zadziałać. Na prawdziwym P24 rezerwę sprawdził tylko tymczasowy kod z zamówienia 152210EF (powrót → potwierdzenie 5,8 s, bez celowego czekania 5 s); docelowy kod sprawdzają testy w CI na mocku.
- 2026-12-17 · ostatnie zamówienie (27FB749D, `is_test`), zapłacone w czystym profilu przeglądarki: adres powrotu z P24 ma token (185 znaków) → „Płatność potwierdzona” po 2,2 s; ten sam adres w drugim czystym profilu pokazuje zamówienie bez danych osobowych (API: tylko pola płatności, produktów i dostawy); token ze zmienionym znakiem → „Nie znaleziono zamówienia”, API 401. Baza: `paid`, próba `verified`, `baselinker_order_id` NULL.
- 2026-12-17 · red proof tokenu: CI na `ff71493` (testy bez implementacji) — 6 czerwonych, m.in. obcy rozpoczyna płatność cudzego zamówienia samym numerem (200 zamiast 401); na `706e89d` (pełny kod, po scaleniu `main` z HA-3.09) `shop-tests` zielone: 423 przeszły, 0 czerwonych, `listing.spec.ts:545` też przechodzi.
- 2026-12-17 tj: **przyjęte.** Próbny zakup na `demo` udany: zamówienie FE9E92B1 opłacone, potwierdzenie ok. 10 s po powrocie z P24, oba maile wysłane, link z `?t=` otwarty w drugiej przeglądarce bez danych osobowych.
- 2026-12-17 · FE9E92B1 potwierdziła rezerwa, nie notify: log Vercela 13:21:46 UTC, wdrożenie `dpl_CuuGaPQrigojJWDdp7cPVyW7n8Ak`, `[early-confirm] outcome=paid`; baza: `paid`, `is_test`, próba `verified` 13:21:43.992 UTC, `baselinker_order_id` NULL. To pierwszy dowód docelowego kodu rezerwy na prawdziwym sandboxie P24.
- 2026-12-17 · `npm run test:unit` uruchamia tj przed scaleniem (CI go nie uruchamia). Dwa testy `xml-integration/__tests__/prod-guard.test.ts` (`assertExternalProd`) padają już na czystym `main` — `docs/deferred-tasks.md`, wpisy z 2026-10-12, 2026-11-30 i 2026-12-09 — i nie pochodzą z tego zadania.
- 2026-12-17 tj: PR #83 scala tj po prezentacji 18.12. Zamówienia testowe (7, razem z FE9E92B1) zostają w bazie; SQL sprzątający uruchamia tj po prezentacji.
- 2026-12-17 · notify spoza listy IP na Preview → 403, log Vercela 09:03:22 UTC, wdrożenie `dpl_58QvXmC6MjRrKFExFNhWUq6NZiyw`, `reason=ip_not_allowed`.
- 2026-12-17 · red proof: CI na commicie `c8e0403` (same testy) — stara strona pokazuje „Zamówienie złożone” dla nieopłaconego zamówienia z `?status=success`.
- 2026-12-17 tj: dane sandboxa od klienta 16.12 (O-09). Stary panel sandbox.przelewy24.pl: merchant ID = POS ID = 407398, `P24_CRC_KEY` = „Klucz do CRC”, `P24_API_KEY` = „Klucz do raportów”; „Klucz do zamówień” nieużywany; IP w panelu = `%` (dowolne). Cel: działająca płatność sandbox na prezentacji 18.12, środowisko: Vercel Preview (zamówienia `is_test`, nie idą do BL). Tor A.
- 2026-12-17 (Claude przez Vercel MCP, zgoda tj): env **Preview** ustawione: `P24_MODE=sandbox`, `P24_MERCHANT_ID`, `P24_POS_ID`, `P24_CRC_KEY`, `P24_API_KEY` (sensitive), `P24_NOTIFY_ALLOWED_IPS` (lista z dokumentacji P24 + DC1 91.216.191.181–185), `SHOP_MODE=verification` (zamówienia `is_test`, bez pushu do BL), `SITE_URL=https://hydra-arms-git-demo-tymon-jezionek.vercel.app` (alias gałęzi `demo`), `SHIPPING_PRICE_*` + `FREE_SHIPPING_THRESHOLD` (wartości wstępne O-10). `SUPABASE_SERVICE_ROLE_KEY` dla Preview ustawia tj. `SHOP_DISABLED` w Preview ma nieznaną wartość — agent sprawdza, czy /sklep jest widoczny na preview.
- 2026-12-08 tj: dawniej HA-2.23

## Decyzje techniczne
- 2026-12-17 · stan płatności liczy serwer w `GET /api/shop/orders/[id]` (`payment_state`) · tam jest już kontrola dostępu i strona i tak czyta ten adres · odrzucone: osobny endpoint statusu, parametr w adresie powrotu
- 2026-12-17 · ~~odczyt P24 tylko wybiera ekran, jedyną drogą do `paid` jest notify~~ — zastąpione decyzją tj z 2026-12-17 (niżej)
- 2026-12-17 · decyzja tj: gdy odczyt P24 mówi „opłacone”, a po ok. 5 s żadne notify nie zostało przetworzone, serwer sam potwierdza zamówienie tą samą ścieżką co notify (kwota i waluta → claim → verify → `markOrderPaid`, `confirmPayment.ts`) · notify potrafi przyjść po 3 minutach · `paid` zapisuje tylko udana weryfikacja w P24, nigdy sam odczyt
- 2026-12-17 · decyzja tj: bez `waitForResult` · odrzucone, bo trzyma klienta na stronie P24 do potwierdzenia wpłaty, ale nie gwarantuje, że nasze notify już dotarło
- 2026-12-17 · rezerwa działa po wysłaniu odpowiedzi (`after`), a nie w trakcie · klient od razu widzi „Sprawdzamy płatność…”, a potwierdzenie dokończy się także po zamknięciu karty · odrzucone: 5 s czekania w odpowiedzi, cron
- 2026-12-17 · limit weryfikacji na próbę płatności: najwyżej raz na minutę (według `claimed_at` w bazie, wspólne dla wszystkich instancji) i 3 na godzinę (w pamięci instancji) · bez migracji · odrzucone: licznik w nowej kolumnie
- 2026-12-17 · próba `verified` przy zamówieniu wciąż `pending_payment` → odczyt strony dokańcza `markOrderPaid` · po udanej weryfikacji P24 nie wysyła kolejnych notify, więc nikt inny by tego nie naprawił · odrzucone: zostawienie tego ścieżce notify
- 2026-12-17 · błąd, limit czasu lub nieznana odpowiedź P24 = „sprawdzamy”, nie „nie doszła do skutku” · chroni przed zapłaceniem dwa razy · odrzucone: przycisk płatności przy niepewnym stanie
- 2026-12-17 · sprawdzanych jest do 5 ostatnich prób płatności, nie tylko najnowsza · klient mógł zapłacić pierwszą próbą i otworzyć drugą · odrzucone: tylko ostatnia próba
- 2026-12-17 · ekran 4 dopiero po dwóch kolejnych odczytach „brak płatności” (ok. 3 s) · P24 może odnotować wpłatę chwilę po powrocie klienta · odrzucone: natychmiastowy ekran 4
- 2026-12-17 · odświeżanie co 3 s przez 30 s, potem co 10 s, koniec po 5 min · ograniczona liczba zapytań do P24 · odrzucone: odświeżanie bez końca
- 2026-12-17 · decyzja tj: adres powrotu z P24 niesie podpisany token z `orderLink.ts` (30 dni), przy pierwszej płatności i przy „Zapłać ponownie”; sam token pokazuje zamówienie bez danych osobowych, a API w ogóle ich wtedy nie czyta · klient płacący z maila P24 na innym urządzeniu widział „Nie znaleziono zamówienia” · adres ma 185 znaków na `demo` przy limicie P24 250; gdyby się nie zmieścił albo brakło `ORDER_LINK_SECRET`, idzie bez tokenu i płatność działa
- 2026-12-17 · `POST /api/shop/payments/p24/register` wymaga teraz sesji zamówienia, konta albo tokenu, a e-mail bierze z zamówienia · wcześniej wystarczał sam numer zamówienia, więc obcy mógłby rozpocząć płatność i dostać od P24 powrót z tokenem · odrzucone: zostawienie endpointu otwartego
- 2026-12-17 · strona przekazuje token do API w nagłówku, nie w adresie; z logowanych błędów rejestracji P24 token jest wycinany · adres samej strony z tokenem pozostaje w logach żądań hostingu, tak jak link statusu z HA-2.19 · odrzucone: parametr w adresie API
