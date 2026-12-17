# HA-3.13 — audyt sklepu na demo przed prezentacją 18.12.2026

Data: 2026-12-17 · strona: `https://hydra-arms-git-demo-tymon-jezionek.vercel.app` · commit `b684814` (potwierdzony w Vercelu: alias `demo` → wdrożenie `dpl_CuuGaPQrigojJWDdp7cPVyW7n8Ak`, stan READY).

Niczego nie naprawiano. Zrzuty i surowe wyniki leżą lokalnie w `~/ha-lane-f/.playwright-mcp/` (`shots/`, `raw/`), poza repo.

## Werdykt

**BLOCKER: brak.** Ścieżka sklep → koszyk → kasa → P24 → potwierdzenie działa w Chromium (1440 i 390 px) i w Firefoksie (1440 px), z poprawnymi kwotami. Jest 8 problemów HIGH, które klient może zobaczyć na prezentacji.

Uwaga do skali: nr 15 (waga 100 kg) to dosłownie „błędne dane”, czyli według definicji BLOCKER. Dotyczy 2 z 5171 aktywnych produktów, więc jest zapisany jako MEDIUM — do decyzji tj.

| | BLOCKER | HIGH | MEDIUM | LOW |
|---|---|---|---|---|
| liczba | 0 | 8 | 13 | 10 |

### Jak ominąć problemy na prezentacji
- Szukać „earmor” albo „hikmicro thunder” i wybrać produkt z podpowiedzi, bez Entera. Nie wpisywać „earmor m01”.
- Nie klikać „Aktualności” ani „Blog” w stopce.
- „O nas” otwierać z menu, nie z adresu i bez odświeżania.
- Koszyk zmieniać przed wejściem do kasy; w kasie przycisk „Koszyk” nie działa.
- W kasie na telefonie od razu wpisać poprawny kod pocztowy (`30-001`) i telefon.

## Stan na starcie (punkt 1)

| sprawdzenie | wynik |
|---|---|
| commit na demo | `b684814` — zgodny |
| żółty baner testowy | widoczny |
| adres płatności | `sandbox-go.przelewy24.pl` |

## Problemy

„2×” = powtórzone co najmniej dwa razy. Bez dopisku: Chromium.

### HIGH

**1. Po wyszukaniu strona zostaje na górze, a wyniki są kilka ekranów niżej** · nowy · 2×
- Gdzie: `/sklep`, 1440 i 390 px; Chromium i Firefox (1440).
- Kroki: wpisać „earmor” w nagłówku, Enter.
- Jest: widać ten sam nagłówek „Sklep”; lista zaczyna się 5346 px niżej (1440) albo 6475 px niżej (390). Pole w nagłówku jest puste, więc nic nie mówi, że wyszukiwanie zadziałało.
- Powinno: klient od razu widzi wyniki.
- Zrzut: `shots/path-1440-06-results.png`, `shots/path-390-06-results.png`

**2. Przycisk „Koszyk” nic nie robi poza listą i stronami produktów** · nowy · 2×
- Gdzie: kasa, 1440 i 390 px. Kod montuje szufladę tylko w `SklepClient` i `ProductDetailClient`, więc to samo dotyczy „Moich zamówień”, strony zamówienia i stron firmowych z niepustym koszykiem (tam z kodu, nie klikane).
- Kroki: dodać produkt, przejść do kasy, kliknąć „Koszyk”.
- Jest: brak reakcji. W kasie nie da się zmienić ilości ani usunąć produktu.
- Powinno: otwiera się koszyk.
- Zrzut: `shots/drawer-checkout-1440.png`, `shots/drawer-checkout-390.png`

