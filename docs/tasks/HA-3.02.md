---
id: HA-3.02
title: Warianty C1 — rozmiary Sharga i Spechurta jako osobne rekordy BL z polami „Grupa wariantów” / „Wariant”
status: done
difficulty: L
model: claude-opus-5-5
model_approved: null
effort: high
branch: feat/ha-3.02-variant-records
due: null
depends_on: [HA-2.38]
blocked_by_questions: []
touches_db: false
touches_prod: true
pr: 78
---

## Cel
Import zapisuje produkt wariantowy jako jeden rekord BL (`parent_id: 0`):
- stan to suma rozmiarów;
- EAN to EAN pierwszego rozmiaru;
- reszty EAN-ów w BL nie ma.

Audyt HA-2.37 (2026-10-26) policzył 107 takich spłaszczonych rekordów Sharga i Spechurta. Klient nie może sprzedać konkretnego rozmiaru ani zobaczyć jego stanu.

Model wariantów (decyzja tj 2026-10-26):
- prawdziwych wariantów BL nie używamy;
- każdy rozmiar to osobny produkt BL;
- dwa pola dodatkowe w katalogu 119068: „Grupa wariantów” (slug) i „Wariant” (etykieta, np. `10x42`, `43`);
- zamówienie zawsze idzie na konkretny produkt.

Sukces: każdy rozmiar Sharga i Spechurta to osobny rekord z własnym EAN, stanem i SKU, a pola Grupa/Wariant są wypełnione z feedu.

## Zakres
- [ ] odczyt stanu: `connectors/sharg.ts` (`isMultiSize`, `variants`, cena i stan per rozmiar), `connectors/spechurt.ts` (`warianty`, EAN i stan per wariant, cena produktu), `toBLProduct`, `bl-match-key.ts` (klucz EAN → SKU tej samej hurtowni), CSV `E_warianty_splaszczone.csv` z audytu, jak BL zwraca pola dodatkowe (`text_fields.extra_field_<id>`) w `getInventoryProductsData`
- [ ] pola dodatkowe „Grupa wariantów” i „Wariant” w katalogu 119068 — zakłada tj w panelu (STOP); ID jako inputy w rejestrze HA-2.16: `BASELINKER_EXTRA_FIELD_VARIANT_GROUP`, `BASELINKER_EXTRA_FIELD_VARIANT_LABEL`
- [ ] import: produkt wariantowy Sharga/Spechurta → jeden upsert na rozmiar:
  - EAN rozmiaru (znormalizowany wg HA-2.38), stan i cena rozmiaru (Sharg ma cenę per rozmiar, Spechurt — cenę produktu);
  - nazwa produktu + etykieta rozmiaru; kategoria i tagi jak dla produktu;
  - SKU `<HURTOWNIA>-<id produktu>-<id rozmiaru>`, gdzie id rozmiaru to stabilny identyfikator z feedu (Sharg `size/@id`, Spechurt `wariant_id`), nie slug etykiety — etykiety się zmieniają (decyzja tj 2026-10-26). Sprawdzić unikalność w feedzie i to, że nie koliduje z istniejącym `<HURTOWNIA>-<sku>` (`bl-match-key.ts`);
  - „Grupa wariantów” = `<hurtownia>-<id produktu>`, „Wariant” = etykieta rozmiaru — wpisywane tylko, gdy pole w BL jest puste (wartość wpisana ręcznie w panelu wygrywa, jak tag `permit_off`).
  
  Sync: stan i cena per rozmiar tym samym kluczem
- [ ] filtr asortymentu per rozmiar (stan rozmiaru, nie suma) — skutek dla liczby przyjętych pokazany w dry-runie
- [ ] migracja 107 spłaszczonych rekordów — plan per rekord w dry-runie:
  - (a) rekord przejęty przez rozmiar, którego EAN = EAN rekordu: ten rozmiar go aktualizuje, SKU zmienia się na nowy format;
  - (b) rekord, którego nie przejmie żaden rozmiar → lista do wycofania (stan 0 w magazynie hurtowni, bez usuwania).
  
  Wycofanie = bramka STOP tj
- [ ] tagi nowych rekordów rozmiarów (decyzja tj 2026-10-26): tagi admina ze spłaszczonego rekordu — `approved`, `permit_off`, `permit_ok` i każdy inny spoza tagów importu — przechodzą na wszystkie rekordy rozmiarów tej grupy; tagi importu (`auto`/`review`/`flag`/`permit`/`permit_review`/`age_18`) liczone na nowo (`mergeImportTags`)
- [ ] `--dry-run`: tabela ≥ 10 produktów wariantowych (produkt → rekordy rozmiarów: SKU, EAN, stan, cena, Grupa, Wariant, plan migracji starego rekordu) i podsumowanie (nowe rekordy, przejęte, do wycofania)
- [ ] audyt HA-2.37 sekcja E: produkty wariantowe liczone jako grupa rekordów z polem „Grupa wariantów” (spłaszczone → 0 po migracji)
- [ ] `docs/ops/serwer-importu.md`: pola dodatkowe, nowy format SKU rozmiaru, czas importu (więcej zapytań — oszacować z liczby rozmiarów)

