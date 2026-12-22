import 'server-only'
import type { CompanyInfo } from './company'
import { isShippingMethod, SHIPPING_METHOD_LABELS, type ShippingMethod } from '@/lib/shop/shipping'
import { shopBaseUrl } from '@/lib/siteUrl'

export interface OrderEmailItem {
  name: string
  quantity: number
  unitPrice: number
}

export interface OrderEmailData {
  orderId: string
  total: number
  fulfillmentRoute: string | null
  /** HA-2.02: NULL for orders created before migration 018 (then no delivery line, total only). */
  shippingMethod: string | null
  shippingCost: number | null
  /** InPost Paczkomat code for shipping_method = inpost_locker. */
  deliveryPointId: string | null
  firstName: string
  lastName: string
  email: string
  items: OrderEmailItem[]
  company: CompanyInfo
  /** Absolute signed guest status link (HA-2.19); null → the link is omitted. */
  statusUrl: string | null
}

const mono = `'Courier New', Courier, monospace`
const sans = `Arial, Helvetica, sans-serif`

// Solid colours only: mail clients handle rgba() unevenly, and every text colour
// below has to keep at least 4.5:1 on `panel` (tests/shop/email/order-email-templates.spec.ts).
const page = '#060806'
const panel = '#0b0f0b'
const line = '#1f4a20'
const green = '#13ff15'
const label = '#8fbf90'
const white = '#ffffff'
const text = '#d5ddd5'
const muted = '#a9b5a9'

// Long unbroken names must wrap instead of widening the table on a phone.
const wrapAnywhere = 'word-break:break-word;overflow-wrap:anywhere;'

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const fmt = (n: number) =>
  new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)

const pln = (n: number) => `${fmt(n)}&nbsp;PLN`

function shortOrderId(orderId: string): string {
  return orderId.slice(0, 8).toUpperCase()
}

function describeDelivery(route: string | null, method: ShippingMethod, pointId: string | null): string {
  if (route === 'pickup') return 'Odbiór osobisty w siedzibie HYDRA ARMS'
  return method === 'inpost_locker' && pointId
    ? `${SHIPPING_METHOD_LABELS[method]}, ${pointId}`
    : SHIPPING_METHOD_LABELS[method]
}

