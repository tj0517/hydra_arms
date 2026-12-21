---
id: HA-3.08
title: Porządki techniczne — 10 wyłączonych reguł lint, hydratacja, wiarygodne testy i CI, bezpieczniki, klucze poza logami
status: todo
difficulty: L
model: null
model_approved: null
effort: null
branch: null
due: null
depends_on: [HA-1.06, HA-1.07, HA-3.16]
blocked_by_questions: []
touches_db: false
touches_prod: false
pipe: A
conflicts_with: [HA-3.16, HA-3.18]
pr: null
---

## Cel
W HA-1.07 CI włączyło lint, ale 10 istniejących błędów React zostało wyciszonych pojedynczymi `eslint-disable-next-line` (decyzja tj 2026-09-22, opcja B). Część z nich to realne usterki, w tym błąd hydratacji `TacticalReadout` widoczny w konsoli na `/o-nas` (audyt HA-3.13 nr 29, deferred HA-3.10). Od tamtej pory w deferred zebrały się też problemy, przez które CI i testy przestały być wiarygodne: testy padające na czystym `main`, testy niestabilne, testy jednostkowe poza CI i bezpiecznik rozpoznający lokalną bazę tylko po porcie. Do tego dochodzą klucze feedów, które mogą trafić do logów, oraz waga 100 kg na stronie produktu (audyt nr 15). Sukces: zero wyłączeń reguł, CI uruchamia wszystkie testy i jest zielone bez ponawiania, bezpieczniki mają red proofy, a w aktualnym kodzie nie ma danych dostępowych hurtowni.

## Jak to ma wyglądać
Rozszerzenie zakresu zatwierdzone przez tj 2026-12-21. Bez widocznej zmiany dla użytkownika, z dwoma wyjątkami:
- na `/o-nas` liczby w `TacticalReadout` nie migają po wczytaniu (bez błędu hydratacji), a animacja wygląda tak samo;
- strona produktu nie pokazuje wagi spoza rozsądnego zakresu (np. 100 kg dla paczki amunicji). Taki produkt nie ma wiersza „Waga”.

