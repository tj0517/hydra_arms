'use client'

import { Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { isRateLimited, MSG } from '@/lib/auth/authMessages'
import { AccountAlert, AccountField, AccountHeading, AccountNotice, smallLinkClass, submitClass } from '@/components/account/AccountField'

/**
 * HA-3.19 · where /auth/callback sends a link that is used, expired or tampered with.
 * `rodzaj` says which link it was (aktywacja | haslo), so "send again" sends the same kind.
 * The confirmation after sending is the same text as on sign-up / "Nie pamiętam hasła", for every
 * address (tj 2026-12-21): this page tells nothing about whether an account exists.
 */
export default function LinkExpiredPage() {
  return (
    <Suspense>
      <LinkExpired />
    </Suspense>
  )
}

function LinkExpired() {
  const kind = useSearchParams().get('rodzaj') === 'haslo' ? 'haslo' : 'aktywacja'
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setNotice('')
    setLoading(true)
    const address = email.trim()
    const supabase = createClient()
    const { error } = kind === 'haslo'
      ? await supabase.auth.resetPasswordForEmail(address)
      : await supabase.auth.resend({ type: 'signup', email: address })
    setLoading(false)
    if (isRateLimited(error)) {
      setError(MSG.rateLimit)
      return
    }
    setNotice(kind === 'haslo'
      ? `Wysłaliśmy link do ustawienia nowego hasła na adres ${address}.`
      : `Wysłaliśmy link aktywacyjny na adres ${address}.`)
  }

  return (
    <main className="min-h-screen pt-32 pb-20 px-6">
      <div className="max-w-md mx-auto">
        <AccountHeading title="Link wygasł lub został już użyty" />
        <p className="text-sm text-text-dim leading-relaxed mb-8">
          Linki z wiadomości są jednorazowe i ważne przez godzinę.{' '}
          {kind === 'haslo'
            ? 'Podaj adres e-mail konta, a wyślemy nowy link do ustawienia hasła.'
            : 'Podaj adres e-mail, a wyślemy nowy link aktywacyjny.'}
        </p>

        {error && <AccountAlert text={error} />}
        {notice && <AccountNotice text={notice} />}

        <form onSubmit={handleSubmit} className="space-y-5">
          <AccountField label="Email" type="email" value={email} onChange={setEmail} required autoComplete="email" />
          <button type="submit" disabled={loading} className={submitClass}>
            {loading ? 'WYSYŁANIE...' : 'WYŚLIJ PONOWNIE'}
          </button>
        </form>

        <div className="mt-8 pt-6 border-t border-white/10">
          <Link href="/konto/login" className={smallLinkClass}>
            ← Wróć do logowania
          </Link>
        </div>
      </div>
    </main>
  )
}
