import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { ORDER_SESSION_COOKIE, parseOrderSessions } from '@/lib/shop/orderSession'
import { safeNext } from '@/lib/auth/safeNext'

/**
 * Landing point of every account e-mail link (HA-3.19).
 *
 * - `token_hash` + `type` (email | recovery): links from the shop's own templates
 *   (supabase/templates/*.html). Verified here, so the link works on any device — no PKCE cookie.
 * - `code`: PKCE code exchange (links built by Supabase from `redirect_to`), kept as before.
 *
 * `next` is only ever a path inside /konto (safeNext). A link that is used, expired or tampered
 * with lands on /konto/link-wygasl, which explains it and offers a new one.
 */
const OTP_TYPES = new Set(['email', 'signup', 'recovery'])

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const tokenHash = searchParams.get('token_hash')
  const type = searchParams.get('type')
  const next = safeNext(searchParams.get('next'))
  const kind = type === 'recovery' || next === '/konto/nowe-haslo' ? 'haslo' : 'aktywacja'

  const cookieStore = await cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return cookieStore.getAll() },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          )
        },
      },
    }
  )

  let ok = false
  if (tokenHash && type && OTP_TYPES.has(type) && tokenHash.length <= 200) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: type as 'email' | 'signup' | 'recovery',
    })
    ok = !error
  } else if (code && code.length <= 200) {
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    ok = !error
  }

  if (!ok) {
    return NextResponse.redirect(`${origin}/konto/link-wygasl?rodzaj=${kind}`)
  }

  // Claim guest orders placed before this account existed. The link itself proves the address.
  const { data: { user } } = await supabase.auth.getUser()
  if (user) {
    const admin = createAdminClient()
    const tokens = parseOrderSessions(cookieStore.get(ORDER_SESSION_COOKIE)?.value)

    if (tokens.length > 0) {
      await admin.from('orders').update({ user_id: user.id })
        .in('session_id', tokens).is('user_id', null)
    }
    if (user.email && user.email_confirmed_at) {
      await admin.from('orders').update({ user_id: user.id })
        .filter('shipping_address->>email', 'eq', user.email).is('user_id', null)
    }
  }
  return NextResponse.redirect(`${origin}${next}`)
}
