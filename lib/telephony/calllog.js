/**
 * lib/telephony/calllog.js — SERVER-ONLY: the CRM's call log (models/CallLog.js).
 *
 * Two sources make one record per call:
 *   Envo     every call on the SIP server, its outcome and recording: the integrations
 *            worker reads Envo's call records every minute (syncCalls), and Envo's
 *            "call ended" webhook brings one at once when it is set up (upsertEnvoCall).
 *   the CRM  the phone reports each call made or taken in the browser (recordCrmCall),
 *            which is how a call knows who handled it: Envo's records say neither which
 *            extension answered an incoming call nor which one placed an outgoing one
 *            (outgoing calls carry the office number).
 * Whichever arrives first creates the record; the other joins it when the other party's
 * number matches and the starts are within a minute or two.
 *
 * Who sees what follows the person's permissions (canSeeCall, listCalls):
 *   calls.view                every call · calls.recordings.listen  any recording
 *   own calls (userId)        always, with their recordings
 *   a client's or lead's      to those who can see that client or lead
 *   any call, by number       to people with a phone (the caller panel)
 * Numbers are masked without pii.contact.view, as everywhere else.
 */
import crypto from 'node:crypto'
import connectDB from '@/lib/mongodb'
import { CallLog, Client, User, Lead, CompanyMembership, Setting } from '@/models'
import { canDo, seesOnlyOwn } from '@/lib/rbac'
import { maskPhone } from '@/lib/pii'
import { canAccessLead, getOwnEmployeeId } from '@/lib/leadAccess'
import { isValidObjectId } from '@/lib/objectId'
import { getPhoneSettings, phoneReady } from '@/lib/integrations/settings'
import { listCalls as envoListCalls, recordingIdOf } from './envo'
import { numberKey, digitsOf, dialable } from './numbers'

const G = globalThis
const SYNC_KEY = 'envo_calls_sync'
const BACKFILL_DAYS = 30
const OVERLAP_MS = 3 * 3600_000         // calls are recorded when they end: re-read the last 3 h
const MIN_SYNC_GAP_MS = 30_000
const PAGE = 200
// How far apart Envo's start and the phone's may be for one call. Incoming calls reach
// the browser after the menu and the ring group, so they get longer.
const WINDOW_MS = { inbound: 180_000, outbound: 60_000, internal: 60_000, unknown: 60_000 }
const DIRECTIONS = ['inbound', 'outbound', 'internal']

const clip = (s, n) => (s == null ? null : String(s).slice(0, n))
const idOf = (x) => (x ? String(x._id ?? x) : null)

// ── Which client or lead a number belongs to ─────────────────────────────────

const INDEX_TTL_MS = 2 * 60_000

/** numberKey → { clientId } | { leadId }, clients first. Rebuilt every two minutes. */
async function contactIndex() {
  const hit = G.__callContactIndex
  if (hit && Date.now() - hit.at < INDEX_TTL_MS) return hit.map
  const [clients, users, members, leads] = await Promise.all([
    Client.find({}, 'userId companyPhone altPhone').lean(),
    User.find({ role: 'CLIENT', phone: { $nin: [null, ''] } }, 'phone').lean(),
    CompanyMembership.find({ status: 'ACTIVE' }, 'userId clientId').lean(),
    Lead.find({ $or: [{ phone: { $nin: [null, ''] } }, { alternativePhone: { $nin: [null, ''] } }] }, 'phone alternativePhone')
      .sort({ updatedAt: -1 }).lean(),
  ])
  const map = new Map()
  const put = (num, val) => {
    const k = numberKey(num)
    if (k.length >= 7 && !map.has(k)) map.set(k, val)
  }
  for (const c of clients) { put(c.companyPhone, { clientId: c._id }); put(c.altPhone, { clientId: c._id }) }
  const phoneOf = new Map(users.map(u => [String(u._id), u.phone]))
  for (const c of clients) put(phoneOf.get(String(c.userId)), { clientId: c._id })
  for (const m of members) put(phoneOf.get(String(m.userId)), { clientId: m.clientId })
  for (const l of leads) { put(l.phone, { leadId: l._id }); put(l.alternativePhone, { leadId: l._id }) }
  G.__callContactIndex = { at: Date.now(), map }
  return map
}

