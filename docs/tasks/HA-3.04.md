---
id: HA-3.04
title: Warianty C2 — sklep: jedna karta na grupę wariantów („od X zł”), wybór wariantu na stronie produktu, bezpiecznik dla grup mieszanych
status: review
difficulty: L
model: claude-opus-5-5
model_approved: null
effort: high
branch: feat/ha-3.04-shop-variant-groups
due: null
depends_on: [HA-3.02]
blocked_by_questions: []
touches_db: true
touches_prod: false
pr: https://github.com/tj0517/hydra_arms/pull/80
---

## Cel
Po HA-3.02 i HA-3.03 produkty BL niosą pola „Grupa wariantów” i „Wariant”. Sklep o nich nie wie: każdy rozmiar to osobna karta na liście.

Sukces:
- listing zwija grupę do jednej karty z ceną „od X zł” i łącznym stanem;
- strona produktu pokazuje wybór wariantu, a URL wskazuje konkretny wariant;
- koszyk i zamówienie zawsze dotyczą konkretnego produktu.

Grupa, której produkty różnią się pozwoleniem, odbiorem osobistym albo 18+, nie jest grupowana.

## Zakres
- [ ] odczyt stanu: `src/app/api/shop/sync/route.ts` (mapowanie BL → `shop_products`, jak czytane są `text_fields`), `supabase/migrations/019_shop_listing.sql` / `020_shop_listing_narrow.sql` (`shop_listing`, `shop_tree`, `pickup_only`), `src/lib/shop/listing.ts`, `src/app/(main)/sklep/page.tsx` i `[id]`, `permitFlags.ts`, `cartAnalysis.ts`, karta produktu (HA-2.31)
- [ ] migracja `021`: kolumny `variant_group` i `variant_label` w `shop_products` (+ indeks), bez zmian RLS i `PUBLIC_PRODUCT_COLUMNS` poza dodaniem tych dwóch pól (STOP: diff względem baseline)
- [ ] sync BL → Supabase przenosi pola dodatkowe (ID z env, rejestr HA-2.16). Bezpiecznik w syncu: grupa, w której produkty różnią się `requires_license`, `pickup_only`, `age_min` albo działem 01/02, dostaje `variant_group = null` dla wszystkich swoich produktów (osobne karty) i ostrzeżenie w logu z nazwą grupy i ID produktów
- [ ] `shop_listing`: jedna pozycja na grupę wśród produktów aktywnych spełniających filtry:
  - karta = reprezentant grupy (najtańszy dostępny);
  - `price_from` = min ceny, `stock_total` = suma stanów, `variant_count`;
  - produkt bez grupy jak dziś.
  
  Liczniki facet (kategorie, marki, odbiór) liczą karty, czyli grupy — to widzi klient (decyzja tj 2026-10-26). Wyszukiwarka i paginacja na kartach
- [ ] karta produktu: „od X zł”, gdy grupa ma różne ceny; liczba wariantów; link do reprezentanta
- [ ] strona grupy (decyzja tj 2026-10-26): grupa ma jedną stronę pod stałym adresem, a wybrany wariant jest parametrem tej strony (np. `?wariant=<id produktu>`); canonical = strona grupy bez parametru. Adres grupy nie może zależeć od cen ani stanów — reprezentant „najtańszy dostępny” służy tylko karcie na liście. Dokładną postać adresu ustala zadanie. `/sklep/<id>` produktu z grupy prowadzi na stronę grupy z tym wariantem. Wybór wariantu z rodzeństwa grupy: etykiety „Wariant”, niedostępne wyszarzone. Cena, zdjęcia, stan, EAN, dostępność dostawy i tagi pozwolenie/18+ zawsze wybranego produktu
- [ ] koszyk / checkout / zamówienie BL bez zmian modelu (`product_id` konkretnego wariantu); nazwa w koszyku z etykietą wariantu
- [ ] seed lokalny (`supabase/seed.sql`) + fixtures mocka BL: grupa 3 wariantów, grupa mieszana (pozwolenie / bez), produkt bez grupy
- [ ] testy Playwright (`tests/shop/`, lokalny stack)