**3. Na telefonie nie widać błędu po odrzuceniu zamówienia** · nowy · 2× (kod pocztowy, telefon)
- Gdzie: `/sklep/zamowienie`, 390 px. Na 1440 px komunikat jest widoczny.
- Kroki: wypełnić kasę, kod pocztowy `30001` (bez kreski) albo telefon `abc`, „Złóż zamówienie”.
- Jest: formularz wygląda jak przed kliknięciem. Komunikat „Nieprawidłowy kod pocztowy (format: 00-000)” jest 1167 px nad widocznym ekranem, a pole nie jest oznaczone.
- Powinno: klient widzi, co poprawić.
- Zrzut: `shots/srv-zip-390.png`, `shots/srv-phone-390.png`

**4. Po kliknięciu „Złóż zamówienie” ekran skacze do stopki** · nowy · 2×
- Gdzie: kasa, 390 i 768 px. Trwa do przejścia do P24, ok. 3–4,5 s.
- Jest: widać certyfikaty i linki stopki; „Tworzenie zamówienia...” jest 1232 px (390) albo 954 px (768) nad ekranem.
- Powinno: widać, że zamówienie jest w toku.
- Zrzut: `shots/O2-2-processing.png`, `shots/jump-390.png`

**5. Wyszukiwarka znajduje tylko dokładny ciąg znaków** · nowy · 2×
- Gdzie: podpowiedzi i lista wyników, wszystkie szerokości.
- Jest: „earmor m01” → 0 (produkt nazywa się „Earmor MaxDefence M01”), „vortex luneta” i „luneta vortex” → 0 (w bazie 54 aktywne produkty mają oba słowa), „koszulka fobus” → 0, kod EAN → 0. „earmor” → 19.
- Powinno: słowa w innej kolejności lub z przerwą znajdują produkt.
- Zrzut: `shots/path-1440-05-suggest.png`, `shots/q-390-earmor_m01.png`

**6. „Aktualności” i „Blog” w stopce prowadzą do 404** · nowy · 2×
- Gdzie: stopka na każdej stronie. Strony zwracają 404, gdy nie ma wpisów; linki w stopce zostają.
- Powinno: link prowadzi do istniejącej strony albo go nie ma.
- Zrzut: `shots/nf-blog.png`

**7. Okno cookies wraca na „O nas” mimo wcześniejszej zgody** · skutek nowy, błąd w konsoli znany (HA-3.10) · 2×
- Gdzie: `/o-nas`, wszystkie 13 szerokości; Chromium i Firefox. Także na stronach 404 `/blog` i `/aktualnosci`.
- Kroki: zaakceptować cookies, wejść na `/o-nas` z adresu albo odświeżyć.
- Jest: okno zasłania stronę przy każdym pełnym wczytaniu. Przy wejściu przez link w menu nie wraca.
- Powinno: zgoda jest zapamiętana.
- Zrzut: `shots/ff-onas.png`, `shots/m-o-nas-1440.jpg`

**8. Strona 404 jest biała i po angielsku** · nowy · 2×
- Gdzie: każdy nieistniejący adres, produkt i grupa, wszystkie szerokości.
- Jest: „404 | This page could not be found.” na białym tle; przy nieznanym adresie bez menu i linku powrotu.
- Powinno: polski tekst, wygląd Hydra Arms, droga do sklepu.
- Zrzut: `shots/nf-404.png`

### MEDIUM

**9. Baner testowy zasłania „Pokaż N produktów” w filtrach** · nowy · 2× · `/sklep`, 390 px
- Widać tylko zielony pasek nad banerem; kliknięcie działa. Powinno: przycisk czytelny. Baner zniknie na produkcji.
- Zrzut: `shots/filter-btn-390.png`

**10. Produkt z magazynu opisany jako „Zamówienie u dostawcy — dłuższy czas realizacji”** · przyczyna znana (HA-2.45, puste `source_warehouse`) · 2× · koszyk i kasa, wszystkie szerokości
- Strona produktu mówi „W magazynie · 5384 szt. dostępnych”, a koszyk mówi co innego. W szufladzie napis jest ucięty („Zamówienie u dosta…”). Powinno: te same informacje w obu miejscach.
- Zrzut: `shots/path-1440-12-cart.png`, `shots/path-390-13-checkout.png`

