/**
 * Child process of renderEmails() in emailHtml.ts: reads OrderEmailData[] as JSON on
 * stdin, prints both e-mails for each as JSON. Runs with `--conditions=react-server`,
 * because templates.ts imports `server-only`, which throws in a plain Node process.
 */
import { readFileSync } from 'node:fs'
import { renderOrderReceivedEmail, renderPaymentReceivedEmail, type OrderEmailData } from '../../../src/lib/email/templates'

const orders = JSON.parse(readFileSync(0, 'utf8')) as OrderEmailData[]
process.stdout.write(JSON.stringify(orders.map(order => ({
  received: renderOrderReceivedEmail(order),
  payment: renderPaymentReceivedEmail(order),
}))))
