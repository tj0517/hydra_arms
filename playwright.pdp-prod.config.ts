/**
 * Playwright config for the product page on a PRODUCTION build (HA-2.46).
 *
 * Every /sklep/<id> returned 500 on Vercel: the description cleaner loaded jsdom on the
 * server (ERR_REQUIRE_ESM in jsdom → html-encoding-sniffer → @exodus/bytes). `next dev`
 * hides that, so this config runs `next build` + `next start`.
 *
 * Two variants (decision tj D1 2026-11-30), picked by PDP_PROD_VARIANT:
 *   normal          — plain `next start`
 *   no-require-esm  — `next start` with NODE_OPTIONS=--no-experimental-require-module, the
 *                     setting under which a local build reproduces the production error
 *                     exactly (local Node 22.23 otherwise loads jsdom fine and returns 200)
 * The build overwrites .next/ (not .next/dev, which the dev server uses).
 *
 * Run with: npm run test:pdp-prod   (both variants, one after the other)
 */
import { defineConfig, devices } from '@playwright/test'
import * as path from 'path'
import * as dotenv from 'dotenv'
import { assertNotProd } from './scripts/lib/prodGuard'
import { TEST_SHIPPING_ENV } from './tests/shop/shippingEnv'

// Load local Supabase keys (never override with prod secrets)
dotenv.config({ path: path.resolve(process.cwd(), '.env.development.local'), override: true })
assertNotProd('npx playwright test --config playwright.pdp-prod.config.ts')

const VARIANT = process.env.PDP_PROD_VARIANT || 'normal'
if (VARIANT !== 'normal' && VARIANT !== 'no-require-esm') {
  throw new Error(`PDP_PROD_VARIANT must be "normal" or "no-require-esm", got "${VARIANT}"`)
}
process.env.PDP_PROD_VARIANT = VARIANT
const PORT = '3009'
const START_ENV = VARIANT === 'no-require-esm' ? 'NODE_OPTIONS=--no-experimental-require-module ' : ''

export default defineConfig({
  testDir: './tests/shop/pdp-prod',
  testMatch: 'pdp-prod.spec.ts',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    // NODE_OPTIONS only on `next start`: the setting is about the runtime, not the build.
    command: `npx next build && ${START_ENV}npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 600_000,
    env: {
      ...TEST_SHIPPING_ENV,
      PORT,
      NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
      SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
      BASELINKER_MOCK: 'true',
      BASELINKER_STATUS_PAID: '',
      RESEND_MOCK: 'true',
      SITE_URL: `http://localhost:${PORT}`,
      SHOP_MODE: '',
      P24_MODE: 'mock',
      P24_CRC_KEY: process.env.P24_CRC_KEY ?? 'mock-crc-key-dev',
      P24_MERCHANT_ID: process.env.P24_MERCHANT_ID ?? '',
      P24_POS_ID: process.env.P24_POS_ID ?? '',
      P24_NOTIFY_ALLOWED_IPS: '',
    },
  },
})
