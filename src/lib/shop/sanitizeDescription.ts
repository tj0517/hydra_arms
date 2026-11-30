/**
 * Product description cleaner (HA-2.46, decision tj D3 2026-11-30).
 *
 * Descriptions come from supplier feeds via BaseLinker and are rendered with
 * dangerouslySetInnerHTML on /sklep/[id] — this module is the only barrier, so treat the
 * input as hostile HTML.
 *
 * It replaces the DOMPurify + jsdom wrapper, which loaded jsdom on the server and made every product
 * page return 500 on Vercel (ERR_REQUIRE_ESM in jsdom → html-encoding-sniffer → @exodus/bytes).
 * No DOM and no dependency: the output is REBUILT, never copied from the input —
 *   - only ALLOWED_TAGS, always written bare (`<p>`), never with any attribute,
 *     so on*=, style=, class=, href=javascript: … cannot survive;
 *   - text with `<` / `>` escaped, a bare `&` escaped, well-formed character references
 *     (`&oacute;`, `&#60;`) kept — in text they render as characters, never as markup;
 *   - everything else is dropped; the contents of DROP_CONTENT elements go with them.
 * A tokenizer mistake can therefore only change which text appears, never produce markup.
 *
 * The steps around the cleaner (entity decode first, table removal, "Dane techniczne" and
 * empty-paragraph cleanup, outer-span unwrap) are carried over unchanged from
 * ProductDetailClient.tsx; the two regexes that could backtrack quadratically on hostile
 * input are rewritten as linear loops with the same result.
 */

const ALLOWED_TAGS = new Set(['p', 'br', 'b', 'strong', 'i', 'em', 'ul', 'ol', 'li', 'span', 'h2', 'h3', 'h4']);

/** Elements whose content the browser reads as raw text up to the matching end tag. */
const RAW_TEXT = new Set(['script', 'style', 'iframe', 'noscript', 'noembed', 'noframes', 'xmp', 'textarea', 'title']);

/**
 * Elements dropped together with everything inside (as DOMPurify's FORBID_CONTENTS).
 * `embed` is a void element — it has no content, so it is simply dropped like any other tag.
 */
const DROP_SUBTREE = new Set(['template', 'object', 'svg', 'math', 'head', 'select', 'audio', 'video', 'colgroup', 'thead']);

/**
 * Deeper allowed tags are dropped (their text is kept). Keeps every stack lookup below
 * bounded — 1 MB of `<ul><li>` would otherwise nest 260k deep and go quadratic.
 * Browsers cap parser nesting too (Blink: 512).
 */
const MAX_DEPTH = 256;

const BLOCK_CLOSES_P = new Set(['p', 'ul', 'ol', 'h2', 'h3', 'h4']);
const HEADINGS = new Set(['h2', 'h3', 'h4']);

const isWs = (c: string) => c === ' ' || c === '\n' || c === '\t' || c === '\r' || c === '\f';
const isAlpha = (c: string | undefined) => !!c && ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z'));

