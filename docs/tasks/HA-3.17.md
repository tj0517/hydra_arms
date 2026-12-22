---
id: HA-3.17
title: Płatność i zamówienie — powrót z P24, przelew w drodze, rezerwacja towaru koncesjonowanego
status: done
difficulty: L
model: claude-opus-5-6
model_approved: null
effort: high
branch: feat/ha-3.17-payment-reservation
due: null
depends_on: [HA-3.16]
blocked_by_questions: []
touches_db: true
touches_prod: false
pipe: A
conflicts_with: [HA-3.16, HA-3.19]
pr: 94
---

## Cel
Audyt HA-3.13 pokazał dwa miejsca, w których klient po płatności nie wie, co się dzieje (nr 13 i 14), a nr 14 grozi podwójną wpłatą. Decyzja tj z 2026-12-17 mówi, że towar koncesjonowany (Regulamin § 3.3) to bezpłatna rezerwacja z umową i zapłatą w sklepie, a dziś każde zamówienie z odbiorem idzie do P24. Do tego zamówienie opłacone bez powrotu do sklepu czeka tylko na powiadomienie P24. Sukces: każdy stan zamówienia ma jasny ekran, a zamówienie broni lub amunicji nie przechodzi przez P24.

## Jak to ma wyglądać
Uzgodnione z tj 2026-12-21 (druga tura, zastępuje pierwszą). Wygląd: istniejące ekrany zamówienia (HA-3.05), podgląd u tj. Teksty w cudzysłowach są dokładne.
- **„Wstecz” z P24 (audyt 13):** strona zamówienia: „Zamówienie czeka na płatność” i przycisk „Zapłać”. Koszyk jest pusty, bo zamówienie już istnieje.
- **Powrót linkiem P24 bez potwierdzonej płatności (audyt 14):** „Płatność w toku — potwierdzimy mailem”, bez przycisku płatności. Pod spodem „Płatność się nie udała? Skontaktuj się z nami” z linkiem do kontaktu. Nie zmienia się samo w „Płatność nie doszła do skutku”, także po odświeżeniu. Po potwierdzeniu: „Płatność potwierdzona”.
- **To samo nieopłacone zamówienie otwarte później** z konta albo z linku w mailu sklepu: „Zapłać”.
- **Przed każdą kolejną płatnością** sklep pyta P24 o wszystkie wcześniejsze próby zamówienia. Jeśli pieniądze dotarły, klient widzi potwierdzanie zamiast drugiej płatności.
- **Metody w P24:** bez przelewu tradycyjnego. BLIK, karty, portfele i przelewy bankowe zostają.
- **Opłacone bez powrotu:** zamówienie staje się opłacone także bez otwarcia strony, przez istniejący `orders/sync` (co 4 godziny).
- **Oś statusu w koncie:** pokazuje też „Czeka na płatność”.
- **Towar koncesjonowany:** zamówienie z co najmniej jednym produktem `requires_license` kończy się „Rezerwacja przyjęta — umowa i zapłata w sklepie w Krakowie”, bez P24. Dotyczy całego zamówienia, także zwykłych produktów odbieranych razem.
- **Koszyk podzielony:** część wysyłkowa przez P24, część z towarem koncesjonowanym to rezerwacja; klient widzi oba wyniki.
- **Przycisk w kasie:** „Zarezerwuj”, gdy cały koszyk staje się jedną rezerwacją. Przy podzielonym bez zmian.
- **Ramka „Płatność” w kasie:** rezerwacja: „Umowa i zapłata w sklepie w Krakowie.” Koszyk podzielony z towarem koncesjonowanym: dzisiejsze zdanie o Przelewy24 dla produktów wysyłkowych i „Produkty wymagające pozwolenia rezerwujesz — umowa i zapłata w sklepie w Krakowie.”
- **Mail rezerwacji:** „Rezerwacja przyjęta”: umowa i zapłata w sklepie w Krakowie, zabierz dokumenty uprawniające do zakupu. Nic o czekaniu na płatność.
- **Status rezerwacji:** „Rezerwacja” w koncie, na liście zamówień gościa i na stronie statusu. Oś w koncie: „Zarezerwowane → Odebrane”; drugi krok po oznaczeniu odbioru przez obsługę.
- **Zarezerwowana sztuka:** niedostępna dla innych, dopóki obsługa nie anuluje. Nie wygasa. Blokada działa bez przerwy, także po wysłaniu do BaseLinkera, aż sklep pobierze świeży stan.
- **Strona produktu i sprawdzenie koszyka** odejmują zajęte sztuki (zarezerwowane i opłacone), tak jak lista.
- **Pozostałe odbiory osobiste** (np. noże 18+): bez zmian, płatność tylko przez P24.

