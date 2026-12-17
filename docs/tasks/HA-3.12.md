---
id: HA-3.12
title: Czytelne e-maile o zamówieniu
status: done
difficulty: M
model: claude-opus-5-5
model_approved: null
effort: medium
branch: feat/ha-3.12-readable-emails
due: null
depends_on: []
blocked_by_questions: []
touches_db: false
touches_prod: false
pr: 85
---

## Cel
E-maile o zamówieniu wyglądają jak terminal. Styl zostaje, ale dziś nikt nie jest w stanie ich przeczytać: tekst ma głównie 10–12 px, jest ciemnozielony na czarnym, a link do zamówienia to surowy adres na ponad 100 znaków. Sukces: klient od razu widzi, co się stało, co zamówił i jak otworzyć zamówienie, a wiadomość nadal wygląda jak Hydra Arms.

## Jak to ma wyglądać
Uzgodnione z tj — budujemy dokładnie to. Oba e-maile mają jeden wspólny układ: maks. 600 px szerokości, prawie czarna strona (#060806), cienka zielona ramka (#1f4a20), tło ramki #0b0f0b.
1. Pasek terminala: trzy kropki i „hydra-arms:~/platnosc” albo „hydra-arms:~/zamowienie”, monospace 12 px, #8fbf90.
2. Linia statusu, monospace 14 px, #13ff15: „> OPŁACONE” albo „> CZEKA NA PŁATNOŚĆ”.
3. Nagłówek, Arial bold 26 px, biały: „Płatność potwierdzona” albo „Zamówienie przyjęte”.
4. Jedno zdanie, Arial 16 px, #d5ddd5, numer zamówienia pogrubiony na biało: „Dziękujemy, dostaliśmy Twoją płatność za zamówienie <numer>.” albo „Mamy Twoje zamówienie <numer>. Zaczniemy je realizować, gdy dotrze płatność.”
5. Przycisk „Zobacz zamówienie”: tło #13ff15, czarny pogrubiony tekst 15 px. Otwiera istniejący podpisany link do statusu. Surowego linku już nie pokazujemy.
6. Mała etykieta monospace „$ zamówienie”, 13 px, #8fbf90, potem produkty: nazwa 15 px biała, pod nią „2 × 1,52 PLN” w #a9b5a9, wartość pozycji po prawej. Dalej „Dostawa: <metoda, kod Paczkomatu>” z kosztem oraz „Razem” pogrubione, z kwotą 22 px w #13ff15. Cienkie linie między wierszami.
7. „Odbiorca: <imię i nazwisko>”, 15 px.
8. Notka, 14 px, #a9b5a9: „Przycisk działa 30 dni i nie wymaga logowania. Jeśli założysz konto na ten sam adres e-mail, zobaczysz w nim wszystkie swoje zamówienia.”, gdzie „założysz konto” jest linkiem.
9. Dane firmy na dole, 13 px.

Znikają: udawany log systemowy, linie z kresek, komendy `$ hydra --status-zamowienia` i `$ cat …`, dolny pasek. Tematy wiadomości bez zmian.

## Zakres
- [x] oba szablony na jednym wspólnym układzie (`src/lib/email/templates.ts`)
- [x] dzisiejsze przypadki brzegowe zostają: brak linku do statusu → bez przycisku i bez zdania „Przycisk działa…”; brak adresu strony → zdanie o koncie bez linku; stare zamówienia bez metody lub kosztu → tylko suma; odbiór osobisty; brak imienia i nazwiska
- [x] bezpieczne w programach pocztowych: tabele i style inline, bez zewnętrznych CSS, czcionek, obrazków i skryptów; tło także przez `bgcolor`; meta tagi ciemnego motywu; przycisk działający w Outlooku; ukryty tekst podglądu równy zdaniu z punktu 4
- [x] testy oparte na starym HTML zaktualizowane, bez osłabiania tego, co sprawdzają

## Gotowe, gdy
- żaden tekst nie ma mniej niż 12 px, a każda para tekst–tło ma kontrast co najmniej 4,5:1 — **jak sprawdzić:** test na wyrenderowanym HTML; pada na starych szablonach
- nazwa produktu, imię i nazwisko oraz kod punktu dostawy są nadal escapowane — **jak sprawdzić:** test z `<script>` w każdym z nich
- każdy przypadek brzegowy z Zakresu renderuje się poprawnie — **jak sprawdzić:** testy
- brak poziomego przewijania przy 375 px, także z nazwą produktu na 120 znaków i 10 produktami — **jak sprawdzić:** test i zrzut ekranu
- oba e-maile zawierają numer zamówienia, produkty, dostawę i pobraną kwotę — **jak sprawdzić:** testy
- CI: `ci` zielone; w `shop-tests` jedyny dopuszczony błąd to listing.spec.ts:545 (znany na main)

## Poza zakresem
- kiedy i do kogo wychodzą e-maile, ustawienia i domena Resend → HA-3.06
- strona zamówienia i dostęp przez link → HA-3.05
- e-maile z formularza kontaktowego, newslettera, alarmów i logowania
- mapa Paczkomatów — też zaplanowana w HA-3.12, ale **czeka** na token InPost od klienta; nie zaczynać

## Bramki STOP
- zmiana env w Vercelu, `vercel.json`, `.github/` albo jakikolwiek zapis na prod
- wygląd: po wypchnięciu gałęzi czekamy na akceptację tj; dopiero potem merge do `demo`

## Kontekst
- `src/lib/email/templates.ts`, `src/lib/email/orderEmails.ts`, `src/lib/shop/orderLink.ts`
- `tests/shop/email/`, `tests/shop/p24/p24-no-baseurl.spec.ts`, `tests/shop/order-link/`

## Decyzje techniczne
- 2026-12-17 · testy szablonów renderują HTML w podprocesie (`--conditions=react-server`) i mierzą go w przeglądarce, bez bazy i serwera · `templates.ts` importuje `server-only`, a CI uruchamia tylko `tests/shop` · odrzucone: trasa podglądu (zakazana), testy jednostkowe (nie biegną w CI)
- 2026-12-17 · przycisk w Outlooku jako prostokąt VML, w pozostałych programach zwykły link w tabeli · Outlook ignoruje odstępy w linkach · odrzucone: sam link z paddingiem
- 2026-12-17 · pełne kolory zamiast przezroczystości · programy pocztowe różnie traktują `rgba` · odrzucone: dotychczasowe `rgba`
- 2026-12-17 · „Razem” w osobnej tabeli · szeroka kwota zwężała kolumnę z nazwami na telefonie · odrzucone: jedna tabela, stałe szerokości kolumn
- 2026-12-17 · po ukrytym tekście podglądu stoi niewidoczny wypełniacz · bez niego skrzynka dokleja do podglądu pasek terminala · odrzucone: sam tekst
- 2026-12-17 · `escapeHtml` zamienia też cudzysłów · ta sama funkcja zabezpiecza adresy w atrybutach · odrzucone: osobna funkcja do atrybutów

## Notatki z realizacji
- 2026-12-17 tj: wygląd z sekcji „Jak to ma wyglądać” uzgodniony; tor E (bez bazy)
- 2026-12-17 tj: wygląd zaakceptowany po obejrzeniu obu e-maili wyrenderowanych z gałęzi; merge do `demo` (ebccc16)
- 2026-12-17 tj: zaakceptowane — oba e-maile wysłane dla próbnego zamówienia FE9E92B1 i sprawdzone w skrzynce; PR #85 merguje tj po prezentacji 2026-12-18
