---
id: HA-3.17
title: Płatność i zamówienie — powrót z P24, przelew w drodze, rezerwacja towaru koncesjonowanego
status: todo
difficulty: L
model: null
model_approved: null
effort: null
branch: null
due: null
depends_on: [HA-3.16]
blocked_by_questions: []
touches_db: true
touches_prod: false
pipe: A
conflicts_with: [HA-3.16, HA-3.19]
pr: null
---

## Cel
Audyt HA-3.13 pokazał dwa miejsca, w których klient po płatności nie wie, co się dzieje (nr 13 i 14), a nr 14 grozi podwójną wpłatą. Decyzja tj z 2026-12-17 mówi, że towar koncesjonowany (Regulamin § 3.3) to bezpłatna rezerwacja z umową i zapłatą w sklepie, a dziś każde zamówienie z odbiorem idzie do P24. Do tego zamówienie opłacone bez powrotu do sklepu czeka tylko na powiadomienie P24. Sukces: każdy stan zamówienia ma jasny ekran, a zamówienie broni lub amunicji nie przechodzi przez P24.

## Jak to ma wyglądać
Uzgodnione z tj 2026-12-21. Wygląd: istniejące ekrany zamówienia (HA-3.05), podgląd u tj.
- **„Wstecz” z P24 (audyt 13):** klient trafia na stronę swojego zamówienia: „Zamówienie czeka na płatność” i przycisk „Zapłać”. Koszyk jest pusty, bo zamówienie już powstało.
- **Przelew w drodze (audyt 14):** ekran „Płatność w toku — potwierdzimy mailem”, **bez** przycisku „Zapłać ponownie”. Nie przechodzi sam w „Płatność nie doszła do skutku”, dopóki P24 nie zgłosi odrzucenia.
- **Opłacone bez powrotu:** zamówienie, za które klient zapłacił i nie wrócił do sklepu, zmienia się na opłacone także bez otwarcia jego strony (okresowe sprawdzanie zamówień „czeka na płatność”).
- **Oś statusu (deferred 2026-09-23):** strona zamówienia pokazuje na osi także stan „czeka na płatność”.
- **Towar koncesjonowany (decyzja tj 2026-12-17):** zamówienie zawierające towar z § 3.3 kończy się ekranem „Rezerwacja przyjęta — umowa i zapłata w sklepie w Krakowie”, bez P24. Przy koszyku podzielonym część wysyłkowa jest opłacana przez P24, a część koncesjonowana jest rezerwacją; klient widzi oba wyniki.
- **Pozostałe zamówienia z odbiorem osobistym:** bez zmian, płatność tylko przez P24 (tj 2026-12-21). Rozbieżność z Regulaminem § 5 zgłoszona klientowi (O-39), tekstu Regulaminu nie zmieniamy.

**Czego nie będzie:** płatności przy odbiorze, przelewu tradycyjnego poza P24, automatycznego anulowania nieopłaconych zamówień, zmian w P24 na produkcji.

**Moje założenia (zatwierdzone razem z planem):** „towar koncesjonowany” = produkty, które dziś wymagają pozwolenia (`requires_license`); zamówienie-rezerwacja trafia do BaseLinkera jak zwykłe, z innym statusem (wartość statusu z env, jak w HA-2.09).

## Zakres
- [ ] odczyt stanu bieżącego: zachowanie po „Wstecz” i przy statusie „oczekuje” w sandboxie P24 (HA-3.05, zamówienie ED402FB4 z audytu), jak `checkout_create_order` i `cartAnalysis.ts` dzielą koszyk, co dziś wyznacza „wymaga pozwolenia”
- [ ] strona zamówienia po powrocie przez „Wstecz” (audyt 13)
- [ ] ekran oczekiwania na wpłatę bez ponownej płatności (audyt 14)
- [ ] okresowe sprawdzanie zamówień `pending_payment` w `/api/shop/orders/sync` (deferred 2026-12-17 HA-3.05)
- [ ] `pending_payment` na osi statusu (deferred 2026-09-23 HA-2.01)
- [ ] rezerwacja bez P24 dla towaru koncesjonowanego, z podziałem koszyka (deferred 2026-12-17 HA-3.05)

## Gotowe, gdy
- **Wstecz z P24:** test (mock P24): utworzone zamówienie + powrót bez płatności → strona zamówienia z „Zapłać”, nie pusty koszyk — **jak sprawdzić:** nazwa testu + wynik; red proof na `origin/main`
- **Przelew w drodze:** test: status „oczekuje” przez 30 s → ekran oczekiwania, brak przycisku ponownej płatności; odrzucenie z P24 → ekran niepowodzenia — **jak sprawdzić:** nazwy testów + wynik
- **Bez powrotu:** test: zamówienie opłacone w mocku P24 bez otwarcia strony zmienia status na `paid` po przebiegu `orders/sync`; zamówienie nieopłacone zostaje `pending_payment` — **jak sprawdzić:** test + wklejony SELECT z lokalnej bazy; red proof
- **Rezerwacja:** koszyk z produktem wymagającym pozwolenia → zamówienie bez rejestracji transakcji P24 (licznik wywołań mocka = 0) i z ekranem rezerwacji; koszyk mieszany → jedno opłacone, jedno rezerwacja — **jak sprawdzić:** testy + SELECT zamówień i płatności z lokalnej bazy; red proof
- **Całość:** `npm run test:shop` i testy P24 zielone, CI zielone, podgląd u tj — **jak sprawdzić:** podsumowanie, link CI, „widziałem” tj

## Poza zakresem
- domena nadawcy w Resend i potwierdzenie u wsparcia P24, że `verify` wolno wywołać przed powiadomieniem → odłożone (tj 2026-12-21), przed HA-3.06
- zmiana treści Regulaminu → klient (O-39)
- przełączenie na produkcyjne P24 → HA-3.06

## Bramki STOP
- zmiana tras fulfillmentu (koncesjonowane = rezerwacja) → bramka projektowa; pokaż skutek po ludzku i czekaj
- nowa migracja: SQL na prod dla tj, „prod migration first, merge after”
- nowa zmienna env (status rezerwacji w BL) → zmiana env w Vercel robi tj
- STOP, podgląd: nowe i zmienione ekrany na działającym serwerze u tj

## Kontekst
- `docs/audits/HA-3.13.md` (PR #87) — punkty 13, 14, sekcja „Płatności”
- `docs/tasks/HA-3.05.md`, `src/lib/p24/`, `src/app/api/shop/payments/`, `src/app/api/shop/orders/`, `src/app/api/shop/order-status/`
- `src/lib/shop/cartAnalysis.ts`, `supabase/migrations/006_checkout_atomic.sql`, `007_fulfillment_routes.sql`, `016_pickup_enforcement.sql`
- `legal/` — Regulamin § 3.3 i § 5

## Decyzje techniczne
- 2026-12-21 · pipeline A po HA-3.16 · ta sama kasa i `cartAnalysis.ts` · blokada z HA-3.19 (strona zamówienia w `/konto`)
- 2026-12-21 · rezerwacja osobno od HA-3.16 · zmienia, kto i kiedy płaci, i przechodzi bramkę tras fulfillmentu · odrzucono dołączenie do HA-3.16

## Notatki z realizacji
- 2026-12-21 tj: po „Wstecz” z P24 strona zamówienia; przy przelewie w drodze ekran oczekiwania bez „Zapłać ponownie”; odbiór osobisty zwykłych produktów tylko przez P24, Regulaminu nie zmieniamy, rozbieżność do klienta (O-39)
