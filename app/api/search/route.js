export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import connectDB from '@/lib/mongodb'
import { requireStaff } from '@/lib/rbac'
import { prepareQuery, scoreRecord, looseScore, MATCH_SCORE } from '@/lib/fuzzy'
import { SOURCES, searchContext } from './_lib/sources'

const MAX_PER_TYPE = 6
const MAX_TOTAL    = 40
const CLOSEST      = 8

// What people call each kind of record: 'expense' lists the latest expenses,
// 'vendor' the vendors… (matched as fields of their own, just above MATCH_SCORE,
// so a record's own words always rank first).
const TYPE_WORDS = {
  EXPENSE:          ['expense', 'expenses', 'bill', 'payment', 'request', 'reimbursement'],
  TRANSACTION:      ['transaction', 'transactions', 'ledger', 'entry'],
  INVOICE:          ['invoice', 'invoices'],
  COMBINED_INVOICE: ['combined', 'invoice', 'invoices'],
  QUOTATION:        ['quotation', 'quotations', 'quote', 'estimate'],
  PROJECT:          ['project', 'projects'],
  CLIENT:           ['customer', 'customers', 'client', 'clients'],
  PRODUCT_USER:     ['user', 'users', 'account', 'accounts', 'envo', 'ncom', 'workspace'],
  LEAD:             ['lead', 'leads'],
  TASK:             ['task', 'tasks', 'todo'],
  EMPLOYEE:         ['employee', 'employees', 'staff'],
  FREELANCER:       ['freelancer', 'freelancers'],
  AGENCY:           ['agency', 'agencies'],
  VENDOR:           ['vendor', 'vendors', 'supplier'],
  PURCHASE_BILL:    ['purchase', 'purchases', 'bill'],
  ASSET:            ['asset', 'assets'],
  MONEY_ACCOUNT:    ['account', 'accounts', 'bank', 'wallet'],
}
const TYPE_WEIGHT = 0.66
const withType = (e) => [...e.fields, ...(TYPE_WORDS[e.type] ?? []).map(w => [w, TYPE_WEIGHT])]

const byScore = (a, b) => (b.score - a.score) || (new Date(b.e.at ?? 0) - new Date(a.e.at ?? 0))

// GET /api/search?q=   (staff) — the universal search behind the ⌘K bar.
// Searches every record the caller may open (app/api/search/_lib/sources.js),
// typo-tolerant (lib/fuzzy.js). Returns
//   { data: { query, closest, results: [{ type, id, title, subtitle, href, score, closest }] } }
// best first, at most MAX_PER_TYPE of a type. When nothing really matches
// (score < MATCH_SCORE) it still returns the CLOSEST nearest records, each
// flagged closest — and `closest: true` — so a mistyped query always shows
// something to pick. A record type's name ('expense', 'vendor') lists that type.
export async function GET(request) {
  try {
    const session = await getServerSession(authOptions)
    const denied  = requireStaff(session)
    if (denied) return denied

    const q = (new URL(request.url).searchParams.get('q') ?? '').trim().slice(0, 100)
    if (!q) return NextResponse.json({ data: { query: '', closest: false, results: [] } })

    await connectDB()
    const ctx = searchContext(session)
    const loaded = await Promise.allSettled(SOURCES.filter(s => s.can(session)).map(s => s.load(ctx)))
    const entries = []
    loaded.forEach((r, i) => {
      if (r.status === 'fulfilled') entries.push(...r.value)
      else console.error(`[GET /api/search] source ${SOURCES.filter(s => s.can(session))[i]?.type}`, r.reason)
    })

    const p = prepareQuery(q)
    const scored = entries.map(e => {
      const fields = withType(e)
      return { e, fields, score: scoreRecord(p, fields) }
    })
    const matches = scored.filter(s => s.score >= MATCH_SCORE).sort(byScore)

    const perType = new Map()
    const picked = []
    for (const s of matches) {
      const n = perType.get(s.e.type) ?? 0
      if (n >= MAX_PER_TYPE) continue
      perType.set(s.e.type, n + 1)
      picked.push({ ...s, closest: false })
      if (picked.length >= MAX_TOTAL) break
    }

    // Few or no real matches: add the nearest records so there is always something
    // to open — even for a query nothing resembles (then simply the latest records).
    if (picked.length < 3) {
      const taken = new Set(picked.map(s => `${s.e.type}:${s.e.id}`))
      const near = scored
        .filter(s => !taken.has(`${s.e.type}:${s.e.id}`))
        .map(s => ({ e: s.e, score: looseScore(p, s.fields) }))
        .sort(byScore)
        .slice(0, CLOSEST - picked.length)
      picked.push(...near.map(s => ({ ...s, closest: true })))
    }

    return NextResponse.json({
      data: {
        query: q,
        closest: matches.length === 0,
        results: picked.map(({ e, score, closest }) => ({
          type: e.type, id: e.id, title: e.title, subtitle: e.subtitle, href: e.href,
          score: Math.round(score * 1000) / 1000, closest,
        })),
      },
    })
  } catch (err) {
    console.error('[GET /api/search]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