**11. Okno cookies jest przezroczyste** · nowy · 2× · strona główna i `/o-nas`, 390 i 1440 px
- Nagłówek strony przebija przez tekst i przyciski okna. Powinno: tekst okna czytelny.
- Zrzut: `shots/path-390-02-home.png`, `shots/path-1440-02-home.png`

**12. „Usługi” i „Współpraca” przewijają się w bok na tablecie** · nowy · 2× · 768 i 820 px
- Rząd zakładek („Montaż i serwis”, „Bezpieczeństwo prawne”) wychodzi za ekran: `/uslugi` 844 i 847 px, `/wspolpraca` 958 i 961 px. Powinno: brak przewijania w bok.
- `/wspolpraca` przy 320 px: 325 px, widziane raz; drugi przebieg OK.
- Zrzut: `shots/over-uslugi-768.png`, `shots/over-wspolpraca-768.png`

**13. „Wstecz” z P24 pokazuje „Koszyk jest pusty”** · nowy · widziane raz (zamówienie ED402FB4) · 1440 px
- Zamówienie istnieje i czeka na płatność, ale ekran o nim nie mówi. Powinno: klient widzi, jak dokończyć płatność.
- Zrzut: `shots/O4-4-back.png`

**14. „Oczekiwanie na wpłatę” kończy się ekranem „Płatność nie doszła do skutku”** · nowy · widziane raz (ED402FB4) · 1440 px
- Po ok. 8 s klient z przelewem w drodze widzi niepowodzenie i „Zapłać ponownie”, więc może zapłacić dwa razy. HA-3.05 odnotowuje, że P24 nie odróżnia tych stanów. Powinno: informacja o oczekiwaniu.
- Zrzut: `shots/O4-E-8s.png`

**15. Waga „100 kg” przy amunicji i strzelbie** · nowy · potwierdzone na stronie i w bazie
- `/sklep/710962033` (paczka amunicji Sako) i 710962272 (strzelba Hatsan; ta tylko w bazie). Na zdjęciu amunicji jest też „10 cartridges”, a nazwa mówi „op. 20 szt”. Powinno: prawdziwe dane.
- Zrzut: `shots/m-produkt-pozwolenie-1440.jpg`

**16. „Więcej z kategorii: Amunicja…” pokazuje kamizelkę, ściągacz i torby** · nowy · 2× · `/sklep/710962033`
- W tej kategorii jest tylko jeden aktywny produkt. Powinno: produkty z podanej kategorii.
- Zrzut: `shots/m-produkt-pozwolenie-1440.jpg`

**17. „Nowości” i „Polecane” pokazują te same produkty, po dwa razy** · znany (HA-3.04) · 2× · `/sklep`
- Bokserki i koszulka Rough Radical stoją obok siebie podwójnie, a obie sekcje zaczynają się tak samo. Powinno: jedna karta na produkt.
- Zrzut: `shots/m-szukaj-pusto-1440.jpg`

**18. Koszyk przyjmuje ponad 20 sztuk, a kasa odmawia bez wyjaśnienia** · nowy · 2× (25 szt. w koszyku, 21 szt. w kasie) · 1440 px
- Komunikat: „Nieprawidłowa ilość”, bez limitu i nazwy produktu. Powinno: limit widoczny wcześniej albo nazwany w komunikacie.
- Zrzut: `shots/qty21.png`

**19. Kasa przyjmuje same spacje jako imię, nazwisko, ulicę i miasto** · nowy · formularz wysłał dane; odpowiedzi serwera nie sprawdzano, bo złożyłoby to zamówienie
- Kod serwera (`checkout/route.ts`) sprawdza tylko, czy pole nie jest puste, więc takie zamówienie prawdopodobnie przejdzie. Powinno: odmowa z komunikatem.
- Zrzut: `shots/val-spaces.png`

