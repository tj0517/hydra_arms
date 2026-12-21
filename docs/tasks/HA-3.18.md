---
id: HA-3.18
title: Strony firmowe, wygląd i dostępność — 404, cookies, stopka, fonty, czytelny tekst i formularz
status: in_progress
difficulty: L
model: claude-opus-5-5
model_approved: null
effort: high
branch: fix/ha-3.18-site-polish
due: null
depends_on: []
blocked_by_questions: []
touches_db: false
touches_prod: false
pipe: B
conflicts_with: [HA-3.08]
pr: null
---

## Cel
Audyt HA-3.13 znalazł na stronach firmowych i wspólnych elementach serwisu usterki, które klient zobaczy od razu: linki do 404, okno cookies wracające mimo zgody, białą angielską stronę 404, nieczytelny formularz kontaktowy i trzy różne domeny e-mail. W deferred jest też to, że fonty Outfit i JetBrains Mono są ładowane, ale nieużywane, więc cała strona wyświetla się czcionką systemową. Sukces: żaden z tych problemów nie występuje na 320–1920 px, a tj zaakceptował wygląd na podglądzie.

## Jak to ma wyglądać
Uzgodnione z tj 2026-12-21. Wygląd należy do tj: każda zmiana na podglądzie.
- **Blog i Aktualności (audyt 6):** linki zostają w stopce. Gdy wpisów nie ma, kliknięcie przenosi na stronę główną zamiast 404.
- **Cookies (audyt 7, 11):** po zgodzie okno nie wraca na żadnej stronie, także po odświeżeniu `/o-nas`; okno ma pełne, nieprzezroczyste tło.
- **404 (audyt 8):** polski tekst, wygląd Hydra Arms z menu i stopką, przyciski do strony głównej i do sklepu.
- **Szerokość (audyt 12, 23):** brak przewijania w bok na `/uslugi`, `/wspolpraca`, `/polityka-prywatnosci` i stronach produktów przy 320–820 px.
- **Formularz kontaktowy (audyt 20):** etykiety pól czytelne (kontrast co najmniej 4,5:1) i widoczne także po wpisaniu; przy nieaktywnym „Wyślij zgłoszenie” widać, że brakuje zgody.
- **Drobny tekst (audyt 30):** najmniejsze napisy powiększone do czytelnego rozmiaru na wszystkich stronach.
- **Domeny e-mail (audyt 21):** wszystkie adresy w treściach (stopka, kontakt, strona główna, Regulamin, polityka prywatności, `/llms.txt`) w domenie `@hydra-arms.com`.
- **Stopka (audyt 26):** napisy „[ METODY PŁATNOŚCI ]” i „[ REALIZACJA … ]” mają treść albo znikają; linia „REALIZACJA” tj zostaje (decyzja z HA-3.10).
- **Fonty (deferred 2026-12-17 HA-3.11):** strona używa Outfit i JetBrains Mono, jak zakłada projekt.
- **Klawiatura i czytniki (audyt 27):** zamknięty koszyk nie łapie fokusu, otwarty go zatrzymuje, „×” i ikona menu mają nazwy, menu zamyka Escape, pola kontaktu mają etykiety.
- **Nagłówek na telefonie (deferred 2026-12-17 HA-3.09):** nagłówek ma właściwą wysokość od razu po wczytaniu, także gdy klient przewinął stronę przed załadowaniem skryptów (nie zasłania paska „Filtry · Sortuj”).
- **Konsola (audyt 29):** brak 404 dla `hero-video.webm` i `rain.webm`.

**Czego nie będzie:** nowej strony bloga, nowej grafiki, podmiany zdjęcia w stopce (znak wodny, tj 2026-12-21: odłożone), zmian w sklepie i kasie (HA-3.16).

**Moje założenia (zatwierdzone razem z planem):** konkretne adresy (biuro@, sprzedaz@, rodo@) zostają, zmienia się tylko domena; czy te skrzynki działają, potwierdza klient (O-38). Błąd React #418 na `/o-nas` naprawia HA-3.08.

## Zakres
- [ ] odczyt stanu bieżącego: każdy punkt odtworzony lokalnie lub na Preview (zrzut „przed”); gdzie siedzą adresy e-mail (Sanity, `legal/`, kod) i skąd biorą się fonty (`layout.tsx`, `globals.css`)
- [ ] Blog/Aktualności bez wpisów → przekierowanie na stronę główną (audyt 6)
- [ ] zgoda na cookies zapamiętana na wszystkich stronach, nieprzezroczyste okno (audyt 7, 11)
- [ ] polska strona 404 w wyglądzie serwisu (audyt 8)
- [ ] przewijanie w bok (audyt 12, 23)
- [ ] formularz kontaktowy i drobny tekst (audyt 20, 30)
- [ ] domeny e-mail; treści z Sanity jako lista zmian dla tj, jeśli kod ich nie zmienia (audyt 21)
- [ ] napisy w stopce, fonty, klawiatura, brakujące pliki wideo, wysokość nagłówka (audyt 26, 27, 29, deferred HA-3.11 i HA-3.09)

