---
id: HA-2.44
title: Sklep po uwagach klienta — slider na górze strony, podpowiedzi wyszukiwarki, pasek filtrów u góry na telefonie, powrót do miejsca na liście
status: done
difficulty: L
model: claude-opus-5-5
model_approved: null
effort: high
branch: feat/ha-2.44-shop-client-remarks
due: null
depends_on: []
blocked_by_questions: []
touches_db: false
touches_prod: false
pr: 75
---

## Cel
Uwagi klienta z 2026-11-30 dotyczące wyglądu i zachowania sklepu, w jednym PR-ze. Strona sklepu dostaje niski slider na całą szerokość z osobnym kadrem na telefon. Wyszukiwarka podpowiada produkty ze zdjęciem i ceną już podczas wpisywania. Na telefonie przyciski „Filtry” i „Sortuj” są u góry i nie zderzają się z pływającym koszykiem. Po powrocie z karty produktu użytkownik ląduje w tym samym miejscu listy, z tymi samymi filtrami.

## Zakres
- [ ] odczyt stanu: `src/sanity/schemas/shop/shopBannerBlock.ts`, `ShopPageSections.tsx`, `src/sanity/queries.ts`, `HeaderSearch.tsx`, `ListingToolbar.tsx`, `SklepClient.tsx` (stan URL, `router.push(..., { scroll: false })`, panel sticky przy wierszu 244), `MobileFilterSheet.tsx`, `CartTrigger.tsx` (`aboveListingBar`), `supabase/migrations/020_shop_listing_narrow.sql` (`shop_listing`), `PUBLIC_PRODUCT_COLUMNS`
- [ ] **żywa strona (punkty 6 i 7 klienta):** zestawienie zrzutów /sklep z produkcji, które wf-task przekazuje w prompcie (desktop 1440 po przewinięciu oraz chipsy po włączeniu filtra), ze stanem na `main`. Jeśli panel filtrów nie trzyma się przy przewijaniu albo nie ma chipsów, przyczyna i poprawka wchodzą do tego PR-a
- [ ] **slider:** nowy blok Sanity `shopHeroSliderBlock` (`shopBannerBlock` zostaje bez zmian). Ma 2–3 slajdy (walidacja), a każdy slajd: obraz desktop, obraz mobile (opcjonalny, wtedy zastępczo desktop z hotspotem), nagłówek, podtytuł, CTA. Grafika do krawędzi ekranu, tekst i CTA w kontenerze strony. Przewijanie tylko ręczne (strzałki od md, kropki, swipe), bez autoplay. Wysokość dobrana tak, żeby przy 1440×900 i 375×812 pod banerem było widać początek sekcji kategorii
- [ ] **podpowiedzi:** trasa `GET /api/shop/suggest` (q od 2 znaków, opcjonalnie te same parametry co listing) wołająca `shop_listing` z limitem 6. Zwraca tylko id/slug, nazwę, cenę i miniaturę. Pod polem w headerze: debounce ~200 ms, 4–6 pozycji (miniatura, nazwa, cena), link „Zobacz wszystkie wyniki” → `/sklep?q=`, obsługa klawiatury (↑ ↓ Enter Esc), stan „brak wyników”. Pole nad listą podpowiada w bieżącej kategorii i z aktywnymi filtrami, a Enter zachowuje je w URL
- [ ] **telefon (< 1024 px):** pasek „Filtry (n) · Sortuj” przeniesiony z dołu na górę, przykleja się pod headerem po dojściu do listy produktów. Bottom sheet i „Pokaż N produktów” bez zmian. Koszyk na /sklep wraca na `bottom-6` (koniec obejścia z HA-2.30)
- [ ] **powrót z karty produktu:** „Wstecz” z PDP przywraca filtry, sortowanie, stronę i pozycję przewijania listy, także przy animacjach GSAP
- [ ] testy Playwright w `tests/shop/` (lokalny stack) dla czterech punktów powyżej; zrzuty do `docs/screenshots/ha-2.44/`