**20. Formularz kontaktowy prawie nieczytelny** · nowy · 2× · `/kontakt` i strona główna, wszystkie szerokości
- Nazwy pól mają kontrast 1,6:1 (minimum dla tekstu to 4,5:1), a znikają po wpisaniu. „Wyślij zgłoszenie” jest nieaktywne bez zgody i bez podpowiedzi dlaczego.
- Zrzut: `shots/form-kontakt.png`

**21. Trzy różne domeny w adresach e-mail** · nowy w tej postaci (O-31: domena główna to hydra-arms.com)
- Kontakt, strona główna i stopka: `@hydraarms.com`; regulamin: `sprzedaz@hydra-arms.com`; polityka prywatności: `rodo@hydra-arms.pl`. Nie sprawdzano, które skrzynki działają. Powinno: jedna działająca domena.
- Zrzut: `shots/m-kontakt-1440.jpg`, `shots/m-regulamin-1440.jpg`

### LOW

| nr | problem | gdzie | powinno | zrzut / wynik | znany? |
|---|---|---|---|---|---|
| 22 | „Koszyk” i dwuliniowy baner zasłaniają dolne ok. 100 px ekranu, m.in. nazwę produktu i część przycisku zamówienia; da się przewinąć · 2× | sklep i kasa, 320–414 px | treść nie jest zasłonięta | `shots/srv-zip-390.png` | częściowo (HA-3.11) |
| 23 | Przewijanie w bok na wąskich telefonach · 2× | `/polityka-prywatnosci` 320 px (360 px); produkt 710990314 przy 320, 360 i 375 px (376 px) | brak przewijania | `shots/over-polityka-prywatnosci-320.png`, `shots/over-sklep-710990314-320.png` | nowy |
| 24 | Ceny w „zł” w podpowiedziach i filtrze, wszędzie indziej „PLN” · 2× | wyszukiwarka, filtr ceny | jeden zapis | `shots/suggest-1440.png` | nowy |
| 25 | Dane techniczne pokazują hurtownię: „SKU Sharg”, „Źródło opisu: Sharg / Kolba” · 2× | strony produktów | decyzja tj | `shots/m-produkt-wysylka-1440.jpg` | nowy |
| 26 | Napisy bez treści „[ METODY PŁATNOŚCI ]” i „[ REALIZACJA ... ]” · 2× | dół stopki | treść albo brak napisu | `shots/m-koszyk-pusty-1440.jpg` | nowy |
| 27 | Klawiatura i czytniki: 13 przycisków zamkniętego koszyka dostaje fokus; fokus nie wchodzi do otwartego koszyka; „×” i ikona menu bez nazwy; menu nie zamyka się Escape; pola kontaktu bez etykiet | sklep, menu, kontakt | pełna obsługa z klawiatury | `raw/edge-net.txt` | nowy |
| 28 | Odświeżenie kasy kasuje wpisane dane (koszyk zostaje) · widziane raz | kasa, 1440 px | dane zostają | `raw/edge-net.txt` | nowy |
| 29 | Błędy w konsoli: React #418; 404 dla `hero-video.webm` i `rain.webm`; 404 przy wstępnym wczytywaniu linków z nr 6 · 2× | `/o-nas`; `/sklep`; strony prawne; stopka | brak błędów | `raw/matrix.jsonl` | #418 znany (HA-3.10), reszta nowa |
| 30 | Dużo tekstu 8–10 px · 2× | wszystkie strony w układzie serwisu | czytelny rozmiar — decyzja tj | `raw/matrix.jsonl` | nowy |
| 31 | Brak limitu długości imienia i nazwiska: formularz wysłał po ponad 200 znaków; w kodzie serwera też nie ma limitu | kasa | rozsądny limit | `shots/val-long-polish.png` | nowy |

Bez numeru: przy jednym z przebiegów menu na `/sklep` (390 px) było całe czarne (`shots/menu-390.png`). Widziane raz; dwa kolejne otwarcia przy 390 px i jedno przy 768 px były poprawne.

## Pokrycie: strony × szerokości

