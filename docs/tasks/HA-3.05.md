---
id: HA-3.05
title: Test płatności na prawdziwym sandboxie P24
status: todo
difficulty: S
model: null
model_approved: null
effort: null
branch: null
due: 2026-12-18
depends_on: [HA-2.08, HA-2.20]
blocked_by_questions: []
touches_db: false
touches_prod: true
pr: null
---

## Cel
Adapter P24 był testowany tylko na mocku. Przed startem sprzedaży musi przejść pełną ścieżkę na sandboxie P24 z prawdziwymi danymi dostępu. Sukces: zamówienie przechodzi rejestrację, płatność, notify i weryfikację, a błędne podpisy są odrzucane.

## Zakres
- [ ] odczyt stanu bieżącego: wartości sandbox w rejestrze inputów (status `confirmed`), `P24_MODE=sandbox`
- [ ] tj wpisuje dane sandbox do env (lokalnie, potem po akceptacji w Vercelu)
- [ ] `P24_NOTIFY_ALLOWED_IPS` = lista z dokumentacji P24 („Adresy IP serwerów”), sprawdzona przez tj na stronie P24 w dniu ustawiania; bez niej filtr z HA-2.20 odrzuca każde notify (403)
- [ ] pełna ścieżka: checkout → rejestracja → płatność sandbox → notify → verify → `paid`
- [ ] próby błędne: zły CRC / podpis, kwota niezgodna, duplikat notify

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
- 2026-12-17 tj: dane sandboxa od klienta 16.12 (O-09). Stary panel sandbox.przelewy24.pl: merchant ID = POS ID = 407398, `P24_CRC_KEY` = „Klucz do CRC”, `P24_API_KEY` = „Klucz do raportów”; „Klucz do zamówień” nieużywany; IP w panelu = `%` (dowolne). Cel: działająca płatność sandbox na prezentacji 18.12, środowisko: Vercel Preview (zamówienia `is_test`, nie idą do BL). Tor A.
- 2026-12-17 (Claude przez Vercel MCP, zgoda tj): env **Preview** ustawione: `P24_MODE=sandbox`, `P24_MERCHANT_ID`, `P24_POS_ID`, `P24_CRC_KEY`, `P24_API_KEY` (sensitive), `P24_NOTIFY_ALLOWED_IPS` (lista z dokumentacji P24 + DC1 91.216.191.181–185), `SHOP_MODE=verification` (zamówienia `is_test`, bez pushu do BL), `SITE_URL=https://hydra-arms-git-demo-tymon-jezionek.vercel.app` (alias gałęzi `demo`), `SHIPPING_PRICE_*` + `FREE_SHIPPING_THRESHOLD` (wartości wstępne O-10). `SUPABASE_SERVICE_ROLE_KEY` dla Preview ustawia tj. `SHOP_DISABLED` w Preview ma nieznaną wartość — agent sprawdza, czy /sklep jest widoczny na preview.
- 2026-12-08 tj: dawniej HA-2.23
