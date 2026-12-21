/**
 * HA-3.18 — deferred 2026-12-17 HA-3.09: a visitor who scrolled before the scripts ran gets the
 * "scrolled" header height right away, not after the next scroll (390 px, /sklep).
 */
import { test, expect } from '@playwright/test'
import * as path from 'path'
import { SHOTS, giveConsent } from './helpers'

test('390 px: scrolled before hydration → scrolled header height on mount', async ({ page }) => {
  await giveConsent(page)
  await page.setViewportSize({ width: 390, height: 844 })
  // Reference: header height after a real scroll on a hydrated page.
  await page.goto('/sklep')
  await page.waitForTimeout(2500)
  await page.evaluate(() => scrollTo({ top: 600, behavior: 'instant' }))
  await page.waitForTimeout(1200)
  const navH = () => page.locator('nav').first().evaluate((e) => Math.round(e.getBoundingClientRect().height))
  const scrolledH = await navH()
  // Now: scroll before any script runs, hold the JS back until after the scroll.
  let hold = true
  await page.route(/\/_next\/static\/chunks\/.*\.js(\?|$)/, async (r) => {
    while (hold) await new Promise((res) => setTimeout(res, 100))
    await r.continue()
  })
  await page.goto('/sklep', { waitUntil: 'commit' })
  await page.waitForSelector('nav', { state: 'attached' })
  await page.waitForFunction(() => document.documentElement.scrollHeight > 1500)
  await page.evaluate(() => scrollTo({ top: 600, behavior: 'instant' }))
  expect(await page.evaluate(() => scrollY), 'scrolled before scripts').toBeGreaterThan(60)
  hold = false
  await page.waitForLoadState('load')
  await page.waitForTimeout(2000) // hydration + 400 ms transition, no further scroll
  const y = await page.evaluate(() => scrollY)
  expect(y, 'page stayed scrolled').toBeGreaterThan(60)
  expect(await navH(), `header height after mount (scrolled = ${scrolledH})`).toBe(scrolledH)
  await page.screenshot({ path: path.join(SHOTS, 'ha-3.18-header-390.png') })
})