async function contactFor(key) {
  if (!key || key.length < 7) return {}
  return (await contactIndex()).get(key) ?? {}
}

// ── Envo's records ───────────────────────────────────────────────────────────

/** An Envo call (API or webhook) as CallLog fields. */
function fromEnvo(c) {
  const direction = DIRECTIONS.includes(c.direction) ? c.direction : 'unknown'
  const from = clip(c.from, 40)
  const to = clip(c.to, 40)
  // The other party: the caller of an incoming call, the number dialled out. Envo records
  // an outgoing call's caller as the office number, never the extension.
  const external = direction === 'inbound' ? from : direction === 'outbound' ? to : direction === 'internal' ? null : (from || to)
  const startedAt = new Date(c.startedAt)
  const durationSec = Math.max(0, Math.round(Number(c.durationSec) || 0))
  return {
    envoId: String(c.id),
    direction,
    from, to,
    fromName: clip(c.fromName, 80),
    external,
    externalKey: numberKey(external) || null,
    startedAt,
    answeredAt: c.answeredAt ? new Date(c.answeredAt) : null,
    endedAt: c.endedAt ? new Date(c.endedAt) : new Date(startedAt.getTime() + durationSec * 1000),
    answered: !!c.answered,
    disposition: clip(c.disposition, 40),
    durationSec,
    talkSec: Math.max(0, Math.round(Number(c.talkSec) || 0)),
    recordingId: recordingIdOf(c.recordingUrl),
  }
}

const hashOf = (f) => crypto.createHash('sha1').update(JSON.stringify(f)).digest('hex')

function closest(docs, at) {
  let best = null
  for (const d of docs) if (!best || Math.abs(d.startedAt - at) < Math.abs(best.startedAt - at)) best = d
  return best
}

/** Makes the log match one Envo call. Returns 'created' | 'updated' | 'merged' | 'unchanged'. */
export async function upsertEnvoCall(c) {
  if (!c?.id || !c.startedAt || Number.isNaN(new Date(c.startedAt).getTime())) return 'skipped'
  const f = fromEnvo(c)
  const envoHash = hashOf(f)

  const existing = await CallLog.findOne({ envoId: f.envoId }).select('envoHash clientId leadId').lean()
  if (existing) {
    if (existing.envoHash === envoHash) return 'unchanged'
    const contact = existing.clientId || existing.leadId ? {} : await contactFor(f.externalKey)
    await CallLog.updateOne({ _id: existing._id }, { $set: { ...f, ...contact, envoHash }, $addToSet: { sources: 'envo' } })
    return 'updated'
  }

  // A call the CRM's phone reported before Envo's record came in.
  const win = WINDOW_MS[f.direction]
  const near = { envoId: null, startedAt: { $gte: new Date(f.startedAt - win), $lte: new Date(+f.startedAt + win) } }
  const candidates = f.direction === 'internal'
    ? await CallLog.find({ ...near, external: { $in: [f.from, f.to].filter(Boolean) } }).select('startedAt clientId leadId').lean()
    : f.externalKey ? await CallLog.find({ ...near, externalKey: f.externalKey }).select('startedAt clientId leadId').lean() : []
  const reported = closest(candidates, f.startedAt)
  if (reported) {
    const contact = reported.clientId || reported.leadId ? {} : await contactFor(f.externalKey)
    // Envo's figures win (they are the call's own); who handled it and the notes stay.
    const res = await CallLog.updateOne({ _id: reported._id, envoId: null }, { $set: { ...f, ...contact, envoHash }, $addToSet: { sources: 'envo' } })
    if (res.modifiedCount === 1) return 'merged'
  }

  try {
    await CallLog.create({ ...f, ...(await contactFor(f.externalKey)), envoHash, sources: ['envo'] })
    return 'created'
  } catch (err) {
    // The webhook and the sync brought the same call at once: the other one wrote it.
    if (err?.code === 11000) return upsertEnvoCall(c)
    throw err
  }
}

// ── The CRM's phone ──────────────────────────────────────────────────────────

/**
 * A call made or taken in the browser: { direction: 'incoming'|'outgoing', number,
 * startedAt, answeredAt, endedAt (ms), status }. Joins Envo's record of it, or starts
 * one Envo's joins later. Repeats change nothing. Returns the CallLog (lean).
 */
