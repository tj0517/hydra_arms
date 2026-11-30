# Audyt kategorii: nazwa produktu ↔ kategoria Hydry (HA-2.45)

- wykonano: 2026-11-30T14:23:02.131Z (UTC), commit `e4fe5fe`, tylko odczyt plików feedów — bez BaseLinkera, bez sieci
- mapa: `xml-integration/category-map.json` z tego commita; porównanie ze starą mapą (`--compare-map`)
- feedy: Kolba 55.57 MB, wygenerowany brak w feedzie, 13 973 produktów po filtrze konektora; Sharg 253.27 MB, wygenerowany 2026-11-29 23:19:04, 9017 produktów po filtrze konektora (z 12 658)
- **feed niedostępny w tym uruchomieniu:** Spechurt — ta hurtownia nie jest objęta tym raportem
- populacja: produkty, które filtr asortymentu przyjmuje dziś (P1 + stan > 0) — dokładnie te, którym nocny import zapisuje kategorię w BL. Klasy sprzeczności i słowa: `xml-integration/import-audit.ts` (`CONTRADICTION_RULES`), sprawdzane po kolei, produkt liczony w pierwszej klasie, w którą trafia.

## 1. Populacja

| hurtownia | w feedzie | przyjęte przez filtr | w 13.1.x | w 13.2.x | w 01 (broń palna) |
| --- | --- | --- | --- | --- | --- |
| Kolba | 13 973 | 3113 | 14 | 43 | 0 |
| Sharg | 9017 | 2264 | 607 | 1161 | 64 |

## 2. Sprzeczności — klasa × hurtownia

| klasa | Kolba | Sharg |
| --- | --- | --- |
| akcesorium (nie nóż) w nożach 13.1/13.2 | 0 | 79 |
| nóż składany/automatyczny w 13.1 (stała klinga) | 0 | 1 |
| nóż ze stałą klingą w 13.2 (składane) | 0 | 0 |
| nóż kuchenny w nożach 13.1/13.2 | 0 | 34 |
| amunicja/akcesorium w broni palnej 01 | 0 | 0 |
| w korzeniu „00. DO PRZYPISANIA” / bez numeru | 0 | 0 |

`root_00` jest zawsze 0 w tej populacji: „00” nie jest na liście P1, więc import nie zapisuje produktu bez mapowania (O3 audytu HA-2.37).

## 3. Sprzeczności — źródło przypisania

Źródło = wpis `category-map.json`, który dał numer: `sharg["ścieżka z feedu"]` (słownik ścieżek), `sharg_rules[i]` (reguła nazwowa HA-2.27), `kolba_rules[i]` (reguła po atrybucie/nazwie), `kolba_brands["marka"]`.

| klasa | hurtownia | źródło przypisania | liczba | 3 przykłady |
| --- | --- | --- | --- | --- |
| akcesorium (nie nóż) w nożach 13.1/13.2 | Sharg | `sharg["Artykuły dla dorosłych > Broń > Noże szturmowe"]` | 74 | Brelok CIVIVI Ti-Bar Champagnen Titanium Prybar Tool by Ostap Hel (C21030-3) · Brelok CIVIVI Ti-Bar Purple Titanium Prybar Tool by Ostap Hel (C21030-2) · Brelok MultiTool Lionsteel Key Chain Torx T8+T6 Tool (KKR 68) |
| akcesorium (nie nóż) w nożach 13.1/13.2 | Sharg | `sharg["Sprzęt sportowy > Rekreacja na świeżym powietrzu > Camping i chodzenie po górach > Narzędzia kempingowe > Noże myśliwskie i survivalowe"]` | 4 | Etui Cordura Wenger Ranger Case 40 Red - 6.068.040.002 · Etui na nóż Wenger Ranger Case 40 Blue Cordura  (6.068.040.003) · Okładzina Wenger Promo.111298  red logo  85 mm wcięcie |
| akcesorium (nie nóż) w nożach 13.1/13.2 | Sharg | `sharg["Sprzęt sportowy > Rekreacja na świeżym powietrzu > Akcesoria > Scyzoryki"]` | 1 | Brelok do kluczy Herbertz CJH Smart Key Ring (271300) |
| nóż składany/automatyczny w 13.1 (stała klinga) | Sharg | `sharg["Artykuły dla dorosłych > Broń > Noże szturmowe"]` | 1 | Zestaw składanych sztućców kempingowych Barbaric (11022) |
| nóż kuchenny w nożach 13.1/13.2 | Sharg | `sharg["Artykuły dla dorosłych > Broń > Noże szturmowe"]` | 34 | Due Cigni Classic nóż do warzyw 100mm (2C 750/10) · Due Cigni Classic Paring nóż do warzyw 70mm (2C 749/7) · Herbertz japoński nóż kuchenny Petty 129mm (349813) |

