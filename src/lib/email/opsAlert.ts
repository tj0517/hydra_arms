import 'server-only'
import { getResendClient, isEmailMockMode } from './resendClient'
import { deliverOpsAlert, type OpsAlert } from '@/lib/alerts/opsAlert'

/**
 * Sends an ops alert (HA-3.01) through the shop's Resend client: RESEND_API_KEY, from
 * ALERT_EMAIL_FROM to ALERT_EMAIL_TO (RESEND_FROM_EMAIL is deliberately not used — decision
 * tj 2026-12-08). RESEND_MOCK=true counts instead of sending. Never throws.
 */
export async function sendOpsAlert(alert: OpsAlert): Promise<void> {
  await deliverOpsAlert(alert, {
    mock: isEmailMockMode(),
    env: process.env,
    send: async (msg) => {
      const { error } = await getResendClient().emails.send(msg)
      return { error: error ? { message: error.message } : null }
    },
    warn: (line) => console.warn(line),
  })
}