export async function recordCrmCall(user, extension, report) {
  const number = clip(String(report.number ?? '').replace(/[^\d+*#]/g, ''), 40)
  if (!number) return null
  const short = digitsOf(number).length < 7
  const direction = short ? 'internal' : report.direction === 'incoming' ? 'inbound' : 'outbound'
  const key = numberKey(number) || null
  const startedAt = new Date(Number(report.startedAt) || Date.now())
  const answeredAt = report.answeredAt ? new Date(Number(report.answeredAt)) : null
  const endedAt = report.endedAt ? new Date(Number(report.endedAt)) : null
  const userId = user.id
  const sameCall = short ? { external: number } : { externalKey: key }

  // Reported already (a retry, or a note written before the report arrived).
  const again = await CallLog.findOne({
    userId, ...sameCall,
    startedAt: { $gte: new Date(startedAt - 10_000), $lte: new Date(+startedAt + 10_000) },
  }).lean()
  if (again) return again

  // Envo's record of this call, not claimed by anyone yet.
  const win = WINDOW_MS[direction]
  const near = { envoId: { $type: 'string' }, userId: null, startedAt: { $gte: new Date(startedAt - win), $lte: new Date(+startedAt + win) } }
  const candidates = short
    ? await CallLog.find({ ...near, direction: 'internal', $or: [{ from: number }, { to: number }] }).select('startedAt').lean()
    : await CallLog.find({ ...near, externalKey: key }).select('startedAt').lean()
  const envoCall = closest(candidates, startedAt)
  if (envoCall) {
    const res = await CallLog.findOneAndUpdate(
      { _id: envoCall._id, userId: null },
      { $set: { userId, extension }, $addToSet: { sources: 'crm' } },
      { new: true },
    ).lean()
    if (res) return res
  }

  const answered = report.status === 'answered' || !!answeredAt
  return (await CallLog.create({
    envoId: null,
    direction,
    from: direction === 'inbound' ? number : extension,
    to: direction === 'inbound' ? extension : number,
    external: number,
    externalKey: short ? null : key,
    startedAt, answeredAt, endedAt,
    answered,
    disposition: clip(report.status, 40),
    durationSec: endedAt ? Math.max(0, Math.round((endedAt - startedAt) / 1000)) : 0,
    talkSec: answered && answeredAt && endedAt ? Math.max(0, Math.round((endedAt - answeredAt) / 1000)) : 0,
    userId, extension,
    ...(short ? {} : await contactFor(key)),
    sources: ['crm'],
  })).toObject()
}

// ── Reading Envo's call records ──────────────────────────────────────────────

async function readState() {
  const row = await Setting.findOne({ key: SYNC_KEY }).lean()
  try { return row?.value ? JSON.parse(row.value) : {} } catch { return {} }
}

async function writeState(state) {
  await Setting.findOneAndUpdate({ key: SYNC_KEY }, { key: SYNC_KEY, value: JSON.stringify(state), group: 'integrations' }, { upsert: true })
}

/**
 * Brings the log up to date with Envo: the last 30 days the first time (or after Envo's
 * address changes), then from three hours before the last run. At most one run at a
 * time; skipped when one ran in the last 30 s unless `force`.
 */
export async function syncCalls({ force = false } = {}) {
  if (G.__callSyncRun) return G.__callSyncRun
  const run = (async () => {
    await connectDB()
    const settings = await getPhoneSettings()
    if (!phoneReady(settings)) return { skipped: 'off' }
    const state = await readState()
    if (!force && state.lastRunAt && Date.now() - new Date(state.lastRunAt) < MIN_SYNC_GAP_MS) return { skipped: 'recent' }

    const startedRun = new Date()
    const resume = state.cursor && state.baseUrl === settings.baseUrl
    const from = resume ? new Date(new Date(state.cursor) - OVERLAP_MS) : new Date(Date.now() - BACKFILL_DAYS * 86400_000)
    const counts = { seen: 0, created: 0, updated: 0, merged: 0, unchanged: 0, skipped: 0 }
    try {
      for (let page = 1; page <= 100; page++) {
        const r = await envoListCalls(settings, { from: from.toISOString(), page, limit: PAGE })
        const calls = Array.isArray(r?.calls) ? r.calls : []
        for (const c of calls) {
          counts.seen++
          counts[await upsertEnvoCall(c)]++
        }
        if (calls.length < PAGE || page * PAGE >= (Number(r?.total) || 0)) break
      }
      const next = { cursor: startedRun.toISOString(), baseUrl: settings.baseUrl, lastRunAt: new Date().toISOString(), lastOkAt: new Date().toISOString(), lastError: null, lastCounts: counts }
      await writeState(next)
      return counts
    } catch (err) {
      await writeState({ ...state, lastRunAt: new Date().toISOString(), lastError: err?.message || String(err) })
      throw err
    }
  })()
  G.__callSyncRun = run
  try { return await run } finally { G.__callSyncRun = null }
}

/** Fresh enough to show: a sync if none ran in the last 30 s, waiting at most `waitMs`. */
export async function syncSoon(waitMs = 2500) {
  const run = syncCalls().catch(err => ({ error: err?.message }))
  return Promise.race([run, new Promise(r => setTimeout(() => r({ waiting: true }), waitMs))])
}

export async function callSyncStatus() {
  await connectDB()
  const [state, total, recordings, lastCall] = await Promise.all([
    readState(),
    CallLog.estimatedDocumentCount(),
    CallLog.countDocuments({ recordingId: { $ne: null } }),
    CallLog.findOne({}, 'startedAt').sort({ startedAt: -1 }).lean(),
  ])
  return {
    lastOkAt: state.lastOkAt ?? null,
    lastError: state.lastError ?? null,
    lastCounts: state.lastCounts ?? null,
    calls: total,
    recordings,
    lastCallAt: lastCall?.startedAt ?? null,
  }
}

// ── Who sees what ────────────────────────────────────────────────────────────

/** Can this person see this call (and add notes to it, or call back)? */
export async function canSeeCall(session, log, { hasPhone = false } = {}) {
  if (!log) return false
  if (canDo(session, 'calls.view')) return true
  if (log.userId && String(log.userId) === session.user.id) return true
  if (hasPhone) return true
  if (log.clientId && canDo(session, 'sales.customers.view')) return true
  if (log.leadId && canDo(session, 'sales.leads.view')) {
    const lead = await Lead.findById(log.leadId).select('assignedToId').lean()
    if (lead && await canAccessLead(session, lead)) return true
  }
  return false
}

export const canPlayRecording = (session, log) =>
  !!log?.recordingId && (canDo(session, 'calls.recordings.listen') || (log.userId && String(log.userId) === session.user.id))

/** The keys of every number a client is reached on (its own, its owner's, its members'). */
async function clientKeys(clientId) {
  const c = await Client.findById(clientId).select('userId companyPhone altPhone').lean()
  if (!c) return null
  const members = await CompanyMembership.find({ clientId, status: 'ACTIVE' }).select('userId').lean()
  const users = await User.find({ _id: { $in: [c.userId, ...members.map(m => m.userId)] } }).select('phone').lean()
  return [c.companyPhone, c.altPhone, ...users.map(u => u.phone)].map(numberKey).filter(k => k.length >= 7)
}

/**
 * One page of calls for a list. `where`: { scope: 'all'|'mine' } (Call logs),
 * { clientId }, { leadId } or { number }. Filters: direction, status
 * ('missed'|'answered'), q (a number or a name), from/to (ISO day), page, limit.
 * Returns { error, status } when not allowed.
 */
export async function listCallLog(session, where, filters = {}, { hasPhone = false } = {}) {
  await connectDB()
  const and = []
  const me = session.user.id

  if (where.clientId) {
    if (!canDo(session, 'sales.customers.view') || !isValidObjectId(where.clientId)) return { error: 'Not allowed', status: 403 }
    const keys = await clientKeys(where.clientId)
    if (!keys) return { error: 'Client not found', status: 404 }
    and.push({ $or: [{ clientId: where.clientId }, ...(keys.length ? [{ externalKey: { $in: keys } }] : [])] })
  } else if (where.leadId) {
    if (!canDo(session, 'sales.leads.view') || !isValidObjectId(where.leadId)) return { error: 'Not allowed', status: 403 }
    const lead = await Lead.findById(where.leadId).select('phone alternativePhone assignedToId').lean()
    if (!lead || !(await canAccessLead(session, lead))) return { error: 'Lead not found', status: 404 }
    const keys = [lead.phone, lead.alternativePhone].map(numberKey).filter(k => k.length >= 7)
    and.push({ $or: [{ leadId: where.leadId }, ...(keys.length ? [{ externalKey: { $in: keys } }] : [])] })
  } else if (where.number) {
    if (!hasPhone && !canDo(session, 'calls.view')) return { error: 'Not allowed', status: 403 }
    const key = numberKey(where.number)
    if (key.length < 3) return { calls: [], total: 0 }
    and.push(key.length >= 7 ? { externalKey: key } : { $or: [{ from: key }, { to: key }] })
  } else if (where.scope === 'all') {
    if (!canDo(session, 'calls.view')) return { error: 'Not allowed', status: 403 }
  } else {
    and.push({ userId: me })
  }

  if (DIRECTIONS.includes(filters.direction)) and.push({ direction: filters.direction })
  if (filters.status === 'missed') and.push({ answered: false, direction: { $ne: 'outbound' } })
  if (filters.status === 'answered') and.push({ answered: true })
  if (filters.status === 'unanswered') and.push({ answered: false, direction: 'outbound' })
  if (filters.from) { const d = new Date(`${filters.from}T00:00:00+06:00`); if (!Number.isNaN(+d)) and.push({ startedAt: { $gte: d } }) }
  if (filters.to) { const d = new Date(`${filters.to}T23:59:59.999+06:00`); if (!Number.isNaN(+d)) and.push({ startedAt: { $lte: d } }) }
  const q = String(filters.q ?? '').trim().slice(0, 60)
  if (q) {
    const digits = digitsOf(q)
    if (digits.length >= 3 && digits.length >= q.replace(/[\s\-()+]/g, '').length - 1) {
      const core = digits.length >= 5 ? digits.replace(/^(?:00)?880/, '').replace(/^0/, '') : digits
      and.push({ $or: [{ externalKey: { $regex: core } }, { from: { $regex: core } }, { to: { $regex: core } }] })
    } else {
      const rx = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' }
      const [clients, leads, owners] = await Promise.all([
        Client.find({ $or: [{ company: rx }, { contactPerson: rx }, { clientCode: rx }] }).select('_id').limit(50).lean(),
        Lead.find({ $or: [{ name: rx }, { company: rx }] }).select('_id').limit(50).lean(),
        User.find({ name: rx, role: 'CLIENT' }).select('_id').limit(50).lean(),
      ])
      const owned = owners.length ? await Client.find({ userId: { $in: owners.map(o => o._id) } }).select('_id').lean() : []
      and.push({ $or: [
        { clientId: { $in: [...clients, ...owned].map(c => c._id) } },
        { leadId: { $in: leads.map(l => l._id) } },
        { 'notes.text': rx },
      ] })
    }
  }

  const query = and.length ? { $and: and } : {}
  const limit = Math.min(Math.max(Number(filters.limit) || 25, 1), 100)
  const page = Math.min(Math.max(Number(filters.page) || 1, 1), 1000)
  const [rows, total] = await Promise.all([
    CallLog.find(query).sort({ startedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    CallLog.countDocuments(query),
  ])
  return { calls: await serializeCalls(session, rows), total, page, limit }
}

/** Rows as the screens show them: contact names, who handled it, masked numbers. */
export async function serializeCalls(session, rows) {
  const seeContacts = canDo(session, 'pii.contact.view')
  const seeClients = canDo(session, 'sales.customers.view')
  const seeLeads = canDo(session, 'sales.leads.view')
  const ownLeadsOnly = seeLeads && seesOnlyOwn(session, 'leads')
  const ownEmployee = ownLeadsOnly ? await getOwnEmployeeId(session) : null

  // Calls whose number became a client's or lead's after they were logged: link them now.
  const unlinked = rows.filter(r => !r.clientId && !r.leadId && r.externalKey)
  if (unlinked.length) {
    for (const r of unlinked) {
      const c = await contactFor(r.externalKey)
      if (c.clientId || c.leadId) {
        Object.assign(r, c)
        await CallLog.updateOne({ _id: r._id, clientId: null, leadId: null }, { $set: c })
      }
    }
  }

  const clientIds = [...new Set(rows.map(r => idOf(r.clientId)).filter(Boolean))]
  const leadIds = [...new Set(rows.map(r => idOf(r.leadId)).filter(Boolean))]
  const userIds = [...new Set(rows.flatMap(r => [idOf(r.userId)]).filter(Boolean))]
  const [clients, leads, users] = await Promise.all([
    seeClients && clientIds.length ? Client.find({ _id: { $in: clientIds } }).select('company clientType userId').lean() : [],
    seeLeads && leadIds.length ? Lead.find({ _id: { $in: leadIds } }).select('name company assignedToId').lean() : [],
    userIds.length ? User.find({ _id: { $in: userIds } }).select('name').lean() : [],
  ])
  const owners = clients.length
    ? new Map((await User.find({ _id: { $in: clients.map(c => c.userId) } }).select('name').lean()).map(u => [String(u._id), u.name]))
    : new Map()
  const clientName = new Map(clients.map(c => [String(c._id), (c.clientType === 'COMPANY' && c.company) ? c.company : (owners.get(String(c.userId)) || c.company || 'Client')]))
  const leadOk = new Map(leads
    .filter(l => !ownEmployee || String(l.assignedToId) === String(ownEmployee))
    .map(l => [String(l._id), l.company ? `${l.name} · ${l.company}` : l.name]))
  // EMPLOYEE without an employee profile sees no leads at all.
  if (ownLeadsOnly && !ownEmployee) leadOk.clear()
  const userName = new Map(users.map(u => [String(u._id), u.name]))
  const listen = canDo(session, 'calls.recordings.listen')

  return rows.map(r => {
    const cid = idOf(r.clientId)
    const lid = idOf(r.leadId)
    const contact = cid && clientName.has(cid)
      ? { type: 'client', id: cid, name: clientName.get(cid), href: `/admin/clients/${cid}` }
      : lid && leadOk.has(lid)
        ? { type: 'lead', id: lid, name: leadOk.get(lid), href: `/admin/leads/${lid}` }
        : null
    const own = r.userId && String(r.userId) === session.user.id
    const shown = (n) => (n ? (seeContacts ? n : maskPhone(n)) : null)
    return {
      id: String(r._id),
      direction: r.direction,
      startedAt: r.startedAt,
      answered: !!r.answered,
      disposition: r.disposition ?? null,
      durationSec: r.durationSec ?? 0,
      talkSec: r.talkSec ?? 0,
      number: r.direction === 'internal' ? null : shown(r.external),
      internal: r.direction === 'internal' ? { from: r.from, to: r.to } : null,
      contact,
      handledBy: r.userId ? { id: String(r.userId), name: userName.get(String(r.userId)) ?? 'Staff', you: !!own, extension: r.extension ?? null } : null,
      recording: r.recordingId ? { url: `/api/calls/${r._id}/recording`, canPlay: listen || !!own } : null,
      notes: (r.notes ?? []).map(n => ({ id: String(n._id), text: n.text, by: n.userName, at: n.at })),
      pending: !r.envoId,
    }
  })
}

/** Adds a note to a call this person can see. Returns the serialized call. */
export async function addCallNote(session, log, text) {
  const user = await User.findById(session.user.id).select('name').lean()
  await CallLog.updateOne({ _id: log._id }, { $push: { notes: { text: String(text).trim().slice(0, 2000), userId: session.user.id, userName: user?.name ?? session.user.name ?? 'Staff', at: new Date() } } })
  const fresh = await CallLog.findById(log._id).lean()
  return (await serializeCalls(session, [fresh]))[0]
}

/** "Call back" on a logged call: { number, display, name } of the other party (an extension for internal calls). */
export async function callBackNumber(session, id, myExtension) {
  if (!isValidObjectId(id)) return null
  await connectDB()
  const log = await CallLog.findById(id).lean()
  if (!(await canSeeCall(session, log, { hasPhone: true }))) return null
  const other = log.direction === 'internal'
    ? (log.external || (log.from === myExtension ? log.to : log.from))
    : log.external
  const number = dialable(other)
  if (!number) return null
  const [shown] = await serializeCalls(session, [log])
  return { number, display: shown.number ?? number, name: shown.contact?.name ?? null }
}
