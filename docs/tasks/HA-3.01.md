---
id: HA-3.01
title: Nocny import bez cichych błędów — bezpiecznik cen i alarm po nieudanym przebiegu
status: done
difficulty: M
model: claude-opus-5-5
effort: null
branch: feat/ha-3.01-price-guard-alerts
due: null
depends_on: []
blocked_by_questions: []
touches_db: false
touches_prod: false
pr: 77
---

## Cel
Dziś dwie rzeczy dzieją się po cichu. (1) Produkt bez ceny zakupu w feedzie dostaje jako cenę sprzedaży cenę brutto z feedu, bez marży, a produkt bez żadnej ceny — 0 zł (sync Kolby 2026-12-05: 131 i 101 takich produktów). Na starcie sprzedaży oznacza to sprzedaż bez zysku albo za darmo. (2) Nieudana noc nikogo nie powiadamia: zablokowane konto BaseLinkera i 404 Spechurtu (25 nocy) wyszły dopiero przy ręcznym sprawdzaniu. Sukces: produkt bez ceny zakupu nie trafia do sklepu, dopóki ktoś jej nie ustawi, a każda nieudana noc wysyła e-mail jeszcze tego samego ranka.

## Zakres
- [ ] odczyt stanu: wszystkie pliki z „Kontekstu”; w szczególności, czy nocny sync (nie tylko import) może ustawić tag w BL i jak sync sklepu widzi cenę produktu
- [ ] pierwszy commit — porządki w zadaniach (decyzja tj 2026-12-08), tylko dokumentacja: ten plik; przeniesienie do etapu 3 (HA-2.40→HA-3.02, HA-2.41→HA-3.03, HA-2.42→HA-3.04, HA-2.23→HA-3.05, HA-2.09→HA-3.06, HA-2.24→HA-3.07, HA-1.10→HA-3.08; treść 1:1, zmienione tylko id, `depends_on`, `blocked_by_questions` i notatka „dawniej”); stare pliki jako przekierowania (`status: dropped`); zamknięcie HA-2.37, HA-2.38, HA-2.39, HA-2.43; INDEX; `docs/04-open-questions.md` (O-07 rozstrzygnięte, nowe id przy O-09, O-20, O-35, O-37)
- [ ] bezpiecznik ceny: produkt bez ceny zakupu nigdy nie dostaje ceny sprzedaży z feedu ani 0 zł; dostaje tag należący do importu (np. `price_review`) i nie zachowuje ceny awaryjnej. Złapane są też produkty, które już mają w BL cenę awaryjną
- [ ] bramka sklepu: `/api/shop/sync` trzyma produkt jako nieaktywny, gdy ma tag przeglądu ceny albo cenę ≤ 0, nawet z `approved`
- [ ] alarm z serwera importu: `run-bl.sh` wysyła jeden e-mail przez HTTP API Resend po przebiegu zakończonym exit ≠ 0 albo `url-credentials` ≠ 0 (hurtownia, tryb, exit, linia wyniku — nigdy URL ani fragment logu, który mógłby nieść klucz). Klucz i odbiorca z nowych ustawień (np. `ALERT_RESEND_API_KEY`, `ALERT_EMAIL_TO`, `ALERT_EMAIL_FROM`); brak ustawień = WARN w dzienniku, nigdy nieudany przebieg
- [ ] alarm z Vercela: `/api/shop/sync` wysyła taki sam e-mail ze ścieżki błędu (status 500), przez `resendClient` (tryb mock w testach)
- [ ] `docs/ops/serwer-importu.md`: tag przeglądu ceny, ustawienia alarmu, jak czytać alarm