## Gotowe, gdy
- konektory: produkt Sharga z 3 rozmiarami i produkt Spechurta z 2 wariantami → odpowiednio 3 i 2 upserty z własnym EAN, stanem i ceną — **jak sprawdzić:** testy na próbkach (naprawione kopie z `~/hydra-samples/` albo fragmenty w teście)
- red proof: przed zmianą ten sam produkt daje 1 upsert ze stanem = suma — **jak sprawdzić:** test pada po cofnięciu zmiany
- SKU rozmiaru unikalne w całym feedzie Sharga i Spechurta, nie koliduje z `<HURTOWNIA>-<sku>` produktów bez wariantów — **jak sprawdzić:** test + liczba z feedu na serwerze (dry-run, tj)
- dziedziczenie tagów: spłaszczony rekord z `approved` i `permit_off` → każdy rekord rozmiaru ma oba, a tagi importu przeliczone; red proof: bez dziedziczenia rekord rozmiaru nie ma `approved` i test pada — **jak sprawdzić:** test na atrapie BL
- pola Grupa/Wariant: puste → wypełnione z feedu; wpisane ręcznie → nietknięte przez import i sync — **jak sprawdzić:** test na payloadzie; red proof: wersja zawsze zapisująca pola nadpisuje wartość ręczną i test pada
- produkt bez wariantów: payload bez zmian względem `main` — **jak sprawdzić:** test porównujący payload
- dry-run na serwerze (tj): tabela ≥ 10 produktów wariantowych + plan migracji 107 rekordów (przejęte / do wycofania) — **jak sprawdzić:** wklejony wynik, `grep -cE 'key=|token='` = 0
- po pierwszym imporcie: audyt HA-2.37 — spłaszczonych 0, rekordy rozmiarów z wypełnionymi polami — **jak sprawdzić:** wklejona sekcja E

## Poza zakresem
- Kolba — feed podaje tylko liczbę wariantów (`ilosc_wariantow`), bez listy
- grupowanie w sklepie (karta „od X zł”, wybór wariantu) → HA-3.04
- kandydaci na grupy z osobnych produktów → HA-3.03
- prawdziwe warianty BL (`parent_id`) — model odrzucony (tj 2026-10-26)
- usuwanie rekordów z BL — tylko stan 0 po bramce

## Bramki STOP
- założenie pól dodatkowych w panelu BL i ich ID na serwerze — tj
- przed wycofaniem spłaszczonych rekordów — lista + decyzja tj
- import na żywo — tj na serwerze po akceptacji dry-runu

## Kontekst
- `xml-integration/connectors/sharg.ts`, `xml-integration/connectors/spechurt.ts`, `xml-integration/types.ts` (`NormalizedVariant`), `scripts/xml-to-baselinker.ts`, `xml-integration/bl-match-key.ts`
- `scripts/audit-import.ts` sekcja E, `xml-integration/import-audit.ts`
- `docs/tasks/HA-2.28.md` (format SKU), `docs/tasks/HA-2.38.md` (normalizacja EAN)

