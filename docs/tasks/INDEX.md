# Hydra Arms — zadania

Widok dla ludzi. Przy rozbieżności rozstrzyga frontmatter pliku zadania.
Etap 1: bezpieczny fundament (audyt 2026-09-22). Etap 2: płatności i uruchomienie sklepu.
Etap 3: domknięcie importu, warianty, płatności i start sprzedaży

| id | tytuł | status | trudność | zależności | pytania | due |
|---|---|---|---|---|---|---|
| HA-1.01 | Baseline schematu prod i raport rozjazdu z migracjami | done | S | — | — | — |
| HA-1.02 | source_connectors — RLS i usunięcie tokenów z wierszy | done | M | HA-1.01 | — | — |
| HA-1.03 | Funkcje SECURITY DEFINER — search_path i odebranie publicznego wywołania | done | S | HA-1.01 | — | — |
| HA-1.04 | Guard agenta — hook blokujący zapisy na prod | done | M | — | — | — |
| HA-1.05 | Bezpiecznik prod w skryptach i testach | done | M | — | — | — |
| HA-1.06 | Lokalny stack Supabase z seedem; testy na lokalnej bazie | done | L | HA-1.01, HA-1.05, HA-1.11 | — | — |
| HA-1.07 | CI — typy, lint, skan sekretów | done | M | — | — | — |
| HA-1.08 | CI — testy sklepu na lokalnym stacku | done | M | HA-1.06, HA-1.07 | — | — |
| HA-1.09 | Higiena — server-only w kliencie admin i poprawki CLAUDE.md | done | S | — | — | — |
| HA-1.10 | Poprawki React — 10 wyłączonych reguł lint (efekty, czystość renderu, komponenty w renderze) | dropped | M | HA-1.06, HA-1.07 | — | — |
| HA-1.11 | Hook agenta — wyjątek dla lokalnej bazy i fałszywy alarm na treści commitów | done | M | — | — | — |
| HA-2.01 | Zamówienie czeka na płatność — nowy status, BL dopiero po opłaceniu | done | L | HA-1.01, HA-1.06 | — | — |
| HA-2.02 | Koszty i metody dostawy w checkoucie | done | M | HA-2.01, HA-2.16 | — | — |
| HA-2.03 | Płatność Przelewy24 — adapter z trybem mock | done | L | HA-2.01 | — | — |
| HA-2.04 | Filtr asortymentu w imporcie | done | L | HA-1.05 | — | — |
| HA-2.05 | Marże per hurtownia (i ewentualnie per kategoria) | dropped | S | HA-2.04, HA-2.16 | — | — |
| HA-2.06 | Compliance — wymuszenie odbioru osobistego (pozwolenie, rejestracja, 18+) | done | M | HA-1.06, HA-2.17, HA-2.29 | — | — |
| HA-2.07 | Maile — potwierdzenie zamówienia i płatności | done | M | HA-2.03 | — | — |
| HA-2.08 | Tryb weryfikacji P24 — mock, telefon, strony prawne | done | M | HA-2.03, HA-2.07, HA-2.16 | — | — |
| HA-2.09 | Start sprzedaży — przełączenie na produkcję | dropped | M | HA-1.02, HA-1.03, HA-1.07, HA-2.02, HA-2.03, HA-2.04, HA-2.05, HA-2.06, HA-2.07, HA-2.08, HA-2.15, HA-2.16, HA-2.19, HA-2.20, HA-2.21, HA-2.23, HA-2.35 | — | — |
| HA-2.10 | Filtry katalogu dla podkategorii P1 | done | L | HA-2.04 | — | — |
| HA-2.11 | Spechurt — podgląd i walidacja na aktualnym feedzie z serwera | done | S | HA-2.04 | — | — |
| HA-2.12 | Kategoryzacja Kolby — reguły do drzewa Hydry | done | L | HA-2.04 | — | — |
| HA-2.13 | hydra-categories.json do repo i weryfikacja z BaseLinkerem | done | S | — | — | — |
| HA-2.14 | Inwentaryzacja BaseLinkera (tylko odczyt) | done | S | HA-2.13 | — | — |
| HA-2.15 | Import hurtowni na serwerze — cron sync i import | done | M | HA-2.11, HA-2.13, HA-2.14, HA-2.18, HA-2.26, HA-2.27, HA-2.28 | — | — |
| HA-2.16 | Rejestr inputów i guard placeholderów | done | M | — | — | — |
| HA-2.17 | Flagi pozwolenia i 18+ — import, sync, override w BaseLinkerze | done | M | HA-2.04 | — | — |
| HA-2.18 | Taksonomia P1 wg arkusza korekty z domyślnymi priorytetami | done | M | HA-2.04, HA-2.25 | — | — |
| HA-2.19 | Podpisany link statusu zamówienia dla gościa | done | M | HA-2.07 | — | — |
| HA-2.20 | Hardening P24 — notify tylko z IP P24, RLS koszyków, guard licznika BL | done | M | HA-2.03 | — | feat/ha-2.20-p24-hardening, PR #30 |
| HA-2.21 | Domena główna z jednej zmiennej i ujednolicone e-maile | done | S | HA-2.16 | — | — |
| HA-2.22 | Marża per produkt ustawiana ręcznie w BaseLinkerze (pole dodatkowe) | done | M | — | — | feat/ha-2.22-marza-reczna, PR #65 |
| HA-2.23 | Test płatności na prawdziwym sandboxie P24 | dropped | S | HA-2.08, HA-2.20 | O-09 | — |
| HA-2.24 | Gałęzie ASG, łucznictwo i myślistwo w drzewie kategorii | dropped | S | HA-2.18, HA-2.17 | O-20 | — |
| HA-2.25 | Gałęzie 01/02 w filtrze asortymentu po O-11/O-27 + czarnoprochowa Kolby | done | M | HA-2.04, HA-2.17 | — | — |
| HA-2.26 | BL klienta: kategorie i tagi w katalogu 119068, odczyt ID konta | done | S | HA-2.14 | — | — |
| HA-2.27 | Reguły nazwowe Sharga — broń palna i amunicja myśliwska do drzewa | done | M | HA-2.18, HA-2.25 | — | — |
| HA-2.28 | Klucz dopasowania importu BL — EAN między hurtowniami, SKU w obrębie hurtowni, SKU hurtowni w rekordzie | done | M | — | — | — |
| HA-2.29 | Lokalny stack Supabase na własnych portach (55321+) — współżycie z DCS na WSL | done | S | HA-1.06 | — | — |
| HA-2.30 | Listing w stylu e-commerce — sidebar z drzewem kategorii, filtry akordeonowe, chipsy, bottom sheet na mobile, ludzkie etykiety kategorii | done | M | — | — | — |
| HA-2.31 | Karta produktu — packshot w całości, jedno CTA, cena przekreślona, linia stanu i dostawy, tagi pozwolenie/18+ | done | M | HA-2.30 | — | feat/ha-2.31-product-card, PR #52 |
| HA-2.32 | Header sklepu — stały link Sklep, wyszukiwarka w headerze na /sklep, breadcrumby na PDP, naprawa CTA „Sklep” na home | done | S | HA-2.30 | feat/ha-2.32-shop-header, PR #53 | — |
| HA-2.33 | Pusty feed = błąd importu (z ponowną próbą); harmonogram Spechurta po oknie regeneracji | done | S | HA-2.15 | feat/ha-2.33-empty-feed-retry, PR #55 | — |
| HA-2.34 | Migracja 019 — listing w Postgresie: shop_listing, shop_tree, kolumna pickup_only, indeksy, wyszukiwarka trgm+unaccent | done | L | — | — | — |
| HA-2.35 | /sklep liczony na serwerze — URL jako stan (page, spec), SklepClient bez filtrowania, cache per kombinacja filtrów | done | L | HA-2.34 | — | — |
| HA-2.36 | Reszta bez pełnej listy — bloki Sanity na małych zapytaniach, picker z ?q= i ?ids=, sitemap pętlą, usunięcie fetchShopData | done | M | HA-2.35 | feat/ha-2.36-no-full-catalogue, PR #59 | — |
| HA-2.37 | Audyt importerów XML — raport tylko do odczytu (pokrycie, kategorie, pozwolenia, duplikaty, warianty, jakość, zdrowie importu) | done | M | HA-2.15, HA-2.28, HA-2.33 | feat/ha-2.37-import-audit, PR #62 | — |
| HA-2.38 | Poprawki importu po audycie — rozjazdy cen, normalizacja EAN, zerowanie wycofanych, waga | done | M | HA-2.37 | feat/ha-2.38-poprawki-importu, PR #67 + #68 | — |
| HA-2.39 | Wycena produktów wspólnych dla kilku hurtowni — cena zakupu per hurtownia, krok „wycena” po nocnych syncach | done | M | HA-2.38, HA-2.22 | O-36 (nie blokuje) | feat/ha-2.39-wycena-wspolnych, PR #69 |
| HA-2.40 | Warianty C1 — rozmiary Sharga i Spechurta jako osobne rekordy BL z polami „Grupa wariantów” / „Wariant” | dropped | L | HA-2.38 | — | — |
| HA-2.41 | Warianty C3 — kandydaci na grupy wariantów z osobnych produktów: CSV do przeglądu, zapis pól Grupa/Wariant po zatwierdzeniu | dropped | M | HA-2.37 | — | — |
| HA-2.42 | Warianty C2 — sklep: jedna karta na grupę wariantów („od X zł”), wybór wariantu na stronie produktu, bezpiecznik dla grup mieszanych | dropped | L | HA-2.40 | — | — |
| HA-2.43 | Poprawki graficzne sklepu po spotkaniu z klientem — sekcja produktów jako slider, kafelki kategorii z ikoną i tłem (wariant „icon”), certyfikaty w stopce jeden pod drugim na mobile | done | S | — | — | feat/ha-2.43-shop-visual-tweaks, PR #70 |
| HA-2.44 | Sklep po uwagach klienta — slider na górze strony, podpowiedzi wyszukiwarki, pasek filtrów u góry na telefonie, powrót do miejsca na liście | done | L | — | — | feat/ha-2.44-shop-client-remarks, PR #75 |
| HA-2.45 | Audyt przypisań kategorii po imporcie i poprawki reguł mapowania | done | M | — | — | — |
| HA-2.46 | Karty produktów zwracają 500 na produkcji — czyszczenie opisu bez jsdom | done | M | — | — | fix/ha-2.46-pdp-sanitizer, PR #74 |
| HA-2.47 | Feed Spechurtu pod nowym adresem (feed.spechurt.eu, klucz w ścieżce) — klucz poza logami i poza aktualnym kodem | done | M | — | — | fix/ha-2.47-spechurt-feed-url, PR #76 |
| HA-3.01 | Nocny import bez cichych błędów — bezpiecznik cen i alarm po nieudanym przebiegu | done | M | — | — | feat/ha-3.01-price-guard-alerts, PR #77 |
| HA-3.02 | Warianty C1 — rozmiary Sharga i Spechurta jako osobne rekordy BL z polami „Grupa wariantów” / „Wariant” | done | L | HA-2.38 | — | feat/ha-3.02-variant-records, PR #78 |
| HA-3.03 | Warianty C3 — kandydaci na grupy wariantów z osobnych produktów: CSV do przeglądu, zapis pól Grupa/Wariant po zatwierdzeniu | done | M | HA-2.37 | — | feat/ha-3.03-variant-candidates, PR #79 |
| HA-3.04 | Warianty C2 — sklep: jedna karta na grupę wariantów („od X zł”), wybór wariantu na stronie produktu, bezpiecznik dla grup mieszanych | done | L | HA-3.02 | — | feat/ha-3.04-shop-variant-groups, PR #80 |
| HA-3.05 | Test płatności na prawdziwym sandboxie P24 | done | M | HA-2.08, HA-2.20 | — | feat/ha-3.05-p24-sandbox, PR #83 |
| HA-3.06 | Start sprzedaży — przełączenie na produkcję | todo | M | HA-3.01, HA-3.05 | O-37 | — |
| HA-3.07 | Gałęzie ASG, łucznictwo i myślistwo w drzewie kategorii | todo | S | HA-2.17, HA-2.18 | O-20 | — |
| HA-3.08 | Porządki techniczne — 10 wyłączonych reguł lint, hydratacja, wiarygodne testy i CI, bezpieczniki, klucze poza logami | todo | L | HA-1.06, HA-1.07, HA-3.16 | — | — |
| HA-3.09 | Sekcje 01/02 zawsze „tylko odbiór osobisty” — karta, koszyk i listing zgodne z checkoutem | done | M | — | — | fix/ha-3.09-pickup-sections, PR #84 |
| HA-3.10 | llms.txt z treści strony + link w stopce | done | S | — | — | feat/ha-3.10-llms-txt, PR #82 |
| HA-3.11 | Wygląd sklepu — ekran ładowania, nagłówek, układ kasy | done | M | — | — | fix/ha-3.11-shop-layout, PR #86 |
| HA-3.15 | Luki sklepu po uwagach — bloki Sanity per grupa, kolejność rozmiarów, wyszukiwanie wielu słów, bez nazwy hurtowni na stronie produktu, „Pokaż N wyników” | done | L | HA-3.04 | — | feat/ha-3.15-shop-gaps, PR #89 |
| HA-3.16 | Sklep i kasa bez potknięć — wyszukiwanie, koszyk wszędzie, widoczne błędy na telefonie, spójne informacje o magazynie | done | XL | HA-3.15 | — | feat/ha-3.16-shop-checkout-flow, PR #93 |
| HA-3.12 | Czytelne e-maile o zamówieniu | done | M | — | — | feat/ha-3.12-readable-emails, PR #85 |
| HA-3.17 | Płatność i zamówienie — powrót z P24, przelew w drodze, rezerwacja towaru koncesjonowanego | done | L | HA-3.16 | — | feat/ha-3.17-payment-reservation, PR #94 |
| HA-3.18 | Strony firmowe, wygląd i dostępność — 404, cookies, stopka, fonty, czytelny tekst i formularz | done | L | — | — | fix/ha-3.18-site-polish, PR #92 |
| HA-3.19 | Konto klienta — rejestracja, logowanie, reset hasła, zamówienia i maile konta w stylu sklepu | done | L | — | — | — |
| HA-3.20 | Wygląd strony sklepu — kafelki „Rysunek” jak na /o-nas, wysokość slidera, ostre zdjęcia banerów i slidera | review | M | — | — | feat/ha-3.20-shop-visuals, PR #95 |
| HA-3.13 | Pełny audyt sklepu na demo przed prezentacją dla klienta | review | L | — | — | docs/ha-3.13-demo-audit, PR #87 |

