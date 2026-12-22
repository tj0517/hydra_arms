'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useCart } from './CartProvider'
import type { FreshProductData } from './CartProvider'
import Link from 'next/link'
import { analyzeCart, mustPickup } from '@/lib/shop/cartAnalysis'
import { createClient } from '@/lib/supabase/client'
import {
  PARCEL_METHODS,
  SHIPPING_METHOD_LABELS,
  normalizeLockerCode,
  shippingCost,
  type ParcelMethod,
  type ShippingPriceList,
} from '@/lib/shop/shipping'
import InpostLockerPicker, { type LockerPoint } from './InpostLockerPicker'
import { cartLineName } from '@/lib/shop/variants';
import {
  EMPTY_SHIPPING,
  SHIPPING_FIELDS,
  SHIPPING_FIELD_MAX,
  normalizeShipping,
  validateShipping,
  type ShippingField,
  type ShippingForm,
} from '@/lib/shop/checkoutValidation'

const fmt = (n: number) =>
  new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)

type Step = 'shipping' | 'processing' | 'error'
type DeliveryMode = 'pickup_all' | 'split'

/**
 * HA-3.16: what the customer typed survives a refresh. Per-tab sessionStorage only — never a
 * cookie, the URL or a log — and removed once the order is placed. The two consents (Regulamin,
 * pickup check) are deliberately not kept: they are given again on every visit.
 */
const FORM_STORAGE_KEY = 'hydra-checkout-form'

interface StoredCheckout {
  form: ShippingForm
  shippingMethod: ParcelMethod | null
  lockerCode: string
  lockerPoint: LockerPoint | null
}

const textOrNull = (v: unknown): string | null => (typeof v === 'string' ? v.slice(0, 100) : null)

/** Reads the stored form; anything that is not what this page wrote is ignored. */
function readStoredCheckout(): StoredCheckout | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = sessionStorage.getItem(FORM_STORAGE_KEY)
    if (!raw) return null
    const data = JSON.parse(raw) as Record<string, unknown>
    const form = normalizeShipping(data.form)
    if (!form) return null
    for (const field of SHIPPING_FIELDS) form[field] = form[field].slice(0, SHIPPING_FIELD_MAX[field])
    const point = (typeof data.lockerPoint === 'object' && data.lockerPoint !== null ? data.lockerPoint : null) as Record<string, unknown> | null
    return {
      form,
      shippingMethod: PARCEL_METHODS.find(m => m === data.shippingMethod) ?? null,
      lockerCode: typeof data.lockerCode === 'string' ? data.lockerCode.slice(0, 20) : '',
      lockerPoint: point && typeof point.id === 'string'
        ? {
            id: point.id.slice(0, 20),
            name: textOrNull(point.name),
            address: textOrNull(point.address),
            postcode: textOrNull(point.postcode),
            city: textOrNull(point.city),
          }
        : null,
    }
  } catch {
    return null
  }
}

const CONTACT_FIELDS: ShippingField[] = ['firstName', 'lastName', 'email', 'phone']
const ADDRESS_FIELDS: ShippingField[] = ['street', 'city', 'zip']
const fieldId = (field: ShippingField) => `checkout-${field}`

