---
id: HA-3.15
title: Luki sklepu po uwagach klientki — jedna pozycja na grupę wariantów w blokach Sanity, kolejność rozmiarów, wyszukiwanie wielu słów, bez nazwy hurtowni na stronie produktu, „Pokaż N wyników”
status: done
difficulty: L
model: claude-opus-5-5
model_approved: null
effort: high
branch: feat/ha-3.15-shop-gaps
due: null
depends_on: [HA-3.04]
blocked_by_questions: []
touches_db: true
touches_prod: false
pr: https://github.com/tj0517/hydra_arms/pull/89
---

## Cel
21.12 porównano działający sklep z listą uwag klientki. Większość listy jest już w kodzie (slider HA-2.44, kafelki z ikonami HA-2.43, przyklejone filtry, chipy filtrów, pasek filtrów na telefonie, powrót „Wstecz” w to samo miejsce, podpowiedzi w nagłówku, jedna karta na grupę wariantów na liście) i czeka tylko na treści w Sanity Studio. W kodzie zostały luki: bloki produktów z Sanity pokazują każdy rozmiar jako osobny kafelek, wybór wariantu sortuje rozmiary odzieżowe alfabetycznie, wyszukiwanie kilku słów nic nie znajduje, jeśli słowa nie stoją obok siebie w tej kolejności („Bokserki Comfort”, „Templars Gear PT5” → „Brak wyników”), strona produktu pokazuje klientom nazwę hurtowni („SKU Spechurt”, „Źródło opisu: Spechurt”, „SKU: SPECHURT-48827-2”), a przycisk w arkuszu filtrów na telefonie mówi „Pokaż N produktów” zamiast „Pokaż N wyników”.

## Jak ma wyglądać
- Nowości, Polecane i każdy inny blok produktów z Sanity pokazują jeden kafelek na grupę wariantów — tę samą kartę grupy co na liście („od X zł”, „Wybierz wariant”, link do strony grupy `/sklep/grupa/{klucz grupy}`). Blok nigdy nie pokazuje dwóch rozmiarów tego samego produktu obok siebie; zwolnione miejsce dostaje następny produkt, który blok by pokazał.
- Wybór wariantu na stronie grupy układa rozmiary odzieżowe XS, S, M, L, XL, XXL, 3XL… a rozmiary liczbowe rosnąco; wszystko inne zachowuje dzisiejszą kolejność.
- Wyszukiwanie (pole nad listą, wyszukiwarka w nagłówku i jej podpowiedzi): produkt pasuje, jeśli jego nazwa lub SKU zawiera którekolwiek z wpisanych słów, w dowolnej kolejności. Produkty pasujące do większej liczby słów są pierwsze. Ta kolejność trafności działa tylko przy aktywnej frazie i gdy klient nie wybrał sortowania; wybrane sortowanie wygrywa. Bez frazy nic się nie zmienia. Przy aktywnej frazie menu sortowania ma pierwszą opcję „Trafność”, domyślnie wybraną; wybrane „Nazwa A–Z” naprawdę sortuje A–Z (tj 2026-12-21).
- Strona produktu: tabela „Dane techniczne” nie pokazuje wierszy `SKU Kolba`, `SKU Sharg`, `SKU Spechurt` i `Źródło opisu`. Strona nigdzie nie pokazuje SKU — ani linii „SKU: …”, ani bladego SKU na zdjęciu; linia EAN zostaje. Wariant bez etykiety „Wariant” nie pokazuje w wyborze swojego SKU.
- Filtry na liście (panel na komputerze i arkusz na telefonie): parametry `SKU Kolba`, `SKU Sharg`, `SKU Spechurt` i `Źródło opisu` nie są oferowane jako filtr ani liczone; filtr z takim kluczem w adresie jest pomijany.
- Arkusz filtrów na telefonie: przycisk mówi „Pokaż N wyników” z poprawną odmianą (1 wynik, 2–4 wyniki, 5+ wyników, 12–14 wyników, 22–24 wyniki).
- Bez zmian: dane w BaseLinkerze i Supabase, adres grupy (`/sklep/grupa/spechurt-…`), zdjęcia, opisy, koszyk, checkout, e-maile.