Skrypt przeszedł 403 z 403 pól (31 stron × 13 szerokości, Chromium): przewijanie w bok, ucięty tekst, zepsute obrazki, błędy konsoli i sieci, ekran ładowania. Liczby to numery problemów. Problemy wspólne (6, 22, 29, 30 oraz 24–26) nie są powtarzane w komórkach.

| strona | 320 | 360 | 375 | 390 | 414 | 768 | 820 | 1024 | 1239 | 1240 | 1280 | 1440 | 1920 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| home | 20 | 20 | 20 | 20 | 20 | 20 | 20 | 20 | 20 | 20 | 20 | 20 | 20 |
| uslugi | OK | OK | OK | OK | OK | 12 | 12 | OK | OK | OK | OK | OK | OK |
| o-nas | 7 | 7 | 7 | 7 | 7 | 7 | 7 | 7 | 7 | 7 | 7 | 7 | 7 |
| wspolpraca | 12 | OK | OK | OK | OK | 12 | 12 | OK | OK | OK | OK | OK | OK |
| kontakt | 20 | 20 | 20 | 20 | 20 | 20 | 20 | 20 | 20 | 20 | 20 | 20 | 20 |
| blog-404 | 6, 7, 8 | 6, 7, 8 | 6, 7, 8 | 6, 7, 8 | 6, 7, 8 | 6, 7, 8 | 6, 7, 8 | 6, 7, 8 | 6, 7, 8 | 6, 7, 8 | 6, 7, 8 | 6, 7, 8 | 6, 7, 8 |
| aktualnosci-404 | 6, 7, 8 | 6, 7, 8 | 6, 7, 8 | 6, 7, 8 | 6, 7, 8 | 6, 7, 8 | 6, 7, 8 | 6, 7, 8 | 6, 7, 8 | 6, 7, 8 | 6, 7, 8 | 6, 7, 8 | 6, 7, 8 |
| regulamin | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| regulamin-uslug | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| polityka-cookies | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| polityka-jakosci | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| polityka-prywatnosci | 23 | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| polityka-wsk | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| login | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| rejestracja | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| sklep | 17 | 17 | 17 | 17 | 17 | 17 | 17 | 17 | 17 | 17 | 17 | 17 | 17 |
| sklep-kategoria | OK | OK | OK | 9 | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| szukaj-pusto | 1, 17 | 1, 17 | 1, 17 | 1, 17 | 1, 17 | 1, 17 | 1, 17 | 1, 17 | 1, 17 | 1, 17 | 1, 17 | 1, 17 | 1, 17 |
| produkt-wysylka | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| produkt-pozwolenie | 15, 16 | 15, 16 | 15, 16 | 15, 16 | 15, 16 | 15, 16 | 15, 16 | 15, 16 | 15, 16 | 15, 16 | 15, 16 | 15, 16 | 15, 16 |
| grupa | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| produkt-dluga-nazwa | 23 | 23 | 23 | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| koszyk-pusty | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 |
| koszyk-szuflada | 10 | 10 | 10 | 10 | 10 | 10 | 10 | 10 | 10 | 10 | 10 | 10 | 10 |
| kasa-wysylka | 2, 10 | 2, 10 | 2, 10 | 2, 3, 4, 10 | 2, 10 | 2, 4, 10 | 2, 10 | 2, 10 | 2, 10 | 2, 10 | 2, 10 | 2, 10 | 2, 10 |
| kasa-odbior | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 |
| kasa-podzial | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 |
| moje-zamowienia | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 |
| strona-zamowienia | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 |
| status-zamowienia | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 2 |
| 404 | 8 | 8 | 8 | 8 | 8 | 8 | 8 | 8 | 8 | 8 | 8 | 8 | 8 |

**Co znaczy „OK”:** skrypt niczego nie zgłosił. Okiem obejrzano:
- wszystkie strony przy 375 i 1440 px;
- przy 768 i 1240 px wszystkie oprócz `/regulamin-uslug`, czterech polityk i `/aktualnosci` (tam tylko skrypt);
- wybrane strony sklepu przy pozostałych szerokościach.