export default function CheckoutClient({
  priceList,
  geowidgetToken,
}: {
  /** null = price list missing/invalid in env → parcel delivery unavailable (server refuses too). */
  priceList: ShippingPriceList | null
  geowidgetToken: string | null
}) {
  const { items, total, clearCart, removeItem, syncCart } = useCart()
  const router = useRouter()
  const [step, setStep] = useState<Step>('shipping')
  const analysis = analyzeCart(items)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [idempotencyKey] = useState(() => crypto.randomUUID())
  // Read once, while the first render still shows the empty-cart view (the cart loads from
  // localStorage in an effect), so the server and browser markup stay the same.
  const [stored] = useState(readStoredCheckout)
  const orderPlaced = useRef(false)
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<ShippingField, string>>>({})
  // Where the screen goes after the next render: an element id, or null for the top of the page.
  const [scrollTarget, setScrollTarget] = useState<{ id: string | null } | null>(null)
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>('pickup_all')
  // HA-2.06: customer confirms that age and permits are checked at personal pickup.
  // Required for every order (or order leg) with route 'pickup'; enforced again in
  // the checkout route and in the checkout_create_order RPC.
  const [pickupConfirmed, setPickupConfirmed] = useState(false)
  const [pickupConfirmError, setPickupConfirmError] = useState(false)
  // HA-2.08: Regulamin + Polityka prywatności. The server refuses the order without it too.
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [cartAlert, setCartAlert] = useState<{
    removedNames: string[]
    cappedNames: string[]
    priceChanged: boolean
  } | null>(null)
  const hasValidated = useRef(false)

  const standardItems = items.filter(i => !mustPickup(i.product))
  const restrictedItems = items.filter(i => mustPickup(i.product))
  const shippingAnalysis = analyzeCart(standardItems)

  // HA-2.02: delivery. A leg that ships exists for an all-shippable cart and for the
  // ship leg of a split cart. The cost shown here mirrors the server rule; the server
  // computes the charged amount itself from env + the goods it sums (tj D1: in a split
  // order only the shipped goods count toward the free-delivery threshold).
  const isSplit = analysis.isMixed && deliveryMode === 'split'
  const hasShipLeg = !analysis.pickup || isSplit
  // HA-3.17: one licensed product makes the order it is in a free reservation (Regulamin § 3.3).
  // Display only — checkout_create_order decides on its own.
  const isReservation = !isSplit && items.some(i => i.product.requires_license)
  const hasReservationLeg = isSplit && restrictedItems.some(i => i.product.requires_license)
  const shipSubtotal = isSplit
    ? standardItems.reduce((sum, i) => sum + (i.product.price ?? 0) * i.quantity, 0)
    : total
  const [shippingMethod, setShippingMethod] = useState<ParcelMethod | null>(stored?.shippingMethod ?? null)
  const [methodError, setMethodError] = useState(false)
  const [lockerCode, setLockerCode] = useState(stored?.lockerCode ?? '')
  const [lockerPoint, setLockerPoint] = useState<LockerPoint | null>(stored?.lockerPoint ?? null)
  const [lockerError, setLockerError] = useState(false)
  const deliveryCost = hasShipLeg && shippingMethod && priceList
    ? shippingCost(shippingMethod, shipSubtotal, priceList)
    : 0
  const missingForFree = priceList ? Math.max(0, priceList.freeThreshold - shipSubtotal) : 0

  const [form, setForm] = useState<ShippingForm>(stored?.form ?? EMPTY_SHIPPING)

  // Account data fills only the fields that are still empty, so it never replaces what the
  // customer typed (or what a refresh brought back).
  useEffect(() => {
    const supabase = createClient()
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) return
      const m = user.user_metadata ?? {}
      const fullName: string = m.full_name ?? m.name ?? ''
      const parts = fullName.trim().split(' ')
      setForm(prev => ({
        ...prev,
        email: prev.email || (user.email ?? ''),
        firstName: prev.firstName || (m.first_name ?? m.given_name ?? parts[0] ?? ''),
        lastName: prev.lastName || (m.last_name ?? m.family_name ?? parts.slice(1).join(' ')),
        phone: prev.phone || (m.phone ?? ''),
      }))
    })
  }, [])

  useEffect(() => {
    if (orderPlaced.current) return
    try {
      sessionStorage.setItem(FORM_STORAGE_KEY, JSON.stringify({ form, shippingMethod, lockerCode, lockerPoint }))
    } catch { /* storage unavailable — the form still works */ }
  }, [form, shippingMethod, lockerCode, lockerPoint])

  // HA-3.16 (audit 3, 4): bring what the customer must see into view — the first invalid field,
  // the error box, or the „Tworzenie zamówienia…” state at the top.
  useEffect(() => {
    if (!scrollTarget) return
    if (scrollTarget.id === null) {
      window.scrollTo({ top: 0, behavior: 'instant' })
      return
    }
    const el = document.getElementById(scrollTarget.id) ?? document.getElementById('checkout-error')
    if (!el) return
    el.scrollIntoView({ block: 'center', behavior: 'instant' })
    if (el instanceof HTMLInputElement) el.focus({ preventScroll: true })
  }, [scrollTarget])

  // "Back" from P24 may restore this page from the browser's memory, under the address of the order
  // page (see leaveCheckout): load what the address says.
  useEffect(() => {
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted && orderPlaced.current) window.location.reload()
    }
    window.addEventListener('pageshow', onPageShow)
    return () => window.removeEventListener('pageshow', onPageShow)
  }, [])

  // Reset delivery mode if cart stops being mixed (e.g. user removes restricted items)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- pre-existing, fixed in HA-1.10
    if (!analysis.isMixed) setDeliveryMode('pickup_all')
  }, [analysis.isMixed])

  // Validate cart against live DB once items are loaded from localStorage
  useEffect(() => {
    if (hasValidated.current || !items.length) return
    hasValidated.current = true

    fetch('/api/shop/cart/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: items.map(i => i.product.id) }),
    })
      .then(r => r.json())
      .then(({ products }: { products: FreshProductData[] }) => {
        if (!products?.length) return

        const map = new Map(products.map(p => [p.id, p]))
        const removedNames: string[] = []
        const cappedNames: string[] = []
        let priceChanged = false

        for (const item of items) {
          const fresh = map.get(item.product.id)
          if (!fresh || !fresh.is_active || fresh.stock === 0) {
            removedNames.push(cartLineName(item.product))
          } else if (fresh.stock < item.quantity) {
            cappedNames.push(cartLineName(item.product))
          }
          if (fresh && fresh.price !== item.product.price) {
            priceChanged = true
          }
        }

        syncCart(products)

        if (removedNames.length || cappedNames.length || priceChanged) {
          setCartAlert({ removedNames, cappedNames, priceChanged })
        }
      })
      .catch(() => { /* silent — server validates at submit time */ })
  }, [items, syncCart])

  function updateField(field: ShippingField, value: string) {
    setForm(prev => ({ ...prev, [field]: value }))
    if (fieldErrors[field]) setFieldErrors(prev => ({ ...prev, [field]: undefined }))
  }

  /** The order is placed: nothing typed stays behind in this tab. */
  function forgetForm() {
    orderPlaced.current = true
    try { sessionStorage.removeItem(FORM_STORAGE_KEY) } catch { /* nothing stored */ }
  }

  /**
   * To P24, or to the order page when there is nothing to pay online. This page is replaced in the
   * browser history by the order page first (HA-3.17, audit 13): "back" from P24 must lead to the
   * order, not to a checkout with an empty cart.
   */
  function leaveCheckout(orderId: string, paymentUrl?: string) {
    const orderPage = `/sklep/zamowienie/${orderId}`
    if (!paymentUrl || paymentUrl === orderPage) {
      router.replace(orderPage)
      return
    }
    window.history.replaceState(null, '', orderPage)
    window.location.assign(paymentUrl)
  }

  /** A refused order: the message goes next to its field when the server names one, else into the box. */
  function showRefusal(data: { error?: unknown; field?: unknown }, fallback: string, prefix = '') {
    const message = typeof data.error === 'string' && data.error ? data.error : fallback
    const field = SHIPPING_FIELDS.find(f => f === data.field)
    setStep('error')
    setSubmitting(false)
    // Address fields are not on screen for an order collected in person.
    if (field && !prefix && (CONTACT_FIELDS.includes(field) || hasShipLeg)) {
      setFieldErrors({ [field]: message })
      setScrollTarget({ id: fieldId(field) })
    } else {
      setError(prefix + message)
      setScrollTarget({ id: 'checkout-error' })
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!items.length || !termsAccepted) return

    // Everything is checked before any request: in split mode the ship leg is created first, so
    // a refused pickup leg would otherwise leave a half-placed order. All problems are marked at
    // once and the screen goes to the first one, top to bottom (HA-3.16) — on a phone the form
    // is several screens long.
    const shipping = normalizeShipping(form) ?? EMPTY_SHIPPING
    const invalid: Partial<Record<ShippingField, string>> = {}
    for (const { field, message } of validateShipping(shipping, { pickup: !hasShipLeg })) invalid[field] = message
    let firstProblem: string | null = null
    const problem = (id: string) => { if (firstProblem === null) firstProblem = id }

    for (const field of CONTACT_FIELDS) if (invalid[field]) problem(fieldId(field))
    let deliveryPoint: LockerPoint | null = null
    if (hasShipLeg) {
      if (!shippingMethod) {
        setMethodError(true)
        problem('checkout-shipping-methods')
      } else if (shippingMethod === 'inpost_locker') {
        const code = normalizeLockerCode(lockerCode)
        if (!code) {
          setLockerError(true)
          problem('checkout-locker')
        } else {
          deliveryPoint = lockerPoint?.id === code
            ? lockerPoint
            : { id: code, name: null, address: null, postcode: null, city: null }
        }
      }
      for (const field of ADDRESS_FIELDS) if (invalid[field]) problem(fieldId(field))
    }
    if (analysis.pickup && !pickupConfirmed) {
      setPickupConfirmError(true)
      problem('checkout-pickup-confirmation')
    }
    setFieldErrors(invalid)
    if (firstProblem) {
      setScrollTarget({ id: firstProblem })
      return
    }
    // Method id and locker only — never an amount (HA-2.02).
    const delivery = { shipping_method: shippingMethod, ...(deliveryPoint ? { delivery_point: deliveryPoint } : {}) }

    setStep('processing')
    setSubmitting(true)
    setError('')
    setScrollTarget({ id: null })

    try {
      if (analysis.isMixed && deliveryMode === 'split') {
        // Split: ship standard items, pickup restricted items as two separate orders
        const shipRes = await fetch('/api/shop/checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: standardItems.map(i => ({ product_id: i.product.id, quantity: i.quantity })),
            shipping,
            idempotency_key: idempotencyKey + '-ship',
            terms_accepted: true,
            fulfillment_route: shippingAnalysis.route,
            ...delivery,
          }),
        })

        const shipData = await shipRes.json()
        if (!shipRes.ok) {
          showRefusal(shipData, 'Błąd przy tworzeniu zamówienia wysyłkowego')
          return
        }

        // Ship order is confirmed — drop those items now, before attempting
        // the pickup leg. If the pickup leg then fails and the customer
        // closes the tab instead of retrying immediately, a later reload
        // must not be able to resubmit (and double-order) what's already sold.
        standardItems.forEach(i => removeItem(i.product.id))

        const pickupRes = await fetch('/api/shop/checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: restrictedItems.map(i => ({ product_id: i.product.id, quantity: i.quantity })),
            shipping,
            idempotency_key: idempotencyKey + '-pickup',
            terms_accepted: true,
            fulfillment_route: 'pickup',
            pickup_confirmed: true,
            shipping_method: 'pickup',
          }),
        })

        const pickupData = await pickupRes.json()
        if (!pickupRes.ok) {
          showRefusal(pickupData, 'Błąd', 'Zamówienie wysyłkowe złożone, ale błąd przy zamówieniu odbioru: ')
          return
        }

        forgetForm()
        clearCart()
        leaveCheckout(shipData.order_id, shipData.payment_url)
      } else {
        // Single order — pickup all (or all-standard cart)
        const res = await fetch('/api/shop/checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: items.map(i => ({ product_id: i.product.id, quantity: i.quantity })),
            shipping,
            idempotency_key: idempotencyKey,
            terms_accepted: true,
            fulfillment_route: analysis.route,
            ...(analysis.route === 'pickup'
              ? { pickup_confirmed: true, shipping_method: 'pickup' }
              : delivery),
          }),
        })

        const data = await res.json()
        if (!res.ok) {
          showRefusal(data, 'Wystąpił błąd')
          return
        }

        forgetForm()
        clearCart()
        leaveCheckout(data.order_id, data.payment_url)
      }
    } catch {
      showRefusal({}, 'Brak połączenia z serwerem')
    }
  }

  if (!items.length && step === 'shipping') {
    return (
      <main className="min-h-screen pt-32 pb-20 px-6">
        <div className="max-w-lg mx-auto text-center space-y-6">
          <p className="font-mono text-xs text-text-dim tracking-[0.2em] uppercase">Koszyk jest pusty</p>
          <Link
            href="/sklep"
            className="inline-block border border-white/15 px-6 py-3 font-mono text-xs text-white/70 hover:border-accent hover:text-accent transition-colors tracking-widest"
          >
            WRÓĆ DO SKLEPU
          </Link>
        </div>
      </main>
    )
  }

  if (step === 'processing') {
    return (
      <main className="min-h-screen pt-32 pb-20 px-6">
        <div className="max-w-lg mx-auto text-center space-y-6">
          <div className="w-12 h-12 border border-accent/40 border-t-accent rounded-full animate-spin mx-auto" />
          <p role="status" data-testid="checkout-processing" className="font-mono text-xs text-text-dim tracking-[0.2em] uppercase">
            Tworzenie zamówienia...
          </p>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen pt-32 pb-20 px-6 lg:px-[clamp(32px,5vw,64px)]">
      <div className="max-w-5xl mx-auto">
        {/* Header */}
        <div className="mb-12">
          <Link href="/sklep" className="font-mono text-[12px] text-text-dim tracking-[0.2em] hover:text-accent transition-colors">
            ← SKLEP
          </Link>
          <h1 className="text-2xl md:text-3xl font-bold text-white mt-4 tracking-tight">Zamówienie</h1>
        </div>

        {cartAlert && (cartAlert.removedNames.length > 0 || cartAlert.cappedNames.length > 0 || cartAlert.priceChanged) && (
          <div className="mb-8 border border-yellow-500/30 bg-yellow-500/5 px-5 py-4 space-y-2">
            <p className="font-mono text-[12px] text-yellow-400 tracking-widest uppercase">Koszyk zaktualizowany</p>
            {cartAlert.removedNames.length > 0 && (
              <p className="text-sm text-text-dim">
                Usunięto niedostępne produkty: <span className="text-white">{cartAlert.removedNames.join(', ')}</span>
              </p>
            )}
            {cartAlert.cappedNames.length > 0 && (
              <p className="text-sm text-text-dim">
                Zmniejszono ilość (brak pełnego stanu): <span className="text-white">{cartAlert.cappedNames.join(', ')}</span>
              </p>
            )}
            {cartAlert.priceChanged && (
              <p className="text-sm text-text-dim">Ceny produktów zostały zaktualizowane — suma poniżej jest aktualna.</p>
            )}
            <button
              onClick={() => setCartAlert(null)}
              className="font-mono text-[12px] text-yellow-400/60 hover:text-yellow-300 tracking-widest transition-colors"
            >
              ZAMKNIJ
            </button>
          </div>
        )}

        {error && (
          <div id="checkout-error" role="alert" data-testid="checkout-error" className="mb-8 border border-red-500/30 bg-red-500/5 px-5 py-4 flex items-start gap-3">
            <span className="text-red-400 text-lg leading-none">!</span>
            <div>
              <p className="text-sm text-red-300">{error}</p>
              <button
                onClick={() => setStep('shipping')}
                className="mt-2 font-mono text-[12px] text-red-400 hover:text-white transition-colors tracking-widest"
              >
                SPRÓBUJ PONOWNIE
              </button>
            </div>
          </div>
        )}

        {analysis.isMixed ? (
          <div className="border border-white/10 mb-6 divide-y divide-white/10">
            <div className="px-4 py-3">
              <p className="font-mono text-[12px] text-text-dim tracking-[0.2em] uppercase">
                Sposób realizacji zamówienia
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDeliveryMode('pickup_all')}
              className={`w-full flex items-start gap-4 px-4 py-4 text-left transition-colors ${
                deliveryMode === 'pickup_all' ? 'bg-white/[0.04]' : 'hover:bg-white/[0.02]'
              }`}
            >
              <span className={`mt-0.5 w-4 h-4 rounded-full border-2 flex-shrink-0 flex items-center justify-center ${
                deliveryMode === 'pickup_all' ? 'border-accent' : 'border-white/30'
              }`}>
                {deliveryMode === 'pickup_all' && <span className="w-2 h-2 rounded-full bg-accent" />}
              </span>
              <div>
                <p className="font-mono text-[12px] text-white tracking-widest uppercase mb-1">
                  Odbiór osobisty — całe zamówienie
                </p>
                <p className="font-mono text-[12px] text-text-dim tracking-wider">
                  Wszystkie produkty do odbioru w siedzibie HYDRA ARMS · Do uzgodnienia
                </p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setDeliveryMode('split')}
              className={`w-full flex items-start gap-4 px-4 py-4 text-left transition-colors ${
                deliveryMode === 'split' ? 'bg-white/[0.04]' : 'hover:bg-white/[0.02]'
              }`}
            >
              <span className={`mt-0.5 w-4 h-4 rounded-full border-2 flex-shrink-0 flex items-center justify-center ${
                deliveryMode === 'split' ? 'border-accent' : 'border-white/30'
              }`}>
                {deliveryMode === 'split' && <span className="w-2 h-2 rounded-full bg-accent" />}
              </span>
              <div>
                <p className="font-mono text-[12px] text-white tracking-widest uppercase mb-1">
                  Podziel zamówienie
                </p>
                <p className="font-mono text-[12px] text-text-dim tracking-wider">
                  {standardItems.length} produkt{standardItems.length !== 1 ? 'y' : ''} wysyłką kurierską
                  {' · '}
                  {restrictedItems.length} produkt{restrictedItems.length !== 1 ? 'y' : ''} odbiorem osobistym
                </p>
              </div>
            </button>
          </div>
        ) : (
          <div className={`flex items-center gap-3 border px-4 py-3 mb-6 ${
            analysis.route === 'pickup'
              ? 'border-blue-500/20 bg-blue-500/5'
              : analysis.route === 'own'
              ? 'border-green-500/20 bg-green-500/5'
              : 'border-yellow-500/20 bg-yellow-500/5'
          }`}>
            <span className={`w-2 h-2 rounded-full flex-shrink-0 ${
              analysis.route === 'pickup' ? 'bg-blue-400' : analysis.route === 'own' ? 'bg-green-400' : 'bg-yellow-400'
            }`} />
            <div className="space-y-0.5" data-testid="checkout-availability">
              <p className="font-mono text-[12px] text-white tracking-widest uppercase">{analysis.label}</p>
              <p className="font-mono text-[12px] text-text-dim tracking-wider">{analysis.timing}</p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-12">
          {/* Form */}
          {/* noValidate: an empty required field gets the form's own message next to it, like every
              other problem, instead of the browser's bubble (tj 2026-12-21); `required` stays on
              the fields for the asterisk and for screen readers. */}
          <form onSubmit={handleSubmit} id="checkout-form" className="space-y-8" noValidate>
            <section className="space-y-5">
              <h2 className="font-mono text-[12px] text-text-dim tracking-[0.25em] uppercase border-b border-white/10 pb-3">
                Dane kontaktowe
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field field="firstName" label="Imię" value={form.firstName} error={fieldErrors.firstName} onChange={updateField} required />
                <Field field="lastName" label="Nazwisko" value={form.lastName} error={fieldErrors.lastName} onChange={updateField} required />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field field="email" label="Email" type="email" value={form.email} error={fieldErrors.email} onChange={updateField} required />
                <Field field="phone" label="Telefon" type="tel" value={form.phone} error={fieldErrors.phone} onChange={updateField} required={hasShipLeg} />
              </div>
            </section>

            {hasShipLeg && (
              <section id="checkout-shipping-methods" className="space-y-4" data-testid="shipping-methods">
                <h2 className="font-mono text-[12px] text-text-dim tracking-[0.25em] uppercase border-b border-white/10 pb-3">
                  Sposób dostawy{isSplit ? ' — produkty wysyłkowe' : ''}
                </h2>
                {priceList ? (
                  <>
                    <div className="border border-white/10 divide-y divide-white/10">
                      {PARCEL_METHODS.map(m => {
                        const cost = shippingCost(m, shipSubtotal, priceList)
                        const selected = shippingMethod === m
                        return (
                          <label
                            key={m}
                            data-testid={`shipping-method-${m}`}
                            className={`flex items-center gap-4 px-4 py-3 cursor-pointer transition-colors ${selected ? 'bg-white/[0.04]' : 'hover:bg-white/[0.02]'}`}
                          >
                            <input
                              type="radio"
                              name="shipping_method"
                              value={m}
                              checked={selected}
                              onChange={() => { setShippingMethod(m); setMethodError(false) }}
                              className="accent-[var(--color-accent)]"
                            />
                            <span className="flex-1 font-mono text-[12px] text-white tracking-widest uppercase">
                              {SHIPPING_METHOD_LABELS[m]}
                            </span>
                            <span className="font-mono text-xs text-white/80">
                              {cost === 0 ? 'GRATIS' : `${fmt(cost)} PLN`}
                            </span>
                          </label>
                        )
                      })}
                    </div>
                    <p className="font-mono text-[12px] text-text-dim tracking-wider" data-testid="free-shipping-hint">
                      {missingForFree > 0
                        ? `Darmowa dostawa od ${fmt(priceList.freeThreshold)} PLN — brakuje ${fmt(missingForFree)} PLN${isSplit ? ' (liczą się produkty wysyłkowe)' : ''}`
                        : 'Darmowa dostawa — wartość produktów przekracza próg'}
                    </p>
                    {methodError && (
                      <p role="alert" data-testid="shipping-method-error" className="text-sm text-red-400">
                        Wybierz sposób dostawy.
                      </p>
                    )}
                    {shippingMethod === 'inpost_locker' && (
                      <div id="checkout-locker">
                        <InpostLockerPicker
                          token={geowidgetToken}
                          code={lockerCode}
                          point={lockerPoint}
                          invalid={lockerError}
                          onCodeChange={c => { setLockerCode(c); setLockerError(false) }}
                          onPointSelected={p => { setLockerPoint(p); setLockerCode(p.id); setLockerError(false) }}
                        />
                      </div>
                    )}
                  </>
                ) : (
                  <div role="alert" data-testid="shipping-unavailable" className="border border-red-500/30 bg-red-500/5 px-5 py-4">
                    <p className="text-sm text-red-300">
                      Dostawa jest chwilowo niedostępna. Spróbuj ponownie później lub skontaktuj się ze sklepem.
                    </p>
                  </div>
                )}
              </section>
            )}

            {analysis.pickup && !(analysis.isMixed && deliveryMode === 'split') ? (
              <section className="space-y-5">
                <h2 className="font-mono text-[12px] text-text-dim tracking-[0.25em] uppercase border-b border-white/10 pb-3">
                  Odbiór osobisty
                </h2>
                <div className="border border-blue-500/20 bg-blue-500/5 px-5 py-4 space-y-2">
                  <p className="font-mono text-xs text-blue-300 tracking-wider">ODBIÓR W SIEDZIBIE HYDRA ARMS</p>
                  <p className="text-sm text-text-dim">
                    Zamówienie zostanie przygotowane do odbioru osobistego. Skontaktujemy się z Tobą telefonicznie lub mailowo w celu ustalenia terminu.
                  </p>
                </div>
              </section>
            ) : (
              <section className="space-y-5">
                <h2 className="font-mono text-[12px] text-text-dim tracking-[0.25em] uppercase border-b border-white/10 pb-3">
                  Adres dostawy
                </h2>
                {analysis.isMixed && deliveryMode === 'split' && (
                  <div className="border border-white/8 bg-white/[0.02] px-4 py-3 space-y-1">
                    <p className="font-mono text-[12px] text-text-dim tracking-wider uppercase">
                      Adres dla produktów wysyłkowych ({standardItems.length} szt.)
                    </p>
                    <p className="font-mono text-[12px] text-text-dim/60 tracking-wider">
                      Produkty z ograniczeniami ({restrictedItems.length} szt.) zostaną przygotowane do odbioru osobistego.
                    </p>
                  </div>
                )}
                <Field field="street" label="Ulica i numer" value={form.street} error={fieldErrors.street} onChange={updateField} required />
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_160px] gap-4">
                  <Field field="city" label="Miasto" value={form.city} error={fieldErrors.city} onChange={updateField} required />
                  <Field field="zip" label="Kod pocztowy" value={form.zip} error={fieldErrors.zip} onChange={updateField} required placeholder="00-000" />
                </div>
              </section>
            )}

            {analysis.pickup && (
              <section id="checkout-pickup-confirmation" className="space-y-3" data-testid="pickup-confirmation">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    name="pickup_confirmed"
                    checked={pickupConfirmed}
                    aria-invalid={pickupConfirmError}
                    onChange={e => {
                      setPickupConfirmed(e.target.checked)
                      if (e.target.checked) setPickupConfirmError(false)
                    }}
                    className="mt-1 accent-[var(--color-accent)]"
                  />
                  <span className="text-sm text-text-dim">
                    Rozumiem, że wiek oraz uprawnienia (pozwolenie, rejestracja) zostaną sprawdzone
                    przy odbiorze osobistym w Hydra Arms, a bez nich zamówienie nie zostanie wydane.
                  </span>
                </label>
                {pickupConfirmError && (
                  <p role="alert" data-testid="pickup-confirmation-error" className="text-sm text-red-400">
                    Potwierdź, że wiek i uprawnienia zostaną sprawdzone przy odbiorze osobistym.
                  </p>
                )}
              </section>
            )}

            <section className="space-y-5">
              <h2 className="font-mono text-[12px] text-text-dim tracking-[0.25em] uppercase border-b border-white/10 pb-3">
                Płatność
              </h2>
              <div className="border border-accent/20 bg-accent/5 px-5 py-4" data-testid="checkout-payment-info">
                <p className="text-sm text-text-dim">
                  {isReservation
                    ? 'Umowa i zapłata w sklepie w Krakowie.'
                    : 'Po złożeniu zamówienia przejdziesz do Przelewy24, gdzie zapłacisz BLIKIEM, kartą lub przelewem.'}
                </p>
                {hasReservationLeg && (
                  <p className="text-sm text-text-dim mt-2">
                    Produkty wymagające pozwolenia rezerwujesz — umowa i zapłata w sklepie w Krakowie.
                  </p>
                )}
              </div>
            </section>
          </form>

          {/* Order summary */}
          <aside className="lg:sticky lg:top-28 self-start space-y-6">
            <h2 className="font-mono text-[12px] text-text-dim tracking-[0.25em] uppercase border-b border-white/10 pb-3">
              Podsumowanie ({items.length} {items.length === 1 ? 'produkt' : items.length < 5 ? 'produkty' : 'produktów'})
            </h2>

            {analysis.isMixed && deliveryMode === 'split' ? (
              <SummaryScroll>
              <div className="space-y-4">
                <div>
                  <p className="font-mono text-[12px] text-green-400 tracking-wider uppercase mb-2">Wysyłka kurierska</p>
                  <ul className="space-y-3">
                    {standardItems.map(({ product, quantity }) => (
                      <SummaryItem key={product.id} product={product} quantity={quantity} />
                    ))}
                  </ul>
                </div>
                <div className="border-t border-white/8 pt-4">
                  <p className="font-mono text-[12px] text-blue-400 tracking-wider uppercase mb-2">Odbiór osobisty</p>
                  <ul className="space-y-3">
                    {restrictedItems.map(({ product, quantity }) => (
                      <SummaryItem key={product.id} product={product} quantity={quantity} />
                    ))}
                  </ul>
                </div>
              </div>
              </SummaryScroll>
            ) : (
              <SummaryScroll>
              <ul className="space-y-3">
                {items.map(({ product, quantity }) => (
                  <SummaryItem key={product.id} product={product} quantity={quantity} />
                ))}
              </ul>
              </SummaryScroll>
            )}

            <div className="border-t border-white/10 pt-4 space-y-3">
              <div className="flex justify-between">
                <span className="font-mono text-[12px] text-text-dim tracking-widest">PRODUKTY</span>
                <span className="font-mono text-sm text-white">{fmt(total)} PLN</span>
              </div>
              <div className="flex justify-between gap-4" data-testid="summary-delivery">
                <span className="font-mono text-[12px] text-text-dim tracking-widest">
                  DOSTAWA{hasShipLeg && shippingMethod ? ` · ${SHIPPING_METHOD_LABELS[shippingMethod].toUpperCase()}` : ''}
                </span>
                <span className="font-mono text-sm text-white whitespace-nowrap">
                  {!hasShipLeg
                    ? 'odbiór osobisty · 0,00 PLN'
                    : !shippingMethod
                    ? <span className="text-text-dim">wybierz sposób</span>
                    : deliveryCost === 0
                    ? 'GRATIS'
                    : `${fmt(deliveryCost)} PLN`}
                </span>
              </div>
              {isSplit && (
                <p className="font-mono text-[12px] text-text-dim/70 tracking-wider">
                  Odbiór osobisty produktów z ograniczeniami: 0,00 PLN
                </p>
              )}
              <div className="flex justify-between pt-3 border-t border-white/10">
                <span className="font-mono text-[12px] text-text-dim tracking-widest uppercase">Razem</span>
                <span className="font-mono text-xl text-accent" data-testid="summary-total">{fmt(total + deliveryCost)} PLN</span>
              </div>
            </div>

            <label className="flex items-start gap-3 cursor-pointer" data-testid="terms-acceptance">
              <input
                type="checkbox"
                name="terms_accepted"
                checked={termsAccepted}
                onChange={e => setTermsAccepted(e.target.checked)}
                className="mt-1 accent-[var(--color-accent)]"
              />
              <span className="text-xs text-text-dim leading-relaxed">
                Zapoznałem(-am) się z{' '}
                <a href="/regulamin" target="_blank" rel="noopener" className="text-accent underline underline-offset-2 hover:text-white">
                  Regulaminem sklepu
                </a>{' '}
                oraz{' '}
                <a href="/polityka-prywatnosci" target="_blank" rel="noopener" className="text-accent underline underline-offset-2 hover:text-white">
                  Polityką prywatności
                </a>{' '}
                i akceptuję ich treść.
              </span>
            </label>

            <button
              type="submit"
              form="checkout-form"
              disabled={submitting || !termsAccepted}
              data-testid="place-order"
              className="w-full py-4 bg-accent text-black font-mono text-xs tracking-[0.2em] uppercase hover:bg-accent/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isReservation ? 'Zarezerwuj' : 'ZŁÓŻ ZAMÓWIENIE'}
            </button>


          </aside>
        </div>
      </div>
    </main>
  )
}

