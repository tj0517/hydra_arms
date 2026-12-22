// Body of P24's POST /transaction/register — pure, so the payment methods can be unit-tested (HA-3.17).

/**
 * `channel` is a sum of bits (P24 REST docs 1.0.18, read 2026-12-21):
 *   1 cards + Apple Pay + Google Pay · 2 bank transfers · 4 traditional transfer · 16 all methods ·
 *   32 advance payment · 64 pay-by-link only · 128 instalments · 256 wallets · 4096 cards ·
 *   8192 BLIK · 16384 all except BLIK · 131072 Google Pay · 262144 Apple Pay
 * No traditional transfer (tj 2026-12-21): it takes days, and until then the shop cannot tell it
 * from a payment that was given up. 16 and 16384 would bring it back, so they are never set.
 */
export const P24_CHANNEL = 1 + 2 + 256 + 4096 + 8192

export interface RegisterBodyInput {
  merchantId: number
  posId: number
  sessionId: string
  amount: number
  currency: string
  description: string
  email: string
  urlReturn: string
  urlStatus: string
  sign: string
}

export function buildRegisterBody(input: RegisterBodyInput) {
  return { ...input, country: 'PL', language: 'pl', channel: P24_CHANNEL }
}