## Gotowe, gdy
- **Linki i 404:** test: `/blog` i `/aktualnosci` bez wpisów → strona główna; nieistniejący adres → polska 404 z menu i linkami — **jak sprawdzić:** nazwy testów + zrzut; red proof na `origin/main`
- **Cookies:** test: zgoda → wejście z adresu i odświeżenie `/o-nas`, `/`, `/kontakt` → okna brak — **jak sprawdzić:** test + wynik; red proof
- **Szerokość i fonty:** skrypt z audytu (31 stron × 13 szerokości) nie zgłasza przewijania w bok; wyliczony `font-family` nagłówka i tekstu to Outfit / JetBrains Mono — **jak sprawdzić:** wynik skryptu + wyliczone style w raporcie
- **Czytelność:** kontrast etykiet formularza ≥ 4,5:1 i najmniejszy rozmiar tekstu na wszystkich stronach podany w raporcie — **jak sprawdzić:** pomiar skryptem + zrzuty
- **Domeny i stopka:** `grep -rnE '@hydraarms\.com|@hydra-arms\.pl' src legal` pusto (lub lista miejsc w Sanity dla tj); napisów w nawiasach brak na produkcyjnym buildzie — **jak sprawdzić:** wyjście grep + zrzut stopki
- **Klawiatura, nagłówek i konsola:** test klawiatury z audytu (nr 27) przechodzi; test na 390 px: przewinięcie przed hydratacją → nagłówek ma wysokość „przewiniętą”, red proof na `origin/main`; konsola bez 404 dla plików wideo — **jak sprawdzić:** test + log konsoli; podgląd u tj, „widziałem”

## Poza zakresem
- React #418 (`TacticalReadout`) → HA-3.08
- sklep, koszyk, kasa → HA-3.16
- zdjęcie w stopce ze znakiem wodnym → odłożone (tj 2026-12-21)

## Bramki STOP
- zmiana treści w Sanity (adresy e-mail, stopka) → lista zmian dla tj, agent nie zapisuje do Sanity
- STOP, podgląd: fonty i rozmiary zmieniają każdą stronę, więc tj ogląda całość na działającym serwerze przed PR

## Kontekst
- `docs/audits/HA-3.13.md` (PR #87) — punkty 6–8, 11, 12, 20, 21, 23, 26, 27, 29, 30 i tabela pokrycia
- `src/components/CookiesBanner.tsx`, `src/components/Nav.tsx`, `src/app/layout.tsx`, `src/app/globals.css`, `src/app/(main)/blog`, `src/app/(main)/aktualnosci`, `src/app/(main)/kontakt`
- `legal/`, `src/sanity/schemas/` (siteSettings), `COLORS.md`, `REFACTOR_PLAN.md`
- `docs/deferred-tasks.md` — wpis 2026-12-17 HA-3.11 (fonty)

## Decyzje techniczne
- 2026-12-21 · pipeline B, równolegle z A · zmienia strony firmowe i wspólne elementy serwisu, nie kasę; wysokość nagłówka przejęta z HA-3.16, żeby `Nav.tsx` zmieniało jedno zadanie naraz · blokada z HA-3.08 (lint w `Nav.tsx`)

## Notatki z realizacji
- 2026-12-21 tj: Blog/Aktualności bez wpisów → strona główna; wszystkie adresy w domenie @hydra-arms.com; powiększyć drobny tekst i poprawić formularz kontaktowy; zdjęcie stopki ze znakiem wodnym odłożone
- 2026-12-21 tj (decyzje przed startem): linia stopki „[ REALIZACJA … ]” zostaje bez zmian, z nawiasami (jak w HA-3.10); ramka-zaślepka znaków płatności P24 („[ metody płatności ]”) zostaje w trybie weryfikacji / demo (HA-2.08) i nie renderuje się na buildzie produkcyjnym; minimalny rozmiar tekstu 12 px; start dopiero po scaleniu PR #82 i #86 (oba MERGED w chwili startu)
- 2026-12-21 tj: minimum 12 px obowiązuje wszędzie, także w sklepie, szufladzie koszyka, kasie i na stronach zamówień (odpowiedź na pytanie o zakres)