## Gotowe, gdy
- slider: blok w Studio przyjmuje 2–3 slajdy (1 i 4 odrzucone), renderuje się na pełną szerokość z osobnym kadrem na 375 px i przewija tylko ręcznie; przy 1440×900 i 375×812 nad dolną krawędzią widać nagłówek sekcji kategorii — **jak sprawdzić:** zrzuty `hero-1440.png`, `hero-375.png`; test: brak zmiany slajdu po 8 s bez interakcji, klik w strzałkę/kropkę zmienia slajd
- podpowiedzi: po wpisaniu ≥ 2 znaków lista 4–6 pozycji z miniaturą, nazwą i ceną, a „Zobacz wszystkie wyniki” prowadzi do `/sklep?q=`; pole nad listą przy `?cat=X&stock=1` zwraca tylko produkty z X na stanie — **jak sprawdzić:** testy Playwright; zrzut `suggest-1440.png`, `suggest-375.png`
- odpowiedź `/api/shop/suggest` nie zawiera pól spoza listy publicznej; red proof: test sprawdzający brak `price_purchase` i `notes_internal` pada, gdy trasa zwraca pełny wiersz — **jak sprawdzić:** nazwa testu + `git diff main... -- 'src/**' | grep -n "select('\*')"` puste
- telefon 375 px: pasek „Filtry (n) · Sortuj” przyklejony u góry po przewinięciu do listy, koszyk na `bottom-6` i żadne z nich nie zasłania drugiego — **jak sprawdzić:** test na 375×812 (pozycje pasków z `boundingBox`) + zrzut `mobile-bar-375.png`
- „Wstecz” z karty produktu: po przewinięciu do ~15. produktu z dwoma filtrami i sortowaniem, wejściu w kartę i powrocie URL jest identyczny, a `scrollY` różni się o ≤ 100 px — **jak sprawdzić:** test Playwright (wartości wklejone)
- żywa strona: punkty 6 i 7 opisane w raporcie (działa / nie działało, bo…, poprawione); `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm run test:shop:local` zielone poza znanymi flaky z deferred — **jak sprawdzić:** wklejone podsumowania

## Poza zakresem
- grafiki do slidera, ilustracje kategorii, wstawki między sekcjami — treści klienta w Studio
- „Polecane” vs „Nowości” — klient ustawia blok „Polecane” w Studio na ręczny wybór (decyzja tj 2026-11-30), bez kodu
- warianty w jednym kafelku → HA-2.40/2.41/2.42
- zmiany w `shop_listing` / nowa migracja — trasa podpowiedzi korzysta z istniejącej funkcji; gdyby to nie wystarczało, STOP
- produkcyjny dataset Sanity — agent nie zapisuje treści

## Bramki STOP
- STOP 1 — po pierwszym renderze slidera i listy podpowiedzi na desktopie i 375 px: zrzuty do akceptacji tj, potem reszta
- przed jakąkolwiek zmianą kluczy lub wartości parametrów URL listingu
- przed zmianą funkcji SQL lub dodaniem migracji
- testy tylko na lokalnym stacku (`SUPABASE_TARGET=local`)

## Kontekst
- `src/components/shop/{SklepClient,ListingToolbar,MobileFilterSheet,HeaderSearch,CartTrigger,ShopPageSections}.tsx`, `src/components/Nav.tsx`
- `src/sanity/schemas/shop/`, `src/sanity/queries.ts`
- `supabase/migrations/020_shop_listing_narrow.sql` — kontrakt `shop_listing`
- `COLORS.md`, `REFACTOR_PLAN.md`; HA-2.30, HA-2.32, HA-2.43 — wcześniejsze decyzje UI
- `tests/shop/listing.spec.ts`; WSL: `HYDRA_TEST_PORT=3101`

