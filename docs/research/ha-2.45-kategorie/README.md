# HA-2.45 — audyt przypisań kategorii (nazwa ↔ kategoria Hydry)

Stan na 2026-11-30. Tylko odczyt: SELECT na prod przez supabase-prod oraz pliki feedów (Kolba, Sharg) skopiowane przez tj z serwera importu do katalogu poza repo. Niczego nie zapisano w BaseLinkerze ani w bazie. Raport zawiera wyłącznie nazwy produktów, ścieżki kategorii i numery Hydry — bez cen i notatek wewnętrznych.

Dwa źródła, dwie populacje:

| | co mierzy | populacja | świeżość |
|---|---|---|---|
| **A. Sklep (prod, `shop_products`)** | co widzi kupujący | aktywne (`is_active` = tag `approved` w BL), 3 hurtownie | lustro BL z **2026-10-19** (sync BL→Supabase stoi — deferred HA-2.45) |
| **B. Feedy (`audyt/`)** | skąd się bierze kategoria i co zrobi nocny import | produkty przyjęte dziś przez filtr asortymentu (to, czemu import zapisuje kategorię) | feed Sharga wygenerowany 2026-11-29 23:19; Kolba bez daty w feedzie, pobrany 2026-11-30 |

Spechurt: **feed niedostępny** (HTTP 404 z serwera importu 2026-11-30 — decyzja tj: raport tylko z odczytu bazy, deferred HA-2.45).

Hurtownię w bazie rozpoznaję po prefiksie SKU (`KOLBA-`/`SHARG-`/`SPECHURT-`): `source_warehouse` i `connector` są puste we wszystkich wierszach.

## 1. Populacja w sklepie (prod)

```sql
select substring(sku from '^[A-Za-z]+-?') as prefix, is_active, count(*) from shop_products group by 1,2 order by 3 desc;
```
```
SHARG-    true  2151
KOLBA-    true  1998
KOLBA-    false 1207
SPECHURT- true   935
SPECHURT- false  896
SHARG-    false  193
```

Świeżość lustra:

```sql
select max(synced_at) as max_synced_at, max(updated_at) as max_updated_at, count(*) as rows_total from shop_products;
```
```
max_synced_at 2026-10-19 19:01:48.009+00 | max_updated_at 2026-10-19 19:01:48.350385+00 | rows_total 7380
```

Rozkład na kategorie per hurtownia (aktywne, wybrane wiersze z sekcji 13; zapytanie poniżej): Sharg 13.1.1 = **1819**, 13.1.2 = 6; Kolba 13.1.1 = 3, 13.1.2 = 10, 13.3.2 = 82, 13.4.2 = 3; Spechurt 13.1.2 = 1, 13.4.2 = 15. **Żaden aktywny produkt żadnej hurtowni nie jest w 13.2.x. Żaden aktywny produkt nie jest w „00.”.**

```sql
select split_part(p.sku,'-',1) as supplier, split_part(c.name,' ',1) as hydra_num, count(*) as active_products
from shop_products p left join shop_categories c on c.id=p.category_id
where p.is_active and split_part(p.sku,'-',1) in ('KOLBA','SHARG','SPECHURT')
group by 1,2 order by 2,1;
```

## 2. Sprzeczności w sklepie — klasa × hurtownia (prod, wszystkie aktywne)

Te same klasy i słowa co `CONTRADICTION_RULES` w `xml-integration/import-audit.ts` (w SQL na polskich literach zamiast `foldText`), sprawdzane po kolei, produkt w pierwszej pasującej klasie.

| klasa | Kolba | Sharg | Spechurt |
|---|---|---|---|
| akcesorium (nie nóż) w 13.1/13.2 | 0 | **78** | 0 |
| nóż składany/automatyczny w 13.1 | 0 | **1197** | 0 |
| nóż ze stałą klingą w 13.2 | 0 | 0 | 0 |
| nóż kuchenny w 13.1/13.2 | 0 | **32** | 0 |
| amunicja/akcesorium w broni palnej 01 | 0 | 0 | 0 |
| korzeń „00.” / bez kategorii | 0 | 0 | 0 |
| bez sprzeczności | 1998 | 844 | 935 |
| **razem aktywnych** | **1998** | **2151** | **935** |

<details><summary>Zapytanie</summary>