const table = (style: string, rows: string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;${style}">${rows}</table>`

// Outlook (Word engine) ignores padding on links, so it gets a VML rectangle instead.
function button(statusUrl: string | null): string {
  if (!statusUrl) return ''
  const href = escapeHtml(statusUrl)
  return `
        <!--[if mso]>
        <v:rect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${href}" style="height:48px;v-text-anchor:middle;width:220px;" stroked="f" fillcolor="${green}">
          <w:anchorlock/>
          <center style="color:#000000;font-family:${sans};font-size:15px;font-weight:bold;">Zobacz zamówienie</center>
        </v:rect>
        <p style="margin:0 0 28px;font-size:12px;">&nbsp;</p>
        <![endif]-->
        <!--[if !mso]><!-->
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 32px;">
          <tr><td bgcolor="${green}" style="background:${green};">
            <a href="${href}" style="display:inline-block;padding:15px 28px;font-family:${sans};font-size:15px;line-height:18px;font-weight:bold;color:#000000;background:${green};text-decoration:none;">Zobacz zamówienie</a>
          </td></tr>
        </table>
        <!--<![endif]-->`
}

function itemRows(items: OrderEmailItem[]): string {
  return items
    .map(
      item => `
          <tr>
            <td style="padding:12px 0;border-top:1px solid ${line};font-family:${sans};font-size:15px;line-height:21px;color:${white};vertical-align:top;${wrapAnywhere}">${escapeHtml(item.name)}<br><span style="font-size:14px;color:${muted};">${item.quantity}&nbsp;&times;&nbsp;${pln(item.unitPrice)}</span></td>
            <td align="right" style="padding:12px 0 12px 16px;border-top:1px solid ${line};font-family:${sans};font-size:15px;line-height:21px;color:${white};text-align:right;white-space:nowrap;vertical-align:top;">${pln(item.quantity * item.unitPrice)}</td>
          </tr>`,
    )
    .join('')
}

// HA-2.02: goods + delivery add up to the charged total. Orders from before
// migration 018 have no method or cost → no delivery row, total only.
function deliveryRow(data: OrderEmailData): string {
  if (!isShippingMethod(data.shippingMethod) || data.shippingCost === null) return ''
  const delivery = describeDelivery(data.fulfillmentRoute, data.shippingMethod, data.deliveryPointId)
  return `
          <tr>
            <td style="padding:12px 0;border-top:1px solid ${line};font-family:${sans};font-size:15px;line-height:21px;color:${text};vertical-align:top;${wrapAnywhere}">Dostawa: ${escapeHtml(delivery)}</td>
            <td align="right" style="padding:12px 0 12px 16px;border-top:1px solid ${line};font-family:${sans};font-size:15px;line-height:21px;color:${white};text-align:right;white-space:nowrap;vertical-align:top;">${pln(data.shippingCost)}</td>
          </tr>`
}

// In its own table: the wide 22 px amount must not squeeze the product-name column.
function totalRow(total: number): string {
  return `
          <tr>
            <td style="padding:16px 0;border-top:1px solid ${line};border-bottom:1px solid ${line};font-family:${sans};font-size:15px;line-height:26px;font-weight:bold;color:${white};">Razem</td>
            <td align="right" style="padding:16px 0 16px 16px;border-top:1px solid ${line};border-bottom:1px solid ${line};font-family:${sans};font-size:22px;line-height:26px;font-weight:bold;color:${green};text-align:right;white-space:nowrap;">${pln(total)}</td>
          </tr>`
}

function recipient(data: OrderEmailData): string {
  const fullName = `${data.firstName} ${data.lastName}`.trim()
  if (!fullName) return ''
  return `
        <p style="margin:0 0 20px;font-family:${sans};font-size:15px;line-height:22px;color:${text};${wrapAnywhere}">Odbiorca: ${escapeHtml(fullName)}</p>`
}

// Without SITE_URL there is no absolute address, so the account sentence stays
// but carries no link (a relative href is useless in a mail client).
function note(statusUrl: string | null): string {
  const baseUrl = shopBaseUrl()
  const account = baseUrl
    ? `<a href="${escapeHtml(`${baseUrl}/konto/zamowienia`)}" style="color:${green};text-decoration:underline;">założysz konto</a>`
    : 'założysz konto'
  return `
        <p style="margin:0 0 28px;font-family:${sans};font-size:14px;line-height:21px;color:${muted};">${statusUrl ? 'Przycisk działa 30 dni i nie wymaga logowania. ' : ''}Jeśli ${account} na ten sam adres <span style="white-space:nowrap;">e-mail</span>, zobaczysz w nim wszystkie swoje zamówienia.</p>`
}

function companyBlock(company: CompanyInfo): string {
  return `
        <p style="margin:0;font-family:${sans};font-size:13px;line-height:20px;color:${muted};${wrapAnywhere}">${escapeHtml(company.name)}<br>${escapeHtml(company.address)}<br>NIP&nbsp;${escapeHtml(company.nip)} &middot; REGON&nbsp;${escapeHtml(company.regon)} &middot; KRS&nbsp;${escapeHtml(company.krs)}</p>`
}

interface EmailCopy {
  path: string
  status: string
  heading: string
  /** The one sentence under the heading, split around the order number. */
  before: string
  after: string
}

function renderEmail(data: OrderEmailData, copy: EmailCopy): string {
  const number = escapeHtml(shortOrderId(data.orderId))
  return `<!DOCTYPE html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>${copy.heading}</title>
</head>
<body bgcolor="${page}" style="margin:0;padding:0;background:${page};">
<div data-preview style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${copy.before}${number}${copy.after}</div>
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${'&#847;&zwnj;&nbsp;'.repeat(80)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${page}" style="width:100%;background:${page};">
  <tr><td align="center" style="padding:24px 12px;">
    <!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${panel}" style="width:100%;max-width:600px;border:1px solid ${line};background:${panel};text-align:left;">
      <tr>
        <td style="padding:12px 24px;border-bottom:1px solid ${line};font-family:${mono};font-size:12px;line-height:18px;color:${label};">&#9679; &#9679; &#9679;&nbsp;&nbsp;hydra-arms:~/${copy.path}</td>
      </tr>
      <tr><td style="padding:28px 24px;">
        <p style="margin:0 0 10px;font-family:${mono};font-size:14px;line-height:20px;color:${green};">&gt; ${copy.status}</p>
        <h1 style="margin:0 0 14px;font-family:${sans};font-size:26px;line-height:32px;font-weight:bold;color:${white};">${copy.heading}</h1>
        <p style="margin:0 0 24px;font-family:${sans};font-size:16px;line-height:24px;color:${text};">${copy.before}<strong style="color:${white};">${number}</strong>${copy.after}</p>
${button(data.statusUrl)}
        <p style="margin:0 0 10px;font-family:${mono};font-size:13px;line-height:18px;color:${label};">$ zamówienie</p>
        ${table('', itemRows(data.items) + deliveryRow(data))}
        ${table('margin:0 0 24px;', totalRow(data.total))}
${recipient(data)}${note(data.statusUrl)}${companyBlock(data.company)}
      </td></tr>
    </table>
    <!--[if mso]></td></tr></table><![endif]-->
  </td></tr>
</table>
</body>
</html>`
}

export function renderOrderReceivedEmail(data: OrderEmailData): { subject: string; html: string } {
  const html = renderEmail(data, {
    path: 'zamowienie',
    status: 'CZEKA NA PŁATNOŚĆ',
    heading: 'Zamówienie przyjęte',
    before: 'Mamy Twoje zamówienie ',
    after: '. Zaczniemy je realizować, gdy dotrze płatność.',
  })
  return { subject: `[ HYDRA ARMS ] Zamówienie ${shortOrderId(data.orderId)} przyjęte — czeka na płatność`, html }
}

/** Licensed goods (HA-3.17): nothing to pay online, so not a word about waiting for a payment. */
export function renderReservationReceivedEmail(data: OrderEmailData): { subject: string; html: string } {
  const html = renderEmail(data, {
    path: 'rezerwacja',
    status: 'REZERWACJA',
    heading: 'Rezerwacja przyjęta',
    before: 'Mamy Twoją rezerwację ',
    after: '. Umowę zawrzesz i zapłacisz w naszym sklepie w Krakowie. Zabierz ze sobą dokumenty uprawniające do zakupu.',
  })
  return { subject: `[ HYDRA ARMS ] Rezerwacja ${shortOrderId(data.orderId)} przyjęta`, html }
}

export function renderPaymentReceivedEmail(data: OrderEmailData): { subject: string; html: string } {
  const html = renderEmail(data, {
    path: 'platnosc',
    status: 'OPŁACONE',
    heading: 'Płatność potwierdzona',
    before: 'Dziękujemy, dostaliśmy Twoją płatność za zamówienie ',
    after: '.',
  })
  return { subject: `[ HYDRA ARMS ] Płatność za zamówienie ${shortOrderId(data.orderId)} przyjęta`, html }
}
