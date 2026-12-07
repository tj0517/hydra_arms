---
id: HA-2.47
title: Feed Spechurtu pod nowym adresem (feed.spechurt.eu, klucz w ścieżce) — klucz poza logami i poza aktualnym kodem
status: done
difficulty: M
model: claude-opus-5-5
effort: null
branch: fix/ha-2.47-spechurt-feed-url
due: null
depends_on: []
blocked_by_questions: []
touches_db: false
touches_prod: false
pr: 76
---

## Cel
Od 2026-11-13 nocny import i sync Spechurtu kończą się HTTP 404: Spechurt przeniósł feedy na nowy silnik i stary adres (`b2b.spechurt.pl/xml_heavy_export.php?key=…`) przestał istnieć. Nowy adres to `https://feed.spechurt.eu/key/<klucz>` — ta sama struktura feedu, ten sam klucz, IP serwera importu nadal na whiteliście (odpowiedź Spechurtu 2026-12-07; tj potwierdził z serwera: HTTP 200, 19,8 MB). Klucz jest teraz częścią ścieżki, więc dotychczasowe logowanie „utnij URL na `?`” by go wypisało. Sukces: konektor pobiera z nowego adresu, klucz nie pojawia się w żadnym logu ani raporcie, a dane dostępowe hurtowni nie są czytelne w aktualnym kodzie publicznego repo.

## Zakres
- [ ] odczyt stanu: pliki z „Kontekstu”; każdy skrypt czytający `config.xml_url` (audit-import, diag-prices, ean-report, xml-export-bl, xml-check, xml-feed-diagnostics) — które wypisują URL
- [ ] pierwszy commit na gałęzi: ten plik zadania + wiersz w INDEX (decyzja tj 2026-12-07: plik zadania jedzie w tym PR)
- [ ] konektor Spechurtu: adres feedu `https://feed.spechurt.eu/key/<SPECHURT_KEY>`; klucz nadal wyłącznie z env
- [ ] jedna funkcja „URL do logu”, która usuwa dane dostępowe z query stringu i ze ścieżki (`/key/<wartość>`); użyta wszędzie, gdzie skrypt wypisuje URL feedu
- [ ] `run-bl.sh`: licznik `url-credentials` liczy też linie z kluczem w ścieżce; nowy przypadek w `test-run-bl.sh`
- [ ] `supabase/migrations/004_xml_import_fields.sql`: WARTOŚCI trzech tokenów Sharga i klucza Spechurtu → placeholder (`token=REDACTED`, `key=REDACTED`). Nazwy parametrów `token=` / `key=` i reszta tych linii bajt w bajt bez zmian (migracja 008 znajduje te wiersze po `(token|key)=`). `client=` bez zmian (publiczny adres e-mail). Wyraźny wyjątek tj od zasady „nie edytujemy istniejących migracji”, ograniczony do tych czterech wartości.
- [ ] dokumentacja: nowy adres bez klucza i data zmiany w `xml-integration/README.md`, `SCHEMAS.md`, `PROBLEMY-feedow-xml.md`, `docs/ops/serwer-importu.md`; bez dopisywania adresów IP, których nie ma już w repo. Zamknięcie wpisu deferred 2026-11-30 (HA-2.45) z odnośnikiem do tego zadania.

## Gotowe, gdy
- konektor buduje nowy adres z klucza z env — **jak sprawdzić:** test jednostkowy w `spechurt-connector.test.ts` ze zmyślonym kluczem, dokładny URL; `npm run test:unit`
- URL w logu nie zawiera klucza ani dla `?key=…`, ani dla `/key/<wartość>` — **jak sprawdzić:** test jednostkowy funkcji „URL do logu” na obu kształtach; red proof: test pada na obecnym `url.split('?')[0]`
- licznik `url-credentials` łapie klucz w ścieżce — **jak sprawdzić:** `bash scripts/server/test-run-bl.sh` z nowym przypadkiem; red proof: przypadek pada na starym wzorcu
- starego adresu nie ma w kodzie — **jak sprawdzić:** `grep -rn "xml_heavy_export" xml-integration/connectors scripts src` puste
- żadnych danych dostępowych w aktualnej migracji — **jak sprawdzić:** `grep -cE "(key|token)=[0-9a-f]{20,}" supabase/migrations/004_xml_import_fields.sql` → 0 (na origin/main 4); `git diff origin/main... --numstat -- supabase/migrations/004_xml_import_fields.sql` → `4 4`
- lokalna baza kończy jak przedtem — **jak sprawdzić:** `npm run db:reset` przechodzi; `select name, xml_url from public.source_connectors order by name` na lokalnym stacku pokazuje `env:SHARG_TOKEN_FULL` / `env:SPECHURT_KEY` dla sharg i spechurt
- żadnych prawdziwych danych dostępowych w diffie — **jak sprawdzić:** `git diff origin/main... | grep -cE "^\+.*(key|token)[=/][0-9a-f]{20,}"` → 0
- `npx tsc --noEmit`, `npm run lint`, `npm run test:unit` zielone poza znanymi flaky z `docs/deferred-tasks.md`
- po merge'u (tj, nie agent): aktualizacja serwera, `run-bl.sh --check spechurt import`, `spechurt sync --zero-preview` — w raporcie jako otwarte

