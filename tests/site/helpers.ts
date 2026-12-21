/**
 * Shared helpers for the site specs (HA-3.18). The overflow check is the audit's `overflow()`
 * (HA-3.13, lib.mjs) unchanged, so a pass here means the same as an "OK" cell in the audit matrix.
 */
import type { Page } from '@playwright/test'
import * as fs from 'fs'
import * as path from 'path'

export const SHOTS = path.resolve(process.cwd(), '.playwright-mcp')
fs.mkdirSync(SHOTS, { recursive: true })

/** Widths of the audit matrix (HA-3.13). */
export const WIDTHS = [320, 360, 375, 390, 414, 768, 820, 1024, 1239, 1240, 1280, 1440, 1920]

/** Company pages + seed shop pages (local stack, no Sanity). */
export const PAGES: [string, string][] = [
  ['home', '/'], ['uslugi', '/uslugi'], ['o-nas', '/o-nas'], ['wspolpraca', '/wspolpraca'],
  ['kontakt', '/kontakt'], ['blog', '/blog'], ['aktualnosci', '/aktualnosci'],
  ['regulamin', '/regulamin'], ['regulamin-uslug', '/regulamin-uslug'],
  ['polityka-cookies', '/polityka-cookies'], ['polityka-jakosci', '/polityka-jakosci'],
  ['polityka-prywatnosci', '/polityka-prywatnosci'], ['polityka-wsk', '/polityka-wsk'],
  ['login', '/konto/login'], ['rejestracja', '/konto/rejestracja'],
  ['sklep', '/sklep'], ['sklep-kategoria', '/sklep?cat=1003'], ['szukaj-pusto', '/sklep?q=zzzzqqq'],
  ['produkt-wysylka', '/sklep/309001'], ['produkt-sekcja-01', '/sklep/312001'],
  ['produkt-pozwolenie', '/sklep/315005'], ['produkt-wariant', '/sklep/315002'],
  ['grupa', '/sklep/grupa/wiatrowka-test-mix'], ['koszyk-pusty', '/sklep/zamowienie'],
  ['moje-zamowienia', '/sklep/moje-zamowienia'], ['404', '/nie-ma-takiej'],
]

/** Consent stored the way the banner stores it; nothing else is faked. */
export async function giveConsent(page: Page) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('hydra_cookie_consent', JSON.stringify({ necessary: true, analytics: true, marketing: true }))
    } catch {}
  })
}

/** Wait until the desktop loading screen (company pages, ≥ 768 px) is gone. */
export async function waitLoader(page: Page) {
  await page.waitForFunction(() => {
    const e = document.querySelector('.ls')
    return !e || getComputedStyle(e).display === 'none' || getComputedStyle(e).opacity === '0'
  }, null, { timeout: 15_000 }).catch(() => {})
}

/** Scroll through the page so scroll-triggered sections render, then back to the top. */
export async function scrollThrough(page: Page) {
  const H = await page.evaluate(() => document.documentElement.scrollHeight)
  const h = await page.evaluate(() => innerHeight)
  for (let y = 0, i = 0; y < H && i < 14; y += Math.max(h * 0.8, H / 14), i++) {
    await page.evaluate((y) => scrollTo({ top: y, behavior: 'instant' }), y)
    await page.waitForTimeout(110)
  }
  await page.waitForTimeout(500)
}

/** The audit's overflow() (HA-3.13 lib.mjs), verbatim. */
export const overflow = (p: Page) => p.evaluate(() => {
  const d = document.documentElement, cw = d.clientWidth
  const sw = Math.max(d.scrollWidth, document.body.scrollWidth)
  const vis = (e: Element) => {
    for (let x: Element | null = e; x && x !== d; x = x.parentElement) {
      const s = getComputedStyle(x)
      if (s.position === 'fixed') return true
      if (x !== e && /(hidden|clip|auto|scroll)/.test(s.overflowX) && x !== document.body) return false
    }
    return true
  }
  const off: string[] = []
  if (sw > cw) for (const e of document.querySelectorAll('body *')) {
    const r = e.getBoundingClientRect()
    const cn = (e as HTMLElement).className as unknown as { baseVal?: string } | string
    if (r.width && r.right > cw + 1 && vis(e) && getComputedStyle(e).position !== 'fixed')
      off.push(`${e.tagName.toLowerCase()}.${String(typeof cn === 'object' ? cn?.baseVal : cn).slice(0, 50)} r=${Math.round(r.right)}`)
  }
  return { cw, sw, over: sw > cw, off: off.slice(0, 5) }
})

/** Smallest computed font-size of visible text on the page (elements with own text). */
export const minFontSize = (p: Page) => p.evaluate(() => {
  const vis = (e: Element) => {
    const r = e.getBoundingClientRect(), s = getComputedStyle(e)
    // inert = closed mobile menu / cart drawer; off-screen = translated out of the viewport
    return r.width > 1 && r.height > 1 && r.right > 0 && r.left < innerWidth && s.visibility !== 'hidden'
      && +s.opacity > 0.05 && !e.closest('[inert]')
  }
  let min = 99, sample = ''
  for (const e of document.querySelectorAll('body *')) {
    if (/^(SCRIPT|STYLE|NOSCRIPT|OPTION)$/.test(e.tagName)) continue
    if (![...e.childNodes].some((x) => x.nodeType === 3 && x.textContent!.trim())) continue
    if (!vis(e)) continue
    const z = parseFloat(getComputedStyle(e).fontSize)
    if (z < min) { min = z; sample = (e.textContent || '').trim().slice(0, 40) }
  }
  return { min, sample }
})