## Zakres
- [ ] odczyt stanu bieżącego: `grep -rn "eslint-disable" src`, wynik `npm run test:unit` i `npx tsx --test config/inputs.test.ts` na `origin/main`, joby w `.github/workflows/ci.yml`, które wpisy deferred z listy niżej są nadal aktualne (każdy z dowodem)
- [ ] **lint (deferred HA-1.07):** `set-state-in-effect` ×5 (`LoadingScreen.tsx`, `Nav.tsx`, `CheckoutClient.tsx`, `GraphicsCapabilityContext.tsx`, `ProductPickerInput.tsx`), `purity` ×3 (`TacticalReadout.tsx`, także hydratacja #418), `static-components` ×2 (`SklepClient.tsx`)
- [ ] **testy padające na czystym `main`:** `xml-integration/__tests__/prod-guard.test.ts` (2 testy, `assertExternalProd is not a function`), `config/inputs.test.ts` (P24_NOTIFY_ALLOWED_IPS)
- [ ] **CI:** testy jednostkowe (`xml-integration`, `src/lib/shop`, `config/inputs.test.ts`) w jobie `checks`; `actions/*` i `node-version` bez Node 20 (deferred 2026-09-23 HA-1.08)
- [ ] **niestabilne testy:** `listing-rpc.spec.ts` „pages are disjoint…” (wyścig z `pickup-compliance.spec.ts` i czas ~22 s, deferred 2026-12-17 HA-3.09), `checkout.spec.ts` „paid order reserves stock…” (wyścig, deferred 2026-10-24 i 2026-12-03)
- [ ] **bezpieczniki:** `scripts/lib/prodGuard.ts` rozpoznaje lokalny stack Hydry po tożsamości (np. `project_id` z `config.toml`), nie po samym porcie (deferred 2026-12-17 HA-3.05); `test-guard.sh` odpina `SUPABASE_TARGET` w przypadkach „bez zmiennej” i ma przypadek dla skryptu zapisu wariantów (deferred 2026-09-23, 2026-12-09)
- [ ] **API sklepu a `SHOP_DISABLED`:** `/api/shop/suggest`, `/api/shop/products` i pozostałe trasy publiczne respektują wyłącznik w jednym miejscu (deferred 2026-12-03 review HA-2.44)
- [ ] **klucze feedów:** placeholder zamiast tokenów w `xml-integration/samples/sharg_gateway_sample.xml` (deferred 2026-12-07 HA-2.47); `err.message` z pełnym URL-em i `NormalizedProduct.source_url` przez `feedUrlForLog` (deferred 2026-12-07 HA-2.47)
- [ ] **waga (audyt nr 15):** waga spoza zakresu traktowana jako brak — na stronie produktu i w imporcie (import: tylko kod + test jednostkowy na próbce)
- [ ] wpisy deferred, które zadanie zamyka, oznaczone „**zamknięte przez HA-3.08**”

## Gotowe, gdy
- **Lint i hydratacja:** `grep -rn "eslint-disable" src` pusto; `npm run lint` i `npx tsc --noEmit` → 0 błędów; konsola `/o-nas` na buildzie produkcyjnym bez błędu #418 — **jak sprawdzić:** wklejone wyjścia + log konsoli; zrzuty przed/po strony głównej, sklepu i kasy bez różnic
- **Testy i CI:** `npm run test:unit` i `config/inputs.test.ts` 100% zielone lokalnie; CI uruchamia je w jobie `checks`; dwa niestabilne testy przechodzą 10× z rzędu (`--repeat-each=10`) — **jak sprawdzić:** wyjścia + link do przebiegu CI z widocznym krokiem testów jednostkowych
- **Bezpieczniki:** red proof: `assertNotProd()` odmawia dla stacku innego projektu na porcie Hydry (test jednostkowy z podstawionym `config.toml`); `bash .claude/hooks/test-guard.sh` przechodzi w sesji z `SUPABASE_TARGET=local` i bez niej — **jak sprawdzić:** wyjścia testów
- **SHOP_DISABLED:** test: przy włączonym wyłączniku publiczne trasy API sklepu zwracają odmowę, przy wyłączonym działają — **jak sprawdzić:** nazwa testu + wynik; red proof na `origin/main` dla `/api/shop/suggest`
- **Klucze:** `grep -rnE 'token=[A-Za-z0-9]{8,}' xml-integration/samples` pusto; test jednostkowy: błąd zniekształconego URL-a nie zawiera klucza — **jak sprawdzić:** wyjście grep + test; red proof
- **Waga:** test: produkt seedowy z wagą 100 kg i kategorią amunicji nie ma wiersza „Waga” na stronie; test jednostkowy importu na próbce — **jak sprawdzić:** nazwy testów + wynik

## Poza zakresem
- 34 ostrzeżenia lint (pre-existing) → osobne zadanie, jeśli tj zechce
- przebudowa animacji GSAP poza wymaganą poprawką czystości renderu
- poprawki UX sklepu i kasy → HA-3.16
- zmiana historii gita (tokeny w starych commitach, migracja 004) → accepted_risk tj 2026-09-22
- uruchamianie importu na prod → tj, według komendy z raportu

## Bramki STOP
- zmiana zachowania widocznego dla użytkownika poza dwoma opisanymi w „Jak to ma wyglądać” → pokaż zrzuty przed/po i czekaj
- zmiana `.claude/hooks/` i `.github/workflows/ci.yml` → pokaż skutek (co hook lub CI zacznie blokować albo uruchamiać) i czekaj na „tak”
- checkout testowany wyłącznie na lokalnej bazie; guard z HA-1.05 blokuje Playwright na prod

## Kontekst
- `docs/deferred-tasks.md` — wpisy wymienione w „Zakresie”
- `docs/audits/HA-3.13.md` (PR #87) — punkty 15 i 29
- `docs/tasks/HA-1.07.md` — decyzja o wyłączeniach
- `scripts/lib/prodGuard.ts`, `.claude/hooks/`, `.github/workflows/ci.yml`, `xml-integration/`
- `REFACTOR_PLAN.md`, `COLORS.md` — spójność UI

## Decyzje techniczne
- 2026-12-21 · rozszerzenie HA-3.08 zamiast nowego zadania technicznego · tj chce jak najmniej, jak najszerszych zadań, a lint i porządki dotykają tych samych plików · odrzucono osobne zadanie „CI i testy”
- 2026-12-21 · pipeline A po HA-3.16; blokada z HA-3.18 (`Nav.tsx`, `LoadingScreen.tsx`) · oba zadania zmieniają `CheckoutClient.tsx`, `SklepClient.tsx` i `Nav.tsx` · odrzucono pracę równoległą
- 2026-12-21 · waga 100 kg tutaj, nie w HA-3.16 · poprawka dotyczy też importu (dane), a nie tylko ekranu · odrzucono samą poprawkę wyświetlania

## Notatki z realizacji
- 2026-12-21 tj: zakres rozszerzony o porządki techniczne z deferred i audytu HA-3.13 (M → L)
- 2026-12-08 tj: dawniej HA-1.10
- 2026-09-22 tj: zadanie wydzielone z HA-1.07 (opcja B: 26 błędów mechanicznych naprawionych, 10 wyciszonych do naprawy tutaj)
