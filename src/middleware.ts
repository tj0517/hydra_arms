import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { DEFAULT_NEXT, safeNext } from '@/lib/auth/safeNext'

const AUTH_PAGES = new Set(['/konto/login', '/konto/rejestracja', '/konto/nie-pamietam-hasla'])
/** Open to everyone, signed in or not (HA-3.19): an e-mail link may be opened in either state. */
const PUBLIC_PAGES = new Set(['/konto/link-wygasl'])

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()

  const { pathname } = request.nextUrl
  // Signed-in users are sent away from these; everyone may open them.
  const isAuthPage = AUTH_PAGES.has(pathname)
  const isProtected = pathname.startsWith('/konto') && !isAuthPage && !PUBLIC_PAGES.has(pathname)

  if (isProtected && !user) {
    // HA-3.19: remember where the customer was going; the sign-in page returns there (safeNext).
    const url = request.nextUrl.clone()
    url.pathname = '/konto/login'
    url.search = ''
    const next = safeNext(pathname)
    if (next !== DEFAULT_NEXT) url.searchParams.set('next', next)
    return NextResponse.redirect(url)
  }

  if (isAuthPage && user) {
    const url = request.nextUrl.clone()
    url.pathname = '/konto'
    return NextResponse.redirect(url)
  }

  return supabaseResponse
}

export const config = {
  matcher: ['/konto/:path*'],
}
