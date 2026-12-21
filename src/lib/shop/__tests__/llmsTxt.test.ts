/**
 * HA-3.10 — /llms.txt builder (src/lib/llmsTxt.ts).
 *
 * Run: npm run test:unit
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildLlmsTxt, firstSentence, type LlmsTxtData } from '../../llmsTxt';

const BASE = 'https://example.test';
const empty: LlmsTxtData = { baseUrl: BASE, hasNews: false, hasBlog: false };

const EXPECTED_DEFAULT = `# HYDRA ARMS SP. Z O.O.

> Realizujemy krytyczne projekty z zakresu wytwarzania uzbrojenia oraz technologii dual-use. Łączymy rygorystyczne standardy NATO z precyzją nowoczesnych technologii tworząc innowacje. Prowadzimy również działalność handlową na rynku cywilnym i specjalnym.

## Firma
- [O nas](${BASE}/o-nas): Powstaliśmy z połączenia ekspertów zaawansowanej inżynierii i sektora strzelecko-obronnego.
- [Usługi](${BASE}/uslugi): W HYDRA ARMS proces twórczy zaczyna się od precyzyjnej definicji potrzeb operacyjnych.
- [Współpraca](${BASE}/wspolpraca): Jesteśmy interdyscyplinarnym ośrodkiem inżynieryjnym specjalizującym się w projektowaniu, wytwarzaniu oraz obrocie zaawansowanymi rozwiązaniami dla sektora obronnego i służb porządku publicznego.

## Sklep
- [Sklep](${BASE}/sklep): Katalog produktów Hydra Arms; część asortymentu wyłącznie z odbiorem osobistym.

## Kontakt
- [Kontakt](${BASE}/kontakt): Siedziba: ul. Cechowa 44B, 30-614 Kraków; sklep: ul. Gdańska 22, 31-411 Kraków; e-mail: office@hydra-arms.com

## Dokumenty
- [Regulamin sklepu](${BASE}/regulamin): Zasady zakupów w sklepie internetowym.
- [Regulamin usług](${BASE}/regulamin-uslug): Zasady zdalnego zamawiania usług.
- [Polityka prywatności](${BASE}/polityka-prywatnosci): Zasady przetwarzania danych osobowych.
- [Polityka jakości](${BASE}/polityka-jakosci): PN-EN ISO 9001:2015 i AQAP 2110:2016.
`;

describe('buildLlmsTxt (HA-3.10)', () => {
  test('without Sanity data: the agreed file with the default texts', () => {
    assert.equal(buildLlmsTxt(empty), EXPECTED_DEFAULT);
  });

  test('null, empty and whitespace-only fields fall back to the same defaults', () => {
    const blank = { companyName: ' ', adresSiedziby: '\n', adresSklep: '', emailBiuro: '' };
    assert.equal(
      buildLlmsTxt({ ...empty, settings: blank, aboutText: null, oNasIntro: '', uslugiIntro: ' \n ', wspolpracaIntro: null }),
      EXPECTED_DEFAULT,
    );
    assert.equal(buildLlmsTxt({ ...empty, settings: null }), EXPECTED_DEFAULT);
  });

  test('one missing source does not affect the other sections', () => {
    const txt = buildLlmsTxt({ ...empty, settings: null, oNasIntro: 'Tekst z CMS. Drugie zdanie.' });
    assert.match(txt, /^# HYDRA ARMS SP\. Z O\.O\.$/m);
    assert.match(txt, /\/o-nas\): Tekst z CMS\.$/m);
    assert.match(txt, /\/uslugi\): W HYDRA ARMS/);
  });

  test('CMS values win; newlines collapse, so CMS text cannot add headings or list items', () => {
    const txt = buildLlmsTxt({
      ...empty,
      settings: { companyName: 'Firma\nTest', adresSiedziby: 'ul. A 1,\r\n00-001 X', adresSklep: 'ul. B 2\n00-002 Y', emailBiuro: 'b@example.test' },
      aboutText: 'Pierwszy akapit.\n\n## Drugi\n- akapit.',
    });
    assert.match(txt, /^# Firma Test$/m);
    assert.match(txt, /^> Pierwszy akapit\. ## Drugi - akapit\.$/m);
    assert.match(txt, /Siedziba: ul\. A 1, 00-001 X; sklep: ul\. B 2, 00-002 Y; e-mail: b@example\.test$/m);
    assert.deepEqual([...(txt.match(/^## .*/gm) ?? [])], ['## Firma', '## Sklep', '## Kontakt', '## Dokumenty']);
  });

  test('no posts: no Aktualności and Blog links', () => {
    assert.doesNotMatch(buildLlmsTxt(empty), /\/aktualnosci|\/blog/);
  });

  test('with posts: both links are in "Firma"; each depends only on its own posts', () => {
    const firma = (d: LlmsTxtData) => buildLlmsTxt(d).split('## Sklep')[0];
    const both = firma({ ...empty, hasNews: true, hasBlog: true });
    assert.ok(both.includes(`- [Aktualności](${BASE}/aktualnosci)`));
    assert.ok(both.includes(`- [Blog](${BASE}/blog)`));
    const newsOnly = firma({ ...empty, hasNews: true });
    assert.ok(newsOnly.includes('/aktualnosci') && !newsOnly.includes('/blog'));
  });

  test('no phone number and no mailbox other than the office one', () => {
    const settings = {
      telefon: '111 222 333', emailRD: 'rd@example.test', emailB2G: 'gov@example.test',
      emailHandel: 'h@example.test', emailBiuro: 'biuro@example.test',
    };
    const txt = buildLlmsTxt({ ...empty, settings });
    assert.deepEqual([...(txt.match(/\S+@\S+/g) ?? [])], ['biuro@example.test']);
    assert.doesNotMatch(txt, /111 222 333|511 307 179/);
  });
});

describe('firstSentence (HA-3.10)', () => {
  const cases: [string, string, string][] = [
    ['plain', 'Pierwsze zdanie. Drugie zdanie.', 'Pierwsze zdanie.'],
    ['newlines', 'Pierwsze\nzdanie.\n\nDrugie.', 'Pierwsze zdanie.'],
    ['Sp. z o.o.', 'Hydra Arms Sp. z o.o. Kraków działa od lat. Drugie.', 'Hydra Arms Sp. z o.o. Kraków działa od lat.'],
    ['SP. Z O.O.', 'HYDRA ARMS SP. Z O.O. Kraków działa. Drugie.', 'HYDRA ARMS SP. Z O.O. Kraków działa.'],
    ['ul.', 'Siedziba przy ul. Cechowej 44B. Drugie.', 'Siedziba przy ul. Cechowej 44B.'],
    ['decimal and question mark', 'Czy 5.56 mm wystarczy? Tak.', 'Czy 5.56 mm wystarczy?'],
    ['no end mark', 'Bez kropki', 'Bez kropki'],
  ];
  for (const [name, input, expected] of cases) {
    test(name, () => assert.equal(firstSentence(input), expected));
  }
});
