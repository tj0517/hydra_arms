---
id: HA-3.06
title: Start sprzedaży — przełączenie na produkcję
status: todo
difficulty: M
model: null
model_approved: null
effort: null
branch: null
due: null
depends_on: [HA-3.01, HA-3.05]
blocked_by_questions: [O-37]
touches_db: true
touches_prod: true
pr: null
---

## Cel
Po akceptacji P24 sklep ma zacząć realną sprzedaż. To moment, w którym zamówienia stają się danymi klientów i pieniędzy: nie wolno ich zmieniać ani usuwać, a każda pomyłka w konfiguracji kosztuje realne pieniądze. Sukces: produkcyjne klucze P24, BL na żywo, tryb weryfikacji wyłączony, zamówienia chronione, a pierwsze prawdziwe zamówienie przechodzi całą ścieżkę.

## Zakres
- [ ] BASELINKER_WAREHOUSE_HYDRA ustawione (magazyn własny Hydry w BL) — bez tego model mieszany z O-04 działa jak „tylko stan hurtowni"
- [ ] odczyt stanu bieżącego: `P24_MODE=production` możliwy (konto P24 aktywne), status wszystkich zależności, env Production w Vercelu (nazwy), crony, `BASELINKER_MOCK`, advisory Supabase (wklejone przez agenta)
- [ ] checklista przełączenia (runbook) w `docs/go-live.md`: kolejność kroków, kto robi, jak cofnąć; w tym elementy konfigurowane w BaseLinkerze, nie w kodzie: automatyzacje zaplecza z flowchartu (O-14) i integracja e-paragonów (O-16)
- [ ] ochrona `orders`/`order_items` przed zmianą historii (np. brak UPDATE/DELETE poza statusem przez service role), migracja
- [ ] propozycja diffu do project.md: `security.immutable: [orders, order_items]`, notatka o starcie
- [ ] test dymny po przełączeniu: jedno realne zamówienie o niskiej wartości (robi tj), potem zwrot
- [ ] `npm run inputs:check` w trybie live bez placeholderów (HA-2.16)
- [ ] własny SMTP i szablony w Supabase Auth Settings (deferred 2026-09-22)
- [ ] runbook okna oversell: częstotliwość syncu stanów po pushu zamówienia do BL (deferred 2026-09-23)
- [ ] weryfikacja awarii obrazu PG 17.6 przy wywołaniu cofniętej funkcji SECURITY DEFINER na instancji nieprodukcyjnej, przed startem (deferred 2026-09-23)

## Gotowe, gdy
- runbook przejrzany przez tj — **jak sprawdzić:** akceptacja tj w notatkach
- `npm run inputs:check` w trybie live zwraca 0 — **jak sprawdzić:** wklejony wynik
- red proof: próba usunięcia/zmiany kwoty zamówienia (lokalnie) → odrzucona — **jak sprawdzić:** wklejony błąd
- pierwsze realne zamówienie: P24 → `paid` → BL → mail — **jak sprawdzić:** wklejone SELECT, identyfikator w BL, zrzut maila (dane klienta zamaskowane)

## Poza zakresem
- nowe funkcje sklepu → etap 3

## Bramki STOP
- każdy krok runbooka dotykający prod, Vercela, P24 lub BL — osobna akceptacja tj
- migracja chroniąca zamówienia — akceptacja przed wdrożeniem
- zmiana `vercel.json` (crony) — akceptacja

## Kontekst
- project.md (security, bramki), `docs/deferred-tasks.md`, raporty HA-2.01–2.08

## Notatki z realizacji
- 2026-12-08 tj: dawniej HA-2.09
- 2026-12-08 tj: zależności przed przeniesieniem: HA-1.02, HA-1.03, HA-1.07, HA-2.02, HA-2.03, HA-2.04, HA-2.05, HA-2.06, HA-2.07, HA-2.08, HA-2.15, HA-2.16, HA-2.19, HA-2.20, HA-2.21, HA-2.23, HA-2.35 — wszystkie poza HA-2.05 (→ HA-3.01) i HA-2.23 (→ HA-3.05) są done, więc w `depends_on` zostają tylko HA-3.01 i HA-3.05.
- 2026-10-06 tj: dopisane zależności od HA-2.16, 2.19, 2.20, 2.21, 2.23 (plan „większość projektu na wartościach wstępnych”).
- 2026-10-19 tj (poza zadaniem, odczyt Vercela i Supabase): w env Production **nigdy nie było `SUPABASE_SERVICE_ROLE_KEY`** — `/api/shop/sync`, `/api/shop/orders/sync` i checkout padały na prod pustym 500 (`Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY` w Runtime Logs); 592 produkty w `shop_products` pochodziły z lokalnego `baselinker-sync.ts` na katalogu sandboxa 107789. Zrobione 2026-10-19: `SUPABASE_SERVICE_ROLE_KEY` i `SYNC_SECRET` dodane; `BASELINKER_TOKEN` → konto klienta, `BASELINKER_INVENTORY_ID=119068`, `BASELINKER_PRICE_GROUP=104511` (nowa; bez niej sklep brał „pierwszą grupę” z produktu); Redeploy. Sandbox usunięty z Supabase (592 produkty, 4 zamówienia testowe z 22.08 — `orders` puste). 5 084 produkty `auto` z ceną > 0 otagowane `approved` (`scripts/bl-approve.ts`). **Nadal nie w Vercelu, do tego zadania:** `BASELINKER_ORDER_SOURCE_ID`, `BASELINKER_STATUS_*` (push zamówień pomijany), `BASELINKER_WAREHOUSE_HYDRA`. Kryterium do dopisania przy go-live: odczyt listy env Production vs `.env.local.example` — nazwy, nie wartości.
- 2026-10-24 tj (wf-plan): zależność od HA-2.35 — po syncu z katalogu 119068 dzisiejszy listing pokaże 1 000 z 5 084 produktów; start bez listingu server-side odrzucony (D2 = A).
- 2026-10-26 tj (HA-2.22): sync czyta pole „Marża %” wszystkich dopasowanych produktów przy każdym przebiegu (opcja A, czas odczytu w logu: `margin field read … s`). Jeśli tu dojdą częste synce (np. Kolba co 3 h), rozważyć wariant C: jeden pełny odczyt pola na dobę + cache wspólny dla trzech hurtowni.
- 2026-12-08 tj: przed startem sprzedaży domena send.hydra-arms.com musi być zweryfikowana w Resend — od niej zależą też maile sklepu (potwierdzenia zamówień, formularz kontaktowy), nie tylko alarm; sprawdzić RESEND_FROM_EMAIL w Vercelu.
