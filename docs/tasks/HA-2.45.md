---
id: HA-2.45
title: Audyt przypisań kategorii po imporcie i poprawki reguł mapowania (np. nóż składany w „Nożach ze stałą klingą”)
status: done
difficulty: M
model: claude-opus-5-5
model_approved: null
effort: null
branch: feat/ha-2.45-category-audit
due: null
depends_on: []
blocked_by_questions: []
touches_db: false
touches_prod: false
pr: 72
---

## Cel
Klient znalazł składany nóż w kategorii „Noże ze stałą klingą”. Błędne przypisania psują wyniki kategorii i liczniki filtrów, które widzi kupujący. Zadanie najpierw mierzy skalę (raport tylko do odczytu), a potem poprawia reguły mapowania dla klas błędów zatwierdzonych przez tj, tak żeby nocny import przypisywał poprawnie.

## Zakres
- [ ] odczyt stanu: `xml-integration/resolve-category.ts`, `category-rules.ts`, `category-map.json` (Kolba), reguły nazwowe Sharga (HA-2.27), mapowanie Spechurtu, `import-audit.ts` (HA-2.37), `hydra-category-tree.txt`
- [ ] raport (rozszerzenie `import-audit.ts` albo osobny tryb) na aktywnych produktach: sprzeczności nazwa ↔ kategoria z listy reguł (na start: „składan/folder/scyzoryk” w stałej klindze i odwrotnie; nazwy amunicji/akcesoriów w broni; produkty w korzeniu „00.”). Dla każdej sprzeczności: hurtownia, źródło przypisania (która reguła / wpis mapy), liczba produktów, 3 przykłady
- [ ] STOP 1: raport do tj, tj wybiera klasy do poprawy
- [ ] poprawki reguł dla wybranych klas + testy jednostkowe na nazwach z raportu (red proof: test na przykładzie klienta pada na starej regule)
- [ ] w raporcie końcowym: ile produktów zmieni kategorię przy następnym nocnym imporcie, per hurtownia

## Gotowe, gdy
- raport istnieje i obejmuje wszystkie aktywne produkty trzech hurtowni, z liczbami per klasa i hurtownia — **jak sprawdzić:** plik raportu w PR + wynik zapytania SELECT na prod (supabase-prod, tylko odczyt) wklejony
- przykład klienta (nóż składany) po poprawce trafia do właściwej kategorii — **jak sprawdzić:** test jednostkowy z jego nazwą; red proof: ten sam test pada na `main`
- każda poprawiona klasa ma test jednostkowy na co najmniej 3 nazwach z raportu — **jak sprawdzić:** nazwy testów w `npm run test:unit`
- znana liczba przesunięć: lista „produkt, stara → nowa kategoria” dla wybranych klas (dry-run na próbkach/odczycie, bez zapisu) — **jak sprawdzić:** plik w PR
- `npx tsc --noEmit`, `npm run lint`, `npm run test:unit` zielone

## Poza zakresem
- czyszczenie opisów z wstawek dostawców — odłożone (tj 2026-11-30)
- nieprzypisane marki Kolby — odłożone wcześniej (2026-10-26)
- gałęzie ASG/łucznictwo/myślistwo → HA-2.24
- ręczne przenoszenie produktów w BaseLinkerze

## Bramki STOP
- STOP 1 — po raporcie, przed zmianą reguł: tj wybiera klasy
- zapis do BaseLinkera (live token) i uruchamianie skryptów importu z listy hooka — zabronione; komendę do uruchomienia na serwerze agent podaje tj
- wdrożenie nowych reguł na serwer importu (OVH) robi tj
- stan bazy ustalasz bieżącym odczytem, nigdy z pamięci, notatek ani pliku typów

## Kontekst
- `xml-integration/README.md`, `PROBLEMY-feedow-xml.md`
- HA-2.12 (Kolba), HA-2.27 (Sharg), HA-2.37 (audyt importerów) — wzorce raportu i reguł