/**
 * Scroll area for the product list. The scrollbar sits in the margin to the right and the content
 * keeps the full column width (100cqw ignores the scrollbar), so line prices end exactly where the
 * totals below do, scrolling or not (HA-3.11).
 */
function SummaryScroll({ children }: { children: React.ReactNode }) {
  return (
    <div className="[container-type:inline-size]">
      <div data-testid="summary-scroll" className="max-h-[45vh] overflow-y-auto overflow-x-hidden -mr-2 lg:-mr-4">
        <div className="w-[100cqw]">{children}</div>
      </div>
    </div>
  )
}

function SummaryItem({ product, quantity }: { product: import('@/lib/supabase/types').ShopProduct; quantity: number }) {
  const imgUrl = product.images ? Object.values(product.images)[0] : null
  return (
    <li className="flex gap-3">
      <div className="w-12 h-12 bg-bg-card border border-white/10 flex-shrink-0 overflow-hidden">
        {imgUrl ? (
          <img src={imgUrl} alt={product.name} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-white/10 text-xs">?</div>
        )}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs text-white leading-snug line-clamp-2" data-testid="checkout-line-name">{cartLineName(product)}</p>
        <p className="font-mono text-[12px] text-text-dim mt-0.5">
          {quantity} × {fmt(product.price ?? 0)} PLN
        </p>
      </div>
      <p className="font-mono text-xs text-accent whitespace-nowrap" data-testid="checkout-line-price">
        {fmt((product.price ?? 0) * quantity)} PLN
      </p>
    </li>
  )
}

