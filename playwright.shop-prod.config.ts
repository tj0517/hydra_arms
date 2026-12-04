/**
 * Playwright config for /sklep on a PRODUCTION build (HA-2.44).
 *
 * - A filter click on the listing must stay an in-page transition and keep the product area
 *   in view (decision tj 2026-12-01: the prod "jump to top" was a tab opened before a deploy).
 * - The dev-only section fixture switch (HA-2.44) must not exist in a production build:
 *   the server below even gets SHOP_TEST_FIXTURES=1, and the header still does nothing.
 *
 * `next build` + `next start` (port 3108). The build overwrites .next/ (not .next/dev).
 * Run with: npm run test:shop-prod
 */
import { defineConfig, devices } from '@playwright/test'
import * as path from 'path'
import * as dotenv from 'dotenv'
import { assertNotProd } from './scripts/lib/prodGuard'
import { TEST_SHIPPING_ENV } from './tests/shop/shippingEnv'

dotenv.config({ path: path.resolve(process.cwd(), '.env.development.local'), override: true })
assertNotProd('npx playwright test --config playwright.shop-prod.config.ts')

const PORT = '3108'

export default defineConfig({
  testDir: './tests/shop/shop-prod',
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
      BASELINKER_STATUS_PAID: '',
      RESEND_MOCK: 'true',
      SITE_URL: `http://localhost:${PORT}`,
      SHOP_MODE: '',
      P24_MODE: 'mock',
      P24_CRC_KEY: process.env.P24_CRC_KEY ?? 'mock-crc-key-dev',
      P24_MERCHANT_ID: process.env.P24_MERCHANT_ID ?? '',
      P24_POS_ID: process.env.P24_POS_ID ?? '',
      P24_NOTIFY_ALLOWED_IPS: '',
      // Deliberately ON: a production build must ignore it (the switch is compiled out).
      SHOP_TEST_FIXTURES: '1',
    },
  },
})