## Zakres
- [x] 1. Odczyt stanu: każda pozycja listy klientki — w kodzie / w kodzie, czeka na Sanity / brak, z dowodem (plik, typ bloku); grupa `spechurt-48827` na prod odczytem; luki 3–6 potwierdzone na `main`
- [x] 2. Ten plik + wiersz w `INDEX.md` (status `in_progress`, trudność L) w pierwszym commicie gałęzi
- [x] 3. Bloki: `resolveBlockProducts` składa produkty jednej grupy w jedną kartę grupy (te same dane karty co lista), wypełnia zwolnione miejsca, poza tym zachowuje kolejność przypiętą/ręczną
- [x] 4. Kolejność rozmiarów w `sortForPicker`; `pickerLabel` bez fallbacku na SKU (neutralny fallback bez danych hurtowni)
- [x] 5. Wyszukiwanie: migracja `023_…sql` zastępuje `shop_listing` — fraza dzielona na słowa (bez akcentów i wielkości liter, metaznaki LIKE nadal escapowane), dopasowanie na dowolne słowo w nazwie lub SKU, przy aktywnej frazie i bez wybranego sortowania kolejność po liczbie trafionych słów, potem dzisiejszy domyślny porządek; reszta funkcji bez zmian (filtry, liczniki, grupy, pickup_only, rozmiar strony, security definer, search_path, uprawnienia); podpowiedzi i wyszukiwarka w nagłówku tak samo; wąski zbiór roboczy (`work_mem` prod ~2 MB)
- [x] 6. Strona produktu: cztery parametry hurtowni ukryte w tabeli „Dane techniczne” jawną listą w jednym miejscu, bez linii SKU i bez SKU na zdjęciu, EAN zostaje
- [x] 7. Arkusz filtrów na telefonie: „Pokaż N wyników” z odmianą (istniejący helper liczby mnogiej, jeśli jest), test jednostkowy form, aktualizacja testów ze starym tekstem
- [x] 7a. Filtry listy: te same cztery parametry hurtowni wyłączone z filtrów i liczników w 023 (ta sama lista co strona produktu)
- [ ] 8. Raport z dokładnym SQL 023 na prod i zapytaniem weryfikacyjnym; „najpierw migracja na prod, potem merge”

## Gotowe, gdy
- tabela z kroku 1 z dowodem (plik/zapytanie) dla każdego wiersza — **jak sprawdzić:** raport
- bloki: test na seedzie (grupa wariantów 315001–315003) pokazuje blok typu Nowości z jednym kafelkiem grupy, linkiem do `/sklep/grupa/{klucz grupy}` i następnym produktem w zwolnionym miejscu; red proof — ten sam test pada na `main` — **jak sprawdzić:** wklejone wyniki
- wybór wariantu: test jednostkowy układa `["XL","L","M","S","XXL","XS"]` jako XS, S, M, L, XL, XXL, a wariant bez etykiety nie pokazuje SKU (red proof na `main` tylko dla tych dwóch); `["44","40","42"]` → 40, 42, 44 jako test-strażnik (na `main` już przechodzi) — **jak sprawdzić:** wynik `npm run test:unit`
- wyszukiwanie: lokalnie dwusłowne zapytanie, którego słowa nie sąsiadują w nazwie („Plecak Multicam” → 302002), zwraca produkt na liście i w `/api/shop/suggest`; red proof na `main` (0 wyników); produkt pasujący do dwóch słów stoi wyżej niż pasujący do jednego, bez sortowania; z `sort=price_asc` wygrywa cena; wszystkie istniejące testy listy przechodzą, w tym liczniki (decyzja B) i karty grup — **jak sprawdzić:** wklejone wyniki
- czas: drugie wywołanie `shop_listing` w sesji z frazą 3-słowną na seedzie 15k z HA-3.04, przed i po 023; bez zapisu na dysk (`EXPLAIN (ANALYZE, BUFFERS)` bez temp written) — **jak sprawdzić:** wklejone pomiary
- strona produktu: test Playwright na produkcie z seeda z czterema parametrami hurtowni nie pokazuje żadnego z nich, tekstu „SKU” ani SKU na zdjęciu, a pokazuje EAN; red proof na `main` — **jak sprawdzić:** wynik testu
- przycisk „Pokaż N wyników”: test jednostkowy form 0, 1, 2, 5, 12, 22, 902; testy ze starym tekstem zaktualizowane — **jak sprawdzić:** wynik testów
- filtry listy: w kategorii z produktami o różnych `Źródło opisu` / `SKU …` żaden z czterech kluczy nie jest w `specs`, a `spec=Źródło opisu:…` nie zawęża wyników; red proof na `main` — **jak sprawdzić:** test RPC
- `/api/shop/suggest` nadal przechodzi test białej listy pól (bez `price_purchase`)
- `npm run test:unit` i zestaw Playwright sklepu zielone poza znanymi awariami z `docs/deferred-tasks.md` (wymienione z nazwy)