function Field({
  field,
  label,
  value,
  onChange,
  error,
  type = 'text',
  required = false,
  placeholder,
}: {
  field: ShippingField
  label: string
  value: string
  onChange: (field: ShippingField, value: string) => void
  /** HA-3.16: shown under the input; the input is marked aria-invalid. */
  error?: string
  type?: string
  required?: boolean
  placeholder?: string
}) {
  const id = fieldId(field)
  // The message sits outside the <label>, so it is the field's description, not part of its name.
  return (
    <div>
      <label className="block space-y-1.5">
        <span className="font-mono text-[12px] text-text-dim tracking-[0.15em] uppercase">
          {label}{required && <span className="text-accent ml-1">*</span>}
        </span>
        <input
          id={id}
          name={field}
          type={type}
          value={value}
          onChange={e => onChange(field, e.target.value)}
          required={required}
          placeholder={placeholder}
          maxLength={SHIPPING_FIELD_MAX[field]}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`w-full bg-transparent border px-4 py-3 text-sm text-white placeholder:text-white/20 focus:outline-none transition-colors ${
            error ? 'border-red-400 focus:border-red-400' : 'border-white/15 focus:border-accent'
          }`}
        />
      </label>
      {error && (
        <p id={`${id}-error`} role="alert" data-testid={`${id}-error`} className="mt-1.5 text-sm text-red-400">
          {error}
        </p>
      )}
    </div>
  )
}
