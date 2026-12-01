/**
 * HA-2.46 — product description cleaner without jsdom (decision tj D3 2026-11-30).
 *
 * Run: npx tsx --test src/lib/shop/__tests__/sanitizeDescription.test.ts
 * (also part of `npm run test:unit`).
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeDescription,
  removeTables,
  removeDaneTechniczne,
} from '../sanitizeDescription';
import { DESCRIPTION_FIXTURES } from './fixtures/descriptions';

const ALLOWED_TAG = /^<\/?(p|br|b|strong|i|em|ul|ol|li|span|h2|h3|h4)>$/;

/**
 * The safety invariant: every '<' in the output opens a bare allowed tag. Text '<' is always
 * escaped, so anything else — an attribute, a forbidden element, a comment — is a leak.
 */
function assertSafe(out: string, input: string) {
  for (const t of out.match(/<[^>]*>?/g) ?? []) {
    assert.match(t, ALLOWED_TAG, `unexpected markup ${JSON.stringify(t)} for input ${JSON.stringify(input.slice(0, 120))}`);
  }
}

const clean = (html: string) => {
  const out = sanitizeDescription(html);
  assertSafe(out, html);
  return out;
};

// Visible text as a browser would render it (block boundaries → space). Entities are decoded
// with a closed table; an unknown one throws so the comparison can never pass by accident.
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', oacute: 'ó', reg: '®' };
function visibleText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]*);/g, (_, e: string) => {
      if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
      if (!(e in NAMED)) throw new Error(`visibleText: add entity &${e}; to the table`);
      return NAMED[e];
    })
    .replace(/[\s ]+/g, ' ')
    .trim();
}

describe('sanitizeDescription — real descriptions (D4 fixtures)', () => {
  test('fixtures: at least 5 real descriptions are present', () => {
    assert.ok(DESCRIPTION_FIXTURES.length >= 5, `only ${DESCRIPTION_FIXTURES.length} fixtures`);
  });

  for (const [i, f] of DESCRIPTION_FIXTURES.entries()) {
    test(`fixture ${i + 1}: same visible text as the DOMPurify cleaner — ${f.origin.split(' — ')[1]}`, () => {
      const out = clean(f.html);
      assert.ok(visibleText(out).length > 50, 'description must not be emptied');
      assert.equal(visibleText(out), visibleText(f.legacyHtml));
    });
  }

  test('fixture with inline styles: style/class gone, text kept', () => {
    const f = DESCRIPTION_FIXTURES.find(x => x.html.includes('style='));
    assert.ok(f, 'a fixture with inline styles is expected');
    const out = clean(f.html);
    assert.doesNotMatch(out, /style=|class=/);
  });
});