## Poza zakresem
- dodanie slidera, ikon kafelków, banerów czy wyboru Nowości/Polecanych w Sanity Studio — treść (tj lub klientka)
- ilustracje kategorii w stylu rysunku technicznego — projekt graficzny
- wąskie, rotujące banery między sekcjami — osobne zadanie przez /wf-plan (wpis w deferred)
- czyszczenie tekstu hurtowni z opisów, znaki wodne hurtowni, zdjęcia z `hurt.sharg.pl`, prefiks `SPECHURT-` w BaseLinkerze, nazwa hurtowni w adresie grupy — osobne zadanie o treściach hurtowni
- SKU w koszyku, e-mailach zamówień i BaseLinkerze — lista miejsc w raporcie, wpis w deferred
- tolerancja literówek / wyszukiwanie rozmyte, Meilisearch
- poprawki mapowania kategorii (HA-2.45 zrobione)
- kod przywracania przewijania po „Wstecz” — działa domyślnie (HA-2.44), pokryte testami

## Bramki STOP
- po kroku 1: tabela stanu → decyzja tj (2026-12-21: „go” ze zmianami, notatki niżej)
- przed review: podgląd na żywo (port z `wf-pipe`), uwagi tj

## Kontekst
- `docs/deferred-tasks.md` (wpis HA-3.04 z 2026-12-09), `docs/tasks/HA-3.04.md`, `docs/tasks/HA-2.44.md`
- `src/lib/shop/productBlocks.ts`, `src/lib/shop/variants.ts`, `supabase/migrations/022_pickup_only_sections.sql`, `src/app/api/shop/suggest/route.ts`, `src/components/shop/ProductDetailClient.tsx`, `src/components/shop/MobileFilterSheet.tsx`, `xml-integration/bl-match-key.ts`

## Stan z kroku 1 (origin/main a4fbf21, 2026-12-21)
- slider (`shopHeroSliderBlock`) — w kodzie, czeka na Sanity — `src/sanity/schemas/shop/shopHeroSliderBlock.ts:10`, `src/app/(main)/sklep/page.tsx:72-87`
- kafelki z ikonami (`shopTileGridBlock`, wariant `icon`) — w kodzie, czeka na Sanity — `shopTileGridBlock.ts:66-72`, `ShopPageSections.tsx:366,386`
- wyszukiwanie na żywo z miniaturą i ceną — w kodzie — `SearchSuggest.tsx:224,234`
- jedna karta na grupę: lista — w kodzie (`022…sql:272-282`, `ProductCard.tsx:181,208`); bloki Sanity — brak (`productBlocks.ts:48-90`)
- kafelki w stylu rysunku technicznego — brak (projekt graficzny, poza zakresem)
- nazwa hurtowni u klienta — strona produktu: tabela bez filtra (`ProductDetailClient.tsx:100-103`), SKU na zdjęciu (`:180-184`), linia SKU/EAN (`:228-230`); opisy i zdjęcia — poza zakresem
- przyklejony panel filtrów z wewnętrznym przewijaniem — w kodzie — `SklepClient.tsx:257`
- chipy aktywnych filtrów — w kodzie — `ActiveFilterChips.tsx`, `SklepClient.tsx:306`
- pasek „Filtry (n) / Sortuj” na telefonie — w kodzie — `MobileFilterSheet.tsx:120,130,143`; przycisk „Pokaż N produktów” (`:205`) → zmiana w tym zadaniu
- wąskie rotujące banery — brak (osobne zadanie)
- powrót „Wstecz”: filtry w URL (`SklepClient.tsx:122-131`); przewijanie — w kodzie (domyślne zachowanie Next.js), pokryte testami `tests/shop/mobile-bar-back-nav.spec.ts` i testem Wstecz w `npm run test:shop-prod` (`playwright.shop-prod.config.ts`)
- Nowości vs Polecane — w kodzie, czeka na Sanity — `shopProductPickerBlock.ts:27-30`, `productBlocks.ts:44-87`
- audyt mapowania kategorii (HA-2.45) — zrobione — `docs/tasks/HA-2.45.md:4`, PR #72
- prod: grupa `spechurt-48827` = 3 aktywne (L, M, XL); 104 grupy, 131 aktywnych produktów w grupach
- luka wyszukiwania na `main`: prod „Bokserki Comfort” 0 / „Templars Gear PT5” 0 (cała fraza); lokalnie `shop_listing(…'Plecak Multicam'…)` total 0 przy 302002 „Plecak taktyczny 40L Multicam”
- wybór wariantu na `main`: `L,M,S,XL,XS,XXL`; wariant bez etykiety → `SPECHURT-48827-2`; liczbowe `40,42,44` już poprawne

