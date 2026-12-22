---
id: HA-3.20
title: Wygląd strony sklepu — kafelki „Rysunek” jak na /o-nas, wysokość slidera, ostre zdjęcia banerów i slidera
status: review
difficulty: M
model: claude-opus-5-6
model_approved: null
effort: medium
branch: feat/ha-3.20-shop-visuals
due: null
depends_on: []
blocked_by_questions: []
touches_db: false
touches_prod: false
pipe: A
pr: 95
---

## Cel
2026-12-22 tj wypełnił stronę sklepu w Sanity Studio (slider, kafelki kategorii, wąskie banery) według uwag klienta. Trzy rzeczy wyglądają źle i wymagają kodu:
- wariant kafelków „Ikona” zmniejsza rysunki techniczne (`/img/draws/*`, te same co na `/o-nas`) do małych, jednokolorowych ikon, a klient chce kart jak segmenty klientów na `/o-nas`;
- slider to stały, niski pas (360/400 px) bez wyboru wysokości, inaczej niż baner;
- zdjęcia banerów są nieostre, bo `BannerSection` zawsze prosi Sanity o środkowy kadr 1600×800: obraz 1920×600 traci boki i jest rozciągany na ekranie 2×.

Zadanie dodaje wariant kafelków „Rysunek”, ustawienie wysokości slidera i pobiera każde zdjęcie sekcji sklepu w rozdzielczości i proporcjach, w jakich jest pokazywane.

## Jak to ma wyglądać
- **Kafelki — nowy wariant „Rysunek”.** W „Siatka kafelków” → „Wygląd kafelków” jest trzecia opcja „Rysunek — duży rysunek techniczny jak na stronie O nas”, obok „Zdjęcie” i „Ikona” (obie bez zmian). Kafelek wygląda jak karta segmentu klientów na `/o-nas`: rysunek (z pola „Ikona”) duży, biały, wypełnia górę karty na ciemnym tle; potem — każde tylko, gdy wypełnione w Studio — mała zielona etykieta w ramce (nowe pole „Etykieta (zielona)”, np. „Optyka”), tytuł (dotychczasowa „Etykieta”), opis (dotychczasowy „Opis”) i przycisk w narożnikach (nowe pole „Tekst przycisku”, np. „Zobacz produkty”). Cała karta prowadzi do „Link”, także bez przycisku. Te same fonty, rozmiary, ramki, odstępy i hover co na `/o-nas`; użyty ten sam komponent albo jego style. Kolumny na komputerze według „Liczba kolumn”; na telefonie 2 kafelki w rzędzie (mniejsze rysunki).
- **Slider — wysokość.** Blok slidera ma „Wysokość slidera”: „Pełny ekran”, „¾ ekranu”, „Połowa ekranu”, „Kompaktowy”. Kompaktowy = dzisiejsze 360 px telefon / 400 px komputer. Pełny ekran i Połowa ekranu jak w banerze; ¾ ekranu pomiędzy nimi (trzy czwarte wysokości ekranu). Slider bez wartości (także ten na produkcji) pokazuje „¾ ekranu”. Tekst, przycisk, strzałki i kropki bez zmian wyglądu i czytelne przy każdej wysokości; na telefonie nadal „Zdjęcie — telefon”.
- **Ostre zdjęcia.** Zdjęcia banera, slidera i kafelków są ostre na ekranie 2×: każde pobrane w rozmiarze i proporcjach, w jakich jest pokazywane, przycięte wokół punktu centralnego ze Studio (hotspot/crop), a nie stałym środkowym kadrem 2:1. Układ się nie zmienia.
- Bez zmian: warianty „Zdjęcie” i „Ikona”, wysokości i teksty banerów, bloki produktów, wszystko poza stroną sklepu.