**Czego nie będzie:** płatności przy odbiorze, przelewu tradycyjnego poza P24, automatycznego anulowania nieopłaconych zamówień i rezerwacji, zmian w P24 na produkcji, zmian w tekście Regulaminu.

## Zakres
- [ ] odczyt stanu bieżącego: zachowanie po „Wstecz” i przy statusie „oczekuje” w sandboxie P24 (HA-3.05, zamówienie ED402FB4 z audytu), jak `checkout_create_order` i `cartAnalysis.ts` dzielą koszyk, co dziś wyznacza „wymaga pozwolenia”
- [ ] strona zamówienia po powrocie przez „Wstecz” (audyt 13)
- [ ] ekran oczekiwania na wpłatę bez ponownej płatności (audyt 14)
- [ ] okresowe sprawdzanie zamówień `pending_payment` w `/api/shop/orders/sync` (deferred 2026-12-17 HA-3.05)
- [ ] `pending_payment` na osi statusu (deferred 2026-09-23 HA-2.01)
- [ ] rezerwacja bez P24 dla towaru koncesjonowanego, z podziałem koszyka (deferred 2026-12-17 HA-3.05)

## Gotowe, gdy
- **Wstecz z P24:** test (mock): zamówienie utworzone, „wstecz” bez płatności → „Zamówienie czeka na płatność” i „Zapłać”; red proof na `origin/main`
- **Ekran oczekiwania:** test: P24 odpowiada „brak płatności” przez 30 s po powrocie linkiem → tekst oczekiwania z linkiem do kontaktu, bez przycisku, także po odświeżeniu; potem płatność w mocku → „Płatność potwierdzona”; red proof. (Zastępuje „odrzucenie z P24 → ekran niepowodzenia”: P24 odpowiada tak samo na odmowę, porzucenie i przelew w drodze.)
- **Otwarte później:** testy: z konta i z linku w mailu „Zapłać” prowadzi do nowej płatności
- **Bez drugiej płatności:** test: pierwsza próba opłacona w P24, niepotwierdzona w sklepie, klik „Zapłać” → bez nowego wiersza w `order_payments`, zamówienie opłacone; niejasna odpowiedź P24 → bez nowej próby; SELECT; red proof
- **Metody płatności:** test jednostkowy: rejestracja bez bitów 4, 16, 16384; listę metod w sandboxie sprawdza tj na Preview
- **Opłacone bez powrotu:** test: po jednym `orders/sync` → `paid`; nieopłacone zostaje `pending_payment`; SELECT; red proof
- **Rezerwacja:** testy: produkt koncesjonowany → zero wierszy `order_payments`, ekran i mail rezerwacji, bez maila o płatności; koszyk podzielony → jedno opłacone, jedna rezerwacja, obie widoczne; koncesjonowany + zwykły razem → jedna rezerwacja; 18+ bez `requires_license` → P24 jak dotąd; SELECT; red proof
- **Ochrona rezerwacji:** testy: bezpośrednia rejestracja płatności odrzucona; status lub trasa w treści żądania nie omija rezerwacji
- **Stan:** test: ostatnia sztuka zarezerwowana → niedostępna na liście i na stronie produktu, kasa odmawia; także po wysłaniu do BaseLinkera; po anulowaniu znów dostępna; SELECT; red proof
- **BaseLinker (tylko mock):** testy: `paid: 0` i status rezerwacji; brak zmiennej → nie wysłane; nieznana nazwa statusu zostawia rezerwację
- **Oś statusu:** testy: „Czeka na płatność” na osi, „Zarezerwowane → Odebrane” dla rezerwacji; żaden ekran nie pokazuje surowego kodu; zrzuty
- **Całość:** pełny zestaw sklepu i P24 zielone, CI zielone, podgląd u tj („widziałem”)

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
- 2026-12-21 · rezerwacja = status `reservation` + trwała kolumna `is_reservation` z więzem w bazie · po odbiorze lub anulowaniu nadal wiadomo, czym było zamówienie, a „opłacone” jest niemożliwe · odrzucono sam status
- 2026-12-21 · zajęty towar liczy jeden widok `shop_reserved_stock` (kasa, listing, strona produktu, koszyk) · jedna reguła zamiast czterech kopii · odrzucono osobne zapytania
- 2026-12-21 · rezerwacja trzyma towar także po wysłaniu do BL; po odbiorze do pierwszego pobrania stanu późniejszego niż odbiór + 10 min · dokumentacja BL nie mówi, że stan jest pomniejszony o rezerwacje · odrzucono zwalnianie po wysłaniu
- 2026-12-21 · kasa blokuje wiersze produktów na czas składania zamówienia · bez tego dwie osoby mogą zarezerwować ostatnią sztukę · odrzucono samo liczenie bez blokady
- 2026-12-21 · P24 `channel` = 12547 (1 + 2 + 256 + 4096 + 8192) · karty, przelewy, portfele, BLIK · odrzucono 16 i 16384 (przywracają przelew tradycyjny); raty (128) poza uzgodnioną listą
- 2026-12-21 · adres powrotu z P24 ma `powrot=1`, który wybiera tylko tekst nieopłaconego zamówienia · P24 nie odróżnia odrzucenia od przelewu w drodze · odrzucono zgadywanie po czasie
- 2026-12-21 · kasa podmienia swój wpis w historii na stronę zamówienia przed wyjściem do P24 · działa też dla strony przywróconej z pamięci przeglądarki · odrzucono przechwytywanie „Wstecz”
- 2026-12-21 · okresowe sprawdzanie: próby płatności w wieku od 10 min do 7 dni, najwyżej 300 i 120 s na przebieg, przed innymi krokami synchronizacji · nie zależy od aktywnych zamówień w BL · odrzucono osobny cron
- 2026-12-21 · brak `BASELINKER_STATUS_RESERVATION` = rezerwacja nie idzie do BL i czeka na sync bez limitu wieku · inny status wyglądałby dla obsługi jak opłacone · odrzucono status zastępczy