describe('sanitizeDescription — steps kept from the previous cleaner', () => {
  test('tables are removed (features have their own table)', () => {
    assert.equal(clean('<p>Opis</p><table style="x"><tr><td>Kaliber</td><td>9 mm</td></tr></table><p>Dalej</p>'), '<p>Opis</p><p>Dalej</p>');
  });

  test('the orphaned "Dane techniczne" paragraph is removed', () => {
    assert.equal(
      clean('<p>Opis</p><p style="a"><span style="font-family: Tahoma">Dane techniczne:</span></p><table><tr><td>x</td></tr></table>'),
      '<p>Opis</p>',
    );
  });

  test('empty and nbsp-only paragraphs are removed', () => {
    assert.equal(clean('<p>A</p><p> </p><p> </p><p><span>&nbsp;</span></p><p>B</p>'), '<p>A</p><p>B</p>');
  });

  test('an outer wrapper span is unwrapped', () => {
    assert.equal(clean('<span style="font-size: 10pt"><p>A</p></span>'), '<p>A</p>');
  });

  test('allowed formatting survives without attributes', () => {
    assert.equal(
      clean('<h2 id="x">Tytuł</h2><p>a<br/>b <b>c</b> <strong>d</strong> <i>e</i> <em>f</em></p><ul><li>1</li></ul><ol><li>2</li></ol><h3>g</h3><h4>h</h4>'),
      '<h2>Tytuł</h2><p>a<br>b <b>c</b> <strong>d</strong> <i>e</i> <em>f</em></p><ul><li>1</li></ul><ol><li>2</li></ol><h3>g</h3><h4>h</h4>',
    );
  });

  test('unclosed allowed tags are closed, stray end tags ignored', () => {
    assert.equal(clean('<p>a<strong>b</p></em>c'), '<p>a<strong>b</strong></p>c');
  });

  // The two rewritten steps must give exactly what the original regexes gave.
  const TABLE_RE = /<table[\s\S]*?<\/table>/gi;
  const DANE_RE = /<p>[^<]*<span>[^<]*[Dd]ane\s+[Tt]echniczne[^<]*<\/span>[^<]*<\/p>/gi;
  const EQUIV_CASES = [
    '', 'x', '<table>a</table>', 'a<TABLE x>b</Table>c<table>d</table>e', '<table><table>a</table>b</table>',
    '<table>unclosed', 'a<table>b</table><table>open', '<tablex>a</table>', '</table><table>',
    '<p><span>Dane techniczne:</span></p>', '<P><SPAN>DANE  TECHNICZNE</SPAN></P>', 'x<p>a<span>b Dane\ntechniczne c</span>d</p>y',
    '<p><span>Dane techniczne</span></p><p><span>Dane techniczne</span></p>', '<p><span>Dane techniczne</span><b></b></p>',
    '<p><span>Dane</span></p>', '<p><b>Dane techniczne</b></p>', '<p><span>Danetechniczne</span></p>', '<p><p><span>dane techniczne</span></p>',
    '<p><span>Dane techniczne</span>', '<p>x<span>Dane techniczne</span>y</p><p>z</p>',
  ];
  test('removeTables matches /<table[\\s\\S]*?<\\/table>/gi', () => {
    for (const c of EQUIV_CASES) assert.equal(removeTables(c), c.replace(TABLE_RE, ''), c);
  });
  test('removeDaneTechniczne matches the original "Dane techniczne" regex', () => {
    for (const c of EQUIV_CASES) assert.equal(removeDaneTechniczne(c), c.replace(DANE_RE, ''), c);
  });
});

