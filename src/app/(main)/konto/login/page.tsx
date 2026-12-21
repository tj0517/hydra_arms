'use client'

import { Suspense, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import Link from 'next/link'
import { safeNext } from '@/lib/auth/safeNext'
import { authMessage, isRateLimited, MSG } from '@/lib/auth/authMessages'
import { AccountField, AccountHeading, AccountNotice, smallLinkClass, submitClass } from '@/components/account/AccountField'

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  )
}

function LoginForm() {
  const router = useRouter()
  // HA-3.19: return where the customer was going (middleware sets ?next=), only inside /konto.
  const next = safeNext(useSearchParams().get('next'))
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [unconfirmed, setUnconfirmed] = useState(false)
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    setNotice('')
    setUnconfirmed(false)

    const supabase = createClient()
    const { error } = await supabase.auth.signInWithPassword({ email, password })

    if (error) {
      setError(authMessage(error))
      setUnconfirmed(error.code === 'email_not_confirmed')
      setLoading(false)
      return
    }

    // Claim any guest orders placed with this email before the account existed
    await fetch('/api/shop/orders/claim', { method: 'POST' }).catch(() => {})

    router.push(next)
    router.refresh()
  }

  // Shown only after a correct password for an account that is not active yet.
  async function resendActivation() {
    setLoading(true)
    const supabase = createClient()
    const { error } = await supabase.auth.resend({ type: 'signup', email })
    setLoading(false)
    if (isRateLimited(error)) {
      setError(MSG.rateLimit)
      return
    }
    setError('')
    setUnconfirmed(false)
    setNotice(`Wysłaliśmy link aktywacyjny na adres ${email}.`)
  }

  return (
    <main className="min-h-screen pt-32 pb-20 px-6">
      <div className="max-w-md mx-auto">
        <AccountHeading title="Logowanie" />

        {error && (
          <div role="alert" className="mb-6 border border-red-500/30 bg-red-500/5 px-5 py-4 space-y-3">
            <p className="font-[var(--font-mono)] text-xs text-red-300">{error}</p>
            {unconfirmed && (
              <button
                type="button"
                onClick={resendActivation}
                disabled={loading}
                className="font-[var(--font-mono)] text-[10px] text-accent hover:text-white transition-colors tracking-wider disabled:opacity-40"
              >
                Wyślij link aktywacyjny ponownie →
              </button>
            )}
          </div>
        )}

        {notice && <AccountNotice text={notice} />}

        <form onSubmit={handleSubmit} className="space-y-5">
          <AccountField label="Email" type="email" value={email} onChange={setEmail} required autoComplete="email" />
          <AccountField label="Hasło" type="password" value={password} onChange={setPassword} required autoComplete="current-password" />

          <button type="submit" disabled={loading} className={submitClass}>
            {loading ? 'LOGOWANIE...' : 'ZALOGUJ SIĘ'}
          </button>
        </form>

        <div className="mt-8 pt-6 border-t border-white/10 flex flex-col gap-3">
          <Link href="/konto/nie-pamietam-hasla" className={smallLinkClass}>
            Nie pamiętam hasła →
          </Link>
          <Link href="/konto/rejestracja" className={smallLinkClass}>
            Nie masz konta? Zarejestruj się →
          </Link>
        </div>
      </div>
    </main>
  )
}