## Zakres
- [x] odczyt stanu: `ClientSegmentsGrid`, każde `urlFor(...)` w `ShopPageSections.tsx` i `ShopHeroSlider.tsx` (rozmiar żądany a pokazywany, 1440×900 i 375×812, DPR 2), działanie fixtury
- [x] ten plik i wiersz w `INDEX.md` w pierwszym commicie gałęzi
- [x] wariant „Rysunek”: opcja w schemacie, dwa opcjonalne pola kafelka, renderer oparty na karcie z `/o-nas`, 2 w rzędzie na telefonie
- [x] „Wysokość slidera”: pole i wysokości w rendererze, domyślnie ¾; `srcSet` pod proporcje wybranej wysokości (osobno komputer i telefon)
- [x] zdjęcia banera, slidera i kafelków w rozmiarze pokazywanym × 2 (limit 3200 px), w pokazywanych proporcjach, z hotspot/crop
- [x] fixtura deweloperska: siatka „Rysunek” (binoculars, vest, knife, flashlight), slider w każdej wysokości, baner szerszy niż 2:1
- [x] STOP — podgląd na żywo przed prośbą o review
- [x] push, PR z `--base main`, lista rzeczy do sprawdzenia na Vercel Preview i w `/studio`

## Gotowe, gdy
- tabela ze stanu wyjściowego — **jak sprawdzić:** raport
- kafelki „Rysunek”: rysunek ma co najmniej 60% szerokości karty na komputerze; etykieta/tytuł/opis/przycisk tylko, gdy wypełnione; cała karta prowadzi do linku; 2 karty w rzędzie przy 375×812 — **jak sprawdzić:** test Playwright na fixturze; zrzut karty `/o-nas` obok kafelka przy 1440×900
- slider: Kompaktowy 360 px (375×812) / 400 px (1440×900); ¾ ≈ 75% wysokości okna (±2%); Połowa i Pełny ekran równe banerowi w tym samym oknie; brak pola = ¾ — **jak sprawdzić:** test Playwright; red proof: test domyślnego ¾ pada na `main`
- zdjęcia: przy 1440×900, DPR 2, prawdziwa szerokość pobranego obrazu banera, slidera i kafelków ≥ szerokość pokazywana × 2 (albo szerokość źródła, gdy jest mniejsze), bez stałego `w=1600&h=800` w adresie — **jak sprawdzić:** test Playwright; red proof dla banera na `main`
- warianty „Zdjęcie”/„Ikona” i wysokości banerów bez zmian — **jak sprawdzić:** dotychczasowe testy sekcji sklepu przechodzą bez zmian
- `npm run test:unit`, `npm run build`, `npm run test:shop:local` zielone poza znanymi porażkami z `docs/deferred-tasks.md` — **jak sprawdzić:** wklejone podsumowania

## Poza zakresem
- automatycznie przewijany wąski pas banerów (osobne zadanie, w deferred)
- treści w Sanity Studio i zapisy do datasetu
- zmiana wyglądu kart na `/o-nas` i innych stron
- bloki produktów, listing, karta produktu

## Bramki STOP
- podgląd na żywo na porcie pipeline'u, zanim agent poprosi o review
- fixtura nie może trafić do buildu produkcyjnego

## Kontekst
- `src/components/sections/ClientSegmentsGrid.tsx`, `src/components/shop/ShopPageSections.tsx`, `src/components/shop/ShopHeroSlider.tsx`
- `src/sanity/schemas/shop/shopTileGridBlock.ts`, `shopHeroSliderBlock.ts`, `shopBannerBlock.ts`, `src/sanity/queries.ts`
- `src/lib/shop/testFixtures/shopSectionsFixture.ts`, `tests/shop/heroFixtureImages.ts`; HA-2.43, HA-2.44
- `REFACTOR_PLAN.md`, `COLORS.md`