## Notatki z realizacji
- 2026-11-30 tj (wf-plan): z uwag klienta (pkt 12). Opisy dostawców (pkt 5) odłożone.
- 2026-11-30 agent (STOP — źródło przypisania): `shop_products` nie przechowuje kategorii z feedu dostawcy (`source_warehouse`/`connector` puste w 7 380 wierszach, hurtownia tylko z prefiksu SKU), więc nie da się ustalić, który wpis mapy/reguła dał 13.1.1 dla 1 153 aktywnych produktów Sharga z nazwą „składan/folder/scyzoryk/OTF/automatyczn”. Opcje: (1) feedy z serwera importu + tryb audytu czytający tylko pliki, (2) pobranie feedu Sharga z WSL tokenem z `.env.local`, (3) tylko nazwy, źródło „prawdopodobne”.
- 2026-11-30 tj: **decyzja — opcja 1.** tj pobiera feedy Kolby, Sharga i Spechurtu na serwerze importu i kopiuje je na maszynę agenta do katalogu poza repo; agent dokłada do audytu tryb kategorii czytający wyłącznie lokalne pliki (bez BaseLinkera, bez sieci). Pliki feedów nigdy nie trafiają do repo — weryfikacja obejmuje `git status --porcelain` bez żadnego pliku feedu.
- 2026-11-30 tj: **przykład klienta** — nikt nie zna nazwy produktu, który zgłosił klient. Jako przypadek reprezentatywny przypięty „Nóż składany TOKISU Tactical, Black G10, Satin (18685)” (Sharg, aktywny, dziś w 13.1.1 — odczyt prod 2026-11-30); test red proof idzie na tej nazwie.
- 2026-11-30 tj: feedy Kolby i Sharga skopiowane (przez Maca) do katalogu poza repo na maszynie agenta; **Spechurt zwrócił HTTP 404 z serwera importu**. **Decyzja:** HA-2.45 idzie dalej na Kolbie i Shargu; Spechurt raportowany wyłącznie z odczytu bazy (1 aktywny produkt w 13.1.x, bez sprzeczności) i oznaczony w raporcie „feed niedostępny”. 404 Spechurtu — osobna pozycja w `docs/deferred-tasks.md`, bez diagnozy w tym zadaniu.
- 2026-11-30 agent (STOP 1): raport `docs/research/ha-2.45-kategorie/` — jedyne źródło sprzeczności to wpis słownika `sharg["Artykuły dla dorosłych > Broń > Noże szturmowe"] → 13.1.1` (1719 przyjętych produktów każdego rodzaju); Kolba 0 sprzeczności, Spechurt 0 (z bazy).
- 2026-11-30 tj: **D1 = A** — reguła nazwowa Sharga przypięta do ścieżki „Noże szturmowe” wysyła nazwy składanych/automatycznych/scyzoryków do 13.2; bez nowych kategorii na liście P1. **D2 = A** — akcesoria i noże kuchenne zostają w 13.1.1, lista w `docs/deferred-tasks.md` pod HA-2.24. **D3** — przyjęte jak w propozycji: obie opcje (feed parametrów Sharga / prośba do Sharga o rozdzielenie ścieżki) w deferred, bez reguł po marce. tj sprawdził u siebie: listing kategorii obejmuje produkty potomków (`src/lib/shop/listing.ts:178`), a `approved` przeżywa reimport (`import-tags.ts`).
- 2026-11-30 agent: D1 wdrożone (8 reguł `sharg_rules`, `cat: "13.2"`); dry-run na feedach: Sharg 1118 × `13.1.1 → 13.2`, Kolba 0, Spechurt — feed niedostępny. Test strażnika `sharg_rules` rozszerzony o ścieżkę noży (słownik 13.1.1 zostaje jako fallback, reguły tylko na 13.2).
- 2026-11-30 agent: poprawka z review — reguła `składan` (ścieżka noży Sharga) z `excludeName: ["sztućc"]`, test pułapki „Zestaw składanych sztućców kempingowych Barbaric (11022)” → 13.1.1; przesunięcia przeliczone: Sharg **1117** × `13.1.1 → 13.2`, Kolba 0.
- 2026-11-30 tj: odbiór PR #72 — udowodnione: raport na prod + feedy Kolba/Sharg, red proof TOKISU, testy klasy składanych i pułapek, lista przesunięć; poprawka: wykluczenie sztućców. Model: Opus zamiast rekomendowanego Sonnet — przyjęte.
