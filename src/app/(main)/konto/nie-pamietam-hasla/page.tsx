'use client'

import { useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { isRateLimited, MSG } from '@/lib/auth/authMessages'
import { AccountAlert, AccountField, AccountHeading, smallLinkClass, submitClass } from '@/components/account/AccountField'

/**
 * HA-3.19 · "Nie pamiętam hasła". The confirmation is the same for every address (tj 2026-12-21):
 * Supabase sends nothing to an address without an account and answers like the normal case, and
 * any other failure is shown the same way too, so the screen never tells whether an account exists.
 * Only a rate limit (per IP / project, not per account) gets its own message.
 */
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [sentTo, setSentTo] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    const address = email.trim()
    const supabase = createClient()
    const { error } = await supabase.auth.resetPasswordForEmail(address)
    setLoading(false)
    if (isRateLimited(error)) {
      setError(MSG.rateLimit)
      return
    }
    setSentTo(address)
  }

  if (sentTo) {
    return (
      <main className="min-h-screen pt-32 pb-20 px-6">
        <div className="max-w-md mx-auto space-y-6">
          <p className="font-[var(--font-mono)] text-[10px] text-text-dim tracking-[0.3em] uppercase">
            Reset hasła
          </p>
          <h1 className="text-2xl font-bold text-white">Sprawdź email</h1>
          <p className="text-sm text-text-dim leading-relaxed">
            Wysłaliśmy link do ustawienia nowego hasła na adres{' '}
            <span className="text-white">{sentTo}</span>.
          </p>
          <Link href="/konto/login" className="inline-block font-[var(--font-mono)] text-[10px] text-accent hover:text-white transition-colors tracking-wider">
            ← Wróć do logowania
          </Link>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen pt-32 pb-20 px-6">
      <div className="max-w-md mx-auto">
        <AccountHeading title="Nie pamiętam hasła" />
        <p className="text-sm text-text-dim leading-relaxed mb-8">
          Podaj adres e-mail konta. Wyślemy link do ustawienia nowego hasła.
        </p>

        {error && <AccountAlert text={error} />}

        <form onSubmit={handleSubmit} className="space-y-5">
          <AccountField label="Email" type="email" value={email} onChange={setEmail} required autoComplete="email" />
          <button type="submit" disabled={loading} className={submitClass}>
            {loading ? 'WYSYŁANIE...' : 'WYŚLIJ LINK'}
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
