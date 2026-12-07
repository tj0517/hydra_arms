/**
 * xml-integration/feed-url.ts — a feed URL that is safe to print (HA-2.47).
 *
 * Supplier feeds carry their credential in the URL: Sharg as `?token=…`, Spechurt since
 * 2026-12 in the path (`https://feed.spechurt.eu/key/<key>`). The old logging rule
 * `url.split('?')[0]` only covered the query string. Use feedUrlForLog() wherever a feed URL
 * is printed or put into an error message; never print `config.xml_url` directly.
 */

/**
 * The URL without its query string, fragment and `user:password@`, with every
 * `/key/<value>` path segment shown as `/key/<hidden>`.
 */
export function feedUrlForLog(url: string): string {
  return url
    .split(/[?#]/)[0]
    .replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/@]*@/i, '$1')
    .replace(/\/(key)\/[^/]+/gi, '/$1/<hidden>');
}