## Decyzje techniczne
- 2026-12-21 · `supabase/.temp/cli-latest` w worktree pipeline’u B: przywrócony i `git update-index --skip-worktree` (tylko ten worktree) · Supabase CLI nadpisuje śledzony plik i `wf-pipe take` odmawia na brudnym `git status` · odrzucone: commit zmiany pliku, poprawka `wf-pipe`
- 2026-12-21 · lokalny `seed.sql`: 304002 dostaje `SKU Kolba/Sharg/Spechurt` + `Źródło opisu` (EAN już ma), 314001 dwie kolejne wartości — produkt do testu strony i ≥ 2 wartości w kategorii 4003 do testu filtrów · odrzucone: wstawianie danych w samym teście (strona i lista czytają przez cache)
- 2026-12-21 · odmiana liczebników w `src/lib/shop/plural.ts` (`plPlural`, `pluralProducts`, `pluralResults`) — ta sama reguła co dotychczasowe `pluralProducts` z `ListingToolbar.tsx`, przeniesiona, żeby dało się ją przetestować bez Reacta · odrzucone: druga kopia reguły w `MobileFilterSheet`
- 2026-12-21 · `pickerLabel` bez etykiety → „Wariant <id>” (id i tak jest publiczne w `?wariant=<id>`), nigdy SKU · odrzucone: nazwa produktu (dla rekordów rozmiarów kończy się etykietą innego wariantu), pusty przycisk
- 2026-12-21 · kolejność rozmiarów odzieżowych tylko, gdy KAŻDY wariant z etykietą jest rozmiarem (XXS…XS, S, M, L, XL, XXL, 3XL…; „2XL” = XXL); grupa mieszana zostaje przy dzisiejszym porządku naturalnym (liczby rosnąco) · odrzucone: porównanie parami (niespójny porządek w grupie mieszanej)
- 2026-12-21 · lista parametrów hurtowni w jednym miejscu: `src/lib/shop/publicFeatures.ts` (`HIDDEN_FEATURE_KEYS`, bez wielkości liter i spacji na brzegach); SQL 023 ma tę samą listę jako stałą, test jednostkowy sprawdza listę z `bl-match-key.ts` · odrzucone: import `xml-integration` do komponentu klienta
- 2026-12-21 · wyszukiwanie w 023: fraza dzielona na białych znakach, do 10 różnych słów (bez wielkości liter), każde słowo osobno escapowane; dopasowanie na dowolne słowo (`ILIKE ANY`) · odrzucone: pełnotekstowe `tsvector` (inny sposób dopasowania fragmentów słów niż dotąd, indeks/kolumna = większa zmiana)
- 2026-12-21 · „Trafność” = nowa wartość `p_sort = 'relevance'`: liczba trafionych słów malejąco, potem nazwa A–Z; grupa liczy się po najlepszym wariancie; przy 0–1 słowie = A–Z (każda karta trafia raz, liczenie pominięte). Liczenie inline, nazwa bez akcentów raz na wiersz (`OFFSET 0`) — zmierzone 3 warianty na 15k: podzapytanie per wiersz ~83 ms, LATERAL ~101 ms, wybrany ~62 ms · odrzucone: pozostałe dwa
- 2026-12-21 · aplikacja: brak `sort` w adresie = domyślny dla frazy (`relevance` z frazą, inaczej `name_asc`); w adresie zostaje każde sortowanie różne od domyślnego, więc wybrane „Nazwa A–Z” przy frazie wygrywa; sortowanie niewybrane podąża za frazą; `sort=relevance` bez frazy = A–Z · odrzucone: osobny parametr „sort wybrany”
- 2026-12-21 · bloki: karta grupy jak na liście (reprezentant: na stanie, najtańszy, najniższe id; „od” = min/max cen; stan = suma; liczba wariantów) liczona ze WSZYSTKICH aktywnych wariantów grupy; stan bez odejmowania rezerwacji (bloki czytają tabelę przez PostgREST, jak dotąd) — lista odejmuje rezerwacje, więc przy zarezerwowanym wariancie suma może się różnić · odrzucone: wywołanie `shop_listing` z bloku (nie ma trybu „po id / po dacie”)
- 2026-12-21 · bloki: zwolnione miejsca dobierane stronami po 24 wiersze (maks. 10 stron na blok); tryb ręczny zachowuje kolejność ze Studio i tylko łączy warianty jednej grupy (bez dobierania — lista jest wybrana ręcznie) · odrzucone: jedno duże zapytanie „limit × 3”
- 2026-12-21 · klucz cache bloków `shop-block` → `shop-block-v2`, żeby po wdrożeniu nie wisiały przez ≤ 300 s bloki z kafelkiem na rozmiar · odrzucone: ręczna rewalidacja po wdrożeniu
- 2026-12-21 · fixture `new-arrivals` w `shopSectionsFixture.ts` (blok „Nowości”, tylko dev + `SHOP_TEST_FIXTURES=1`) — test i zrzuty bloku bez zapisu w Sanity · odrzucone: blok w produkcyjnym Sanity
- 2026-12-21 · red proofy: aplikacja z `origin/main` (pliki `src` przywrócone na czas biegu w tym samym worktree, testy i fixture z gałęzi), baza z funkcją 022, ten sam seed; cache danych Next (`.next/dev/cache/fetch-cache`) czyszczony przed biegiem — pierwszy bieg bloku na `main` przeszedł na cache z gałęzi i nie był dowodem · odrzucone: osobny worktree w scratchpadzie (Turbopack nie rozwiązuje `next` przez symlink `node_modules`)

