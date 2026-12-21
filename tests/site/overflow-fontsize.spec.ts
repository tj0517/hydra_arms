/**
 * HA-3.18 — audit 12, 23, 29, 30: no horizontal scroll, no text under 12 px and no .webm 404
 * on company pages + seed shop pages × the 13 audit widths (local stack).
 * Writes the per-page summary to .playwright-mcp/ha-3.18-matrix-local.json.
 */
import { test, expect } from '@playwright/test'
import * as fs from 'fs'
import * as path from 'path'
import { PAGES, WIDTHS, SHOTS, giveConsent, waitLoader, scrollThrough, overflow, minFontSize } from './helpers'

test.describe.configure({ mode: 'parallel' })
test.setTimeout(240_000)

const OUT = path.join(SHOTS, 'ha-3.18-matrix-local.jsonl')

for (const [name, url] of PAGES) {
  test(`${name}: no overflow, text ≥ 12 px, no .webm 404 at 13 widths`, async ({ page }) => {
    await giveConsent(page)
    const webm404: string[] = []
    page.on('response', (r) => { if (r.status() === 404 && /\.webm/.test(r.url())) webm404.push(r.url()) })
    const rows: { w: number; over: boolean; sw: number; off: string[]; min: number; sample: string }[] = []
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: w < 768 ? 812 : 900 })
      await page.goto(url, { waitUntil: 'load' })
      await waitLoader(page)
      await page.waitForTimeout(800)
      await scrollThrough(page)
      const o = await overflow(page)
      const f = await minFontSize(page)
      rows.push({ w, over: o.over, sw: o.sw, off: o.off, min: f.min, sample: f.sample })
    }
    fs.appendFileSync(OUT, JSON.stringify({ name, url, rows, webm404 }) + '\n')
    const bad = rows.filter((r) => r.over).map((r) => `${r.w}px sw=${r.sw} ${r.off.join(' | ')}`)
    const small = rows.filter((r) => r.min < 12).map((r) => `${r.w}px ${r.min}px "${r.sample}"`)
    expect.soft(bad, 'horizontal scroll').toEqual([])
    expect.soft(small, 'text under 12 px').toEqual([])
    expect(webm404, '.webm 404').toEqual([])
  })
}