describe('sanitizeDescription — XSS', () => {
  const NOTHING_LEFT: Array<[string, string, string]> = [
    // [name, input, expected]
    ['<script>', '<script>alert(1)</script>ok', 'ok'],
    ['<img onerror>', '<img src=x onerror=alert(1)>ok', 'ok'],
    ['on* handler on an allowed tag', '<p onclick="alert(1)" onmouseover=\'alert(2)\'>a</p>', '<p>a</p>'],
    ['javascript: href', '<a href="javascript:alert(1)">klik</a>', 'klik'],
    ['javascript: href, entity-obfuscated', '<a href="jav&#x09;ascript:alert(1)">klik</a>', 'klik'],
    ['<iframe>', '<iframe src="javascript:alert(1)">fallback</iframe>ok', 'ok'],
    ['style= and class=', '<p style="background:url(javascript:alert(1))" class="evil">a</p>', '<p>a</p>'],
    ['<style> element', '<style>body{background:url(javascript:alert(1))}</style>ok', 'ok'],
    ['<noscript>', '<noscript><p>x</p></noscript>ok', 'ok'],
    ['<template>', '<template><script>alert(1)</script><p>x</p></template>ok', 'ok'],
    ['<object>', '<object data="javascript:alert(1)"><p>fallback</p></object>ok', 'ok'],
    ['<embed>', '<embed src="javascript:alert(1)">ok', 'ok'],
    ['<svg>', '<svg onload=alert(1)><script>alert(1)</script><a xlink:href="javascript:alert(1)"><text>x</text></a></svg>ok', 'ok'],
    ['nested <svg>', '<svg><svg></svg>inner</svg>after', 'after'],
    ['unclosed <svg>', 'a<svg><p>b</p>', 'a'],
    ['<math> mXSS', '<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>', ''],
    ['<math> with href', '<math href="javascript:alert(1)">x</math>ok', 'ok'],
    ['noscript title mXSS', '<noscript><p title="</noscript><img src=x onerror=alert(1)>">', '"&gt;'],
    ['<plaintext> drops the rest', 'ok<plaintext><img src=x onerror=alert(1)>', 'ok'],
    ['<form>/<input>', '<form action="javascript:alert(1)"><input onfocus=alert(1) autofocus></form>ok', 'ok'],
    ['<base>/<meta>/<link>', '<base href="javascript:/"><meta http-equiv="refresh" content="0;url=javascript:alert(1)"><link rel=import href=x>ok', 'ok'],
  ];
  for (const [name, input, expected] of NOTHING_LEFT) {
    test(`removes ${name}`, () => assert.equal(clean(input), expected));
  }

  test('nested/split tags: <scr<script>ipt> and <<script>script>', () => {
    for (const input of [
      '<scr<script>ipt>alert(1)</script>',
      '<<script>script>alert(1)<</script>/script>',
      '<scr<!---->ipt>alert(1)</script>',
      '<img<img src=x onerror=alert(1)>',
      '<p<p onclick=alert(1)>>a</p>',
    ]) {
      const out = clean(input);
      assert.doesNotMatch(out, /<(script|img)/i, input);
    }
  });

  test('comments and CDATA', () => {
    assert.equal(clean('<!-- <script>alert(1)</script> -->x'), 'x');
    assert.equal(clean('a<!-- <img src=x onerror=alert(1)>'), 'a');
    assert.equal(clean('<!--><img src=x onerror=alert(1)>-->'), '--&gt;');
    assert.equal(clean('<!---><p>a</p>'), '<p>a</p>');
    assert.equal(clean('<!DOCTYPE html><!x><?xml version="1.0"?>ok'), 'ok');
    // HTML (not XML): CDATA is a bogus comment that ends at the first '>' — the rest is text.
    assert.equal(clean('<![CDATA[<script>alert(1)</script>]]>x'), 'alert(1)]]&gt;x');
  });

  test("unclosed '<' and stray '>'", () => {
    assert.equal(clean('a < b > c'), 'a &lt; b &gt; c');
    assert.equal(clean('<p>3<5 i 5>3</p>'), '<p>3&lt;5 i 5&gt;3</p>');
    assert.equal(clean('<p>a <'), '<p>a &lt;</p>');
    assert.equal(clean('ok<img src=x onerror=alert(1)'), 'ok');
    assert.equal(clean('ok<p title="never closed'), 'ok');
    assert.equal(clean('ok</p'), 'ok');
    assert.equal(clean('a</>b</ x>c'), 'abc');
  });

  test('uppercase and mixed-case tags', () => {
    assert.equal(clean('<SCRIPT>alert(1)</SCRIPT>ok'), 'ok');
    assert.equal(clean('<ScRiPt>alert(1)</sCrIpT>ok'), 'ok');
    assert.equal(clean('<IMG SRC=x OnErRoR=alert(1)>ok'), 'ok');
    assert.equal(clean('<P STYLE="x" OnClick="alert(1)">A</P>'), '<p>A</p>');
    assert.equal(clean('<IfRaMe SRC="javascript:alert(1)"></iFrAmE>ok'), 'ok');
  });

  test('newlines and tabs inside tags', () => {
    assert.equal(clean('<img\nsrc=x\tonerror=alert(1)>ok'), 'ok');
    assert.equal(clean('<script\n>alert(1)</script\t>ok'), 'ok');
    assert.equal(clean('<p\nonclick=alert(1)\n>a</p\n>'), '<p>a</p>');
    assert.equal(clean('<script\n\ttype="text/javascript"\n>alert(1)</script\n>ok'), 'ok');
  });

  test('attributes without quotes, and quotes containing ">"', () => {
    assert.equal(clean('<p onclick=alert(1)>a</p>'), '<p>a</p>');
    assert.equal(clean('<span title="x>y" onclick="alert(1)">z</span>'), 'z');
    assert.equal(clean("<p title='<script>alert(1)</script>'>a</p>"), '<p>a</p>');
    assert.equal(clean('<p =onclick=alert(1) a=b=c>a</p>'), '<p>a</p>');
    // An unquoted value stops at '>': what follows is text, escaped.
    assert.equal(clean('<span title=a>b onmouseover=alert(1)>c</span>'), 'b onmouseover=alert(1)&gt;c');
  });

  test('entity-encoded payloads: decoded BEFORE cleaning, so they are removed as tags', () => {
    // Single-encoded: the decode step turns these into real tags, the cleaner drops them.
    assert.equal(clean('&lt;script&gt;alert(1)&lt;/script&gt;ok'), 'ok');
    assert.equal(clean('&lt;img src=x onerror=alert(1)&gt;ok'), 'ok');
    assert.equal(clean('&lt;p onclick=&quot;alert(1)&quot;&gt;a&lt;/p&gt;'), '<p>a</p>');
    assert.equal(clean('&lt;a href=&#39;javascript:alert(1)&#39;&gt;k&lt;/a&gt;'), 'k');
  });

  test('entity-encoded payloads: what stays encoded after the decode step stays text', () => {
    // Double-encoded: decoded once, it is text "&lt;script&gt;…", re-escaped — shown, never run.
    assert.equal(clean('&amp;lt;script&amp;gt;alert(1)&amp;lt;/script&amp;gt;'), '&lt;script&gt;alert(1)&lt;/script&gt;');
    // Numeric references are not decoded by the pre-step; kept as references they render as text.
    assert.equal(clean('&#60;script&#62;alert(1)&#60;/script&#62;'), '&#60;script&#62;alert(1)&#60;/script&#62;');
    assert.equal(clean('&#x3C;img src=x onerror=alert(1)&#x3E;'), '&#x3C;img src=x onerror=alert(1)&#x3E;');
    // A bare '&' is escaped, a well-formed reference kept.
    assert.equal(clean('<p>A & B &oacute; &reg; &#169; &foo</p>'), '<p>A &amp; B &oacute; &reg; &#169; &amp;foo</p>');
  });

  test('fuzz: 5 000 random tag soups never produce anything but bare allowed tags', () => {
    const parts = ['<', '>', '/', '!--', '-->', '<![CDATA[', ']]>', '"', "'", '=', ' ', '\n', 'p', 'P', 'br', 'span', 'li', 'script', 'ScRiPt', 'svg', 'math',
      'img', 'iframe', 'style', 'noscript', 'template', 'onerror', 'onclick', 'alert(1)', 'javascript:', 'href', '&lt;', '&gt;', '&amp;', '&#60;', 'x', ' '];
    let seed = 46;
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
    for (let k = 0; k < 5000; k++) {
      let s = '';
      const len = 1 + rnd(40);
      for (let j = 0; j < len; j++) s += parts[rnd(parts.length)];
      clean(s);
    }
  });
});