## Notatki z realizacji
- 2026-11-30 tj (wf-plan): uwagi klienta scalone w jedno zadanie frontendowe (tj nie chce rozbicia na małe zadania). D1 A — „Polecane” ustawia klient w Studio. D3 — sprawdzenie panelu sticky i chipsów na żywej stronie w zakresie. Punkt 5 (opisy dostawców) odłożony.
- 2026-12-01 tj (wf-task): D1 A — the filter-click jump to the top of the page found on prod goes into this PR; D2 A — Studio criterion replaced by a unit test of the 2–3 slides rule + render from a read-only fixture, tj checks the block in Studio after deploy; D3 — branch started after PR #74 (HA-2.46) was merged.
- 2026-12-01 tj: decyzja A (skok po filtrze). Na produkcji też nie do powtórzenia — tj sprawdził w świeżej karcie przy 1440×900: klik filtra został w stronie (bez nowego wpisu nawigacji, znacznik na window przetrwał), lista wróciła do paska narzędzi (top 96 px). Wcześniejszy skok to karta otwarta przed wdrożeniem 08:53 UTC, kliknięta po nim. Zakres: test na buildzie produkcyjnym, że klik filtra zostaje w stronie i trzyma obszar produktów w widoku; red proof „pada na main” dla tego punktu skreślony. Bez awaryjnego sessionStorage. Skew Protection to ustawienie Vercel tj — agent go nie rusza. Punkty 6 i 7 na `main` lokalnie (1440): panel sticky top 96 px przy przewinięciu 553→2953 — działa; chipsy „Seed-bulk”, „Tylko dostępne”, „Wyczyść wszystko” — działa.
- 2026-12-01 tj: slider pod nagłówkiem wideo „SKLEP” (nagłówek zostaje, slider to zwykła sekcja Sanity, kolejność ustala klient w Studio) — slider niski, tak żeby przy 1440×900 i 375×812 był widoczny nagłówek sekcji kategorii. Pole szukania nad listą: wpisywanie pokazuje tylko podpowiedzi (w bieżącej kategorii i z filtrami), lista zmienia się dopiero po Enter albo „Zobacz wszystkie wyniki” (koniec filtrowania na żywo co 300 ms).
- 2026-12-02 tj (STOP 1): zrzuty slidera i podpowiedzi przyjęte z poprawką. (1) Pozycja slidera: A — gdy na stronie sklepu jest blok `shopHeroSliderBlock`, zastępuje nagłówek wideo na samej górze /sklep (pierwsza rzecz pod paskiem menu), bez bloku nagłówek wideo zostaje; strona zachowuje h1 „Sklep” (wizualnie ukryty). Zmienia decyzję z 2026-12-01 („pod nagłówkiem wideo”). Wykonanie: slider 360 px (telefon) / 400 px (md+), obraz pod przezroczystym paskiem menu, tekst od 92 px; nagłówek „Kategorie” przy 1440×900 na y=485–517, przy 375×812 na y=421–449. (2) Limit zapytań na `/api/shop/suggest` (120/min na IP, istniejący `rateLimit`) zostaje. (3) 2 padające testy prod-guard — wpis w deferred z nazwami i liniami błędów. (4) Commit i push gałęzi teraz (bez PR), dalej reszta zakresu.
- 2026-12-03 (agent): reszta zakresu. Pasek „Filtry (n) · Sortuj” na telefonie przeniesiony na górę obszaru produktów (`sticky top-[76px]` pod przewiniętym menu, pełna szerokość, h 50 px); arkusz i „Pokaż N produktów” bez zmian; koszyk wszędzie `bottom-6` (koniec `aboveListingBar` z HA-2.30). „Wstecz” z karty produktu przywraca URL i pozycję bez zmian w kodzie (różnica 0 px w dev 1440/375 i na buildzie produkcyjnym 1440) — dodane tylko testy. Build produkcyjny: `npm run test:shop-prod` (`playwright.shop-prod.config.ts`) — klik filtra zostaje w stronie (toolbar 105 px), „Wstecz”, brak przełącznika fixtury w skompilowanym kodzie (0 plików; mapa źródeł serwera zawiera tekst `page.tsx`, ale to nie kod wykonywalny). Red proof whitelisty `/api/shop/suggest`: trasa tymczasowo zwracająca pełny wiersz → test pada na `price_purchase`; przywrócone. Istniejące testy dostosowane do Enter w polu nad listą i roli `combobox`. Do decyzji/odłożone: wpisy HA-2.44 w `docs/deferred-tasks.md`.
- 2026-12-03 tj (wf-review): accepted PR #75 — all criteria proven (filter click stays in-page on a production build, sticky panel and chips confirmed, slider 2–3 rule unit-tested and rendered at the top in place of the video header from a dev-only fixture absent from the production build, suggestions with field whitelist and red proof, phone bar at the top with cart at bottom-6, Back restores URL and scroll). tj checks the slider block in Studio after deploy (D2).