## Gotowe, gdy
- listing: grupa 3 wariantów → jedna karta „od <min> zł”, stan = suma; produkt bez grupy bez zmian — **jak sprawdzić:** test Playwright + test SQL `shop_listing` na lokalnym stacku
- red proof bezpiecznika: grupa mieszająca pozwolenie (albo odbiór / 18+) → osobne karty, w logu syncu ostrzeżenie; po usunięciu bezpiecznika test pada (jedna karta) — **jak sprawdzić:** test syncu z mockiem BL + Playwright
- strona grupy: wybór wariantu zmienia parametr w URL, cena, zdjęcie i stan zmieniają się, wariantu bez stanu nie da się dodać do koszyka; canonical = strona grupy bez parametru; `/sklep/<id>` wariantu otwiera stronę grupy z tym wariantem — **jak sprawdzić:** test Playwright
- koszyk i zamówienie zawierają `product_id` wybranego wariantu, payload BL na konkretny produkt — **jak sprawdzić:** test checkoutu na lokalnym stacku (mock BL)
- filtry (facety), wyszukiwarka i paginacja liczą karty (grupy), nie produkty — **jak sprawdzić:** test Playwright
- migracja: `npm run db:reset` czysto, diff migracji pokazany przed zatwierdzeniem; `npx tsc --noEmit`, `npm run lint`, `npm run test:shop:local` zielone — **jak sprawdzić:** wklejone podsumowania
- czas listingu (tj 2026-12-09, doprecyzowane tego samego dnia — B): drugie wywołanie `shop_listing` w sesji, ustawienia planera jak na prod (`work_mem` 2184kB, `jit` off, `random_page_cost` 1.1, `effective_cache_size` 384MB), pomiar naprzemienny 020 vs 021 na tym samym seedzie i parametrach, mediana. Scenariusze A/C/D: wolniej o ≤20% albo o ≤+3 ms bezwzględnie; scenariusze B/E: ≤+2 ms bezwzględnie. Do tego jeden przebieg na ~15 000 aktywnych produktów (~25% w grupach) z tymi ustawieniami: bez `external merge` i bez buforów temp. W każdej tabeli podana łączna liczba aktywnych produktów seeda — **jak sprawdzić:** `EXPLAIN (ANALYZE, BUFFERS)` + czasy przed/po, wklejone

## Poza zakresem
- import rozmiarów do BL → HA-3.02; kandydaci z osobnych produktów → HA-3.03
- prawdziwe warianty BL (`parent_id`)
- migracja na prod — tj w SQL Editor przed merge'em
- zmiany w checkoucie poza nazwą pozycji (model zamówienia bez zmian)

## Bramki STOP
- migracja `021` — diff względem baseline i akceptacja przed zastosowaniem (lokalnie), na prod tylko tj
- testy tylko na lokalnym stacku (`SUPABASE_TARGET=local`)

## Kontekst
- `src/app/api/shop/sync/route.ts`, `supabase/migrations/019_shop_listing.sql`, `020_shop_listing_narrow.sql`, `src/lib/shop/listing.ts`, `src/app/(main)/sklep/`, `src/lib/shop/permitFlags.ts`, `src/lib/shop/cartAnalysis.ts`, `src/lib/shop/shopCache.ts`
- `docs/tasks/HA-2.34.md`, `HA-2.35.md` (listing w Postgresie), `HA-2.31.md` (karta produktu), `HA-3.02.md`, `HA-3.03.md`

