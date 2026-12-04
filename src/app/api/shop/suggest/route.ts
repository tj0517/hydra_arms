import { NextRequest, NextResponse } from 'next/server'
import { loadListing, type SearchParamsRecord } from '@/lib/shop/listing'
import { getClientIp, rateLimit } from '@/lib/rateLimit'
import {
  SUGGEST_LIMIT,
  SUGGEST_LISTING_KEYS,
  SUGGEST_Q_MAX,
  SUGGEST_Q_MIN,
  toSuggestion,
  type SuggestResponse,
} from '@/lib/shop/suggest'

/**
 * GET /api/shop/suggest?q=<2–100 chars>[&cat&stock&min&max&sort&marka&dostawa&spec…] (HA-2.44)
 *
 * Up to 6 products for the search dropdowns. The same loadListing() as /sklep — same
 * shop_listing() RPC, same validation of every listing parameter, same cache entries —
 * always page 1. Other query keys are ignored. Output is whitelisted in toSuggestion().
 */
export async function GET(req: NextRequest) {
  const limit = rateLimit(`suggest:${getClientIp(req)}`, 120, 60_000)
  if (!limit.ok) {
    return NextResponse.json(
      { error: 'Too many requests' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } },
    )
  }

  const sp = req.nextUrl.searchParams
  const q = (sp.get('q') ?? '').trim()
  if (q.length < SUGGEST_Q_MIN || q.length > SUGGEST_Q_MAX) {
    return NextResponse.json(
      { error: `q must be ${SUGGEST_Q_MIN}–${SUGGEST_Q_MAX} characters` },
      { status: 400 },
    )
  }

  const record: SearchParamsRecord = { q }
  for (const key of SUGGEST_LISTING_KEYS) {
    const v = sp.get(key)
    if (v !== null) record[key] = v
  }
  const specs = sp.getAll('spec')
  if (specs.length > 0) record.spec = specs

  try {
    const { listing } = await loadListing(record)
    const body: SuggestResponse = {
      total: listing.total,
      items: listing.items.slice(0, SUGGEST_LIMIT).map(toSuggestion),
    }
    return NextResponse.json(body)
  } catch {
    // No user input in the log line beyond its length.
    console.error(`[suggest] listing failed (q length ${q.length})`)
    return NextResponse.json({ error: 'Suggestions unavailable' }, { status: 500 })
  }
}
