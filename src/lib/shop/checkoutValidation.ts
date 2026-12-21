/**
 * Checkout contact and address rules (HA-3.16) — the same function runs in the browser
 * (message next to the field) and in /api/shop/checkout, which is the authority.
 * No server-only imports.
 */

export const SHIPPING_FIELDS = ['firstName', 'lastName', 'email', 'phone', 'street', 'city', 'zip'] as const
export type ShippingField = (typeof SHIPPING_FIELDS)[number]
export type ShippingForm = Record<ShippingField, string>

export const EMPTY_SHIPPING: ShippingForm = {
  firstName: '', lastName: '', email: '', phone: '', street: '', city: '', zip: '',
}

/**
 * Longest accepted value per field, after trimming. Sized to BaseLinker addOrder, where the order
 * ends up: delivery_fullname varchar(156) = first name + space + last name, email varchar(150),
 * delivery_address varchar(156), delivery_city varchar(100). Phone and postcode are bounded by
 * their formats; the numbers here only cap what the browser lets through.
 */
export const SHIPPING_FIELD_MAX: Record<ShippingField, number> = {
  firstName: 75,
  lastName: 80,
  email: 150,
  phone: 20,
  street: 150,
  city: 100,
  zip: 10,
}

const FIELD_NAMES: Record<ShippingField, string> = {
  firstName: 'Imię',
  lastName: 'Nazwisko',
  email: 'Email',
  phone: 'Telefon',
  street: 'Ulica i numer',
  city: 'Miasto',
  zip: 'Kod pocztowy',
}

/** What the customer is asked for when a required field is empty (in the accusative). */
const ASKED_FOR: Record<ShippingField, string> = {
  firstName: 'imię',
  lastName: 'nazwisko',
  email: 'adres email',
  phone: 'numer telefonu',
  street: 'ulicę i numer',
  city: 'miasto',
  zip: 'kod pocztowy',
}

/**
 * The one message for an empty required field — „Podaj imię”, „Podaj miasto”… The form shows it
 * next to the field instead of the browser's bubble (tj 2026-12-21), and the server sends the same.
 */
export function requiredMessage(field: ShippingField): string {
  return `Podaj ${ASKED_FOR[field]}`
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const ZIP_RE = /^\d{2}-\d{3}$/
// HA-2.02 (tj D3): phone required for every shipped method — InPost sends the pickup code by SMS.
const PHONE_RE = /^\+?[0-9][0-9 -]{7,15}[0-9]$/

export interface ShippingError {
  field: ShippingField
  message: string
}

/**
 * The seven known fields, trimmed; a missing field becomes ''. Returns null when the input is
 * not an object or a field is present but not a string. Unknown keys are dropped, so nothing
 * else reaches the order.
 */
export function normalizeShipping(raw: unknown): ShippingForm | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const src = raw as Record<string, unknown>
  const out = { ...EMPTY_SHIPPING }
  for (const field of SHIPPING_FIELDS) {
    const v = src[field]
    if (v === undefined || v === null) continue
    if (typeof v !== 'string') return null
    out[field] = v.trim()
  }
  return out
}

/**
 * Every invalid field, in form order (the first one is where the screen scrolls to).
 * `pickup`: an order collected in person needs no address and no phone; what is sent anyway
 * is still length-limited. Expects normalizeShipping() output (trimmed values).
 */
export function validateShipping(s: ShippingForm, { pickup }: { pickup: boolean }): ShippingError[] {
  const errors: ShippingError[] = []
  const tooLong = (field: ShippingField) => s[field].length > SHIPPING_FIELD_MAX[field]
  const add = (field: ShippingField, message: string) => errors.push({ field, message })
  const longMessage = (field: ShippingField) =>
    `${FIELD_NAMES[field]}: najwyżej ${SHIPPING_FIELD_MAX[field]} znaków`
  /** Empty (after trimming) → the required message; too long → the length message. */
  const filledIn = (field: ShippingField) => {
    if (!s[field]) add(field, requiredMessage(field))
    else if (tooLong(field)) add(field, longMessage(field))
    else return true
    return false
  }

  filledIn('firstName')
  filledIn('lastName')
  if (filledIn('email') && !EMAIL_RE.test(s.email)) add('email', 'Nieprawidłowy adres email')

  if (pickup) {
    if (tooLong('phone')) add('phone', longMessage('phone'))
  } else if (!PHONE_RE.test(s.phone)) {
    // empty or not a phone number: the same request, with the reason it is needed
    add('phone', `${requiredMessage('phone')} — przewoźnik wysyła na niego powiadomienia`)
  }

  if (pickup) {
    for (const field of ['street', 'city', 'zip'] as const) {
      if (tooLong(field)) add(field, longMessage(field))
    }
  } else {
    filledIn('street')
    filledIn('city')
    // the format bounds the length, so a postcode is either missing or in the wrong format
    if (!s.zip) add('zip', requiredMessage('zip'))
    else if (!ZIP_RE.test(s.zip)) add('zip', 'Nieprawidłowy kod pocztowy (format: 00-000)')
  }

  return errors
}