## Notatki z realizacji
- 2026-12-08 tj: dawniej HA-2.42
- 2026-10-26 tj: facety liczą karty (grupy); wariant jako parametr na stronie grupy, canonical = strona grupy.
- 2026-10-26 tj (plan po audycie HA-2.37): zamówienie i BL zawsze na konkretny produkt; grupa mieszająca pozwolenie / odbiór / 18+ nie jest grupowana. Dane do testów na prod pojawią się po HA-3.02.
- 2026-12-09 tj: ID pól wariantów dla syncu sklepu z env Vercela (A); kryterium czasu listingu (A); model Opus high
- 2026-12-09 tj: diff migracji 021 zatwierdzony (kolumny + indeks częściowy, `shop_listing` z kartami grup, `shop_tree` liczy karty) — zastosować tylko lokalnie.
- 2026-12-09 tj D1 = A: strona grupy `/sklep/grupa/<klucz grupy>?wariant=<id produktu>`, canonical bez `?wariant`; `/sklep/<id>` produktu z grupy → 307 na stronę grupy z tym wariantem. Klucz grupy w URL musi być bezpieczny (kodowany albo odrzucany/flagowany w syncu — wartości z panelu mogą mieć spacje i polskie litery); nigdy 500. Nieznany albo rozwiązany klucz → 404, test Playwright.
- 2026-12-09 tj D2 = A: bezpiecznik grup mieszanych tylko w syncu; bez dodatkowego kroku w `shop_listing` / `shop_tree`.
- 2026-12-09 tj: kryterium czasu = B, sformułowane na nowo (A/C/D ≤20% albo ≤+3 ms, B/E ≤+2 ms, przebieg 15k / ~25% grup bez spillu); dalsza optymalizacja SQL tylko, jeśli przebieg 15k wyleje na dysk. Checkout `main` + `git pull` w tym klonie to była inna sesja (zamknięcie HA-3.03), nie ta.
- 2026-12-09 agent (realizacja): klucz grupy w URL kodowany (`encodeURIComponent`, `src/lib/shop/variants.ts`), sync go nie odrzuca — spacje i polskie litery przechodzą; zły/pusty/za długi (>200) klucz → 404, zniekształcony escape → 400 z routera Next (przed kodem strony), nigdy 500. `?wariant=` przyjmowany tylko jako id członka grupy, inaczej wariant domyślny (dostępny, najtańszy, id).
- 2026-12-09 agent: kafel grupy zamiast „Do koszyka” ma link „Wybierz wariant” (rodzeństwo linku karty, nic zagnieżdżonego — zasada HA-2.31); testy liczące linki w `listing.spec` liczą teraz karty (`product-card`), sumy porównywane z liczbą kart wyliczoną z tabeli (produkty bez grupy + grupy). `product-blocks` new_arrivals: przypięte id rozszerzone o warianty seeda (bloki są produktowe — wpis w deferred). Mock BL zapisuje też linie produktów payloadu (`product_id`/nazwa/sku/ilość, bez danych kupującego) — test zamówienia sprawdza, że BL dostaje 315003.
- 2026-12-09 agent: fikstury mocka BL 315001–315005 (pola 33140/33141) = seed; test syncu na fiksturach (`shopSync.test.ts`) pokazuje, że seed to dokładnie to, co sync zapisze (grupa 3, grupa mieszana rozwiązana z ostrzeżeniem, reszta bez grupy).
- 2026-12-09 tj: odbiór PR #80 — udowodnione: karta grupy „od X”, strona grupy z ?wariant (red proof: wariant z innej grupy odrzucony), bezpiecznik grup mieszanych (red proof w syncu), jedno ID w env = odmowa (red proof), facety liczą karty, koszyk/zamówienie na konkretny product_id (mock BL), czas: seed 6 130 w progach (A +2,91 ms), 15k bez zapisu na dysk; 021 na prod przez SQL Editor przed merge'em, weryfikacja odczytem; ID pól w Vercelu po merge'u. Model: Opus high. Dalej: zadanie na bloki Sanity + kolejność rozmiarów.
