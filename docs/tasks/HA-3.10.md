---
id: HA-3.10
title: llms.txt z treści strony + link w stopce
status: in_progress
difficulty: S
model: claude-opus-5-5
model_approved: null
effort: low
branch: feat/ha-3.10-llms-txt
due: 2026-12-18
depends_on: []
blocked_by_questions: []
touches_db: false
touches_prod: false
pr: null
---

## Cel
Klient poprosił (Discord, 9.12) o plik llms.txt, który opisze firmę modelom językowym. Format zaakceptowany 10.12: plik pod `hydra-arms.com/llms.txt` i link w stopce. Sukces: plik generuje się z aktualnych treści Sanity, więc nie trzeba go ręcznie utrzymywać.

## Jak to ma wyglądać
Stopka każdej strony ma jedną pozycję więcej na końcu rzędu linków prawnych, po „Polityka WSK”, w tym samym stylu co sąsiednie: `[ llms.txt ]`. Kliknięcie otwiera zwykły tekst. Linia „[ REALIZACJA ... ]” zostaje dokładnie taka, jaka jest. Plik jest po polsku:

    # <nazwa firmy>

    > <tekst „O nas” ze strony głównej>

    ## Firma
    - [O nas](<base>/o-nas): <pierwsze zdanie wstępu tej strony>
    - [Usługi](<base>/uslugi): <pierwsze zdanie wstępu tej strony>
    - [Współpraca](<base>/wspolpraca): <pierwsze zdanie wstępu tej strony>

    ## Sklep
    - [Sklep](<base>/sklep): Katalog produktów Hydra Arms; część asortymentu wyłącznie z odbiorem osobistym.

    ## Kontakt
    - [Kontakt](<base>/kontakt): <adres siedziby, adres sklepu, główny e-mail biura>

    ## Dokumenty
    - [Regulamin sklepu](<base>/regulamin): Zasady zakupów w sklepie internetowym.
    - [Regulamin usług](<base>/regulamin-uslug): Zasady zdalnego zamawiania usług.
    - [Polityka prywatności](<base>/polityka-prywatnosci): Zasady przetwarzania danych osobowych.
    - [Polityka jakości](<base>/polityka-jakosci): PN-EN ISO 9001:2015 i AQAP 2110:2016.

- „Aktualności” i „Blog” pojawiają się w sekcji „Firma” tylko wtedy, gdy istnieje co najmniej jeden taki wpis; bez wpisów te strony zwracają 404.
- Główny e-mail to adres biura (`siteEmails(...).biuro`). Żadnych innych skrzynek.
- Bez numeru telefonu: klient go nie potwierdził (O-35).
- Gdy Sanity jest niedostępne albo pole jest puste, używane są dotychczasowe teksty domyślne strony.
- Bez produktów, cen, dostawców i wersji angielskiej.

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
