---
id: HA-3.09
title: Sekcje 01/02 zawsze „tylko odbiór osobisty” — karta, koszyk i listing zgodne z checkoutem
status: todo
difficulty: S
model: null
model_approved: null
effort: null
branch: null
due: 2026-12-18
depends_on: []
blocked_by_questions: []
touches_db: true
touches_prod: false
pr: null
---

## Cel
Checkout odmawia wysyłki dla produktów z sekcji Hydry 01/02 (`hydra_section()`, migracja 016), ale `mustPickup()` w `cartAnalysis.ts` czyta tylko flagi produktu. Klient widzi więc na karcie „Dostępny · wysyłka kurierem”, a przy zamówieniu dostaje odmowę (deferred 2026-10-20, HA-2.31). Na jutrzejszej prezentacji to wyjdzie od razu. Sukces: jedno źródło prawdy, a karta, koszyk, listing i checkout mówią to samo.

## Zakres
- [ ] odczyt: jak checkout ustala sekcję (`hydra_section`), czy kolumna `shop_products.pickup_only` (GENERATED, migracja 020) też pomija sekcje 01/02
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
- `src/lib/shop/cartAnalysis.ts`, `supabase/migrations/016_pickup_enforcement.sql`, `020_*.sql`, `docs/deferred-tasks.md` (2026-10-20, HA-2.31)

## Notatki z realizacji
- 2026-12-17 tj: przed prezentacją sklepu 18.12; tor B