describe('sanitizeDescription — 1 MB descriptions do not hang', () => {
  const MB = 1024 * 1024;
  const fill = (unit: string) => unit.repeat(Math.ceil(MB / unit.length));
  const CASES: Array<[string, string]> = [
    ['realistic (fixtures repeated)', fill(DESCRIPTION_FIXTURES.map(f => f.html).join(''))],
    ['unclosed <table repeated', fill('<table x>')],
    ['"Dane techniczne" run without </span>', '<p><span>' + fill('Dane techniczne ') + '<b>'],
    ["'<' repeated", fill('<')],
    ['unclosed quoted attribute', '<p title="' + fill('x')],
    ['unclosed comment openers', fill('<!--')],
    ['<p> repeated (deep nesting)', fill('<p>')],
    ['<li><ul> nesting', fill('<ul><li>')],
    ['empty paragraphs', fill('<p> &nbsp;<span> </span>')],
    ["'&' repeated", fill('&')],
    ['nested svg never closed', fill('<svg>')],
    ['script never closed', '<script>' + fill('</scrip')],
  ];
  for (const [name, input] of CASES) {
    test(`1 MB: ${name}`, () => {
      const t0 = performance.now();
      const out = sanitizeDescription(input);
      const ms = performance.now() - t0;
      assertSafe(out, name);
      assert.ok(ms < 2000, `${name}: ${ms.toFixed(0)} ms`);
    });
  }
});
