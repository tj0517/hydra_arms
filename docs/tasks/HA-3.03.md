---
id: HA-3.03
title: Warianty C3 — kandydaci na grupy wariantów z osobnych produktów: CSV do przeglądu, zapis pól Grupa/Wariant po zatwierdzeniu
status: done
difficulty: M
model: claude-opus-5-5
model_approved: null
effort: high
branch: feat/ha-3.03-variant-candidates
due: null
depends_on: [HA-2.37]
blocked_by_questions: []
touches_db: false
touches_prod: true
pr: 79
---

## Cel
W katalogu 119068 są osobne produkty, które klient sprzedałby jako jeden produkt z wyborem parametru (kaliber, średnica, powiększenie, rozmiar). Audyt HA-2.37 (2026-10-26) znalazł 222 takie grupy kandydatów, razem 567 rekordów. Model wariantów jest ten sam co w HA-3.02: produkty zostają osobne w BL, łączą je pola dodatkowe „Grupa wariantów” i „Wariant”.

Sukces:
- skrypt generuje CSV kandydatów do przeglądu;
- tj (z klientem) zatwierdza wiersze w CSV;
- zatwierdzony CSV zapisuje pola Grupa/Wariant do BL — wyłącznie po dry-runie i bramce STOP.

## Zakres
- [ ] odczyt stanu: `variantGroupCandidates`, `extractVariantAttrs` w `xml-integration/import-audit.ts` (logika audytu, sekcja E), CSV `E_kandydaci_grup_wariantow.csv` z 2026-10-26, pola dodatkowe z HA-3.02 (`BASELINKER_EXTRA_FIELD_VARIANT_GROUP`, `_VARIANT_LABEL`)
- [ ] skrypt kandydatów, tylko odczyt (BL przez `readonly.ts`, ta sama logika grupowania co audyt — jedna funkcja). Wynik: CSV, jeden wiersz na rekord. Kolumny:
  - `grupa`, `parametr`, `wartosc`, `bl_id`, `sku`, `nazwa`, `kategoria`;
  - `permit`, `odbior_osobisty`, `age_18`, `mieszana` (grupa miesza pozwolenie / odbiór / 18+);
  - proponowany slug grupy i etykieta wariantu;
  - pusta kolumna `zatwierdz` do wypełnienia.
  
  Rekordy, które mają już wypełnione pole Grupa (ręcznie albo z HA-3.02), pomijane i liczone
- [ ] slug grupy: deterministyczny z producenta i nazwy bazowej, unikalny w katalogu, inny niż slugi z HA-3.02 (`<hurtownia>-<id>`), np. prefiks `g-`. Etykieta wariantu: wartość parametru w czytelnej formie (`4,5 mm`, `3-9x40`, `XL`)
- [ ] zapis: wczytanie zatwierdzonego CSV (`zatwierdz` = `tak`), walidacja:
  - rekord istnieje;
  - pola w BL nadal puste;
  - grupa ≥ 2 rekordy;
  - grupa nie mieszająca pozwolenia, odbioru ani 18+ — taką odrzuca, bez nadpisywania.
  
  `--dry-run` → tabela zmian; zapis pól tylko przez osobny tryb z odblokowaniem prod (skrypt na liście hooka, `assertExternalProd`). Zapisywane wyłącznie te dwa pola — nic innego w rekordzie
- [ ] instrukcja dla tj/klienta: jak czytać CSV i co znaczy `mieszana`; jak poprawić grupę ręcznie w panelu (pole wpisane ręcznie wygrywa z importem)

## Gotowe, gdy
- grupowanie w skrypcie to ta sama funkcja co w audycie — **jak sprawdzić:** grep importu + test: te same wejścia → te same grupy
- CSV dla katalogu 119068 (uruchamia tj, odczyt): liczba grup i rekordów zgodna z audytem z tego samego dnia — **jak sprawdzić:** wklejone podsumowanie
- walidacja zapisu: rekord z niepustym polem, grupa 1-elementowa, grupa mieszana, nieistniejące `bl_id` → odrzucone z powodem — **jak sprawdzić:** testy jednostkowe
- red proof: grupa mieszająca `permit` z rekordem bez `permit` nie zostaje zapisana, nawet z `zatwierdz` = `tak` — **jak sprawdzić:** test pada po usunięciu warunku
- red proof: payload zapisu zawiera wyłącznie dwa pola dodatkowe — **jak sprawdzić:** test na payloadzie
- dry-run zapisu na zatwierdzonym CSV — tabela zmian (uruchamia tj) — **jak sprawdzić:** wklejony wynik, `grep -cE 'key=|token='` = 0

## Poza zakresem
- przegląd i zatwierdzenie kandydatów — klient / tj
- grupowanie w sklepie → HA-3.04
- rozmiary z feedów Sharga i Spechurta → HA-3.02
- łączenie duplikatów (ten sam towar w dwóch rekordach) — to nie warianty; kandydaci duplikatów bez EAN po stronie klienta (tj 2026-10-26)

## Bramki STOP
- pola istnieją: Grupa wariantów 33140, Wariant 33141 (HA-3.02, 2026-12-09)
- zapis pól do BL — tylko po zatwierdzonym CSV i dry-runie, uruchamia tj z `HA_ALLOW_PROD=1`