Zepsutych obrazków: 0. Ekran ładowania pojawia się tylko na stronach firmowych, nigdy w sklepie, kasie, na stronie zamówienia, logowaniu i rejestracji.

**Dowód, że sprawdzanie działa** (`/regulamin`, 375 px): przed → `over: false`, 375 px; po wstawieniu elementu 600 px → `over: true`, 600 px (`raw/overflow-control.txt`).

### Przeglądarki

| silnik | zakres |
|---|---|
| Chromium | wszystko |
| Firefox | ścieżka prezentacji przy 1440 px z opłaconym zamówieniem, wyszukiwanie, `/o-nas` — zgodnie z Chromium; telefon nie sprawdzony |
| WebKit (iPhone) | **nie sprawdzono** — brakuje bibliotek systemowych, ich instalacja wymaga sudo |

## Przypadki brzegowe bez zamówienia (punkt 5)

| przypadek | wynik |
|---|---|
| pusty formularz | zaliczone — fokus na pierwszym polu |
| zły e-mail (`zly-adres`) | zaliczone — zatrzymuje przeglądarka |
| e-mail `a@b` | formularz wysyła; serwer odrzuca według kodu, nie uruchomione |
| zły kod pocztowy, zły telefon | serwer odmawia po polsku, dane zostają; na telefonie niezaliczone (nr 3) |
| długie i polskie nazwy | polskie znaki przechodzą; brak limitu (nr 31) |
| same spacje | niezaliczone (nr 19) |
| regulamin niezaznaczony | zaliczone — przycisk nieaktywny |
| brak dostawy, kodu Paczkomatu lub potwierdzenia odbioru | zaliczone — komunikat przy polu |
| ilość do zera, usunięcie ostatniego produktu | zaliczone |
| ilość ponad stan | zaliczone — zatrzymuje się na stanie; limit 20 sztuk: nr 18 |
| odświeżenie, dwie karty | zaliczone — koszyk zostaje i łączy się |
| próg 500 PLN | zaliczone — 416,60 → 19,99 PLN; 624,90 → gratis; dokładnie 500,00 nie sprawdzono |
| koszt zależny od kuriera | DHL 19,99 / DPD 17,99 / InPost 14,99 / Paczkomat 14,99; suma z DHL się zgadza |
| koszyk mieszany i podział | zaliczone — odbiór 228,02 PLN; podział z DHL 248,01 PLN; zatrzymane przed przyciskiem |
| brak wyników, znaki specjalne, 600 znaków, szybkie pisanie | zaliczone — bez błędów, jedno zapytanie |
| „wstecz” po wyszukaniu | zaliczone |
| filtry: łączenie, czyszczenie, odświeżenie, adres | zaliczone — 1053 → 5 → 4; wysyłka 3016 + odbiór 2081 = 5097 |
| nieistniejący produkt, grupa, zamówienie | zaliczone — 404 lub „Nie znaleziono zamówienia”; wygląd: nr 8 |
| link do zamówienia bez tokenu, ze zmienionym i z innego zamówienia | zaliczone — żadnych danych, API 401 |
| wolna sieć (1,6 Mb/s, 400 ms) | zaliczone — nagłówek po 1,7 s (sklep) i 2,6 s (produkt) |
| offline w kasie | zaliczone — „Brak połączenia z serwerem”, dane zostają |
| powrót do kasy „wstecz” | zaliczone — koszyk zostaje; odświeżenie kasuje formularz (nr 28) |
| „wstecz” i odświeżenie na każdym kroku | częściowo — sprawdzone: wyszukiwanie, filtry, koszyk, kasa, P24, strona zamówienia |
| klawiatura | częściowo — Escape zamyka koszyk, podpowiedzi i filtry; reszta: nr 27 |
| błędy konsoli i sieci | sprawdzone na wszystkich stronach: nr 29 |
| kontakt, rejestracja, logowanie | puste formularze zatrzymane, nic nie wysłano; newsletter i inne błędne dane nie sprawdzone |