```sql
with cat as (select id, split_part(name,' ',1) num from shop_categories),
p as (select split_part(sp.sku,'-',1) sup, sp.name, rtrim(c.num,'.') num
      from shop_products sp left join cat c on c.id=sp.category_id
      where sp.is_active and split_part(sp.sku,'-',1) in ('KOLBA','SHARG','SPECHURT')),
b as (select *, (num='13.1' or num like '13.1.%') f13_1, (num='13.2' or num like '13.2.%') f13_2,
             (num in ('1','01') or num like '1.%') f01 from p),
t as (select sup, name, num, case
  when num is null or num in ('00','0') then 'root_00'
  when (f13_1 or f13_2) and name ~* '^(klips|przywieszk|etui|pochw|ostrzałk|ostrzark|osełk|nożyczk|brelok|okładzin|smycz|kabur|pokrowi|śrub|kamień|lanyard|paracord)' then 'accessory_in_knives'
  when f13_1 and name ~* '(składan|\mfolder\M|scyzoryk|\motf\M|automatyczn|sprężynow|motyl|balisong)' then 'folding_in_fixed'
  when f13_2 and name ~* '(stał(a|e|ej|ym|ą) (klinga|klingą|klingę|klingi|ostrze|głownia|głownią)|\mfixed\M|\mfixie\M|full ?tang)' then 'fixed_in_folding'
  when (f13_1 or f13_2) and name ~* '(kuchenn|japońsk|santoku|\mchef\M|\mdeba\M|obierak|do warzyw|do pieczywa|do chleba|do mięsa|do ryb|sashimi|nakiri|steak|tasak)' then 'kitchen_in_knives'
  when f01 and name ~* '(amunicj|\mnab[oó]j|magazyn|kabur|pokrowi|futera|lunet|sprężyn|\mspust|muszk|szczerbin|okładzin|tłumik|komin(ek|ki)|\mklucz|gilz|\mśrut|\mśrub|\mbęben|\mbębna|\mlufa\M)' then 'ammo_accessory_in_firearm'
  end cls from b)
select coalesce(cls,'(bez sprzeczności)') cls, sup, count(*) n, (array_agg(name||' ['||coalesce(num,'—')||']' order by name))[1:3] examples
from t group by 1,2 order by 1,2;
```
</details>

Przykłady (3 pierwsze alfabetycznie z wyniku):
- akcesorium — „Brelok CIVIVI Ti-Bar Champagnen Titanium Prybar Tool by Ostap Hel (C21030-3)” [13.1.1], „Brelok CIVIVI Ti-Bar Purple Titanium Prybar Tool…” [13.1.1], „Etui Cordura Wenger Ranger Case 40 Red - 6.068.040.002” [13.1.2]
- składany — „Nóż automatyczny Dulotec OTF Aluminium / Carbon Fiber… (K183A)” [13.1.1], „Nóż automatyczny Everts Solingen Predator…” [13.1.1], „Nóż automatyczny Extrema Ratio Caimano Nero…” [13.1.1]
- kuchenny — „Due Cigni Classic nóż do warzyw 100mm (2C 750/10)” [13.1.1], „Due Cigni Classic Paring nóż do warzyw 70mm” [13.1.1], „Due Cigni Florence kuty nóż Santoku 180mm” [13.1.1]

## 3. Źródło przypisania (feedy) — stan PRZED poprawką

Liczby z przebiegu `--categories` na mapie z `main` (commit `fd91561`, przed D1). Plik `audyt/raport.md` w PR to przebieg PO poprawce, z porównaniem do mapy `main` (sekcja 6 tutaj).

Wniosek: **całe zjawisko to jeden wpis słownika Sharga** — `sharg["Artykuły dla dorosłych > Broń > Noże szturmowe"] → 13.1.1`. Pod tą ścieżką Sharg trzyma **1719** przyjętych produktów każdego rodzaju (składane, automatyczne, motylkowe, kuchenne, akcesoria, stałe). Własna kategoria Sharga dla tych produktów też ich nie rozróżnia (3970 × „Hobby/Militaria i strzelectwo/Noże i akcesoria”, 63 × „…/Noże kuchenne”, 30 × „*Kategoria tymczasowa”). Feed parametrów Sharga (z którego dałoby się wziąć typ noża) jest dziś scalany dla 0 produktów (deferred 2026-10-15) — **jedyną cechą rozróżniającą jest nazwa**.

| klasa (feed, przyjęte) | Kolba | Sharg | źródło (Sharg) |
|---|---|---|---|
| akcesorium w 13.1/13.2 | 0 | 79 | 74 × `Noże szturmowe`, 4 × `…Noże myśliwskie i survivalowe` (13.1.2), 1 × `…Akcesoria > Scyzoryki` (13.2) |
| składany/automatyczny w 13.1 | 0 | **1118** | 1118 × `Noże szturmowe` |
| stała klinga w 13.2 | 0 | 0 | — |
| kuchenny w 13.1/13.2 | 0 | 34 | 34 × `Noże szturmowe` |
| amunicja/akcesorium w 01 | 0 | 0 | — |
| „00.” | 0 | 0 | — (00 nie jest P1 — import nie zapisuje) |

