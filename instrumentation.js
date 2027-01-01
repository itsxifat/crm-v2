// Runs once when the Next.js server starts. The workers need Node APIs
// (sockets, TLS), so they are only loaded in the nodejs runtime.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.MAIL_SYNC_WORKER !== 'off') {
    try {
      const { startMailWorker } = await import('./lib/mail/worker')
      startMailWorker()
    } catch (err) {
      console.error('[mail-worker] failed to start:', err?.message || err)
    }
  }
  // Enfinito Pay & encloud: retries, lost-webhook checks, encloud sync sweeps.
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.INTEGRATIONS_WORKER !== 'off') {
    try {
      const { startIntegrationsWorker } = await import('./lib/integrations/worker')
      startIntegrationsWorker()
    } catch (err) {
      console.error('[integrations-worker] failed to start:', err?.message || err)
    }
  }
  // Mobile app: the morning brief and event reminders pushed to phones.
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.MOBILE_WORKER !== 'off') {
    try {
      const { startMobileWorker } = await import('./lib/mobile/worker')
      startMobileWorker()
    } catch (err) {
      console.error('[mobile-worker] failed to start:', err?.message || err)
    }
  }
  // Tasks: a word before a deadline and when one has passed.
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.TASKS_WORKER !== 'off') {
    try {
      const { startTasksWorker } = await import('./lib/tasks/worker')
      startTasksWorker()
    } catch (err) {
      console.error('[tasks-worker] failed to start:', err?.message || err)
    }
  }
  // WhatsApp (Meta Cloud API): queued messages and due / overdue reminders.
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.WHATSAPP_WORKER !== 'off') {
    try {
      const { startWhatsAppWorker } = await import('./lib/whatsapp/worker')
      startWhatsAppWorker()
    } catch (err) {
      console.error('[whatsapp-worker] failed to start:', err?.message || err)
    }
  }
}
