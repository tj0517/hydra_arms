/**
 * Footer on a PRODUCTION build (HA-3.18, audit 26): the P24 payment-marks placeholder frame does
 * not render, the "[ REALIZACJA ... ]" credit line is unchanged. Same pattern as
 * playwright.pdp-prod.config.ts (`next build` + `next start`), but on HYDRA_TEST_PORT so it fits a
 * pipeline lane. The build overwrites .next/ (not .next/dev, which the dev server uses).
 *
 * Run with: npm run test:site-prod
 */
import { defineConfig, devices } from '@playwright/test'
import * as path from 'path'
import * as dotenv from 'dotenv'
import { assertNotProd } from './scripts/lib/prodGuard'
import { TEST_SHIPPING_ENV } from './tests/shop/shippingEnv'

dotenv.config({ path: path.resolve(process.cwd(), '.env.development.local'), override: true })
assertNotProd('npx playwright test --config playwright.site-prod.config.ts')

const PORT = process.env.HYDRA_TEST_PORT || '3010'
if (!/^\d{2,5}$/.test(PORT)) throw new Error(`HYDRA_TEST_PORT must be a port number, got "${PORT}"`)

export default defineConfig({
  testDir: './tests/site/prod',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}` },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npx next build && npx next start -p ${PORT}`,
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
      RESEND_MOCK: 'true',
      SITE_URL: `http://localhost:${PORT}`,
      SHOP_MODE: '', // unset → dev mode; on a production build that means no placeholder
      P24_MODE: 'mock',
      P24_CRC_KEY: process.env.P24_CRC_KEY ?? 'mock-crc-key-dev',
    },
  },
})