Pozostałe 493 z 1719 produktów `Noże szturmowe` bez sprzeczności w nazwie (jednorazowe zliczenie skryptem z katalogu roboczego, ta sama ścieżka i filtr): 79 z określeniem stałej klingi/przeznaczenia (bushcraft, survival, myśliwski, tanto, sztylet…), 16 inne narzędzia (multitool, katana, maczeta, treningowe), **398 z samą marką i modelem** (Extrema Ratio 68, Spyderco 61, Muela 59, Viper 42, Kubey 24, LionSteel 17…) — z nazwy nie da się powiedzieć, czy składany.

Kolba: noże idą regułami nazwowymi (`kolba_rules` 97–104: „nóż składan” / „scyzoryk” → 13.2, „nóż taktyczn” → 13.1.1 …) — zero sprzeczności.

Wpis z promptu `"Noże myśliwskie": "13.1.2"` jest w słowniku **Spechurtu**, nie Kolby.

## 4. Przykład klienta

Nikt nie zna nazwy zgłoszonego produktu — przypięty reprezentant (decyzja tj 2026-11-30): **„Nóż składany TOKISU Tactical, Black G10, Satin (18685)”** — Sharg, aktywny w sklepie, w 13.1.1; w feedzie ścieżka `Artykuły dla dorosłych > Broń > Noże szturmowe`, źródło `sharg["Artykuły dla dorosłych > Broń > Noże szturmowe"]`, przyjęty przez filtr (sekcja 5 `audyt/raport.md`).

## 5. Ograniczenia

- Sklep (A) i feed (B) różnią się w liczbach (1197 vs 1118 składanych): A to aktywne z 2026-10-19, B to przyjęte przez filtr dziś — inne populacje i inny dzień.
- Klasy łapią tylko to, co jest w nazwie. 398 nazw „marka + model” w `Noże szturmowe` jest poza zasięgiem każdej reguły nazwowej.
- Spechurt: bez feedu nie ma źródła przypisania; w sklepie 1 aktywny produkt w 13.1.x, bez sprzeczności.

## 6. Po poprawce D1 — przesunięcia przy następnym nocnym imporcie

Decyzje tj 2026-11-30: D1 = reguły nazwowe Sharga przypięte do ścieżki `Noże szturmowe` → 13.2 (bez nowych kategorii na liście P1); D2 = akcesoria i noże kuchenne zostają w 13.1.1 (HA-2.24); D3 = nazwy „marka + model” zostają, opcje w deferred.

Wygenerowane (pliki feedów poza repo; `category-map.main.json` = `git show origin/main:xml-integration/category-map.json`):

```bash
NODE_OPTIONS=--max-old-space-size=8192 npx tsx scripts/audit-import.ts --categories \
  --out docs/research/ha-2.45-kategorie/audyt --suppliers=kolba,sharg \
  --from-file=kolba:<plik> --from-file=sharg:<plik> \
  --compare-map=<category-map.main.json> "--example=TOKISU Tactical, Black G10, Satin"
```

| hurtownia | zmieni kategorię w BL | nowy w imporcie | wypada z importu | razem |
|---|---|---|---|---|
| Kolba | 0 | 0 | 0 | **0** |
| Sharg | 1117 | 0 | 0 | **1117** |
| Spechurt | — | — | — | feed niedostępny (reguły D1 dotyczą tylko ścieżki Sharga — Spechurt bez zmian z konstrukcji) |

Wszystkie 1117 to `13.1.1 → 13.2`, źródła: `składan` 991, `scyzoryk` 34, `sprężynow` 31, `otf` 30, `motyl` 14, `automatyczn` 12, `folder` 5. Pełna lista „produkt, stara → nowa kategoria”: `audyt/przesuniecia.csv`. Przesunięte = klasa „składany w 13.1” sprzed poprawki (1118) minus jeden produkt świadomie wykluczony przy odbiorze PR #72 (tj 2026-11-30): „Zestaw składanych sztućców kempingowych Barbaric (11022)” — reguła `składan` ma `excludeName: ["sztućc"]`, sztućce zostają w 13.1.1 i w `sprzecznosci.csv` figurują jako `folding_in_fixed` (fałszywy alarm klasyfikatora: słowo „składanych”, ale to nie nóż). Akcesoria (79) i kuchenne (34) bez zmian — `audyt/sprzecznosci.csv` (114 wierszy po poprawce = 79 + 34 + sztućce). Przykład klienta: `13.1.1 → 13.2`, źródło `sharg_rules[36] name~"składan"` (sekcja 5 `audyt/raport.md`).

Widoczność w sklepie: BL zmieni się przy pierwszym nocnym imporcie Sharga po wdrożeniu reguł na serwer (tj); sklep pokaże to dopiero, gdy ruszy sync BL→Supabase (stoi od 2026-10-19 — deferred).
