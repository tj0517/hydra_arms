'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { authMessage } from '@/lib/auth/authMessages'
import { AccountAlert, AccountField, AccountHeading, smallLinkClass, submitClass } from '@/components/account/AccountField'

/**
 * HA-3.19 · set a new password. Reached from the reset e-mail: /auth/callback verifies the link and
 * signs the customer in, so this page (protected by the middleware) changes the password of that
 * session. Afterwards the customer stays signed in and lands on /konto (tj 2026-12-21).
 */
export default function NewPasswordPage() {
  const router = useRouter()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (password.length < 8) {
      setError('Hasło musi mieć co najmniej 8 znaków')
      return
    }
    if (password !== confirm) {
      setError('Hasła nie są identyczne')
      return
    }
    setLoading(true)
    const supabase = createClient()
    const { error } = await supabase.auth.updateUser({ password })
    if (error) {
      setError(authMessage(error))
      setLoading(false)
      return
    }
    router.push('/konto?haslo=zmienione')
    router.refresh()
  }

  return (
    <main className="min-h-screen pt-32 pb-20 px-6">
      <div className="max-w-md mx-auto">
        <AccountHeading title="Ustaw nowe hasło" />

        {error && <AccountAlert text={error} />}

        <form onSubmit={handleSubmit} className="space-y-5">
          <AccountField label="Nowe hasło" type="password" value={password} onChange={setPassword} required autoComplete="new-password" />
          <AccountField label="Potwierdź nowe hasło" type="password" value={confirm} onChange={setConfirm} required autoComplete="new-password" />
          <button type="submit" disabled={loading} className={submitClass}>
            {loading ? 'ZAPISYWANIE...' : 'ZAPISZ HASŁO'}
          </button>
        </form>

        <div className="mt-8 pt-6 border-t border-white/10">
          <Link href="/konto" className={smallLinkClass}>
            ← Wróć do konta
          </Link>
        </div>
      </div>
    </main>
  )
}
