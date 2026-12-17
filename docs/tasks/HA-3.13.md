---
id: HA-3.13
title: Pełny audyt sklepu na demo przed prezentacją dla klienta
status: in_progress
difficulty: L
model: claude-opus-5-5
model_approved: null
effort: high
branch: docs/ha-3.13-demo-audit
due: 2026-12-18
depends_on: []
blocked_by_questions: []
touches_db: false
touches_prod: true
pr: null
---

## Cel
Klient ogląda sklep 18.12.2026. Przed prezentacją trzeba wiedzieć, co jest zepsute, brzydkie albo mylące, na każdej szerokości ekranu i także tam, gdzie coś idzie źle. Zadanie niczego nie naprawia. Sukces: lista, na podstawie której tj może działać, z problemami groźnymi dla prezentacji na początku.

## Jak to ma wyglądać
Bez widocznej zmiany dla użytkowników. Wynikiem jest raport `docs/audits/HA-3.13.md`.

## Zakres
- [x] 1. stan bieżący: commit na demo, żółty baner, płatność na sandbox-go.przelewy24.pl
- [x] 2. ścieżka prezentacji przy 1440 i 390 px, raport wstępny
- [x] 3. audyt wizualny: wszystkie strony publiczne × 13 szerokości
- [x] 4. przeglądarki: Chromium i Firefox; WebKit niesprawdzony (wymaga sudo)
- [x] 5. przypadki brzegowe bez składania zamówienia
- [x] 6. przypadki płatności, najwyżej 5 zamówień
- [x] 7. kontrola bazy, tylko odczyt
- [x] 8. raport po polsku

## Gotowe, gdy
- tabela strony × szerokości bez pustych pól — **jak sprawdzić:** raport, „Pokrycie”
- każdy problem ma numer, wagę, miejsce, kroki, stan obecny i oczekiwany, zrzut, nowy/znany, powtórzenie — **jak sprawdzić:** raport, „Problemy”
- każdy przypadek z punktów 5 i 6 ma wynik — **jak sprawdzić:** raport
- najwyżej 5 zamówień, wszystkie wypisane z odczytem z bazy — **jak sprawdzić:** raport, „Zamówienia i baza”
- `git diff --stat origin/main` pokazuje tylko pliki w `docs/`

## Poza zakresem
- jakakolwiek poprawka, także jednolinijkowa
- mapa Paczkomatów (HA-3.14), zasady płatności za odbiór i towary koncesjonowane (osobne zadanie przed HA-3.06), czcionki i zdjęcie w stopce (odłożone)
- testy obciążeniowe, agresywne skanowanie, zgadywanie cudzych linków

## Bramki STOP
- demo nie na `b684814`, brak banera albo płatność poza sandboxem
- widoczne dane, których nie powinno być widać
- zamówienie inne niż Earmor M01, 1 szt., kurier; szóste zamówienie

## Kontekst
- `docs/deferred-tasks.md` i `docs/tasks/HA-3.05.md`, `HA-3.09.md`, `HA-3.11.md`, `HA-3.12.md` na `origin/demo`

## Decyzje techniczne
- 2026-12-17 · własne skrypty Playwright w `.playwright-mcp/` (poza repo), zgoda tj · serwer MCP nie jest skonfigurowany · odrzucone: instalacja MCP
- 2026-12-17 · skrypty audytu blokują w przeglądarce wysyłkę zamówień, kontaktu, newslettera i rejestracji; zamówienia składa osobny skrypt z licznikiem, bez ponowień · serwer przyjmuje np. same spacje, więc test walidacji mógłby złożyć zamówienie · odrzucone: poleganie na odmowie serwera
- 2026-12-17 · do serwera przepuszczono tylko dane, które na pewno odrzuci (zły kod, telefon, ilość ponad 20) · bez tego nie widać prawdziwych komunikatów · odrzucone: same atrapy

## Notatki z realizacji
- 2026-12-17 tj: zgoda na własne skrypty zamiast MCP; WebKit pominąć, jeśli wymaga sudo
- 2026-12-17 · 4 zamówienia testowe (05DE5966, 59C47CFE, B08B0013, ED402FB4) zostają w bazie; sprząta tj po prezentacji
