'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import type { PaymentState } from '@/lib/p24/paymentState'
import { isShippingMethod, SHIPPING_METHOD_LABELS } from '@/lib/shop/shipping'

interface OrderData {
  id: string
  status: string
  total: number | null
  /** Absent (like the locker and related order) when the order was opened with the link token only */
  shipping_address?: Record<string, string> | null
  fulfillment_route: string | null
  shipping_method: string | null
  shipping_cost: number | null
  delivery_point_id?: string | null
  delivery_point_name?: string | null
  delivery_point_address?: string | null
  delivery_point_postcode?: string | null
  delivery_point_city?: string | null
  created_at?: string
  items: {
    quantity: number
    unit_price: number
    product_snapshot: { name?: string; sku?: string; images?: Record<string, string> } | null
  }[]
  related_order?: { id: string; fulfillment_route: string | null } | null
  /** Decided by the server (HA-3.05); null = display does not depend on the payment */
  payment_state: PaymentState | null
}

// Refreshing while the payment is not confirmed: every 3 s for 30 s, then every 10 s, up to 5 min.
const FAST_MS = 3_000
const SLOW_MS = 10_000
const SLOW_AFTER_MS = 30_000
const STOP_AFTER_MS = 300_000
// P24 may register a payment a moment after the customer is back, so one "not paid" is not enough.
const UNPAID_READS = 2

/** Must match ORDER_TOKEN_HEADER in src/lib/shop/orderLink.ts (server-only). */
const tokenHeader = (token: string | null): Record<string, string> => (token ? { 'x-order-token': token } : {})

const fmt = (n: number) =>
  new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)

