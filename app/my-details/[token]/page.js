'use client'

/**
 * /my-details/<token> — an employee, freelancer or agency fills in what is missing on
 * their account, or changes what is out of date, without signing in. Opened from the
 * WhatsApp message (enf_details_request / enf_details_update), so phones come first.
 * What is on file arrives with its numbers cut to the last digits.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import { useParams } from 'next/navigation'
import { AlertCircle, Building2, CheckCircle2, Clock, FileText, Loader2, Lock, Smartphone, Upload, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import Tabs from '@/components/ui/Tabs'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/Input'
import { BD_BANKS } from '@/lib/finance/constants'
import { FIELDS, KIND_FIELDS, GENDERS, MARITAL, BLOOD_GROUPS, BKASH_TYPES, docTypesOf, checkDetails, missingLabels } from '@/lib/details/fields'

const fmtDay = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Dhaka' })
// 16px text on phones: iOS zooms into smaller inputs.
const control = 'h-11 text-base sm:h-9 sm:text-sm'

const SECTIONS = {
  EMPLOYEE: [
    ['Payment details', ['payout']],
    ['Contact', ['phone', 'address', 'emergencyContacts']],
    ['Identity', ['nidNumber', 'documents', 'passportNumber', 'tin']],
    ['About you', ['photo', 'gender', 'dateOfBirth', 'nationality', 'maritalStatus', 'bloodGroup']],
  ],
  FREELANCER: [
    ['Payment details', ['payout']],
    ['Contact', ['phone', 'address']],
    ['Identity', ['nidNumber', 'documents', 'passportNumber', 'tin']],
    ['About you', ['skills', 'photo']],
  ],
  AGENCY: [
    ['Payment details', ['payout']],
    ['Agency', ['agencyName', 'contactName', 'contactPhone', 'address']],
    ['Documents and tax', ['documents', 'tin', 'bin']],
  ],
}

const HINTS = {
  phone:       'We send your WhatsApp messages to this number',
  nidNumber:   '10, 13 or 17 digits',
  tin:         '12 digits',
  skills:      'Separate them with commas',
}
const PLACEHOLDERS = {
  phone: '01712345678', contactPhone: '01712345678', address: 'House, road, area, city', nationality: 'Bangladeshi',
  skills: 'Video editing, motion graphics', bin: '000123456-0101',
}
const INPUT_PROPS = {
  phone:          { type: 'tel', autoComplete: 'tel' },
  contactPhone:   { type: 'tel' },
  contactName:    { autoComplete: 'name' },
  agencyName:     { autoComplete: 'organization' },
  nationality:    { autoComplete: 'off' },
  dateOfBirth:    { type: 'date', autoComplete: 'bday' },
  nidNumber:      { inputMode: 'numeric', autoComplete: 'off' },
  tin:            { inputMode: 'numeric', autoComplete: 'off' },
  bin:            { autoComplete: 'off' },
  passportNumber: { autoComplete: 'off', autoCapitalize: 'characters' },
}
const OPTIONS = { gender: GENDERS, maritalStatus: MARITAL, bloodGroup: BLOOD_GROUPS.map(b => [b, b]) }

const EMPTY_PAYOUT = {
  method: 'BANK',
  bank:   { bankName: '', accountName: '', accountNumber: '', branch: '', routingNumber: '' },
  bkash:  { accountType: 'Personal', accountName: '', accountNumber: '' },
  again:  '',
}

/** Did they type anything in this field? */
function isBlank(key, v) {
  if (v == null || v === '') return true
  if (Array.isArray(v)) return v.length === 0
  if (key === 'emergencyContacts') return !v.name && !v.relation && !v.phone
  if (key === 'payout') {
    const { accountType, ...typed } = v.method === 'BANK' ? v.bank : v.bkash
    return !Object.values(typed).some(Boolean) && !v.again
  }
  return !String(v).trim()
}

function Shell({ children }) {
  return (
    <main className="min-h-screen bg-gray-50 px-4 pt-8 sm:pt-14">
      <div className="mx-auto w-full max-w-xl pb-8">
        <div className="mb-6 flex justify-center">
          <Image src="/en-logo.png" alt="Enfinito" width={112} height={26} priority className="h-6 w-auto object-contain" />
        </div>
        {children}
      </div>
    </main>
  )
}