## Notatki z realizacji
- 2026-12-21 tj: po „Wstecz” z P24 strona zamówienia; przy przelewie w drodze ekran oczekiwania bez „Zapłać ponownie”; odbiór osobisty zwykłych produktów tylko przez P24, Regulaminu nie zmieniamy, rozbieżność do klienta (O-39)
- 2026-12-21 tj (prompt zadania): decyzje z sekcji „Jak to ma wyglądać” zastępują wcześniejsze ustalenia; rezerwację wyznacza `requires_license`, dotyczy całego zamówienia, nie wygasa, zwalnia ją obsługa
- 2026-12-21 tj (bramka STOP, trasy fulfillmentu): „Tak, wprowadzaj” — po pokazaniu, że rezerwacja jest w BaseLinkerze nieopłacona, nic nie kosztuje, nie wygasa i bez zmiennej statusu nie jest tam widoczna
- 2026-12-21 tj: blokada rezerwacji bez przerwy, także po wysłaniu do BaseLinkera, do pobrania świeżego stanu (odrzucone: jak przy opłaconych)
- 2026-12-21 tj: strona produktu i sprawdzenie koszyka odejmują zajęte sztuki w tym zadaniu (deferred 2026-10-24, 2026-10-25)
- 2026-12-21 tj: ramka „Płatność” w kasie dostaje nowy tekst przy rezerwacji i przy koszyku podzielonym
- 2026-12-21 tj (review, runda 1): „Widziałem, jest OK” — wygląd zostaje, razem z linią „Status: …” przy zamówieniu podzielonym
- 2026-12-21 tj: rat w P24 nie będzie, `P24_CHANNEL` zostaje 12547
- 2026-12-21 tj: tekst o części wysyłkowej zależy od jej statusu — czeka na płatność / opłacone: „Pozostałe produkty wyślemy kurierem w osobnym zamówieniu.”; wysłane / dostarczone: dotychczasowy; anulowane: bez zdania
- 2026-12-21 tj: ramka odbioru rezerwacji — „Towar czeka na Ciebie w siedzibie HYDRA ARMS. Skontaktujemy się z Tobą w celu ustalenia terminu.”; po odbiorze lub anulowaniu ramka bez tego tekstu; inne odbiory bez zmian
- 2026-12-22 tj: lista metod P24 — „Sprawdziłem, zgadza się”: bez przelewu tradycyjnego i rat; są BLIK, karty, portfele i przelewy bankowe
- 2026-12-22 tj: zamówienie podzielone, którego rezerwacja jest już odebrana lub anulowana — strona części wysyłkowej bez zdania o niej, zostaje sama linia „Status: …”
- 2026-12-22 · odbiór tj, PR #94 · 12 z 12 kryteriów udowodnione: testy z czerwonym dowodem, CI, podgląd tj („Widziałem, jest OK”), lista metod P24 sprawdzona przez tj · migracja 024 przed merge'em
