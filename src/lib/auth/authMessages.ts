/**
 * Polish messages for Supabase Auth errors (HA-3.19). Screens never show `error.message`
 * from Supabase: it is English and, for some codes, says more than the customer needs.
 *
 * Neutral by design (tj 2026-12-21): nothing here may tell whether an address has an account.
 * Sign-up for a taken address and reset for an unknown one never reach this map: Supabase answers
 * them like the normal case, and the screens show the same confirmation.
 */
type AuthLikeError = { code?: string | null; status?: number | null } | null | undefined

export const MSG = {
  invalidCredentials: 'Nieprawidłowy email lub hasło',
  notConfirmed: 'Konto nie jest jeszcze aktywne. Kliknij link z wiadomości wysłanej po rejestracji albo wyślij go ponownie.',
  weakPassword: 'Hasło jest za słabe. Użyj co najmniej 8 znaków.',
  samePassword: 'Nowe hasło musi być inne niż obecne.',
  rateLimit: 'Za dużo prób w krótkim czasie. Spróbuj ponownie za kilka minut.',
  invalidEmail: 'Podaj poprawny adres e-mail.',
  sessionMissing: 'Sesja wygasła. Otwórz link z wiadomości jeszcze raz albo poproś o nowy.',
  generic: 'Coś poszło nie tak. Spróbuj ponownie za chwilę.',
} as const

export function authMessage(error: AuthLikeError): string {
  switch (error?.code) {
    case 'invalid_credentials':
      return MSG.invalidCredentials
    case 'email_not_confirmed':
      return MSG.notConfirmed
    case 'weak_password':
      return MSG.weakPassword
    case 'same_password':
      return MSG.samePassword
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return MSG.rateLimit
    case 'email_address_invalid':
    case 'validation_failed':
      return MSG.invalidEmail
    case 'session_not_found':
    case 'session_expired':
    case 'reauthentication_needed':
      return MSG.sessionMissing
  }
  if (error?.status === 429) return MSG.rateLimit
  return MSG.generic
}

/** Rate limits are per IP / per project, never per account, so showing them leaks nothing. */
export function isRateLimited(error: AuthLikeError): boolean {
  return error?.status === 429 || error?.code === 'over_email_send_rate_limit' || error?.code === 'over_request_rate_limit'
}