function StateCard({ tone, icon: Icon, title, children }) {
  const tones = {
    success: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    warn:    'border-amber-200 bg-amber-50 text-amber-700',
    muted:   'border-gray-200 bg-gray-50 text-gray-600',
  }
  return (
    <div role="status" className="rounded-2xl border border-gray-200/80 bg-white p-6 text-center shadow-xs sm:p-8">
      <div className={cn('mx-auto flex size-11 items-center justify-center rounded-full border', tones[tone])}><Icon className="size-5" /></div>
      <h1 className="mt-4 text-lg font-semibold tracking-tight text-gray-900">{title}</h1>
      <div className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </div>
  )
}

function FileButton({ token, as, accept, disabled, onDone, children }) {
  const ref = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  async function pick(file) {
    if (!file) return
    setBusy(true); setError(null)
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('The file is larger than 10 MB')
      const fd = new FormData()
      fd.append('file', file)
      fd.append('as', as)
      const res = await fetch(`/api/my-details/${encodeURIComponent(token)}/upload`, { method: 'POST', body: fd })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || 'The file could not be uploaded')
      onDone(j.url, file)
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  return (
    <div>
      <button type="button" disabled={busy || disabled} onClick={() => ref.current?.click()}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-dashed border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 outline-none transition-colors hover:border-gray-400 hover:bg-gray-50 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} {busy ? 'Uploading…' : children}
      </button>
      <input ref={ref} type="file" accept={accept} className="hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; pick(f) }} />
      {error && <p role="alert" className="mt-1.5 text-xs text-red-600">{error}</p>}
    </div>
  )
}

// ─── Editors ─────────────────────────────────────────────────────────────────

function PayoutEditor({ value, onChange, errors }) {
  const bank = value.method === 'BANK'
  const part = bank ? 'bank' : 'bkash'
  const set = (k, v) => onChange({ ...value, [part]: { ...value[part], [k]: v } })
  const err = (k) => errors[`${part}.${k}`]
  const row = (k, label, props = {}, extra = {}) => (
    <Field label={label} htmlFor={`${part}-${k}`} error={err(k)} {...extra}>
      <Input id={`${part}-${k}`} className={control} value={value[part][k]} invalid={!!err(k)} autoComplete="off" onChange={e => set(k, e.target.value)} {...props} />
    </Field>
  )
  const again = (
    <Field label="Type the number again" htmlFor="payout-again" required error={errors.again}>
      <Input id="payout-again" className={control} inputMode="numeric" autoComplete="off" value={value.again} invalid={!!errors.again}
        onPaste={e => e.preventDefault()} onChange={e => onChange({ ...value, again: e.target.value })} />
    </Field>
  )
  return (
    <div className="space-y-5">
      <Tabs value={value.method} onChange={m => onChange({ ...value, method: m, again: '' })}
        tabs={[{ value: 'BANK', label: 'Bank account', icon: Building2 }, { value: 'BKASH', label: 'bKash', icon: Smartphone }]} />
      {bank ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {row('bankName', 'Bank', { list: 'bank-names', placeholder: 'Choose or type' }, { required: true, className: 'sm:col-span-2' })}
          <datalist id="bank-names">{BD_BANKS.map(b => <option key={b} value={b} />)}</datalist>
          {row('accountName', 'Account holder’s name', {}, { required: true, className: 'sm:col-span-2', hint: 'Exactly as the bank has it' })}
          {row('accountNumber', 'Account number', { inputMode: 'numeric' }, { required: true })}
          {again}
          {row('branch', 'Branch', { placeholder: 'e.g. Gulshan' })}
          {row('routingNumber', 'Routing number', { inputMode: 'numeric' }, { hint: '9 digits, printed on your cheques' })}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {row('accountNumber', 'bKash number', { type: 'tel', placeholder: '01712345678' }, { required: true })}
          {again}
          {row('accountName', 'Account holder’s name')}
          <Field label="Account type" htmlFor="bkash-type">
            <NativeSelect id="bkash-type" className={control} value={value.bkash.accountType} onChange={e => set('accountType', e.target.value)}>
              {BKASH_TYPES.map(t => <option key={t}>{t}</option>)}
            </NativeSelect>
          </Field>
        </div>
      )}
    </div>
  )
}

function ContactEditor({ value, onFile, onChange, error }) {
  const v = value ?? { name: '', relation: '', phone: '' }
  const set = (k, x) => onChange({ ...v, [k]: x })
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium leading-none text-gray-900">Emergency contact</legend>
      <div className="grid gap-3 sm:grid-cols-3">
        <Input aria-label="Emergency contact’s name" placeholder="Name" className={control} value={v.name} onChange={e => set('name', e.target.value)} />
        <Input aria-label="How they are related to you" placeholder="Relation, e.g. Father" className={control} value={v.relation} onChange={e => set('relation', e.target.value)} />
        <Input aria-label="Emergency contact’s phone" placeholder="Phone" type="tel" className={control} value={v.phone} onChange={e => set('phone', e.target.value)} />
      </div>
      {error ? <p className="mt-1.5 text-xs text-red-600">{error}</p>
        : onFile?.length > 1 && <p className="mt-1.5 text-xs text-muted-foreground">This replaces {onFile[0].name || 'the first contact'}. Your other contacts stay.</p>}
    </fieldset>
  )
}