## Poza zakresem
- czytelny błąd przy pustym `SPECHURT_KEY` / tokenach Sharga → deferred 2026-10-13 (HA-2.15)
- alert po nieudanym nocnym przebiegu, logowanie błędów w `/api/shop/sync` → osobne zadanie
- tokeny Sharga w `xml-integration/samples/sharg_gateway_sample.xml` → wpis deferred, pliku nie ruszamy
- zmiany parsera Spechurtu → tylko jeśli podgląd tj z serwera pokaże różnicę struktury
- nadrobienie 25 pominiętych dni (ręczny przebieg vs noc) → decyzja tj po wdrożeniu
- jakakolwiek inna edycja migracji 004 lub innej istniejącej migracji

## Bramki STOP
- preflight: toplevel gita bez `CLAUDE.md` lub `.claude/settings.json` z hookiem `agent-guard.sh` → STOP
- sesja bez `SUPABASE_TARGET=local` → bez testów i bez lokalnej bazy, STOP
- przed `npm run db:start`: `docker ps`; STOP tylko gdy porty Hydry (553xx, port testów) są zajęte
- cokolwiek z „Poza zakresem” blokuje postęp → STOP i pytanie do tj
- skrypty z listy agent-guard (`xml-to-baselinker.ts` …) nie są uruchamiane, także z `--dry-run` — dowody testami jednostkowymi, komendy dla tj

## Kontekst
- `xml-integration/connectors/spechurt.ts` — budowa URL feedu (`xml_url`, `source_url`, `auth_type`)
- `scripts/xml-to-baselinker.ts` — wypisuje URL feedu („Fetching feed”, „parameters feed”)
- `xml-integration/import-audit.ts` (`redactSecrets`), `xml-integration/price-diag.ts` (`redact`) — istniejące ukrywanie
- `scripts/server/run-bl.sh`, `scripts/server/test-run-bl.sh` — licznik `url-credentials` i jego autotest
- `supabase/migrations/004_xml_import_fields.sql` (wiersze ~116–128), `supabase/migrations/008_source_connectors_lockdown.sql`
- `xml-integration/README.md`, `xml-integration/SCHEMAS.md`, `xml-integration/PROBLEMY-feedow-xml.md`, `docs/ops/serwer-importu.md`
- `docs/deferred-tasks.md` — wpis 2026-11-30 · HA-2.45 (404 Spechurtu)

## Notatki z realizacji
- 2026-12-07 tj — decyzja: adres feedu zostaje w kodzie, klucz w env (opcja A).
- 2026-12-07 tj — decyzja: klucz Spechurtu i tokeny Sharga w migracji 004 zastąpione placeholderami; historia gita bez zmian (bez przepisywania); rotacja niemożliwa bez hurtowni.
- 2026-12-07 tj — decyzja: plik zadania powstaje w tym PR.
- 2026-12-07 agent (claude-opus-5-5; prompt zalecał Sonnet) — start, preflight OK (`/home/tj/hydra_arms`, hook agent-guard, `SUPABASE_TARGET=local`).
- 2026-12-07 agent — odczyt stanu: URL feedu wypisywały nie tylko dwie znane linie importu. `xml-check.ts` i `xml-export-bl.ts` wypisywały `url.slice(0, 80)`, czyli cały klucz Spechurtu przy starym i przy nowym adresie. `/api/xml/sync` (`route.ts`) i `engine.ts` wstawiały pełny URL do tekstu błędu. `audit-import`, `diag-prices` i `ean-report` przepuszczają wyjście przez `redactSecrets`, który zamienia cały URL na `<url>`, więc są szczelne. `xml-feed-diagnostics` nie wypisuje URL. Wszystkie miejsca wypisujące URL używają teraz `feedUrlForLog()` (`xml-integration/feed-url.ts`).
- 2026-12-07 agent — realizacja: `spechurtFeedUrl()` w konektorze; `auth_type` Spechurtu `'query_param'` → `'none'` (klucz w ścieżce, jak token Sharga; pole nie steruje niczym w kodzie). Licznik `url-credentials`: `/key/[^<[:space:]/]`, więc własna linia importu `/key/<hidden>` się nie liczy. Migracja 004: 4 wartości → `REDACTED`, reszta linii bajt w bajt (sprawdzone diffem po zamaskowaniu). Zmyślone klucze w testach nie są hex (`FAKEKEY-…`), żeby nie wyglądały na prawdziwe i nie zawyżały grepa kryterium.
- 2026-12-07 agent — weryfikacja: `test:unit` 446/448 (2 × `prod-guard`, znane — deferred 2026-11-30 · HA-2.45); `test-run-bl.sh` 102/102; oba red proofy odtworzone na starym kodzie; `db:reset` OK, lokalnie `env:SHARG_TOKEN_FULL` / `env:SPECHURT_KEY`; tsc i lint czyste. Zostaje dla tj: aktualizacja serwera, `run-bl.sh --check spechurt import`, `spechurt sync --zero-preview`. PR #76.
- 2026-12-07 tj: odbiór PR #76 — udowodnione: nowy adres feedu (test), feedUrlForLog z red proofem (5 padło na url.split('?')[0]), licznik url-credentials z red proofem (101/1 → 102/0), migracja 004 4/4 linie tylko wartości, db:reset + odczyt env:…, brak danych dostępowych w diffie. Dodatkowo poprawione xml-check, xml-export-bl, /api/xml/sync, engine.ts. Do zrobienia po merge'u (tj): aktualizacja serwera, --check, zero-preview, host zdjęć. Model: Opus zamiast rekomendowanego Sonnet — przyjęte.
