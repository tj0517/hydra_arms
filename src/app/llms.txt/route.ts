import { buildLlmsTxt, type LlmsTxtData } from '@/lib/llmsTxt'
import { siteUrl } from '@/lib/siteUrl'
import { sanityFetch } from '@/sanity/client'
import {
  homePageQuery,
  latestBlogQuery,
  latestNewsQuery,
  oNasPageQuery,
  siteSettingsQuery,
  uslugiPageQuery,
  wspolpracaPageQuery,
} from '@/sanity/queries'

// Route handlers are not cached by default; prerender and refresh like the sitemap (HA-3.10).
export const dynamic = 'force-static'
export const revalidate = 60

/** A failed query becomes null: its section falls back to the default text, the rest still renders. */
async function fetchOrNull<T>(query: string): Promise<T | null> {
  try {
    return await sanityFetch<T>({ query })
  } catch (error) {
    console.error('[llms.txt] Sanity query failed:', error instanceof Error ? error.message : error)
    return null
  }
}

export async function GET() {
  const [settings, home, oNas, uslugi, wspolpraca, news, blog] = await Promise.all([
    fetchOrNull<NonNullable<LlmsTxtData['settings']>>(siteSettingsQuery),
    fetchOrNull<{ aboutText?: string }>(homePageQuery),
    fetchOrNull<{ introText?: string }>(oNasPageQuery),
    fetchOrNull<{ introText?: string }>(uslugiPageQuery),
    fetchOrNull<{ introText?: string }>(wspolpracaPageQuery),
    fetchOrNull<unknown[]>(latestNewsQuery),
    fetchOrNull<unknown[]>(latestBlogQuery),
  ])

  const body = buildLlmsTxt({
    baseUrl: siteUrl(),
    settings,
    aboutText: home?.aboutText,
    oNasIntro: oNas?.introText,
    uslugiIntro: uslugi?.introText,
    wspolpracaIntro: wspolpraca?.introText,
    hasNews: !!news?.length,
    hasBlog: !!blog?.length,
  })

  return new Response(body, { headers: { 'content-type': 'text/plain; charset=utf-8' } })
}