function DocumentsEditor({ token, kind, value, onChange, error }) {
  const types = docTypesOf(kind)
  const [type, setType] = useState(types[0][0])
  const list = value ?? []
  const label = (t) => types.find(x => x[0] === t)?.[1] ?? t
  return (
    <div>
      <p className="mb-2 text-sm font-medium leading-none text-gray-900">{kind === 'AGENCY' ? 'Documents' : 'ID and other documents'}</p>
      {list.length > 0 && (
        <ul className="mb-3 divide-y divide-gray-100 rounded-lg border border-gray-200">
          {list.map((d, i) => (
            <li key={d.url} className="flex items-center gap-2 px-3 py-2 text-sm">
              <FileText className="size-4 shrink-0 text-gray-400" />
              <span className="min-w-0 flex-1 truncate text-gray-900">{label(d.type)} <span className="text-muted-foreground">{d.name}</span></span>
              <button type="button" aria-label={`Remove ${d.name}`} onClick={() => onChange(list.filter((_, n) => n !== i))} className="-mr-1 rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700"><X className="size-4" /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <NativeSelect aria-label="Type of document" className="h-11 text-base sm:text-sm" value={type} onChange={e => setType(e.target.value)}>
          {types.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </NativeSelect>
        <FileButton token={token} as="document" accept="image/jpeg,image/png,image/webp,application/pdf"
          onDone={(url, file) => onChange([...list, { url, type, name: file.name }])}>
          {list.length ? 'Add another file' : 'Add a file'}
        </FileButton>
      </div>
      <p className={cn('mt-1.5 text-xs', error ? 'text-red-600' : 'text-muted-foreground')}>{error ?? 'A clear photo or PDF, up to 10 MB'}</p>
    </div>
  )
}

function PhotoEditor({ token, value, onChange, error }) {
  const [preview, setPreview] = useState(null)
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])
  return (
    <div>
      <p className="mb-2 text-sm font-medium leading-none text-gray-900">Photo</p>
      <div className="flex items-center gap-3">
        {/* The upload is only served to signed-in people, so the preview is the local file. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {value && preview && <img src={preview} alt="Your photo" className="size-14 shrink-0 rounded-lg border border-gray-200 object-cover" />}
        <div className="min-w-0 flex-1">
          <FileButton token={token} as="photo" accept="image/jpeg,image/png,image/webp" onDone={(url, file) => { setPreview(URL.createObjectURL(file)); onChange(url) }}>
            {value ? 'Choose another photo' : 'Choose a photo'}
          </FileButton>
        </div>
      </div>
      <p className={cn('mt-1.5 text-xs', error ? 'text-red-600' : 'text-muted-foreground')}>{error ?? 'Your face clearly visible, plain background'}</p>
    </div>
  )
}

function Editor({ id, kind, token, value, onFile, onChange, errors, needed }) {
  const error = errors[id]
  if (id === 'payout') return <PayoutEditor value={value ?? EMPTY_PAYOUT} onChange={onChange} errors={errors} />
  if (id === 'emergencyContacts') return <ContactEditor value={value} onFile={onFile} onChange={onChange} error={error} />
  if (id === 'documents') return <DocumentsEditor token={token} kind={kind} value={value} onChange={onChange} error={error} />
  if (id === 'photo') return <PhotoEditor token={token} value={value} onChange={onChange} error={error} />
  const props = { id: `f-${id}`, value: value ?? '', invalid: !!error, onChange: e => onChange(e.target.value) }
  return (
    <Field label={needed ? FIELDS[id].label : <>{FIELDS[id].label} <span className="font-normal text-muted-foreground">(optional)</span></>} htmlFor={`f-${id}`} hint={HINTS[id]} error={error}>
      {OPTIONS[id] ? (
        <NativeSelect className={control} {...props}>
          <option value="">Choose</option>
          {OPTIONS[id].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </NativeSelect>
      ) : id === 'address'
        ? <Textarea rows={2} autoComplete="street-address" placeholder={PLACEHOLDERS[id]} className="min-h-0 text-base sm:text-sm" {...props} />
        : <Input className={control} placeholder={PLACEHOLDERS[id]} {...INPUT_PROPS[id]} {...props} />}
    </Field>
  )
}

/** What is on file, as text. */
function OnFile({ id, value }) {
  if (value == null) return <span className="text-gray-400">Not added</span>
  if (id === 'payout') {
    return value.method === 'BANK' ? (
      <>{value.bankName}<br />Account <span className="tabular-nums">{value.accountNumber}</span><br />{value.accountName}</>
    ) : (
      <>bKash <span className="tabular-nums">{value.accountNumber}</span>{value.accountName && <><br />{value.accountName}</>}</>
    )
  }
  if (id === 'emergencyContacts') return value.map((c, i) => <span key={i} className="block">{[c.name, c.relation && `(${c.relation})`, c.phone].filter(Boolean).join(' ')}</span>)
  if (id === 'documents') return <>{value.length} {value.length === 1 ? 'file' : 'files'}</>
  if (OPTIONS[id]) return OPTIONS[id].find(o => o[0] === value)?.[1] ?? value
  return <span className="tabular-nums">{value}</span>
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function MyDetailsPage() {
  const { token } = useParams()
  const [view, setView] = useState(null)
  const [problem, setProblem] = useState(null)   // { message, state }
  const [open, setOpen] = useState([])           // fields being filled in
  const [draft, setDraft] = useState({})
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState(null)
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)

  const show = useCallback((v) => { setView(v); setOpen(v.missing); setDraft({}); setErrors({}) }, [])

  const load = useCallback(async () => {
    setProblem(null)
    try {
      const res = await fetch(`/api/my-details/${encodeURIComponent(token)}`, { cache: 'no-store' })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) { setProblem({ message: j.error || 'This page could not be opened.', state: j.state }); return }
      show(j.data)
    } catch { setProblem({ message: 'Check your internet connection and try again.', state: 'OFFLINE' }) }
  }, [token, show])
  useEffect(() => { load() }, [load])
  useEffect(() => { document.title = 'Your details' }, [])

  const needed = useMemo(() => (view ? KIND_FIELDS[view.kind].needed : []), [view])
  const typed = open.filter(k => !isBlank(k, draft[k]))

  function set(key, value) {
    setDraft(d => ({ ...d, [key]: value }))
    setErrors(e => (key === 'payout' ? Object.fromEntries(Object.entries(e).filter(([k]) => !/^(bank|bkash)\.|^(again|payout)$/.test(k))) : { ...e, [key]: undefined }))
    setNotice(null)
  }
  function close(key) {
    setOpen(o => o.filter(k => k !== key))
    set(key, undefined)
  }
  function fail(errs, message) {
    setErrors(errs)
    setNotice({ tone: 'error', text: message })
    requestAnimationFrame(() => document.querySelector('[aria-invalid="true"], [data-problem="true"]')?.scrollIntoView({ block: 'center', behavior: 'smooth' }))
  }

  async function submit(e) {
    e.preventDefault()
    if (!typed.length && view.missing.length) { setNotice({ tone: 'error', text: 'Fill in at least one detail first.' }); return }
    const input = Object.fromEntries(typed.map(k => [k, k === 'emergencyContacts' ? [draft[k]] : draft[k]]))
    const { errors: found } = checkDetails(view.kind, input)
    if (input.payout) {
      const number = input.payout.method === 'BANK' ? input.payout.bank.accountNumber : input.payout.bkash.accountNumber
      const digits = (v) => String(v ?? '').replace(/[\s-]+/g, '')
      if (digits(number) !== digits(input.payout.again)) found.again = 'The two numbers are not the same'
      const { again, ...payout } = input.payout
      input.payout = payout
    }
    if (Object.keys(found).length) { fail(found, 'Please check the highlighted fields.'); return }

    setSaving(true); setNotice(null)
    try {
      const res = await fetch(`/api/my-details/${encodeURIComponent(token)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ details: input }),
      })
      const j = await res.json().catch(() => ({}))
      if (res.status === 410 || res.status === 404) { setProblem({ message: j.error, state: j.state }); return }
      if (!res.ok) { fail(j.errors ?? {}, j.error || 'Your details could not be saved. Please try again.'); return }
      if (j.data.done) { setDone(true); window.scrollTo(0, 0); return }
      show(j.data.view)
      setNotice({ tone: 'saved', text: 'Saved.' })
      window.scrollTo(0, 0)
    } catch { setNotice({ tone: 'error', text: 'Could not save. Check your internet connection and try again.' }) } finally { setSaving(false) }
  }

  if (problem) {
    const meta = {
      DONE:     { tone: 'success', icon: CheckCircle2, title: 'Details already sent' },
      EXPIRED:  { tone: 'warn', icon: Clock, title: 'This link has expired' },
      REPLACED: { tone: 'warn', icon: Clock, title: 'There is a newer link' },
      OFFLINE:  { tone: 'warn', icon: AlertCircle, title: 'Could not open the page' },
    }[problem.state] ?? { tone: 'muted', icon: AlertCircle, title: 'Link not available' }
    return (
      <Shell>
        <StateCard {...meta}>
          {problem.message}
          {problem.state === 'OFFLINE' && <div className="mt-5"><Button variant="outline" onClick={load}>Try again</Button></div>}
        </StateCard>
      </Shell>
    )
  }
  if (!view) return <Shell><div className="rounded-2xl border border-gray-200/80 bg-white py-20 shadow-xs"><LoadingSpinner /></div></Shell>
  if (done) {
    return (
      <Shell>
        <StateCard tone="success" icon={CheckCircle2} title={`Thank you${view.name ? `, ${view.name}` : ''}`}>
          Your details are up to date. You can close this page.
        </StateCard>
      </Shell>
    )
  }

  const anyMissing = view.missing.length > 0
  return (
    <Shell>
      <form onSubmit={submit} noValidate>
        <header className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight text-gray-900">{anyMissing ? 'Fill in your missing details' : 'Check your details'}</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            {view.name && <>Hi {view.name}. </>}
            {anyMissing
              ? <>{view.company} needs these{view.agency ? <> for {view.agency}</> : null} to keep your record complete and pay you on time.</>
              : <>This is what {view.company} has{view.agency ? <> for {view.agency}</> : null}. Change anything that is out of date.</>}
            {' '}This link works until {fmtDay(view.expiresAt)}.
          </p>
        </header>

        {notice?.tone === 'saved' && (
          <p role="status" className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
            <span>Saved. Still missing: {missingLabels(view.missing).join(', ')}. Add them now, or open this link again later.</span>
          </p>
        )}

        <div className="space-y-4">
          {SECTIONS[view.kind].map(([title, keys]) => {
            const gaps = keys.filter(k => view.missing.includes(k)).length
            return (
              <section key={title} className="rounded-2xl border border-gray-200/80 bg-white p-5 shadow-xs sm:p-6">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <h2 className="text-base font-semibold tracking-tight text-gray-900">{title}</h2>
                  {gaps > 0 && <Badge variant="warning">{gaps} missing</Badge>}
                </div>
                <div className="space-y-5">
                  {keys.map(k => {
                    const has = view.onFile[k] != null
                    if (!open.includes(k)) {
                      return (
                        <div key={k} className="flex items-start justify-between gap-4 text-sm">
                          <div className="min-w-0">
                            <p className="text-[13px] text-muted-foreground">{FIELDS[k].label}</p>
                            <div className="mt-0.5 break-words text-gray-900"><OnFile id={k} value={view.onFile[k]} /></div>
                          </div>
                          <Button variant="outline" size="sm" aria-label={`${!has || k === 'documents' ? 'Add' : 'Change'} ${FIELDS[k].label.toLowerCase()}`} onClick={() => setOpen(o => [...o, k])}>{!has || k === 'documents' ? 'Add' : 'Change'}</Button>
                        </div>
                      )
                    }
                    return (
                      <div key={k} data-problem={!!errors[k]}>
                        <Editor id={k} kind={view.kind} token={token} value={draft[k]} onFile={view.onFile[k]} errors={errors} needed={needed.includes(k)} onChange={v => set(k, v)} />
                        {!view.missing.includes(k) && (
                          <button type="button" onClick={() => close(k)} className="mt-2 text-[13px] font-medium text-gray-600 underline-offset-4 hover:text-gray-900 hover:underline">
                            {has ? 'Keep what is on file' : 'Not now'}
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>

        <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
          <Lock className="mt-px size-3.5 shrink-0" /> Numbers we already have are partly hidden here. Do not share this link: it opens your details.
        </p>

        <div className="sticky bottom-0 -mx-4 mt-6 border-t border-gray-200 bg-gray-50/95 px-4 py-4 backdrop-blur sm:mx-0 sm:border-0 sm:px-0">
          {notice?.tone === 'error' && <p role="alert" className="mb-3 text-sm text-red-600">{notice.text}</p>}
          <Button type="submit" className="h-11 w-full text-base sm:text-sm" loading={saving}>
            {saving ? 'Saving…' : anyMissing ? 'Save my details' : typed.length ? 'Save changes' : 'Everything is correct'}
          </Button>
        </div>
      </form>
    </Shell>
  )
}
