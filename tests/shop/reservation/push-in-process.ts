/** Helper process: sends a reservation with the real server code and the environment the test chooses. */
import { assertNotProd } from '../../../scripts/lib/prodGuard'
import { pushReservation } from '../../../src/lib/shop/pushReservation'

assertNotProd('push-in-process')
pushReservation(process.argv[2], { blockedRetries: 0 }).then(
  outcome => console.log(JSON.stringify({ outcome })),
  err => { console.error(err); process.exit(1) },
)