## Notatki z realizacji
- 2026-12-08 tj: dawniej HA-2.40
- 2026-12-08 agent (claude-opus-5-5) — start, preflight OK (`/home/tj/hydra_arms`, hook agent-guard, `SUPABASE_TARGET=local`).
- 2026-12-08 agent — odczyt stanu: Sharg — rozmiar = `<size>` z `@id`, `@name`, `@code_producer` (EAN), `@code_external` (dziś SKU rekordu = `SHARG-<code_external pierwszego rozmiaru>`), `price`/`srp` i `stock` per rozmiar; wariantowy = > 1 rozmiar i nie wszystkie „uniw”. Spechurt — `<wariant>` z `wariant_id` (w próbce `16433-27`, czyli już z id produktu), `wariant_ean`, `wariant_wartosc` (etykieta), stan per wariant; cena tylko produktu; wariantowy = ≥ 1 wariant (także jeden). `NormalizedVariant` nie ma ceny zakupu. Klucz: EAN → rekord dowolnej hurtowni, inaczej `<HURTOWNIA>-<sku>` tej samej (`bl-match-key.ts`). Próbki w repo i `~/hydra-samples/`: Sharg 0 produktów wielorozmiarowych, Spechurt 1 (2 warianty) — testy na fragmentach w teście. CSV `E_warianty_splaszczone.csv` nie ma na tej maszynie. Pola dodatkowe: BL oddaje je w `text_fields.extra_field_<id>` (albo `…|<lang>`, jak „Marża %”); zachowanie niewysłanych kluczy `text_fields` przy aktualizacji opisane w dokumentacji BL nie jest — import opiera się na nim już dla „Marża %” (HA-2.22).
- 2026-12-08 agent — STOP: ID pól „Grupa wariantów” / „Wariant” (tj) i pytania D1–D5 do tj (SKU Spechurta, wycofanie a nocne zerowanie, zasięg dziedziczenia tagów, nazwa rozmiaru, produkt Spechurta z jednym wariantem).
- 2026-12-08 tj — D1: B — `SPECHURT-<id produktu>-<sufiks wariantu>`, gdy id wariantu zaczyna się od id produktu, inaczej A (`SPECHURT-<id produktu>-<id wariantu>`); dry-run liczy kolizje.
- 2026-12-08 tj — D2: B — ustawienie obu ID pól na serwerze = zgoda; nocny sync zeruje spłaszczone rekordy, których nie przejmie żaden rozmiar (istniejąca reguła, zawór 90%, nic nie usuwane). Dry-run musi pokazać tę listę przed ustawieniem ID; `docs/ops/serwer-importu.md` mówi to w kroku ustawiania ID.
- 2026-12-08 tj — D3: A — tagi admina dziedziczą tylko nowo tworzone rekordy rozmiarów; rozmiar dopasowany EAN-em do istniejącego rekordu innej hurtowni nigdy nie dodaje mu `approved` ani innego tagu admina.
- 2026-12-08 tj — D4: A — nazwa „<nazwa produktu> — <etykieta rozmiaru>”.
- 2026-12-08 tj — D5: A — produkt Spechurta z jednym wariantem to rekord rozmiaru.
- 2026-12-08 tj — domyślne przyjęte: rozmiar bez ceny zakupu → bez zapasowej ceny, `price_review`; dry-run (plan migracji, tabela) działa bez ID pól.
- 2026-12-08 tj — ID pól: `scripts/bl-account-ids.ts` (tylko odczyt, przez `src/lib/baselinker/readonly.ts`; metodę odczytu pól dodatkowych na allowlistę tylko, jeśli to odczyt) rozwiązuje też `BASELINKER_EXTRA_FIELD_VARIANT_GROUP` / `BASELINKER_EXTRA_FIELD_VARIANT_LABEL` po nazwach „Grupa wariantów” / „Wariant”, jak grupy cenowe; test jednostkowy wyszukiwania po nazwie. tj zakłada pola w panelu.
- 2026-12-08 agent — zrobione: `xml-integration/size-records.ts` (podział na rozmiary, SKU wg D1, nazwa D4, pola tylko gdy puste, dziedziczenie tagów D3, plan migracji i sekcja dry-runu), `importUpsert` w `bl-write.ts` (krok upsertu wyjęty z `runImport`, testowalny), import/sync/podgląd zerowania na rekordach rozmiarów tylko przy obu ID pól; rozmiar dostaje kategorię jak produkt (`forCategory`); audyt E liczy grupy po polu; `bl-account-ids.ts` rozwiązuje oba ID po nazwie (`getInventoryExtraFields` na allowliście odczytu); `docs/ops/serwer-importu.md` „Rozmiary jako osobne rekordy (HA-3.02)” z krokami dla tj.
- 2026-12-08 agent — dowód „ID puste = payload jak na main”: 216 payloadów (golden sha256 z kodu origin/main 85cd8a6, `fixtures/gen-main-payloads.ts`) identyczne przy kluczach wyłączonych; przy włączonych identyczne dla produktów bez rozmiarów. Red proofs: cofnięty podział (14 testów czerwonych), cofnięte dziedziczenie (test 7), pola zawsze nadpisywane (test 11).
- 2026-12-08 agent — nie uruchamiane tutaj (hook): dry-run na serwerze, import na żywo, audyt E — komendy w `docs/ops/serwer-importu.md` i w raporcie. Próbki repo nie mają produktu Sharga z >1 rozmiarem i CSV `E_warianty_splaszczone.csv` nie ma na tej maszynie — liczby 107 / lista do wycofania pokaże dopiero dry-run tj.
- 2026-12-09 tj: odbiór PR #78 — udowodnione: 3 red proofy (podział, dziedziczenie tagów, pola ręczne), 216/216 payloadów bez zmian przy wyłączonej funkcji, dry-run na serwerze: Sharg 52→178, Spechurt 208→1044, kolizje SKU 0, przejęte 9+98=107, do wycofania 0, czas importu ≤ 51 min, 0 kluczy w logach. ID pól: grupa 33140, wariant 33141 — włączone po merge'u. Do sprawdzenia po pierwszej nocy: audyt sekcja E (spłaszczone 0), pola ręczne nietknięte. Model: Opus.
- 2026-10-26 tj: SKU rozmiaru ze stabilnego id rozmiaru z feedu; nowe rekordy rozmiarów dziedziczą tagi admina ze spłaszczonego rekordu, tagi importu liczone na nowo.
- 2026-10-26 tj (plan po audycie HA-2.37): model wariantów — osobne produkty BL + pola dodatkowe „Grupa wariantów” / „Wariant”; import wypełnia pola tylko, gdy puste. Zależy od HA-2.38 (EAN rozmiarów zapisywane już znormalizowane). Niezależne od HA-2.41.
