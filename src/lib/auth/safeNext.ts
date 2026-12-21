/**
 * Return path after sign-in or an e-mail link (HA-3.19).
 *
 * Only a relative path inside the account area is accepted: `/konto` or `/konto/…` made of
 * letters, digits, `-`, `_` and `/`. Anything else (absolute URL, `//host`, `/\host`, `@host`,
 * a query, a fragment, `..`, encoded characters) falls back to `/konto`. The callback builds the
 * redirect as `${origin}${next}`, so a value that is not a plain path could leave the shop.
 *
 * Used on the server (auth callback, middleware) and in the browser (sign-in page).
 */
export const DEFAULT_NEXT = '/konto'

const ALLOWED = /^\/konto(?:\/[A-Za-z0-9_-]+)*\/?$/

export function safeNext(raw: string | null | undefined): string {
  if (typeof raw !== 'string' || raw.length > 200) return DEFAULT_NEXT
  return ALLOWED.test(raw) ? raw : DEFAULT_NEXT
}