## Płatności (punkt 6)

| przypadek | zamówienie | wynik |
|---|---|---|
| A: opłacone, odświeżenie, czysta przeglądarka | 05DE5966 | zaliczone — w czystej przeglądarce brak adresu, e-maila i telefonu, także w odpowiedzi API |
| B: błąd płatności, zapłata ponownie | 59C47CFE | zaliczone — „Płatność nie doszła do skutku”, druga próba opłacona |
| C: wyjście z P24, powrót na stronę zamówienia | ED402FB4 | zaliczone — ekran nieopłaconego zamówienia; powrót w tej samej przeglądarce, bez tokenu |
| D: podwójne kliknięcie | 59C47CFE | zaliczone — jedno żądanie, jedno zamówienie |
| E: oczekiwanie na wpłatę i „wstecz” z P24 | ED402FB4 | działa bez fałszywego potwierdzenia, ale nr 13 i 14 |
| dodatkowo: ścieżka w Firefoksie | B08B0013 | zaliczone |

## Zamówienia i baza (punkt 7)

Złożono **4 z 5** dozwolonych: Earmor M01 (710608273), 1 szt., kurier DHL. Odczyt 2026-12-17 15:03:35 UTC:

| nr | status | is_test | BaseLinker | suma | suma zgodna | płatności |
|---|---|---|---|---|---|---|
| 05DE5966 | paid | true | NULL | 21,51 | tak | verified |
| 59C47CFE | paid | true | NULL | 21,51 | tak | registered, verified |
| B08B0013 | paid | true | NULL | 21,51 | tak | verified |
| ED402FB4 | pending_payment | true | NULL | 21,51 | tak | registered, registered |

```sql
select left(o.id::text,8) nr, o.status, o.is_test, o.baselinker_order_id is null as bl_null,
  o.total, o.shipping_cost,
  o.total = o.shipping_cost + (select sum(i.unit_price*i.quantity) from order_items i where i.order_id=o.id) as total_ok,
  (select string_agg(p.status||':'||p.amount_grosz, ', ' order by p.created_at) from order_payments p where p.order_id=o.id) payments
from orders o where o.created_at > '2026-12-17 14:48:44+00' order by o.created_at;
```

E-maile: baza oznacza jako wysłane potwierdzenie przyjęcia dla wszystkich 4 zamówień i potwierdzenie płatności dla 3 opłaconych. Dostarczenia i treści nie sprawdzono.

## Nie sprawdzono

- WebKit / iPhone: brak bibliotek systemowych, potrzebne sudo.
- Artykuł bloga i aktualności: nie ma żadnych wpisów.
- Konto po zalogowaniu (`/konto`, profil, zamówienia): wymaga konta, a rejestracji nie wolno było wysłać.
- Treść e-maili: brak dostępu do skrzynki.
- Firefox na telefonie i pełna macierz w Firefoksie.
- Link do zamówienia po 30 dniach.

## Pytania produktowe do tj

1. Po „Wstecz” z P24 klient widzi „Koszyk jest pusty” (nr 13). Co ma zobaczyć?
2. Klient z przelewem w drodze widzi „Płatność nie doszła do skutku” i „Zapłać ponownie” (nr 14). Czy tak ma być?
3. Czy klienci mają widzieć nazwy hurtowni (nr 25)?
4. Która domena e-mail jest właściwa (nr 21)?
5. Regulamin § 5 wymienia też tradycyjny przelew i gotówkę lub kartę przy odbiorze, a kasa prowadzi tylko do Przelewy24. Czy tekst i kasa mają być zgodne? (Płatność przy odbiorze: osobne zadanie przed HA-3.06.)
6. Czy teksty 8–10 px (nr 30) i blade pola kontaktu (nr 20) są akceptowalne jako styl?
7. Co mają pokazywać linki „Aktualności” i „Blog”, dopóki nie ma wpisów (nr 6)?