## Notatki z realizacji
- 2026-12-22 (agent): prompt przewidywał model Sonnet; sesja działała na `claude-opus-5-6` i to jest wpisane w `model:`.
- 2026-12-22 (agent): stan wyjściowy (DPR 2, 1440×900): baner 1440×520 dostawał plik 1600×800 wycięty ze środka/hotspotu, kafelek „Zdjęcie” 628×471 plik 600×400, tło „Ikony” 628×471 plik 600×450, slider 1440×400 plik 2560×711. Po zmianie: baner 3200×1000 (źródło 3840×1200) albo całe 1920×600, kafelki 1280×960, slider ¾ 3200×1600.
- 2026-12-22 (agent): red proof na `origin/main` @ 77b2034 (tymczasowy worktree, serwer na 3401): 4/4 nowe testy padają — slider bez pola 44,4% zamiast 75%, baner z `w=1600&h=800`, brak kafelków „Rysunek”.
- 2026-12-22 (agent): HTML siatki kart na `/o-nas` przed i po wydzieleniu wspólnej karty jest identyczny (diff pusty).
- 2026-12-22 (agent): test nieobecności fixtury (`npm run test:shop-prod`) używa portu 3108 spoza pipeline'u, więc to samo sprawdzenie zrobione ręcznie na 3401: 0 skompilowanych plików ze znacznikami, nagłówek nic nie zmienia.
- 2026-12-22 tj: podgląd — slider przyjęty (kropki wyżej na telefonie przy pełnym ekranie zostają); kafelki „Rysunek” na pełną szerokość ekranu jak karty na /o-nas (linie siatki od krawędzi do krawędzi); rysunek przy 2 kolumnach jak na /o-nas, bez powiększania
- 2026-12-22 (agent): przy pełnej szerokości karta ma 360 px (1440×900), więc kwadratowe rysunki zajmują 72% karty, a pionowa kamizelka 59% — tyle samo co ta sama kamizelka na `/o-nas`; kryterium „≥ 60%” spełnia pole rysunku, nie sam wąski plik
- 2026-12-22 tj: druga runda podglądu przyjęta; wariant kafelka „Ikona” usunięty całkiem — zapisane „icon” renderuje się jako „Rysunek”; puste pola karty nie zostawiają miejsca
- 2026-12-22 (agent): puste pola — red proof na kodzie sprzed zmiany: 16 px po pustym opisie (tytuł → przycisk 48 zamiast 32 px; sam tytuł: 16 px pustego miejsca pod nim). Po zmianie 32 px i 0 px. Rząd mieszany bez zmian w zachowaniu: przyciski w jednej linii jak na `/o-nas`, w karcie bez opisu odstęp tytuł → przycisk 116 px przy 1440 (opis 3 linie) i 185 px przy 375 (opis 6 linii)
- 2026-12-22 (agent): pełny `test:shop:local` po zmianach: 575 passed, 3 skipped, 1 flaky (`listing.spec.ts:613`, znany), 2 failed i 11 nieuruchomionych za nimi — `account-orders.spec.ts:64` i `listing-rpc.spec.ts:110`, bo wcześniejszy pełny przebieg anulował zamówienia z seeda (wpisy HA-2.36, HA-3.16 w deferred). Po przywróceniu trzech wierszy (`…2034`, `a3191002…`, `b3191001…`) w lokalnej bazie toru oba pliki 20/20.
- 2026-12-22 tj: skaner sekretów — wyjątek tylko dla dwóch trafień (ha320-drawings, ha320-banner-compact), nie dla całego commita; okno cookies — zgody analityczne i marketingowe domyślnie wyłączone (w zakresie HA-3.20)
- 2026-12-22 (agent): okno cookies — przełączniki „Analityczne” i „Marketingowe” były wyłączone już na `main` (`CookiesBanner.tsx` bez różnic względem `origin/main`, tak od pierwszej wersji pliku), więc kod okna się nie zmienił, a czerwony dowód na `main` nie jest możliwy. Nowy `tests/shop/cookie-consent.spec.ts` (4 testy) pilnuje tego stanu; po celowym ustawieniu `true` padają 4/4. Gałka wyłączonego przełącznika jest jaśniejsza niż gałka włączonego „Niezbędne” — wygląd bez zmian (decyzja tj).

