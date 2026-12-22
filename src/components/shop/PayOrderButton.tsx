'use client'

import { useEffect, useState } from 'react'

/**
 * „Zapłać” for an unpaid order (HA-3.17): the order page, the account and the e-mail status page.
 * The server decides whether there is anything to pay — it asks P24 about the earlier attempts
 * first. When there is not (409), the customer goes to the order page, which shows the real state.
 */
export default function PayOrderButton({ orderId, token = null }: { orderId: string; token?: string | null }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // Browser "back" from P24 may restore this page as it was left: button stuck on "redirecting".
  useEffect(() => {
    const onPageShow = (e: PageTransitionEvent) => { if (e.persisted) setBusy(false) }
    window.addEventListener('pageshow', onPageShow)
    return () => window.removeEventListener('pageshow', onPageShow)
  }, [])

  const pay = async () => {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/shop/payments/p24/register', {
        method: 'POST',
        // Must match ORDER_TOKEN_HEADER in src/lib/shop/orderLink.ts (server-only).
        headers: { 'Content-Type': 'application/json', ...(token ? { 'x-order-token': token } : {}) },
        body: JSON.stringify({ orderId }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.payment_url) {
        window.location.assign(data.payment_url)
        return
      }
      if (res.status === 409) {
        const orderPage = `/sklep/zamowienie/${orderId}${token ? `?t=${encodeURIComponent(token)}` : ''}`
        // On the order page itself this is the same address, so assign() loads it again.
        window.location.assign(orderPage)
        return
      }
      setError(typeof data.error === 'string' ? data.error : 'Nie udało się rozpocząć płatności. Spróbuj ponownie za chwilę.')
    } catch {
      setError('Brak połączenia z serwerem. Spróbuj ponownie.')
    }
    setBusy(false)
  }

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={pay}
        disabled={busy}
        className="w-full py-4 bg-accent text-black font-mono text-xs tracking-[0.2em] uppercase hover:bg-accent/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {busy ? 'PRZEKIEROWANIE...' : 'Zapłać'}
      </button>
      {error && <p role="alert" data-testid="pay-error" className="text-sm text-red-300 text-center">{error}</p>}
    </div>
  )
}