## Gotowe, gdy
- produkt bez ceny zakupu nie dostaje ceny z feedu — **jak sprawdzić:** test jednostkowy na przykładowym produkcie; red proof: test pada na obecnym fallbacku w `margin.ts`
- produkt z tagiem przeglądu ceny albo z ceną ≤ 0 nigdy nie jest aktywny w sklepie — **jak sprawdzić:** test trasy syncu z mockiem BL; red proof na obecnej bramce
- nieudany przebieg wysyła jeden alarm, udany żadnego, brak ustawień tylko ostrzega — **jak sprawdzić:** przypadki w `test-run-bl.sh` z `--cmd 'exit 1'`, `--cmd 'exit 0'` i bez ustawień (wywołanie alarmu podstawione, bez prawdziwego e-maila)
- tekst alarmu nie zawiera URL ani danych dostępowych — **jak sprawdzić:** `test-run-bl.sh` sprawdza, że podstawione ciało żądania nie zawiera `http` ani `key`/`token`
- nieudany `/api/shop/sync` wysyła alarm — **jak sprawdzić:** test trasy z wymuszonym błędem BL, licznik maili w mocku = 1
- porządki w zadaniach spójne — **jak sprawdzić:** dla każdego przeniesionego id `grep '^status:'` w starym pliku = `dropped`, nowy plik istnieje z notatką „dawniej”, wiersz INDEX zgodny ze statusem pliku
- `npx tsc --noEmit`, `npm run lint`, `npm run test:unit` zielone poza znanymi flaky z `docs/deferred-tasks.md`; testy sklepu dotknięte bramką zielone w `npm run test:shop:local`
- po merge'u (tj, nie agent): klucz Resend i ustawienia na serwerze i w Vercelu, aktualizacja serwera, pierwsza noc — w raporcie jako otwarte

## Poza zakresem
- reguły marży per hurtownia / kategoria — marże zostają w BL (O-07)
- uzupełnianie brakujących cen — klient, w BL
- jakakolwiek zmiana treści przeniesionych zadań poza id, zależnościami i notatką „dawniej”
- monitoring dostępności / wydajności; zmiany cronów Vercela
- pozycje odłożone z HA-2.47

## Bramki STOP
- preflight: toplevel gita bez `CLAUDE.md` lub `.claude/settings.json` z hookiem `agent-guard.sh` → STOP
- sesja bez `SUPABASE_TARGET=local` → bez testów i bez lokalnej bazy, STOP
- nocny sync nie może ustawić tagów w BL albo istniejących rekordów z ceną awaryjną nie da się złapać bez zapisu hurtowego → opcje dla tj i czekanie
- przed zmianą `run-bl.sh`: dokładne nazwy ustawień i miejsce na serwerze do akceptacji tj (tj sam zakłada klucz Resend tylko do wysyłki i go wpisuje)
- cokolwiek z „Poza zakresem” blokuje postęp → STOP i pytanie do tj
- skrypty z listy agent-guard (`xml-to-baselinker.ts` …) nie są uruchamiane, także z `--dry-run` — dowody testami jednostkowymi, komendy dla tj

## Kontekst
- `xml-integration/margin.ts` (`computeSellingPrice`, fallback do ceny brutto z feedu), `xml-integration/bl-write.ts` (`priceFallbacks`, `priceZeros`, `toBLProduct`, `planSync`), `xml-integration/import-tags.ts` — skąd bierze się cena i które tagi należą do importu
- `src/app/api/shop/sync/route.ts` — bramka publikacji sklepu (`is_active: tags.includes('approved')`) i ścieżka błędu (catch → 500, nic nie jest logowane ani wysyłane)
- `src/lib/email/resendClient.ts` — istniejący klient Resend i jego tryb mock
- `scripts/server/run-bl.sh`, `scripts/server/test-run-bl.sh`, `docs/ops/serwer-importu.md` — nocny wrapper, jego dziennik (`END exit=…`) i autotest
- `docs/04-open-questions.md` — O-07, O-09, O-20, O-35, O-37

