import { defineConfig, devices } from '@playwright/test';
import * as path from 'path';
import * as dotenv from 'dotenv';
import { assertNotProd } from './scripts/lib/prodGuard';
import { TEST_SHIPPING_ENV } from './tests/shop/shippingEnv';

// Load local dev env first (.env.development.local — local Supabase stack, BASELINKER_MOCK=true).
// override: true ensures these win over anything already in process.env so the dev server
// started by webServer below cannot accidentally pick up prod keys from .env.local.
dotenv.config({ path: path.resolve(process.cwd(), '.env.development.local'), override: true });
assertNotProd('npx playwright test');
if (!process.env.P24_CRC_KEY) {
  throw new Error('P24_CRC_KEY must be set in .env.development.local to run shop tests (see .env.development.local.example)')
}
// Clearly fake HMAC key for the guest order-link tests (HA-2.19). Set on the runner's own
// env too, so specs sign tokens with the same value the dev server verifies with.
process.env.ORDER_LINK_SECRET = 'fake-order-link-secret-for-playwright-only'

// Port of the dev server under test. Default 3001 (CI, docs). HYDRA_TEST_PORT is a local
// override for machines where 3001 is taken (e.g. a DCS dev server on WSL); one value drives
// webServer, baseURL and SITE_URL so they cannot disagree. Re-exported to workers via env.
const PORT = process.env.HYDRA_TEST_PORT || '3001';
if (!/^\d{2,5}$/.test(PORT)) throw new Error(`HYDRA_TEST_PORT must be a port number, got "${PORT}"`);
process.env.HYDRA_TEST_PORT = PORT;

export default defineConfig({
  testDir: './tests',
  // Specs that need a webServer with different env live in their own configs.
  testIgnore: [
    '**/p24-disabled.spec.ts',
    '**/p24-no-baseurl.spec.ts',
    '**/notify-ip-api.spec.ts',   // playwright.p24-notify-ip.config.ts (HA-2.20)
    '**/bl-mock-off.spec.ts',     // playwright.bl-mock-off.config.ts  (HA-2.20)
    '**/order-link-no-secret.spec.ts', // playwright.order-link-no-secret.config.ts (HA-2.19)
    '**/verification-server/**',  // playwright.verification*.config.ts (HA-2.08)
    '**/shipping-env/**',         // playwright.shipping-env.config.ts (HA-2.02)
    '**/listing-no-service-role/**', // playwright.listing-no-service-role.config.ts (HA-2.35)
    '**/site-url/**',             // playwright.site-url.config.ts (HA-2.21)
    '**/pdp-prod/**',             // playwright.pdp-prod.config.ts (HA-2.46)
    '**/shop-prod/**',            // playwright.shop-prod.config.ts (HA-2.44)
    '**/site/prod/**',            // playwright.site-prod.config.ts (HA-3.18)
  ],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 1,
  workers: process.env.CI ? 2 : 2,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: `npm run dev -- -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 90_000,
    // Explicitly forward local Supabase vars so the Next.js dev server uses the
    // local stack even if .env.local (with prod keys) is present in the project root.
    env: {
      ...TEST_SHIPPING_ENV, // HA-2.02
      PORT,
      NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
      SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
      BASELINKER_MOCK: process.env.BASELINKER_MOCK ?? 'true',
      BASELINKER_STATUS_PAID: process.env.BASELINKER_STATUS_PAID ?? '',
      BASELINKER_STATUS_RESERVATION: '54321', // fake id, BaseLinker is mocked (HA-3.17)
      RESEND_MOCK: 'true',
      SITE_URL: `http://localhost:${PORT}`,
      ORDER_LINK_SECRET: process.env.ORDER_LINK_SECRET,
      P24_MODE: process.env.P24_MODE ?? 'mock',
      // Empty (not absent) for the same reason as P24_NOTIFY_ALLOWED_IPS: a SHOP_MODE exported in
      // the shell must not leak into the default server. Banner/verification tests have own configs (HA-2.08).
      SHOP_MODE: '',
      // HA-2.44: lets a test pick local /sklep sections with the `x-ha-shop-fixture` header.
      // Read only under `next dev` — a production build does not contain the switch.
      SHOP_TEST_FIXTURES: '1',
      // Empty (not absent): webServer env is additive over the test-runner's
      // process.env, so an explicit '' guarantees the notify IP filter is OFF
      // here and the mock-pay -> notify path keeps working (HA-2.20).
      P24_NOTIFY_ALLOWED_IPS: '',
      P24_CRC_KEY: process.env.P24_CRC_KEY,
      P24_MERCHANT_ID: process.env.P24_MERCHANT_ID ?? '',
      P24_POS_ID: process.env.P24_POS_ID ?? '',
    },
  },
});
