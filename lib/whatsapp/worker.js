// Server-only: WhatsApp's background work (started from instrumentation.js).
//
//   every minute      — send queued messages whose retry time has come
//   every 10 minutes  — due / overdue reminders (lib/whatsapp/billing.js runReminderPass;
//                       it only sends within the sending hours, once per stage)
//
// One process runs it: a Mongo lease (raw collection `whatsapp_worker_lease`), like
// the integrations and mail workers. State lives on globalThis (dev reloads).
import os from 'os'
import crypto from 'crypto'
import mongoose from 'mongoose'
import connectDB from '@/lib/mongodb'
import { dispatchQueued } from './outbox'
import { runReminderPass } from './billing'

const LEASE_COLLECTION = 'whatsapp_worker_lease'
const LEASE_ID = 'whatsapp-worker'
const LEASE_TTL_MS = 3 * 60_000
const TICK_MS = 60_000
const REMINDER_EVERY_MS = 10 * 60_000
const FIRST_TICK_MS = 25_000

const G = globalThis

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try { process.kill(pid, 0); return true } catch (err) { return err?.code === 'EPERM' }
}

async function tryLease(owner) {
  const coll = mongoose.connection.db.collection(LEASE_COLLECTION)
  const now = new Date()
  const lease = { holder: owner, host: os.hostname(), pid: process.pid, renewedAt: now, expiresAt: new Date(now.getTime() + LEASE_TTL_MS) }
  try {
    await coll.findOneAndUpdate(
      { _id: LEASE_ID, $or: [{ holder: owner }, { expiresAt: { $lt: now } }] },
      { $set: lease },
      { upsert: true },
    )
    return true
  } catch (err) {
    if (err?.code !== 11000) throw err
    // A restart on this host leaves the old process's lease: take it over at once.
    const cur = await coll.findOne({ _id: LEASE_ID })
    if (!cur || cur.host !== os.hostname() || cur.pid === process.pid || pidAlive(cur.pid)) return false
    const res = await coll.updateOne({ _id: LEASE_ID, holder: cur.holder }, { $set: lease })
    return res.modifiedCount === 1
  }
}

/** One pass: queued messages, then (forced or when due) reminders. Also POST /api/cron/whatsapp. */
export async function runWhatsAppPass({ reminders = true, force = false } = {}) {
  await connectDB()
  const out = {}
  try { out.queue = await dispatchQueued({ limit: 60 }) } catch (err) { out.queueError = err?.message || String(err) }
  if (reminders) {
    try { out.reminders = await runReminderPass({ force }) } catch (err) { out.remindersError = err?.message || String(err) }
  }
  return out
}

export function startWhatsAppWorker() {
  if (G.__whatsappWorker) return
  const st = G.__whatsappWorker = {
    owner: `${os.hostname()}:${process.pid}:${crypto.randomBytes(4).toString('hex')}`,
    busy: false,
    lastRemindersAt: 0,
  }
  const tick = async () => {
    if (st.busy) return
    st.busy = true
    try {
      await connectDB()
      if (!(await tryLease(st.owner))) return
      const reminders = Date.now() - st.lastRemindersAt >= REMINDER_EVERY_MS
      const out = await runWhatsAppPass({ reminders })
      if (reminders) st.lastRemindersAt = Date.now()
      if (out.queueError || out.remindersError) console.error('[whatsapp-worker]', out.queueError || '', out.remindersError || '')
      else if (out.queue?.sent || out.queue?.failed || out.reminders?.sent) {
        console.log(`[whatsapp-worker] queue sent ${out.queue?.sent ?? 0}, failed ${out.queue?.failed ?? 0}; reminders sent ${out.reminders?.sent ?? 0}`)
      }
    } catch (err) {
      console.error('[whatsapp-worker] tick failed:', err?.message || err)
    } finally {
      st.busy = false
    }
  }
  setTimeout(() => { tick(); setInterval(tick, TICK_MS).unref?.() }, FIRST_TICK_MS).unref?.()
  console.log('[whatsapp-worker] started')
}
