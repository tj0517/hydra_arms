/**
 * Ops alert e-mail (HA-3.01) — the Vercel side of "a failed night sends an e-mail the same
 * morning": `/api/shop/sync` failing (status 500) mails ALERT_EMAIL_TO from ALERT_EMAIL_FROM
 * through the existing Resend client (RESEND_API_KEY). The import server's alert is
 * scripts/server/run-bl.sh; both follow the same rule: what failed, the status, a short error
 * text — never a URL or anything that could carry a credential.
 *
 * Pure module (no `server-only`, no Resend import) so the unit tests can run it; the sender
 * that wires Resend and the mock switch is src/lib/email/opsAlert.ts.
 */

export const ALERT_TO_ENV = 'ALERT_EMAIL_TO';
export const ALERT_FROM_ENV = 'ALERT_EMAIL_FROM';

export interface OpsAlert {
  subject: string;
  text: string;
}

const HIDDEN = '(ukryte — zob. Runtime Logs w Vercelu)';

/** Free text → itself (no control characters, max 300 chars), or a placeholder when it could quote a URL or a credential. */
export function alertSafe(text: string): string {
  if (/http|:\/\/|key|token|secret|passw|client=/i.test(text)) return HIDDEN;
  return text.replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, 300);
}

/** The alert of a failed `/api/shop/sync` run. */
export function buildSyncFailureAlert(error: string, at: Date = new Date()): OpsAlert {
  return {
    subject: 'Hydra: sync sklepu nieudany (/api/shop/sync, 500)',
    text: [
      'Sync BaseLinker → sklep (/api/shop/sync) zakończył się błędem; sklep pokazuje dane z poprzedniego udanego syncu.',
      '',
      'status: 500',
      `błąd: ${alertSafe(error)}`,
      `czas (UTC): ${at.toISOString()}`,
      '',
      'Szczegóły: Vercel → projekt → Logs (Runtime Logs), ścieżka /api/shop/sync.',
      'Jak czytać: docs/ops/serwer-importu.md, sekcja Alarm po nieudanym przebiegu.',
    ].join('\n'),
  };
}

export interface DeliverDeps {
  /** RESEND_MOCK=true: count instead of sending */
  mock: boolean;
  env: Readonly<Record<string, string | undefined>>;
  send: (msg: { from: string; to: string; subject: string; text: string }) => Promise<{ error: { message: string } | null }>;
  warn: (line: string) => void;
}

let mockCount = 0;
/** Alerts "sent" in mock mode in this process (tests). */
export function getOpsAlertMockCount(): number {
  return mockCount;
}
export function resetOpsAlertMockCount(): void {
  mockCount = 0;
}

/**
 * Sends one alert. Never throws: missing settings or a failed send only warn — the caller's
 * own response (the 500 of the sync) must not change because of the alert.
 */
export async function deliverOpsAlert(alert: OpsAlert, deps: DeliverDeps): Promise<'sent' | 'mock' | 'skipped' | 'failed'> {
  if (deps.mock) {
    mockCount++;
    deps.warn(`[ops-alert:mock] subject="${alert.subject}"`);
    return 'mock';
  }
  const to = (deps.env[ALERT_TO_ENV] ?? '').trim();
  const from = (deps.env[ALERT_FROM_ENV] ?? '').trim();
  const missing = [!to && ALERT_TO_ENV, !from && ALERT_FROM_ENV].filter(Boolean);
  if (missing.length) {
    deps.warn(`[ops-alert] alert not sent: ${missing.join(', ')} not set`);
    return 'skipped';
  }
  try {
    const { error } = await deps.send({ from, to, subject: alert.subject, text: alert.text });
    if (error) {
      deps.warn(`[ops-alert] alert not sent: Resend error: ${alertSafe(error.message)}`);
      return 'failed';
    }
    return 'sent';
  } catch (err) {
    deps.warn(`[ops-alert] alert not sent: ${alertSafe(err instanceof Error ? err.message : String(err))}`);
    return 'failed';
  }
}
