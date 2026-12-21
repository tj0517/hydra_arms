'use server'

import { createClient } from '@/lib/supabase/server'
import { authMessage, MSG } from '@/lib/auth/authMessages'

export type ProfileResult = { ok: boolean; text: string }

const MAX_NAME = 60
// Control characters and angle brackets are never part of a name.
const FORBIDDEN = /[\u0000-\u001f\u007f<>]/

function cleanName(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const v = value.trim()
  if (v.length > MAX_NAME || FORBIDDEN.test(v)) return null
  return v
}

/**
 * HA-3.19 · saves first/last name on the server: the session is read from the request cookies,
 * so only the signed-in customer's own account can change, and input is checked here, not only
 * in the browser.
 */
export async function saveProfile(input: { firstName: unknown; lastName: unknown }): Promise<ProfileResult> {
  const firstName = cleanName(input?.firstName)
  const lastName = cleanName(input?.lastName)
  if (firstName === null || lastName === null) {
    return { ok: false, text: `Imię i nazwisko mogą mieć najwyżej ${MAX_NAME} znaków, bez znaków specjalnych.` }
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, text: MSG.sessionMissing }

  const { error } = await supabase.auth.updateUser({ data: { first_name: firstName, last_name: lastName } })
  if (error) return { ok: false, text: authMessage(error) }
  return { ok: true, text: 'Dane zostały zaktualizowane' }
}