Pełna lista: `sprzecznosci.csv` (114 wierszy).

## 4. Wszystkie przyjęte produkty w sekcji 13 — źródło przypisania

| hurtownia | źródło przypisania | numer | liczba |
| --- | --- | --- | --- |
| Kolba | `kolba_rules[103] name~"multitool"` | 13.3.2 | 71 |
| Kolba | `kolba_rules[102] name~"scyzoryk"` | 13.2 | 25 |
| Kolba | `kolba_rules[101] name~"nóż składan"` | 13.2 | 18 |
| Kolba | `kolba_rules[99] name~"nóż bushcraft"` | 13.1.2 | 5 |
| Kolba | `kolba_rules[97] name~"nóż taktyczn"` | 13.1.1 | 4 |
| Kolba | `kolba_rules[98] name~"nóż survivalow"` | 13.1.2 | 3 |
| Kolba | `kolba_rules[104] name~"saperka"` | 13.4.2 | 3 |
| Kolba | `kolba_rules[100] name~"nóż myśliwsk"` | 13.1.2 | 2 |
| Sharg | `sharg_rules[36] name~"składan"` | 13.2 | 991 |
| Sharg | `sharg["Artykuły dla dorosłych > Broń > Noże szturmowe"]` | 13.1.1 | 602 |
| Sharg | `sharg_rules[38] name~"scyzoryk"` | 13.2 | 34 |
| Sharg | `sharg_rules[41] name~"sprężynow"` | 13.2 | 31 |
| Sharg | `sharg_rules[39] name~"otf"` | 13.2 | 30 |
| Sharg | `sharg["Sprzęt sportowy > Rekreacja na świeżym powietrzu > Akcesoria > Scyzoryki"]` | 13.2 | 24 |
| Sharg | `sharg["OFERTA/NOŻE/NOŻE Składane"]` | 13.2 | 20 |
| Sharg | `sharg_rules[42] name~"motyl"` | 13.2 | 14 |
| Sharg | `sharg_rules[40] name~"automatyczn"` | 13.2 | 12 |
| Sharg | `sharg["Sprzęt sportowy > Rekreacja na świeżym powietrzu > Camping i chodzenie po górach > Narzędzia kempingowe > Noże myśliwskie i survivalowe"]` | 13.1.2 | 5 |
| Sharg | `sharg_rules[37] name~"folder"` | 13.2 | 5 |
| Sharg | `sharg["Sport i rekreacja/Turystyka/Scyzoryki i multitools"]` | 13.3 | 1 |

## 5. Wskazane przykłady

| nazwa | hurtownia | ścieżka w feedzie | źródło | numer (stara → nowa mapa) | przyjęty |
| --- | --- | --- | --- | --- | --- |
| Nóż składany TOKISU Tactical, Black G10, Satin (18685) | Sharg | Artykuły dla dorosłych > Broń > Noże szturmowe | `sharg_rules[36] name~"składan"` | 13.1.1 → 13.2 | tak |

## 6. Przesunięcia przy następnym nocnym imporcie (stara mapa → obecna)

Każdy produkt feedu, który filtr przyjmuje przy starej albo nowej mapie i którego numer się zmienia. Liczone resolverem importu na pełnych feedach — nic nie zapisano.

| hurtownia | zmieni kategorię w BL | razem |
| --- | --- | --- |
| Kolba | 0 | 0 |
| Sharg | 1117 | 1117 |

| stary numer → nowy | hurtownia | liczba |
| --- | --- | --- |
| 13.1.1 → 13.2 | Sharg | 1117 |

Pełna lista „produkt, stara → nowa kategoria”: `przesuniecia.csv` (1117 wierszy).

