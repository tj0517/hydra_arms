/**
 * Feed fragments with sizes (HA-3.02) — the samples in xml-integration/samples have no Sharg product
 * with sizes and one Spechurt product with two. Structure as in the real feeds, values made up.
 *
 *   Sharg 200100 — 3 sizes (S / M / L), own EAN, stock and purchase price per size
 *   Sharg 200200 — one universal size (a product without sizes)
 *   Spechurt 30100 — 2 variants, ids `30100-27` / `30100-28` (product id prefix, D1 B)
 *   Spechurt 30200 — 1 variant (D5 A: still a size record), id without the product prefix
 *   Spechurt 30300 — no variants
 */

export const MULTI_SIZE_XML = {
  sharg: `<?xml version="1.0" encoding="utf-8"?>
<offer xmlns:iaiext="x" generated="2026-12-08 10:00:00" version="3.0"><products>
<product id="200100" code_on_card="B1" vat="23">
  <producer id="7" name="Helikon"/>
  <category id="5" name="Militaria/Odzież"/>
  <description><name xml:lang="pol"><![CDATA[Kurtka polowa]]></name></description>
  <sizes>
    <size id="3" name="S" code="200100-3" weight="900" code_producer="5905247600011" iaiext:code_external="000501">
      <price gross="100" net="81.30"/><srp gross="199" net="161.79"/><stock id="1" quantity="2"/>
    </size>
    <size id="4" name="M" code="200100-4" weight="950" code_producer="5905247600028" iaiext:code_external="000502">
      <price gross="110" net="89.43"/><srp gross="209" net="169.92"/><stock id="1" quantity="5"/><stock id="2" quantity="1"/>
    </size>
    <size id="5" name="L" code="200100-5" weight="1000" code_producer="5905247600035" iaiext:code_external="000503">
      <price gross="120" net="97.56"/><srp gross="219" net="178.05"/><stock id="1" quantity="0"/>
    </size>
  </sizes>
</product>
<product id="200200" code_on_card="B2" vat="23">
  <category id="5" name="Militaria/Noże"/>
  <description><name xml:lang="pol"><![CDATA[Nóż]]></name></description>
  <sizes>
    <size id="uniw" name="pozostałe" code="200200-uniw" weight="150" code_producer="5905247600042" iaiext:code_external="000504">
      <price gross="50" net="40.65"/><stock id="1" quantity="3"/>
    </size>
  </sizes>
</product>
</products></offer>`,
  spechurt: `<?xml version="1.0" ?>
<produkty generated="2026-12-08 10:00:00">
<produkt>
  <id>30100</id>
  <ean>5905247600059</ean>
  <producent>Condor</producent>
  <nazwa>Czapka Flex Cap</nazwa>
  <kategoria>Czapki, nakrycia głowy</kategoria>
  <waga>0.11</waga>
  <warianty>
    <wariant><wariant_id>30100-27</wariant_id><wariant_ean>5905247600059</wariant_ean><wariant_nazwa>rozmiar</wariant_nazwa><wariant_wartosc>S/M</wariant_wartosc><wariant_stan_magazynowy>3</wariant_stan_magazynowy></wariant>
    <wariant><wariant_id>30100-28</wariant_id><wariant_ean>5905247600066</wariant_ean><wariant_nazwa>rozmiar</wariant_nazwa><wariant_wartosc>L/XL</wariant_wartosc><wariant_stan_magazynowy>7</wariant_stan_magazynowy></wariant>
  </warianty>
  <stan_magazynowy>10</stan_magazynowy>
  <cena_zewnetrzna>79</cena_zewnetrzna>
  <cena_zewnetrzna_hurt>45.9</cena_zewnetrzna_hurt>
  <vat>0.23</vat>
</produkt>
<produkt>
  <id>30200</id>
  <ean>5905247600073</ean>
  <producent>Haix</producent>
  <nazwa>Buty taktyczne</nazwa>
  <kategoria>Obuwie</kategoria>
  <waga>1.2</waga>
  <warianty>
    <wariant><wariant_id>77</wariant_id><wariant_ean>5905247600073</wariant_ean><wariant_nazwa>rozmiar</wariant_nazwa><wariant_wartosc>43</wariant_wartosc><wariant_stan_magazynowy>1</wariant_stan_magazynowy></wariant>
  </warianty>
  <stan_magazynowy>1</stan_magazynowy>
  <cena_zewnetrzna>599</cena_zewnetrzna>
  <cena_zewnetrzna_hurt>350</cena_zewnetrzna_hurt>
  <vat>0.23</vat>
</produkt>
<produkt>
  <id>30300</id>
  <ean>5905247600080</ean>
  <producent>Mil-Tec</producent>
  <nazwa>Manierka</nazwa>
  <kategoria>Survival</kategoria>
  <waga>0.3</waga>
  <stan_magazynowy>4</stan_magazynowy>
  <cena_zewnetrzna>49</cena_zewnetrzna>
  <cena_zewnetrzna_hurt>25</cena_zewnetrzna_hurt>
  <vat>0.23</vat>
</produkt>
</produkty>`,
} as const;
