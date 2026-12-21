// Text of /llms.txt (HA-3.10): data in, text out. Fetching lives in src/app/llms.txt/route.ts.
// The file is public — only content already visible on the site belongs here.
import {
  DEFAULT_ADRES_SIEDZIBY,
  DEFAULT_ADRES_SKLEP,
  DEFAULT_COMPANY_NAME,
  DEFAULT_HOME_ABOUT_TEXT,
  DEFAULT_O_NAS_INTRO_TEXT,
  DEFAULT_USLUGI_INTRO_TEXT,
  DEFAULT_WSPOLPRACA_INTRO_TEXT,
  siteEmails,
} from './siteDefaults'

type CmsText = string | null | undefined

export type LlmsTxtData = {
  /** Absolute site URL without trailing slash — siteUrl(). */
  baseUrl: string
  settings?: {
    companyName?: string
    adresSiedziby?: string
    adresSklep?: string
    emailBiuro?: string
  } | null
  aboutText?: CmsText
  oNasIntro?: CmsText
  uslugiIntro?: CmsText
  wspolpracaIntro?: CmsText
  /** /aktualnosci and /blog return 404 without posts, so they are listed only when one exists. */
  hasNews: boolean
  hasBlog: boolean
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim()

const textOr = (value: CmsText, fallback: string) => oneLine(value ?? '') || oneLine(fallback)

/** Multi-line CMS address → one line, without doubling commas the editor already typed. */
const addressOr = (value: CmsText, fallback: string) =>
  ((value ?? '').trim() || fallback)
    .split('\n')
    .map((line) => oneLine(line).replace(/,$/, ''))
    .filter(Boolean)
    .join(', ')

// A dot after one of these (or after a single letter: "z o.o.", "J. Kowalski") does not end a sentence.
const ABBREVIATIONS = new Set([
  'sp', 'o.o', 'ul', 'al', 'pl', 'os', 'nr', 'tel', 'np', 'm.in', 'tzw', 'tj', 'tzn', 'ok', 'im', 'św',
  'inż', 'mgr', 'dr', 'hab', 'prof', 'gen', 'płk', 'mjr', 'kpt', 'por', 'art', 'ust', 'pkt', 'poz', 'godz', 'ww',
])

/** First sentence of a text, on one line. The whole text when no sentence end is found. */
export function firstSentence(text: string): string {
  const line = oneLine(text)
  for (const match of line.matchAll(/[.!?…]+["”»)]*(?=\s+["„«(]?[\p{Lu}\d])/gu)) {
    const word = line.slice(0, match.index).match(/[\p{L}\d.]+$/u)?.[0].toLowerCase() ?? ''
    const isAbbreviation = match[0] === '.' && (/^\p{L}$/u.test(word) || ABBREVIATIONS.has(word))
    if (!isAbbreviation) return line.slice(0, match.index + match[0].length)
  }
  return line
}

export function buildLlmsTxt(data: LlmsTxtData): string {
  const { baseUrl, settings } = data
  const link = (label: string, path: string, desc?: string) =>
    `- [${label}](${baseUrl}${path})${desc ? `: ${desc}` : ''}`
  const intro = (value: CmsText, fallback: string) => firstSentence(textOr(value, fallback))

  const siedziba = addressOr(settings?.adresSiedziby, DEFAULT_ADRES_SIEDZIBY)
  const sklep = addressOr(settings?.adresSklep, DEFAULT_ADRES_SKLEP)
  const email = oneLine(siteEmails(settings).biuro)

  return [
    `# ${textOr(settings?.companyName, DEFAULT_COMPANY_NAME)}`,
    '',
    `> ${textOr(data.aboutText, DEFAULT_HOME_ABOUT_TEXT)}`,
    '',
    '## Firma',
    link('O nas', '/o-nas', intro(data.oNasIntro, DEFAULT_O_NAS_INTRO_TEXT)),
    link('Usługi', '/uslugi', intro(data.uslugiIntro, DEFAULT_USLUGI_INTRO_TEXT)),
    link('Współpraca', '/wspolpraca', intro(data.wspolpracaIntro, DEFAULT_WSPOLPRACA_INTRO_TEXT)),
    ...(data.hasNews ? [link('Aktualności', '/aktualnosci')] : []),
    ...(data.hasBlog ? [link('Blog', '/blog')] : []),
    '',
    '## Sklep',
    link('Sklep', '/sklep', 'Katalog produktów Hydra Arms; część asortymentu wyłącznie z odbiorem osobistym.'),
    '',
    '## Kontakt',
    link('Kontakt', '/kontakt', `Siedziba: ${siedziba}; sklep: ${sklep}; e-mail: ${email}`),
    '',
    '## Dokumenty',
    link('Regulamin sklepu', '/regulamin', 'Zasady zakupów w sklepie internetowym.'),
    link('Regulamin usług', '/regulamin-uslug', 'Zasady zdalnego zamawiania usług.'),
    link('Polityka prywatności', '/polityka-prywatnosci', 'Zasady przetwarzania danych osobowych.'),
    link('Polityka jakości', '/polityka-jakosci', 'PN-EN ISO 9001:2015 i AQAP 2110:2016.'),
    '',
  ].join('\n')
}