## Notatki z realizacji
- 2026-12-08 tj: dawniej HA-2.05; marże zostają w BL (30% domyślnie + pole „Marża %” per produkt, HA-2.22) — O-07 rozstrzygnięte; z HA-2.05 zostaje tylko bezpiecznik ceny, połączony z alarmem
- 2026-12-08 tj: alarm e-mailem przez Resend
- 2026-12-08 agent (claude-opus-5-5; prompt zalecał Sonnet) — start, preflight OK (`/home/tj/hydra_arms`, hook agent-guard, `SUPABASE_TARGET=local`).
- 2026-12-08 agent — odczyt stanu: nocny **sync** nie może ustawić tagu w BL — wysyła tylko `updateInventoryProductsStock` / `updateInventoryProductsPrices` (`runSyncCore`, bl-write.ts). Nocny **import** (każda hurtownia, każda noc wg crontaba w `serwer-importu.md`) przepisuje każdy rekord z feedu przez `addInventoryProduct` z tagami (`mergeImportTags`) i cenami — tag przeglądu ceny może więc nadawać import, bez dodatkowych wywołań BL. Sync czyta już dane produktów (`readMarginRaws` → `getInventoryProductsData`, w nich tagi i wszystkie grupy cen) — też bez dodatkowych wywołań. Rekordów wycofanych z feedu import nie dotyka (sync tylko zeruje im stan), więc import ich nie złapie. Sync sklepu widzi tylko cenę z `BASELINKER_PRICE_GROUP` (`getPrice`), bez ceny zakupu i bez informacji o fallbacku — stąd bramka po tagu i cenie ≤ 0. Ta sama bramka była skopiowana w ręcznym skrypcie syncu BL → Supabase (`scripts/baselinker-sync…`) — poprawiona razem z trasą.
- 2026-12-08 agent — bramka sklepu: `isPublishable()` (`src/lib/shop/publishGate.ts`) = `approved` ∧ ¬`price_review` ∧ cena > 0; treść trasy przeniesiona do `src/lib/shop/shopSync.ts` (BL i Supabase wstrzykiwane), trasa jest cienką nakładką. Red proof: `shopSync.test.ts` 0/2 na starej bramce (produkty 2, 3, 4, 6 aktywne), 2/2 po zmianie.
- 2026-12-08 agent — STOP: bezpiecznik ceny (sync nie ustawia tagów; jak produkt wychodzi z przeglądu) oraz nazwy i miejsce ustawień alarmu — pytania do tj.
- 2026-12-08 tj — decyzja 1: opcja A. Import nadaje `price_review` i ustawia cenę sprzedaży 0; sync nigdy nie zapisuje ceny awaryjnej. Produkty wycofane z feedu zostają jak są — stan zeruje im zerowanie z HA-2.38, więc nie da się ich kupić. Czy BaseLinker przyjmuje cenę 0 — znany punkt otwarty, do sprawdzenia przez tj w logu pierwszej nocy.
- 2026-12-08 tj — decyzja 2: opcja a. Produkt zwalnia wyłącznie cena zakupu w feedzie; bez ręcznego obejścia w tym zadaniu. Ręczne zwolnienie przez klienta (opcja b) → zadanie uzupełniające, jeśli klient zechce te produkty (wpis w `docs/deferred-tasks.md`).
- 2026-12-08 tj — decyzja 3: serwer importu — `/home/hydra-import/.hydra-alert.env`, właściciel `hydra-import`, tryb 600, `ALERT_RESEND_API_KEY` / `ALERT_EMAIL_TO` / `ALERT_EMAIL_FROM`, czytane tylko po nazwie. Vercel — nowe `ALERT_EMAIL_FROM` i `ALERT_EMAIL_TO`, istniejący `RESEND_API_KEY`; `RESEND_FROM_EMAIL` NIE jest używany do alarmu.
- 2026-12-08 agent — bezpiecznik ceny: `computeSellingPrice` bez ceny zakupu (albo z wynikiem ≤ 0) → cena 0, `priceReview` (zamiast ceny brutto z feedu). `toBLProduct` (import): cena sprzedaży 0 i tag `price_review` (należy do importu, w `IMPORT_OWNED_TAGS` i na liście tagów `bl-catalogue-setup.ts`); przy własnych grupach zakupu (HA-2.39) rekord, któremu cenę zakupu daje inna hurtownia, zostaje tej hurtowni (bez zera i bez tagu). `planSync` (sync): bez ceny zakupu nie zapisuje ceny sprzedaży wcale. Audyt (`audit-import`) i `diag-prices` liczą oczekiwaną cenę tą samą regułą. Red proof: `price-guard.test.ts` 0/8 na starym kodzie (cena 199 z feedu; sync zapisywał `{700: {104511: 199}}`), 8/8 po zmianie.
- 2026-12-08 agent — alarm z serwera: `run-bl.sh` wysyła jeden e-mail (Resend HTTP API, `curl`) po `exit≠0`, `url-credentials≠0` albo `ERROR` sprawdzenia przed startem (nie przy `--check`). Linia `ALERT sent` / `WARN alert not sent: …` jest zapisywana PRZED `END` / `ERROR`, więc te zostają ostatnią linią przebiegu (na tym opierają się istniejące przypadki autotestu). Klucz idzie do `curl` przez plik nagłówka 600, nie w argumentach. Treść: hurtownia, tryb, exit, przyczyna, linia wyniku, ścieżki logów; tekst z `http`/`key`/`token`/`secret`/`passw`/`client=` → „(ukryte — zob. log przebiegu)”. Autotest eksportuje własny plik ustawień i atrapę `curl` (`HYDRA_ALERT_ENV_FILE`, `HYDRA_ALERT_CURL`, honorowane tylko z `--cmd`/`--check`), więc na serwerze nie wysyła poczty. Red proof: nowy autotest na starym `run-bl.sh` 119/136 (17 przypadków alarmu pada), na nowym 136/136.
- 2026-12-08 agent — alarm z Vercela: `runShopSync` woła `onFailure` raz przy błędzie (trasa → 500); trasa wysyła przez `src/lib/email/opsAlert.ts` (Resend, `RESEND_API_KEY`, od `ALERT_EMAIL_FROM` do `ALERT_EMAIL_TO`; `RESEND_MOCK=true` liczy zamiast wysyłać); logika w `src/lib/alerts/opsAlert.ts` bez `server-only`, żeby test jednostkowy mógł ją uruchomić. Red proof: `shopSync.test.ts` bez wywołania `onFailure` — licznik mocka 0 zamiast 1 (2 testy padają), z wywołaniem 7/7. Test jest na `runShopSync` z mockiem BL (trasa to cienka nakładka), nie na żywym serwerze Next — brak sposobu na wymuszenie błędu BL w mocku bez dokładania przełącznika do kodu produkcyjnego.
- 2026-12-08 agent — dokumentacja: `docs/ops/serwer-importu.md` — sekcje „Bezpiecznik ceny — tag `price_review`” i „Alarm po nieudanym przebiegu” (ustawienia, próba wysyłki `--cmd 'exit 1'`, jak czytać), nowe wiersze tabeli objawów; `.env.local.example` — `ALERT_EMAIL_TO`, `ALERT_EMAIL_FROM`.
- 2026-12-08 agent — weryfikacja: `test:unit` 461/463 (2 × `prod-guard`, znane — deferred HA-2.26/2.27/2.45); `test-run-bl.sh` 136/136; `tsc --noEmit` i `lint` bez błędów (30 ostrzeżeń, żadne nowe); `db:reset` OK; `test:shop:local` 339 passed, 4 flaky, 1 failed — `listing.spec.ts:500` pada tak samo na czystym `main` @ 76c7ac1 (wpis deferred), testy sklepu nie wołają `/api/shop/sync`. Zostaje dla tj: tag `price_review` w BL, klucz Resend i plik `.hydra-alert.env` na serwerze, `ALERT_EMAIL_TO`/`ALERT_EMAIL_FROM` w Vercelu, aktualizacja serwera, pierwsza noc (czy BL przyjmuje cenę 0).
- 2026-12-08 tj: odbiór PR #77 — udowodnione: bezpiecznik ceny (red proof 0/8 → 8/8), bramka sklepu (red proof), alarm run-bl (119/17 → 136/0), alarm /api/shop/sync (licznik mock, test na logice z atrapą BL), porządek etapu 3. Cofnięte przypadkowe zmiany cli-latest i zrzutów HA-2.44. Po merge'u (tj): tag price_review w BL, plik .hydra-alert.env, ALERT_EMAIL_TO/FROM w Vercelu, wysyłka testowa, pierwsza noc (czy BL przyjmuje cenę 0). Model: Opus zamiast rekomendowanego Sonnet — przyjęte.
- 2026-12-08 tj: zadanie zamknięte; alarm e-mail wyłączony do czasu weryfikacji domeny send.hydra-arms.com w Resend (status Failed — brak rekordów DKIM/MX/SPF w DNS LH.pl; Resend odpowiada 403). Kod alarmu na serwerze i w Vercelu jest wdrożony; włączenie = rekordy DNS → Restart w Resend → nowy klucz tylko do wysyłania → ~/.hydra-alert.env (nadawca w domenie send.hydra-arms.com) → ALERT_EMAIL_TO/FROM w Vercelu → próbny alarm.