## Kontekst
- `xml-integration/import-audit.ts`, `scripts/audit-import.ts`, `src/lib/baselinker/readonly.ts`, `scripts/lib/prodGuard.ts`
- `docs/tasks/HA-2.37.md`, `docs/tasks/HA-3.02.md`

## Notatki z realizacji
- 2026-12-08 tj: dawniej HA-2.41
- 2026-10-26 tj (plan po audycie HA-2.37): kandydaci z audytu 2026-10-26 — 222 grupy / 567 rekordów. Niezależne od HA-3.02 (wymaga tylko pól dodatkowych).
- 2026-12-09 tj: kryterium zgodności CSV z audytem — B: wspólny filtr; jedna funkcja pomija rekordy z wypełnionym polem Grupa w audycie E i w skrypcie, audyt pokazuje je osobno jako już zgrupowane
- 2026-12-09 tj: model Opus high
- 2026-12-09 agent (claude-opus-5-5) — odczyt stanu: audyt E bierze producenta z feedów (`brandFor`); import nie zapisuje producenta do BL (Sharg/Spechurt bez pola, Kolba tylko przy atrybucie „Producent”), więc skrypt czytający sam BL grupowałby inaczej niż audyt.
- 2026-12-09 tj — D1: A — kod ładowania audytu (BL + feedy) eksportowany bez zmiany zachowania; osobny skrypt kandydatów go używa, więc grupy i slugi zgodne z audytem E z konstrukcji.
- 2026-12-09 tj — D2: (i) — błąd walidacji dowolnego wiersza przy zapisie odrzuca całą grupę; raport podaje wiersz i powód.
- 2026-12-09 tj — bramka hooka: zatwierdzona jedna linia `"variant-groups-write.ts"` w `WRITE_SCRIPTS`; skrypt kandydatów (tylko odczyt) poza listą.
- 2026-12-09 tj — pierwszy zapis na żywo: jedna grupa (`--group=<slug>`), potem sprawdzenie w panelu nazwy, ceny i „Marża %”, dopiero potem pełny przebieg.
- 2026-12-09 agent — zrobione: `ungroupedVariantCandidates` + `isAlreadyGrouped` w `xml-integration/import-audit.ts` (audyt E i skrypt; `effectivePermit` / `sectionOf` / `pickupOf` przeniesione tam bez zmian); audyt E dostaje tylko linię „już zgrupowane: N rekordów / M grup”. `scripts/audit-import.ts` eksportuje `loadAuditContext` i `variantCandidateItems` (D1 A), `main()` tylko przy uruchomieniu jako audyt. `xml-integration/variant-candidates.ts`: slug `g-…` (≤ 64 znaki, hash przy obcięciu/kolizji), etykieta, wiersze CSV, odczyt CSV (`,` albo `;`), walidacja `planWrites` (D2), payload. `scripts/variant-candidates.ts` (odczyt), `scripts/variant-groups-write.ts` (`--dry-run` / `--write` + `assertExternalProd`, `--group=<slug>`, odczyt po zapisie), `scripts/lib/variantRecords.ts` (odczyt BL przez `readonly.ts`). Instrukcja i komendy: `docs/ops/serwer-importu.md` „Warianty z osobnych produktów (HA-3.03)”.
- 2026-12-09 agent — dowody: `npm run test:unit` 502/504 (2 = `prod-guard.test.ts`, czerwone też na czystym `main`, wpis w deferred); `variant-candidates.test.ts` 16/16. Red proofs: permit wyjęty z reguły mieszania → test 12 czerwony; dodatkowy klucz `sku` w payloadzie → test 14 czerwony; filtr „już zgrupowane” wyłączony → testy 1 i 2 czerwone; po przywróceniu 16/16. Audyt w trybie mock (`BASELINKER_MOCK=true`, próbki repo) na `main` i na gałęzi: `raport.md` identyczny poza znacznikiem czasu, commitem i nową linią „już zgrupowane”; log przebiegu identyczny. Hook blokuje `variant-groups-write.ts --dry-run` (sprawdzone).
- 2026-12-09 agent — nie uruchamiane tutaj: CSV i audyt E na katalogu 119068 (porównanie liczb), dry-run zapisu, zapis — komendy w `docs/ops/serwer-importu.md`, kroki 1–7.
- 2026-12-09 tj: odbiór PR #79 — udowodnione: ta sama funkcja w audycie E i skrypcie (import + test), walidacja zapisu (16/16 testów), 3 red proofy (grupa mieszana, payload tylko 2 pola, filtr już zgrupowanych); serwer 2026-12-09, kopia gałęzi f481a9d: audyt E i CSV zgodne — 250 grup / 641 rekordów, już zgrupowane 0/0, mieszane 0, 0 kluczy w logach; `--write` bez HA_ALLOW_PROD → [prod-guard] Refused, exit 1 (red proof bezpiecznika na serwerze). Model: Opus high.
- 2026-12-09 tj: kryterium dry-runu przeniesione — warunek pierwszego zapisu, nie merge'u: dry-run na CSV zatwierdzonym przez klienta, potem zapis jednej grupy (--group) i kontrola w panelu (nazwa, cena, „Marża %”).
- 2026-12-09 tj: do sprawdzenia po pierwszej nocy z polami HA-3.02: audyt E — „już zgrupowane” ≈ rekordy rozmiarów, liczba grup kandydatów bez wzrostu.
