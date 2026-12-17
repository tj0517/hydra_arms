---
id: HA-3.09
title: Sekcje 01/02 zawsze „tylko odbiór osobisty” — karta, koszyk i listing zgodne z checkoutem
status: done
difficulty: M
model: claude-opus-5-5
model_approved: null
effort: null
branch: fix/ha-3.09-pickup-sections
due: 2026-12-18
depends_on: []
blocked_by_questions: []
touches_db: true
touches_prod: false
pr: https://github.com/tj0517/hydra_arms/pull/84
---

## Cel
Checkout odmawia wysyłki dla produktów z sekcji Hydry 01/02 (`hydra_section()`, migracja 016), ale `mustPickup()` w `cartAnalysis.ts` czyta tylko flagi produktu. Klient widzi więc na karcie „Dostępny · wysyłka kurierem”, a przy zamówieniu dostaje odmowę (deferred 2026-10-20, HA-2.31). Na jutrzejszej prezentacji to wyjdzie od razu. Sukces: jedno źródło prawdy, a karta, koszyk, listing i checkout mówią to samo.

## Jak to ma wyglądać
Uzgodnione z tj 2026-12-17 — budować dokładnie to.
- **Lista:** każdy produkt z sekcji 01/02 ma na kafelku „Tylko odbiór osobisty w Krakowie” (przy niskim stanie istniejący wariant „Ostatnie sztuki · …”), nigdy „wysyłka kurierem”.
- **Filtr dostawy:** taki produkt jest pod „Tylko odbiór osobisty”, a nie pod „Wysyłka kurierem”.
- **Strona produktu**, nad ilością i „Dodaj do koszyka”, dla każdego produktu, którego to dotyczy (nie tylko broń i amunicja):
  - tylko odbiór → istniejąca informacja „⚠ PRODUKT DOSTĘPNY WYŁĄCZNIE DO ODBIORU OSOBISTEGO”;
  - 18+ → istniejąca informacja „⚠ PRODUKT PRZEZNACZONY DLA OSÓB PEŁNOLETNICH (18+)”;
  - jedno i drugie → obie, najpierw wiek;
  - żadne → brak informacji.
- **Strona grupy wariantów:** informacje zmieniają się razem z wybranym wariantem.
- **Koszyk:** „Odbiór osobisty w Hydra Arms”; gdy są też zwykłe produkty — „Część produktów wymaga odbioru osobistego w Hydra Arms”.
- **Zamówienie:** klient od początku widzi odbiór i nie dostaje odmowy na końcu.
- **Wyprzedany produkt:** kafelek nadal mówi „Niedostępny”.
- Produkt 01/02 bez flag dostaje tylko informację o odbiorze — bez „18+” i bez „Wymaga pozwolenia”.
- Koszyk zapisany w przeglądarce przed zmianą poprawia się najpóźniej przy zamówieniu.
- Teksty i wygląd kafelka oraz koszyka bez zmian.

## Zakres
- [ ] odczyt: jak checkout ustala sekcję (`hydra_section`), czy kolumna `shop_products.pickup_only` (GENERATED, migracja 019) też pomija sekcje 01/02
- [ ] `mustPickup()` uwzględnia sekcję 01/02 tym samym kryterium co checkout (jedno źródło, bez kopiowania listy kategorii)
- [ ] jeśli `pickup_only` też pomija sekcje: nowa migracja `0NN_…` (nigdy edycja istniejącej) + SQL na prod dla tj i zapytanie weryfikujące
- [ ] karta produktu, koszyk i filtr „tylko odbiór” na liście pokazują odbiór osobisty dla produktu z sekcji 01/02 bez flag

## Gotowe, gdy
- seedowy produkt sekcji 01 bez flag (np. 312001) pokazuje na karcie odbiór osobisty, a nie wysyłkę — **jak sprawdzić:** zrzut z testu Playwright (element w widoku, ~2 s)
- red proof: test, który przed zmianą pada („wysyłka” na karcie dla 312001), po zmianie przechodzi — **jak sprawdzić:** wynik testu przed i po
- ten sam produkt ma `pickup_only = true` w lokalnej bazie — **jak sprawdzić:** wklejony SELECT
- `npm run test:shop` zielone na lokalnym stacku toru — **jak sprawdzić:** wklejone podsumowanie

## Poza zakresem
- zmiana samych reguł, które sekcje wymagają odbioru (bramka STOP project.md) → osobna decyzja tj
- wyłącznik całego sklepu, ochrona zamówień, przegląd RLS → przed startem sprzedaży (HA-3.06)

## Bramki STOP
- wdrożenie migracji na prod — SQL dla tj, „prod migration first, merge after”
- każda zmiana reguł `product_type` / tras fulfillmentu

## Kontekst
- `src/lib/shop/cartAnalysis.ts`, `supabase/migrations/016_pickup_enforcement.sql`, `019_shop_listing.sql`, `021_shop_variant_groups.sql`, `docs/deferred-tasks.md` (2026-10-20, HA-2.31)

## Notatki z realizacji
- 2026-12-17 tj: przed prezentacją sklepu 18.12; tor B
- 2026-12-17 tj: tor B dostaje własny stack 593xx (`project_id` `ha_b`, tylko lokalnie przez skip-worktree), DCS tor A działa dalej; zgoda na zmianę `scripts/lib/prodGuard.ts` (port z `supabase/config.toml`) jako osobny commit
- 2026-12-17 tj (review PR #84): kod i migracja 022 w porządku, jeszcze nie odebrane; gałąź wmergowana do `demo` na polecenie tj (a4adedf), /sklep/710962974 na Preview pokazuje obie informacje
- 2026-12-17 tj: odbiór PR #84 — CI zielone na 49ba2ce (374 passed), strona produktu i koszyk obejrzane na podglądzie demo, migracja 022 na prod przed merge'em.

## Decyzje techniczne
- 2026-12-17 · reguła w jednej funkcji SQL `product_pickup_only()`, wołanej przez triggery i backfill · jedno miejsce do zmiany · odrzucone: powtórzenie warunku w każdym triggerze
- 2026-12-17 · kolumna `pickup_only` zamieniona w miejscu (`DROP EXPRESSION`) + triggery · zostaje kolumna, wartości i indeks · odrzucone: nowa kolumna, widok, liczenie sekcji przy każdym odczycie listy
- 2026-12-17 · trigger kategorii działa raz na polecenie i liczy tylko poddrzewa kategorii ze zmienioną nazwą lub rodzicem · nocny sync bez zmian nie dotyka produktów · odrzucone: trigger na każdy wiersz kategorii
- 2026-12-17 · blokada doradcza (produkt współdzielona, zmiana kategorii wyłączna), brana przed blokadami wierszy · bez niej produkt zapisany w trakcie zmiany nazwy kategorii zostałby ze starą wartością · odrzucone: pominięcie wyścigu
- 2026-12-17 · ręczny zapis `pickup_only` jest nadpisywany regułą · kolumna nie może się rozjechać · odrzucone: błąd przy zapisie
- 2026-12-17 · guard odmawia każdego celu (także prod z odblokowaniem), gdy nie da się odczytać portu z configu · wariant ostrzejszy · odrzucone: odmowa tylko dla adresów lokalnych
