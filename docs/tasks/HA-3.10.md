---
id: HA-3.10
title: llms.txt z treści strony + link w stopce
status: todo
difficulty: S
model: null
model_approved: null
effort: null
branch: null
due: 2026-12-18
depends_on: []
blocked_by_questions: []
touches_db: false
touches_prod: false
pr: null
---

## Cel
Klientka poprosiła (Discord, 9.12) o plik llms.txt, który opisze firmę modelom językowym. Format zaakceptowany 10.12: plik pod `hydra-arms.com/llms.txt` i link w stopce. Sukces: plik generuje się z aktualnych treści Sanity, więc nie trzeba go ręcznie utrzymywać.

## Zakres
- [ ] trasa `/llms.txt` (`text/plain; charset=utf-8`) w formacie llmstxt.org: nagłówek H1 z nazwą firmy, krótki opis w cytacie, sekcje z linkami (O nas, Usługi, Sklep, Kontakt, regulaminy) i jednozdaniowym opisem każdej
- [ ] treść z Sanity (te same źródła co strony), adresy z `SITE_URL`, cache jak sitemap
- [ ] link „llms.txt” w stopce (`src/components/Footer.tsx`)
- [ ] bez danych wewnętrznych: żadnych cen zakupu, hurtowni, zmiennych środowiskowych

## Gotowe, gdy
- `curl -s http://localhost:<port>/llms.txt` zwraca plik z H1, opisem i co najmniej 5 linkami — **jak sprawdzić:** wklejony wynik i nagłówek `content-type`
- każdy link z pliku zwraca 200 lokalnie — **jak sprawdzić:** wklejona pętla curl
- red proof: bez `SITE_URL` trasa zachowuje się jak sitemap (ten sam fallback), a nie wypisuje `undefined` — **jak sprawdzić:** wynik curl
- link w stopce widoczny — **jak sprawdzić:** zrzut stopki (element w widoku, ~2 s)

## Poza zakresem
- `llms-full.txt`, opisy produktów → później, jeśli klient zechce
- zmiany w `robots.ts`

## Bramki STOP
- brak

## Kontekst
- `src/app/sitemap.ts`, `src/app/robots.ts`, `src/sanity/schemas/`, `CONTENT.md`

## Notatki z realizacji
- 2026-12-17 tj: przed prezentacją sklepu 18.12; tor C (bez bazy)