## Decyzje techniczne
- 2026-12-22 · wnętrze karty wydzielone do `SegmentCardContent`, używane przez `/o-nas` i kafelki sklepu · jeden wygląd, brak kopii stylów · odrzucone: użycie całego `ClientSegmentsGrid` (zakłada 4 karty na pełną szerokość ekranu i osobny link w przycisku)
- 2026-12-22 · przycisk w kafelku jest tekstem w linku całej karty (`CornerCTA` bez `href`) · bez linku w linku, ten sam hover · odrzucone: drugi link nałożony na kartę
- 2026-12-22 · przycisk bez wypełnionego „Link” się nie pokazuje · jak w banerze; inaczej prowadziłby donikąd · odrzucone: martwy przycisk
- 2026-12-22 · zdjęcia sekcji idą prosto z CDN Sanity (`SectionPicture`), z kadrem na zakres szerokości okna · tak działał już slider; proporcje pudełka zależą od okna, więc jeden stały kadr zawsze coś obcina · odrzucone: `next/image` (drugie przeskalowanie i jeden kadr dla wszystkich ekranów)
- 2026-12-22 · limit 3200 px i nigdy więcej niż ma plik źródłowy · większe pliki nie dają widocznej różnicy · odrzucone: powiększanie małych zdjęć na CDN
- 2026-12-22 · „¾ ekranu” i „Pełny ekran” nie schodzą poniżej 360/400 px · tekst mieści się na telefonie trzymanym poziomo · odrzucone: czysty procent wysokości
- 2026-12-22 · przy „Pełny ekran” na telefonie kropki slidera są 80 px nad dołem · inaczej zasłania je pływający koszyk · odrzucone: bez zmian
- 2026-12-22 · zdjęcie w bloku „Tekst + CTA” (układ dzielony) też pobierane w pokazywanym rozmiarze · cel mówi o każdym zdjęciu sekcji sklepu, układ bez zmian · odrzucone: zostawienie 800×600
- 2026-12-22 · nagłówek sekcji „Rysunek” wyrównany do treści kart (margines strony jak na `/o-nas`), nie do szerokości sklepu · przy pełnej szerokości inaczej stoi obok kart · odrzucone: nagłówek w kontenerze 1400 px
- 2026-12-22 · „Rysunek” zapisuje się w Studio jako `icon` (wartość po usuniętej „Ikonie”) · zapisana siatka ma w Studio od razu zaznaczony „Rysunek” i nie wymaga wyjątku w kodzie; przy innej wartości Studio nie zgłasza błędu, ale nie pokazuje żadnej zaznaczonej opcji (sprawdzone walidacją Sanity) · odrzucone: nowa wartość `drawing` z wyjątkiem w rendererze
- 2026-12-22 · pole „Tło kafelka” ukryte w Studio, nie usunięte · używała go tylko „Ikona”; po usunięciu Studio zgłaszałoby zapisane tła jako nieznane dane · odrzucone: usunięcie pola
- 2026-12-22 · kafelek bez rysunku nie rezerwuje miejsca na rysunek · ta sama zasada co dla pozostałych pustych pól · odrzucone: puste 260 px
- 2026-12-22 · wyjątki skanera jako dwa odciski w `.gitleaksignore` · obejmują dokładnie te dwa trafienia; działają po zwykłym merge'u, a przy „squash” commit dostaje nowy numer i skan na `main` zgłosiłby je ponownie · odrzucone: cały commit w `.gitleaks.toml`; sekcja `[[allowlists]]` (nie sprawdzano jej obsługi w wersji 8.18.4 z CI)
- 2026-12-22 · test okna cookies w `tests/shop`, nie w `tests/site` · CI uruchamia tylko `tests/shop`