export default function OrderConfirmationClient({ orderId, token }: { orderId: string; token: string | null }) {
  const router = useRouter()
  const [order, setOrder] = useState<OrderData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [unpaidConfirmed, setUnpaidConfirmed] = useState(false)
  const [takingLong, setTakingLong] = useState(false)

  const watchOrder = useCallback(() => {
    const startedAt = Date.now()
    let timer: ReturnType<typeof setTimeout> | undefined
    let stopped = false
    let loaded = false
    let unpaidReads = 0

    const read = async () => {
      let state: PaymentState | null | undefined
      try {
        const res = await fetch(`/api/shop/orders/${orderId}`, { cache: 'no-store', headers: tokenHeader(token) })
        if (!res.ok) throw new Error()
        const data: OrderData = await res.json()
        if (stopped) return
        state = data.payment_state
        loaded = true
        unpaidReads = state === 'unpaid' ? unpaidReads + 1 : 0
        setOrder(data)
        setUnpaidConfirmed(unpaidReads >= UNPAID_READS)
      } catch {
        if (stopped) return
        // A failed refresh keeps what is already on the screen; only the first read can fail the page.
        if (!loaded) {
          setError(true)
          setLoading(false)
          return
        }
      }
      setLoading(false)

      const elapsed = Date.now() - startedAt
      setTakingLong(elapsed >= SLOW_AFTER_MS)
      if (state === 'paid' || state === null || elapsed >= STOP_AFTER_MS) return
      timer = setTimeout(read, elapsed >= SLOW_AFTER_MS ? SLOW_MS : FAST_MS)
    }
    void read()

    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [orderId, token])

  useEffect(() => {
    createClient().auth.getUser().then(({ data }) => setIsLoggedIn(!!data.user))
    return watchOrder()
  }, [watchOrder])

  // Browser "back" from P24 may restore this page as it was left: pay button stuck on "redirecting".
  useEffect(() => {
    const onPageShow = (e: PageTransitionEvent) => { if (e.persisted) setRetrying(false) }
    window.addEventListener('pageshow', onPageShow)
    return () => window.removeEventListener('pageshow', onPageShow)
  }, [])

  if (loading) {
    return (
      <main className="min-h-screen pt-32 pb-20 px-6">
        <div className="max-w-lg mx-auto text-center">
          <div className="w-10 h-10 border border-white/20 border-t-accent rounded-full animate-spin mx-auto" />
        </div>
      </main>
    )
  }

  if (error || !order) {
    return (
      <main className="min-h-screen pt-32 pb-20 px-6">
        <div className="max-w-lg mx-auto text-center space-y-6">
          <p className="text-sm text-red-300">Nie znaleziono zamówienia</p>
          <Link
            href="/sklep"
            className="inline-block border border-white/15 px-6 py-3 font-[var(--font-mono)] text-xs text-white/70 hover:border-accent hover:text-accent transition-colors tracking-widest"
          >
            WRÓĆ DO SKLEPU
          </Link>
        </div>
      </main>
    )
  }

  const screen = order.payment_state === null ? 'placed'
    : order.payment_state === 'unpaid' && !unpaidConfirmed ? 'checking'
    : order.payment_state

  const payAgain = async () => {
    setRetrying(true)
    try {
      const res = await fetch('/api/shop/payments/p24/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...tokenHeader(token) },
        body: JSON.stringify({ orderId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Błąd rejestracji')
      router.push(data.payment_url)
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Błąd płatności')
      setRetrying(false)
    }
  }

  const addr = order.shipping_address
  // HA-2.02: orders created before migration 018 have no method/cost — show the total only.
  const methodLabel = isShippingMethod(order.shipping_method) ? SHIPPING_METHOD_LABELS[order.shipping_method] : null
  const goods = order.items.reduce((sum, i) => sum + i.unit_price * i.quantity, 0)

  return (
    <main className="min-h-screen pt-32 pb-20 px-6">
      <div className="max-w-2xl mx-auto space-y-10">
        {/* Result banner — paid / checking / unpaid; other statuses keep the neutral one */}
        <div className="text-center space-y-4">
          {screen === 'checking' && (
            <div className="w-10 h-10 border border-white/20 border-t-accent rounded-full animate-spin mx-auto" />
          )}
          {(screen === 'paid' || screen === 'placed') && (
            <div className="w-16 h-16 border-2 border-accent rounded-full flex items-center justify-center mx-auto">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-accent">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>
          )}
          <div role="status" className="space-y-4">
            <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight">
              {screen === 'paid' && 'Płatność potwierdzona'}
              {screen === 'checking' && (takingLong ? 'Czekamy na potwierdzenie z banku.' : 'Sprawdzamy płatność…')}
              {screen === 'unpaid' && 'Płatność nie doszła do skutku.'}
              {screen === 'placed' && 'Zamówienie złożone'}
            </h1>
            {screen === 'checking' && takingLong && <p className="text-sm text-text-dim">Wyślemy je mailem.</p>}
            {screen === 'unpaid' && <p className="text-sm text-text-dim">Zamówienie czeka na opłacenie.</p>}
          </div>
          <p className="font-[var(--font-mono)] text-xs text-text-dim tracking-[0.15em]">
            Nr zamówienia: <span className="text-accent">{order.id.slice(0, 8).toUpperCase()}</span>
          </p>
          {screen === 'unpaid' && (
            <button
              onClick={payAgain}
              disabled={retrying}
              className="w-full py-4 bg-accent text-black font-[var(--font-mono)] text-xs tracking-[0.2em] uppercase hover:bg-accent/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {retrying ? 'PRZEKIEROWANIE...' : 'Zapłać ponownie'}
            </button>
          )}
        </div>

        {/* Split-order notice */}
        {order.related_order && (
          <section className="border border-blue-500/25 bg-blue-500/5 px-6 py-4 flex items-center justify-between gap-4 flex-wrap">
            <div>
              <p className="font-[var(--font-mono)] text-[10px] text-blue-300 tracking-[0.2em] uppercase mb-1">
                Zamówienie podzielone na dwie części
              </p>
              <p className="text-sm text-text-dim">
                {order.related_order.fulfillment_route === 'pickup'
                  ? 'Pozostałe produkty czekają na odbiór osobisty w osobnym zamówieniu.'
                  : 'Pozostałe produkty zostały wysłane kurierem w osobnym zamówieniu.'}
              </p>
            </div>
            <Link
              href={`/sklep/zamowienie/${order.related_order.id}`}
              className="flex-shrink-0 border border-blue-400/40 px-4 py-2 font-[var(--font-mono)] text-[10px] text-blue-300 hover:border-blue-300 hover:text-white transition-colors tracking-widest"
            >
              ZOBACZ #{order.related_order.id.slice(0, 8).toUpperCase()}
            </Link>
          </section>
        )}

        {/* Order details */}
        <section className="border border-white/10 divide-y divide-white/10">
          <div className="px-6 py-4">
            <h2 className="font-[var(--font-mono)] text-[10px] text-text-dim tracking-[0.25em] uppercase">Produkty</h2>
          </div>
          {order.items.map((item, i) => {
            const imgUrl = item.product_snapshot?.images
              ? Object.values(item.product_snapshot.images)[0]
              : null
            return (
              <div key={i} className="px-6 py-3 flex items-center gap-4">
                <div className="w-12 h-12 flex-shrink-0 overflow-hidden border border-white/10">
                  <img
                    src={imgUrl || `/img/service-0${(i % 4) + 1}.jpg`}
                    alt=""
                    className="w-full h-full object-cover"
                    onError={e => { (e.target as HTMLImageElement).src = `/img/service-0${(i % 4) + 1}.jpg` }}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-white leading-snug truncate">{item.product_snapshot?.name || 'Produkt'}</p>
                  <p className="font-[var(--font-mono)] text-[10px] text-text-dim mt-0.5">
                    {item.quantity} × {fmt(item.unit_price)} PLN
                  </p>
                </div>
                <p className="font-[var(--font-mono)] text-sm text-accent whitespace-nowrap">
                  {fmt(item.unit_price * item.quantity)} PLN
                </p>
              </div>
            )
          })}
          {methodLabel && order.shipping_cost !== null && (
            <div className="px-6 py-3 space-y-2" data-testid="confirmation-delivery">
              <div className="flex justify-between items-center">
                <span className="font-[var(--font-mono)] text-[10px] text-text-dim tracking-widest uppercase">Produkty</span>
                <span className="font-[var(--font-mono)] text-sm text-white">{fmt(goods)} PLN</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="font-[var(--font-mono)] text-[10px] text-text-dim tracking-widest uppercase">Dostawa · {methodLabel}</span>
                <span className="font-[var(--font-mono)] text-sm text-white">{fmt(order.shipping_cost)} PLN</span>
              </div>
            </div>
          )}
          <div className="px-6 py-4 flex justify-between items-center">
            <span className="font-[var(--font-mono)] text-[10px] text-text-dim tracking-widest uppercase">Razem</span>
            <span className="font-[var(--font-mono)] text-xl text-accent" data-testid="confirmation-total">{fmt(order.total ?? 0)} PLN</span>
          </div>
        </section>

        {/* Address / pickup notice */}
        {addr && order.fulfillment_route === 'pickup' ? (
          <section className="border border-blue-500/20 bg-blue-500/5 px-6 py-5 space-y-2">
            <h2 className="font-[var(--font-mono)] text-[10px] text-blue-300 tracking-[0.25em] uppercase mb-3">Odbiór osobisty</h2>
            <p className="text-sm text-text-dim">
              Zamówienie przygotowane do odbioru osobistego w siedzibie HYDRA ARMS. Skontaktujemy się z Tobą w celu ustalenia terminu.
            </p>
            <div className="mt-2 space-y-1">
              <p className="text-sm text-white">{addr.firstName} {addr.lastName}</p>
              {addr.email && <p className="text-sm text-text-dim">{addr.email}</p>}
              {addr.phone && <p className="text-sm text-text-dim">{addr.phone}</p>}
            </div>
          </section>
        ) : addr && (
          <section className="border border-white/10 px-6 py-5 space-y-2">
            {order.delivery_point_id && (
              <div className="mb-4 space-y-1" data-testid="confirmation-locker">
                <h2 className="font-[var(--font-mono)] text-[10px] text-text-dim tracking-[0.25em] uppercase mb-2">Paczkomat InPost</h2>
                <p className="text-sm text-white">{order.delivery_point_id}</p>
                {(order.delivery_point_address || order.delivery_point_city) && (
                  <p className="text-sm text-text-dim">
                    {[order.delivery_point_address, [order.delivery_point_postcode, order.delivery_point_city].filter(Boolean).join(' ')].filter(Boolean).join(', ')}
                  </p>
                )}
              </div>
            )}
            <h2 className="font-[var(--font-mono)] text-[10px] text-text-dim tracking-[0.25em] uppercase mb-3">Adres dostawy</h2>
            <p className="text-sm text-white">{addr.firstName} {addr.lastName}</p>
            <p className="text-sm text-text-dim">{addr.street}</p>
            <p className="text-sm text-text-dim">{addr.zip} {addr.city}</p>
            {addr.email && <p className="text-sm text-text-dim mt-2">{addr.email}</p>}
            {addr.phone && <p className="text-sm text-text-dim">{addr.phone}</p>}
          </section>
        )}

        {/* Status */}
        <section className="border border-white/10 px-6 py-5">
          <h2 className="font-[var(--font-mono)] text-[10px] text-text-dim tracking-[0.25em] uppercase mb-3">Status</h2>
          <div className="flex items-center gap-3">
            <span className={`w-2 h-2 rounded-full ${order.status === 'pending_payment' ? 'bg-yellow-500' : 'bg-accent'}`} />
            <span className="text-sm text-white capitalize">{{
              pending_payment: 'Czeka na płatność',
              paid: 'Opłacone',
              shipped: 'Wysłane',
              delivered: 'Dostarczone',
              cancelled: 'Anulowane',
            }[order.status] ?? order.status}</span>
          </div>
        </section>

        <div className="flex items-center justify-center gap-4 pt-4 flex-wrap">
          <Link
            href={isLoggedIn ? '/konto/zamowienia' : '/sklep/moje-zamowienia'}
            className="border border-white/15 px-6 py-3.5 font-[var(--font-mono)] text-xs text-white/70 hover:border-accent hover:text-accent transition-colors tracking-[0.15em]"
          >
            MOJE ZAMÓWIENIA
          </Link>
          {!isLoggedIn && (
            <Link
              href="/konto/rejestracja"
              className="border border-white/15 px-6 py-3.5 font-[var(--font-mono)] text-xs text-white/70 hover:border-accent hover:text-accent transition-colors tracking-[0.15em]"
            >
              ZAŁÓŻ KONTO
            </Link>
          )}
          <Link
            href="/sklep"
            className="border border-white/15 px-6 py-3.5 font-[var(--font-mono)] text-xs text-white/70 hover:border-accent hover:text-accent transition-colors tracking-[0.15em]"
          >
            KONTYNUUJ ZAKUPY
          </Link>
        </div>
      </div>
    </main>
  )
}
