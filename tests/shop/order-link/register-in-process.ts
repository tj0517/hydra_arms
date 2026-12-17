/**
 * Helper process for payment-return.spec.ts: registers a payment with the real server code, in an
 * environment the test chooses (the shared dev server always has ORDER_LINK_SECRET).
 * Run with `--conditions=react-server`, which is what makes `server-only` importable.
 */
import { assertNotProd } from '../../../scripts/lib/prodGuard'
import { registerPayment } from '../../../src/lib/shop/registerPayment'

assertNotProd('register-in-process')
registerPayment(process.argv[2], { baseUrl: process.argv[3], email: 'test@example.com' }).then(
  ({ paymentUrl }) => { console.log(JSON.stringify({ paymentUrl })) },
  err => { console.error(err); process.exit(1) },
)
