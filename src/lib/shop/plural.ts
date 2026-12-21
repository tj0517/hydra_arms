/**
 * Polish plural forms for a count: 1 → one, 2–4 / 22–24 / 902… (not 12–14) → few, else many.
 * HA-3.15: moved out of ListingToolbar so the rule has one home and a unit test.
 */
export function plPlural(n: number, one: string, few: string, many: string): string {
  if (n === 1) return `${n} ${one}`;
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) return `${n} ${few}`;
  return `${n} ${many}`;
}

/** „1 produkt”, „3 produkty”, „5 produktów” — the listing toolbar count. */
export function pluralProducts(n: number): string {
  return plPlural(n, 'produkt', 'produkty', 'produktów');
}

/** „1 wynik”, „3 wyniki”, „5 wyników” — the mobile filter sheet button (HA-3.15). */
export function pluralResults(n: number): string {
  return plPlural(n, 'wynik', 'wyniki', 'wyników');
}
