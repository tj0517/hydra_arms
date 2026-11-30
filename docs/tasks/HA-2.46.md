---
id: HA-2.46
title: Karty produktów zwracają 500 na produkcji — czyszczenie opisu bez jsdom
status: todo
difficulty: M
model: null
model_approved: null
effort: null
branch: null
due: null
depends_on: []
blocked_by_questions: []
touches_db: false
touches_prod: false
pr: null
---

## Cel
Każda karta produktu (`/sklep/<id>`) na produkcji zwraca 500. W logach Vercela jest 6 933 takich błędów w ostatnich 7 dniach (2026-11-23 → 30). Ten sam 500 daje deployment z 2026-10-27, więc problem jest starszy niż HA-2.43, a wycofanie wersji nie pomaga. Przyczyna z logów: `isomorphic-dompurify` (czyszczenie opisu w `ProductDetailClient.tsx`) ładuje na serwerze `jsdom`, a jego zależność `html-encoding-sniffer` → `@exodus/bytes` nie daje się załadować w runtime Vercela (`ERR_REQUIRE_ESM`, „Failed to load external module jsdom”). Sukces: karta produktu renderuje się na buildzie produkcyjnym, a opis jest czyszczony tak samo bezpiecznie jak dziś.

## Zakres
- [ ] odczyt stanu: `src/components/shop/ProductDetailClient.tsx` (funkcja czyszcząca opis, wiersze ~25–52), `src/app/(main)/sklep/[id]/page.tsx`, `package.json` / `package-lock.json` (`isomorphic-dompurify` 3.12, `jsdom` 29.1.1, `html-encoding-sniffer` 6, `@exodus/bytes` 1.15), `tests/shop/product-detail.spec.ts`
- [ ] odtworzenie błędu na buildzie produkcyjnym lokalnie (`npm run build` + `npm start`, wejście na kartę produktu z lokalnego seedu) — 500 i ten sam komunikat co w logach Vercela; jeśli lokalnie się nie odtwarza, STOP i raport
- [ ] czyszczenie opisu bez `jsdom` po stronie serwera (biblioteka bez DOM-u albo własny moduł), z tą samą listą dozwolonych tagów (`p, br, b, strong, i, em, ul, ol, li, span, h2, h3, h4`) i usuwaniem `style`/`class`; reszta funkcji (usuwanie tabel, „Dane techniczne”, puste akapity) bez zmian; czyszczenie w module współdzielonym, nie w komponencie
- [ ] usunięcie `isomorphic-dompurify` z zależności, jeśli nic innego w `src/` go nie używa
- [ ] testy jednostkowe czyszczenia na prawdziwych opisach z BaseLinkera (fixtures) i na wektorach XSS
- [ ] test na buildzie produkcyjnym: karta produktu odpowiada 200 i pokazuje opis

## Gotowe, gdy
- red proof błędu: na `main` build produkcyjny zwraca 500 na karcie produktu z tym samym komunikatem co produkcja — **jak sprawdzić:** wklejony status i fragment logu `npm start`
- po zmianie ta sama karta na buildzie produkcyjnym zwraca 200 i opis jest widoczny — **jak sprawdzić:** wklejony status (`curl -s -o /dev/null -w '%{http_code}'`) + test Playwright na `npm start`, nie na `npm run dev`
- czyszczenie jest co najmniej tak szczelne jak dziś: `<script>`, `onerror=`, `javascript:` w `href`, `<iframe>`, `<img onerror>`, `style=` i `class=` znikają; red proof: test pada po wyłączeniu sanitizera — **jak sprawdzić:** nazwy testów + wklejony wynik z wyłączonym sanitizerem
- opisy z fixtures dają ten sam widoczny tekst co obecna funkcja (porównanie tekstu, nie HTML) — **jak sprawdzić:** test porównawczy na ≥ 5 opisach
- `grep -rn "isomorphic-dompurify\|from 'jsdom'" src` puste; `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm run test:shop:local` zielone (znane flaky z deferred wymienione z nazwy) — **jak sprawdzić:** wklejone podsumowania

## Poza zakresem
- nocny sync BaseLinker → sklep (`CRON_SECRET` dodany przez tj 2026-11-30; weryfikacja po pierwszym przebiegu, osobno)
- 404 feedu Spechurtu → deferred
- zmiany wyglądu karty produktu → HA-2.44 / HA-2.42
- zmiana wersji Node w Vercelu (projekt jest już na 24.x)

## Bramki STOP
- przed dodaniem nowej zależności: nazwa, wersja, licencja, czy ciągnie DOM — do akceptacji tj
- jeśli błąd nie odtwarza się lokalnie na buildzie produkcyjnym — STOP, bez zgadywania
- testy tylko na lokalnym stacku (`SUPABASE_TARGET=local`)

## Kontekst
- `src/components/shop/ProductDetailClient.tsx` — obecne czyszczenie opisu
- `src/app/(main)/sklep/[id]/page.tsx` — render karty
- `tests/shop/product-detail.spec.ts` — istniejące testy karty

## Notatki z realizacji
- 2026-11-30 tj (wf-plan): diagnoza przez konektor Vercela — 500 na obecnej produkcji i na deploymencie z 2026-10-27; Node 24.x; plan Pro. `CRON_SECRET` dodany tego samego dnia (osobna sprawa).