const CHAR_REF_OR_AMP = /&(?!(?:[a-zA-Z][a-zA-Z0-9]{0,31}|#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6});)/g;

function escapeText(text: string): string {
  return text
    .replace(/\0/g, '')
    .replace(CHAR_REF_OR_AMP, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/ /g, '&nbsp;');
}

interface Tag {
  name: string;
  /** Index just past the closing `>`; -1 when the input ends inside the tag. */
  end: number;
}

/**
 * Reads a tag starting at `s[start] === '<'`. `nameStart` is where the name begins
 * (start+1 for a start tag, start+2 for an end tag). Attributes are walked only to find the
 * real end of the tag (a quoted value may contain `>`); their values are discarded.
 */
function readTag(s: string, nameStart: number): Tag {
  const n = s.length;
  let j = nameStart;
  while (j < n && !isWs(s[j]) && s[j] !== '/' && s[j] !== '>') j++;
  const name = s.slice(nameStart, j).toLowerCase();
  for (;;) {
    while (j < n && (isWs(s[j]) || s[j] === '/')) j++;
    if (j >= n) return { name, end: -1 };
    if (s[j] === '>') return { name, end: j + 1 };
    // attribute name (a leading '=' belongs to the name, as in the HTML tokenizer)
    j++;
    while (j < n && !isWs(s[j]) && s[j] !== '/' && s[j] !== '>' && s[j] !== '=') j++;
    while (j < n && isWs(s[j])) j++;
    if (s[j] !== '=') continue;
    j++;
    while (j < n && isWs(s[j])) j++;
    const q = s[j];
    if (q === '"' || q === "'") {
      const close = s.indexOf(q, j + 1);
      if (close < 0) return { name, end: -1 };
      j = close + 1;
    } else {
      while (j < n && !isWs(s[j]) && s[j] !== '>') j++;
    }
  }
}

const rawTextEnd = new Map<string, RegExp>();
function findRawTextEnd(s: string, name: string, from: number): number {
  let re = rawTextEnd.get(name);
  if (!re) {
    re = new RegExp(`</${name}(?=[\\s/>]|$)`, 'gi');
    rawTextEnd.set(name, re);
  }
  re.lastIndex = from;
  const m = re.exec(s);
  return m ? m.index : s.length;
}

/** Allowlist cleaner: rebuilds `input` from bare allowed tags and escaped text. */
export function cleanAllowedHtml(input: string): string {
  const s = input;
  const n = s.length;
  const out: string[] = [];
  const open: string[] = [];
  let dropName: string | null = null; // inside a DROP_SUBTREE element
  let dropDepth = 0;
  let i = 0;

  const closeThrough = (idx: number) => {
    while (open.length > idx) out.push(`</${open.pop()}>`);
  };

  while (i < n) {
    const lt = s.indexOf('<', i);
    const textEnd = lt < 0 ? n : lt;
    if (textEnd > i) {
      if (!dropName) out.push(escapeText(s.slice(i, textEnd)));
      i = textEnd;
      continue;
    }

    // s[i] === '<'
    const c1 = s[i + 1];
    if (c1 === '!') {
      if (s.startsWith('<!--', i)) {
        const close = s.indexOf('-->', i + 2);
        i = close < 0 ? n : close + 3;
      } else {
        // <!DOCTYPE …>, <![CDATA[ … ]]> — bogus comment up to the first '>'
        const close = s.indexOf('>', i + 2);
        i = close < 0 ? n : close + 1;
      }
      continue;
    }
    if (c1 === '?') {
      const close = s.indexOf('>', i + 2);
      i = close < 0 ? n : close + 1;
      continue;
    }
    if (c1 === '/') {
      if (s[i + 2] === '>') { i += 3; continue; }
      if (!isAlpha(s[i + 2])) {
        const close = s.indexOf('>', i + 2);
        i = close < 0 ? n : close + 1;
        continue;
      }
      const tag = readTag(s, i + 2);
      if (tag.end < 0) break;
      i = tag.end;
      if (dropName) {
        if (tag.name === dropName && --dropDepth === 0) dropName = null;
        continue;
      }
      if (tag.name === 'br') { out.push('<br>'); continue; }
      if (!ALLOWED_TAGS.has(tag.name)) continue;
      const idx = open.lastIndexOf(tag.name);
      if (idx >= 0) closeThrough(idx);
      continue;
    }
    if (!isAlpha(c1)) {
      if (!dropName) out.push('&lt;');
      i++;
      continue;
    }

    const tag = readTag(s, i + 1);
    if (tag.end < 0) break;
    i = tag.end;
    const name = tag.name;

    if (name === 'plaintext') break;
    if (RAW_TEXT.has(name)) {
      i = findRawTextEnd(s, name, i);
      continue;
    }
    if (dropName) {
      if (name === dropName) dropDepth++;
      continue;
    }
    if (DROP_SUBTREE.has(name)) {
      dropName = name;
      dropDepth = 1;
      continue;
    }
    if (!ALLOWED_TAGS.has(name)) continue;

    if (name === 'br') { out.push('<br>'); continue; }
    if (open.length >= MAX_DEPTH) continue;
    if (BLOCK_CLOSES_P.has(name)) {
      const p = open.lastIndexOf('p');
      if (p >= 0) closeThrough(p);
    }
    if (HEADINGS.has(name) && open.length && HEADINGS.has(open[open.length - 1])) {
      closeThrough(open.length - 1);
    }
    if (name === 'li') {
      const li = open.lastIndexOf('li');
      if (li >= 0 && li > Math.max(open.lastIndexOf('ul'), open.lastIndexOf('ol'))) closeThrough(li);
    }
    out.push(`<${name}>`);
    open.push(name);
  }

  closeThrough(0);
  return out.join('');
}

/** `/<table[\s\S]*?<\/table>/gi` → '' without the quadratic retry on an unclosed `<table`. */
/** @internal exported for the equivalence test only */
export function removeTables(html: string): string {
  const openRe = /<table/gi;
  const closeRe = /<\/table>/gi;
  let out = '';
  let pos = 0;
  for (;;) {
    openRe.lastIndex = pos;
    const o = openRe.exec(html);
    if (!o) break;
    closeRe.lastIndex = o.index + 6;
    const c = closeRe.exec(html);
    if (!c) break; // no later "<table" can find a "</table>" either
    out += html.slice(pos, o.index);
    pos = c.index + c[0].length;
  }
  return out + html.slice(pos);
}

const tagAt = (html: string, at: number, tag: string) =>
  at >= 0 && html.slice(at, at + tag.length).toLowerCase() === tag;

/**
 * `/<p>[^<]*<span>[^<]*[Dd]ane\s+[Tt]echniczne[^<]*<\/span>[^<]*<\/p>/gi` → ''.
 * Each `[^<]*` is one '<'-free text run, so the regex matches exactly when, after `<p>`:
 * run, `<span>`, run containing /dane\s+techniczne/i, `</span>`, run, `</p>`. Checked
 * structurally — the regex itself backtracks quadratically on a long run that repeats
 * "Dane techniczne" without a closing `</span>`.
 */
/** @internal exported for the equivalence test only */
export function removeDaneTechniczne(html: string): string {
  const pRe = /<p>/gi;
  let out = '';
  let pos = 0;
  let m: RegExpExecArray | null;
  while ((m = pRe.exec(html))) {
    const span = html.indexOf('<', m.index + 3);
    if (!tagAt(html, span, '<span>')) continue;
    const spanEnd = html.indexOf('<', span + 6);
    if (!tagAt(html, spanEnd, '</span>')) continue;
    if (!/dane\s+techniczne/i.test(html.slice(span + 6, spanEnd))) continue;
    const pEnd = html.indexOf('<', spanEnd + 7);
    if (!tagAt(html, pEnd, '</p>')) continue;
    out += html.slice(pos, m.index);
    pos = pEnd + 4;
    pRe.lastIndex = pos;
  }
  return out + html.slice(pos);
}

export function sanitizeDescription(html: string): string {
  // Entities are decoded BEFORE cleaning (unchanged from the DOMPurify version): an encoded
  // payload such as "&lt;script&gt;" becomes a real tag here and is removed by the cleaner,
  // instead of slipping past it as text.
  const decoded = html
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
  // BaseLinker descriptions use inline-styled spans (Tahoma, pt sizes) and embed
  // HTML tables for "Dane techniczne". Strip inline styles so our CSS takes over,
  // strip the table (we show features as our own clean table), then remove the
  // orphaned "Dane techniczne:" label and empty paragraphs left behind.
  const cleaned = cleanAllowedHtml(removeTables(decoded));
  return removeDaneTechniczne(cleaned)
    // Remove paragraphs that are empty or contain only whitespace/nbsp
    .replace(/<p>(?:\s|&nbsp;|<span>(?:\s|&nbsp;)*<\/span>)*<\/p>/gi, '')
    // Remove outer wrapper span if the whole thing is just a span
    .replace(/^<span>([\s\S]*)<\/span>$/, '$1')
    .trim();
}