## Notatki z realizacji
- 2026-12-21 tj: zadanie uzgodnione; tor B (A zajęty); model Opus 5.5, effort high
- 2026-12-21 tj (bramka po kroku 1): przewijanie po „Wstecz” nie jest luką — działa domyślnie (HA-2.44), testy `mobile-bar-back-nav.spec.ts` i test Wstecz w `test:shop-prod`; bez kodu przewijania
- 2026-12-21 tj: przycisk w arkuszu filtrów na telefonie — „Pokaż N wyników”
- 2026-12-21 tj: wąskie rotujące banery — poza HA-3.15, osobne zadanie (wygląd najpierw do akceptacji tj), wpis w deferred
- 2026-12-21 tj: rozmiary liczbowe — tylko test-strażnik; red proof wyboru wariantu tylko dla rozmiarów odzieżowych i fallbacku SKU
- 2026-12-21 tj: wyszukiwanie — dopasowanie na DOWOLNE słowo (nie wszystkie), więcej trafionych słów wyżej; dowód po 023: „dowolne słowo” + kolejność
- 2026-12-21 tj: parametry hurtowni i EAN na jednym produkcie w lokalnym `seed.sql` — decyzja techniczna agenta
- 2026-12-21 tj: `cli-latest` + `skip-worktree` — OK, wpis w deferred
- 2026-12-21 tj: parametry hurtowni w filtrach listy (prod: `SKU Kolba` jako filtr w 40 kategoriach, `SKU Spechurt` 23, `SKU Sharg` 15, `Źródło opisu` 19) — ukryć w HA-3.15, w migracji 023
- 2026-12-21 tj: menu sortowania przy aktywnej frazie — nowa pierwsza opcja „Trafność”, domyślnie wybrana; wybrane „Nazwa A–Z” naprawdę sortuje A–Z; bez frazy menu jak dziś
- 2026-12-21 tj: podgląd obejrzany i przyjęty
- 2026-12-21 tj (wf-review): odbiór PR #89. Migracja 023 wgrana na prod przez SQL Editor przed merge'em; weryfikacja odczytem: md5 538077f0ade9dc8d66f5dafd585c1eba, proacl {postgres=X/postgres,service_role=X/postgres}, proconfig {"search_path=public, extensions"}, secdef true, „Bokserki Comfort” = 6 wyników (na 022: 0), filtry hurtowni w kategorii 9755763 = brak. Vercel Preview na bazie prod: Nowości — jedna karta na grupę wariantów („3 warianty · Wybierz wariant”) zamiast osobnych rozmiarów; „Bokserki Comfort” z sortowaniem „Trafność”; strona grupy spechurt-48827 — rozmiary M, L, XL, bez SKU; /sklep/712791545 — bez „SKU Kolba”, „Źródło opisu” i linii SKU, EAN zostaje. Podgląd lokalny przyjęty wcześniej. Model: Opus high.
