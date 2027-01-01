'use client'

/**
 * Configuration → WhatsApp: the CRM's WhatsApp Business number on Meta's Cloud API.
 * Connection (+ webhook), the message templates Meta must approve, the payment details
 * the templates carry, what goes out on its own, and the message log.
 * Super Admin only (the access token and app secret are secrets).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import {
  MessageCircle, PlugZap, Save, AlertTriangle, CheckCircle2, Copy, Check, RefreshCw, Send, ChevronDown, ChevronUp,
  FileText, Zap, Landmark, Smartphone, History, ExternalLink, UploadCloud, X,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import { Card, CardHeader, CardTitle, CardDescription, CardAction, CardContent, CardFooter } from '@/components/ui/Card'
import { inputClass, selectClass, textareaClass } from '@/components/ui/Input'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import EmptyState from '@/components/ui/EmptyState'
import { Bubble, MessageRow } from '@/components/whatsapp/WhatsAppPanel'
import { TEMPLATE_GROUPS } from '@/lib/whatsapp/templates'
import ListFilters, { NoMatches } from '@/components/ui/ListFilters'
import { NO_RANGE, addRange } from '@/lib/dateRange'

const MASK = '••••••••'
const lc = 'mb-2 block text-sm font-medium leading-none text-gray-900'
const hc = 'mt-1.5 text-xs text-muted-foreground'

async function send(method, url, body) {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  const j = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(j.error || `Request failed (${res.status})`)
  return j
}

function Switch({ on }) {
  return (
    <span className={cn('relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors', on ? 'bg-gray-900' : 'bg-gray-200')}>
      <span className={cn('absolute left-0.5 top-0.5 size-4 rounded-full bg-white shadow-sm transition-transform', on ? 'translate-x-4' : 'translate-x-0')} />
    </span>
  )
}

function SwitchRow({ label, hint, on, onChange, children }) {
  return (
    <div className="py-3">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-gray-900">{label}</p>
          {hint && <p className="mt-0.5 text-[13px] text-muted-foreground">{hint}</p>}
        </div>
        <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className="mt-0.5 shrink-0">
          <Switch on={on} />
        </button>
      </div>
      {children}
    </div>
  )
}

function CopyField({ label, value, mono = true, aside }) {
  const [done, setDone] = useState(false)
  return (
    <div>
      <p className={lc}>{label}</p>
      <div className="flex items-center gap-1.5">
        <code className={cn('min-w-0 flex-1 truncate rounded-md border border-gray-200 bg-gray-50 px-2.5 py-2 text-xs text-gray-800', mono && 'font-mono')} title={value}>{value}</code>
        <Button variant="outline" size="icon-sm" aria-label={`Copy ${label}`} title="Copy"
          onClick={async () => { try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500) } catch { toast.error('Copy failed — select it instead') } }}>
          {done ? <Check className="text-emerald-600" /> : <Copy />}
        </Button>
        {aside}
      </div>
    </div>
  )
}

function SecretInput({ id, label, saved, hint, value, onChange, cleared, onClear, placeholder, help }) {
  return (
    <div>
      <label htmlFor={id} className={lc}>{label}</label>
      <div className="flex items-center gap-2">
        {/* new-password: Chrome ignores autocomplete="off" on password fields and fills the
            CRM sign-in password here, which Save would then store as the token. */}
        <input id={id} name={id} type="password" autoComplete="new-password" data-1p-ignore data-lpignore="true"
          spellCheck={false} value={value} onChange={e => onChange(e.target.value)}
          placeholder={cleared ? 'Will be removed when you save' : saved ? `Saved (${hint ?? '••••'}) — type to replace` : placeholder}
          className={cn(inputClass, 'font-mono')} />
        {saved && !cleared && !value && (
          <Button variant="ghost" size="sm" onClick={() => onClear(true)} className="shrink-0 text-gray-500">Remove</Button>
        )}
        {cleared && (
          <Button variant="ghost" size="icon-sm" onClick={() => onClear(false)} aria-label="Keep the saved value" title="Keep the saved value" className="shrink-0 text-gray-500"><X /></Button>
        )}
      </div>
      {help && <p className={hc}>{help}</p>}
    </div>
  )
}

// ── Connection ───────────────────────────────────────────────────────────────

function SetupGuide({ webhookUrl }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="rounded-lg border border-gray-200/80">
      <button type="button" onClick={() => setOpen(v => !v)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-medium text-gray-900">
        How to get these from Meta
        {open ? <ChevronUp className="size-4 text-gray-400" /> : <ChevronDown className="size-4 text-gray-400" />}
      </button>
      {open && (
        <ol className="list-decimal space-y-2 border-t border-gray-100 px-4 py-3 pl-8 text-[13px] leading-relaxed text-gray-600">
          <li>In <a href="https://developers.facebook.com/apps" target="_blank" rel="noopener noreferrer" className="font-medium text-gray-900 underline-offset-4 hover:underline">Meta for Developers</a>, create an app of type <b>Business</b> (or open yours) and add the <b>WhatsApp</b> product. Connect it to the Enfinito business portfolio.</li>
          <li><b>WhatsApp → API Setup</b> shows the <b>Phone number ID</b> and the <b>WhatsApp Business account ID</b>. Add the business’s real number there (Meta’s test number only reaches up to five numbers you list).</li>
          <li>Make a lasting token: <b>Business settings → Users → System users</b> → add a system user (Admin) → <b>Add assets</b>: the app and the WhatsApp account (full control) → <b>Generate new token</b> for the app with <code className="rounded bg-gray-100 px-1">whatsapp_business_messaging</code> and <code className="rounded bg-gray-100 px-1">whatsapp_business_management</code>, expiry <b>Never</b>. The temporary token on API Setup stops working after 24 hours.</li>
          <li><b>App settings → Basic → App secret</b> (Show): it signs the delivery updates Meta sends the CRM.</li>
          <li><b>WhatsApp → Configuration → Webhook → Edit</b>: callback URL <code className="break-all rounded bg-gray-100 px-1">{webhookUrl}</code> and the verify token below, then <b>Manage</b> and subscribe to <b>messages</b> and <b>message_template_status_update</b>.</li>
          <li>Save here, <b>Test connection</b>, then submit the message templates below. Meta reviews each one, usually within minutes.</li>
          <li>Payments: add a payment method to the WhatsApp account in Business settings, or messages stop after the free allowance.</li>
        </ol>
      )}
    </div>
  )
}

function ConnectionCard({ data, onSaved }) {
  const s = data.settings
  const [form, setForm] = useState(null)
  const [token, setToken] = useState('')
  const [tokenCleared, setTokenCleared] = useState(false)
  const [secret, setSecret] = useState('')
  const [secretCleared, setSecretCleared] = useState(false)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(null)
  const [result, setResult] = useState(null)
  const [testTo, setTestTo] = useState('')

  useEffect(() => {
    setForm({ enabled: s.enabled, phoneNumberId: s.phoneNumberId, wabaId: s.wabaId, apiVersion: s.apiVersion })
    setToken(''); setTokenCleared(false); setSecret(''); setSecretCleared(false)
  }, [s])
  if (!form) return null
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  async function save(extra = {}) {
    setSaving(true)
    try {
      const j = await send('PUT', '/api/settings/whatsapp/meta', {
        ...form,
        accessToken: token.trim() ? token.trim() : tokenCleared ? '' : MASK,
        appSecret: secret.trim() ? secret.trim() : secretCleared ? '' : MASK,
        ...extra,
      })
      toast.success(extra.regenerateVerifyToken ? 'New verify token made — paste it into Meta' : 'WhatsApp settings saved')
      onSaved(j.data)
    } catch (err) { toast.error(err.message) }
    finally { setSaving(false) }
  }

  async function test(action) {
    setTesting(action)
    try {
      const j = await send('POST', '/api/settings/whatsapp/meta/test', {
        action, ...(action === 'message' ? { to: testTo } : {}),
        phoneNumberId: form.phoneNumberId, wabaId: form.wabaId, apiVersion: form.apiVersion,
        ...(token.trim() ? { accessToken: token.trim() } : {}),
      })
      if (action === 'connection') setResult(j)
      if (j.ok) toast.success(j.message)
      else toast.error(j.message || 'That did not work')
    } catch (err) { toast.error(err.message) }
    finally { setTesting(null) }
  }

  const status = !s.enabled ? <Badge>Off</Badge>
    : data.ready ? <Badge variant="success" dot>On</Badge> : <Badge variant="warning" dot>Incomplete</Badge>

  return (
    <Card>
      <CardHeader>
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50">
            <MessageCircle className="size-4 text-emerald-700" />
          </div>
          <div className="min-w-0">
            <CardTitle>WhatsApp Business (Meta Cloud API)</CardTitle>
            <CardDescription>The number every WhatsApp message from the CRM goes from: billing to clients, portal invites, onboarding and approvals.</CardDescription>
          </div>
        </div>
        <CardAction>{status}</CardAction>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="rounded-lg border border-gray-200/80 px-4">
          <SwitchRow label="Send messages to clients on WhatsApp" on={form.enabled} onChange={v => set('enabled', v)}
            hint={form.enabled ? 'Staff can send from invoices and quotations, and the automatic messages below go out.' : 'Nothing is sent on WhatsApp.'} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="wa-pnid" className={lc}>Phone number ID</label>
            <input id="wa-pnid" inputMode="numeric" value={form.phoneNumberId} onChange={e => set('phoneNumberId', e.target.value.replace(/\D/g, ''))} placeholder="e.g. 106540352242922" className={cn(inputClass, 'font-mono')} />
          </div>
          <div>
            <label htmlFor="wa-waba" className={lc}>WhatsApp Business account ID</label>
            <input id="wa-waba" inputMode="numeric" value={form.wabaId} onChange={e => set('wabaId', e.target.value.replace(/\D/g, ''))} placeholder="e.g. 102290129340398" className={cn(inputClass, 'font-mono')} />
          </div>
          <div className="sm:col-span-2">
            <SecretInput id="wa-token" label="Access token" saved={!!s.accessToken} hint={s.accessTokenHint} value={token}
              onChange={v => { setToken(v); setTokenCleared(false) }} cleared={tokenCleared} onClear={setTokenCleared} placeholder="EAAG…"
              help="A System User token that does not expire (see the steps below)." />
          </div>
          <div>
            <SecretInput id="wa-secret" label="App secret" saved={!!s.appSecret} hint={s.appSecretHint} value={secret}
              onChange={v => { setSecret(v); setSecretCleared(false) }} cleared={secretCleared} onClear={setSecretCleared} placeholder="32 characters"
              help="Delivery updates and replies are only accepted with it." />
          </div>
          <div>
            <label htmlFor="wa-ver" className={lc}>Graph API version</label>
            <input id="wa-ver" value={form.apiVersion} onChange={e => set('apiVersion', e.target.value.trim())} placeholder="v26.0" className={cn(inputClass, 'font-mono')} />
            <p className={hc}>Meta keeps each version for about two years.</p>
          </div>
        </div>

        <div className="grid gap-4 rounded-lg border border-gray-200/80 bg-gray-50/60 p-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <p className="text-sm font-medium text-gray-900">Webhook</p>
            <p className="mt-0.5 text-[13px] text-muted-foreground">Paste both into the Meta app (WhatsApp → Configuration) so the CRM learns what was delivered and read, and sees clients’ replies.</p>
          </div>
          <div className="sm:col-span-2"><CopyField label="Callback URL" value={data.webhookUrl} /></div>
          <div className="sm:col-span-2">
            <CopyField label="Verify token" value={s.verifyToken}
              aside={<Button variant="ghost" size="sm" onClick={() => save({ regenerateVerifyToken: true })} disabled={saving} className="shrink-0 text-gray-500" title="Make a new verify token">New</Button>} />
          </div>
        </div>

        {result?.ok && result.phone && (
          <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
            <span>
              <b>{result.phone.name ?? 'WhatsApp Business'}</b> · {result.phone.number}
              {result.phone.quality && <> · quality {result.phone.quality}</>}
              {result.phone.nameStatus && result.phone.nameStatus !== 'APPROVED' && <> · display name {String(result.phone.nameStatus).toLowerCase().replace(/_/g, ' ')}</>}
              {result.templates != null && <> · {result.templates} template{result.templates === 1 ? '' : 's'} on the account</>}
              {result.templatesError && <span className="block text-amber-700">{result.templatesError}</span>}
            </span>
          </div>
        )}
        {result && !result.ok && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" /><span>{result.message}</span>
          </div>
        )}

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <input value={testTo} onChange={e => setTestTo(e.target.value)} placeholder="Your WhatsApp number, e.g. 01712345678" className={cn(inputClass, 'sm:max-w-xs')} />
          <Button variant="outline" onClick={() => test('message')} loading={testing === 'message'} disabled={!testTo.trim()}>
            {testing !== 'message' && <Send />} Send Meta’s test message
          </Button>
        </div>

        <SetupGuide webhookUrl={data.webhookUrl} />
      </CardContent>
      <CardFooter className="justify-end gap-2">
        <Button variant="outline" onClick={() => test('connection')} loading={testing === 'connection'}>{testing !== 'connection' && <PlugZap />} Test connection</Button>
        <Button onClick={() => save()} loading={saving}>{!saving && <Save />} Save</Button>
      </CardFooter>
    </Card>
  )
}

// ── Templates ────────────────────────────────────────────────────────────────

const TPL_STATUS = {
  APPROVED: { label: 'Approved', variant: 'success' },
  PENDING:  { label: 'In review', variant: 'warning' },
  IN_APPEAL:{ label: 'In appeal', variant: 'warning' },
  REJECTED: { label: 'Rejected', variant: 'danger' },
  PAUSED:   { label: 'Paused', variant: 'danger' },
  DISABLED: { label: 'Disabled', variant: 'danger' },
  MISSING:  { label: 'Not submitted', variant: 'default' },
  UNKNOWN:  { label: 'Unknown', variant: 'default' },
}

function TemplateRow({ t }) {
  const [open, setOpen] = useState(false)
  const st = TPL_STATUS[t.status] ?? { label: t.status, variant: 'default' }
  return (
    <div className="px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-gray-900">{t.label} <code className="ml-1 rounded bg-gray-100 px-1.5 py-0.5 font-mono text-[11px] font-normal text-gray-600">{t.name}</code></p>
          <p className="mt-0.5 text-xs text-muted-foreground">{t.when}</p>
          {t.reason && <p className="mt-0.5 text-xs text-red-600">Meta: {t.reason}</p>}
          {t.needsBank && <p className="mt-0.5 text-xs text-amber-700">Needs the bank account (Payment details) before it can be submitted.</p>}
          {t.differs && t.status !== 'MISSING' && <p className="mt-0.5 text-xs text-amber-700">Meta’s copy differs from the text below (bank details or address changed). Update it so they match.</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Badge variant={st.variant} dot>{st.label}</Badge>
          <Button variant="ghost" size="icon-xs" onClick={() => setOpen(v => !v)} aria-label={open ? 'Hide the text' : 'Show the text'} title={open ? 'Hide the text' : 'Show the text'}>
            {open ? <ChevronUp /> : <ChevronDown />}
          </Button>
        </div>
      </div>
      {open && (
        <div className="mt-3 grid gap-3 md:grid-cols-[minmax(0,1fr)_14rem]">
          <Bubble text={t.body} button={t.button} payButton={t.payButton} />
          <ol className="space-y-1 text-xs text-muted-foreground">
            {t.vars.map((v, i) => <li key={v}><code className="font-mono text-gray-700">{`{{${i + 1}}}`}</code> {v}</li>)}
            {t.buttonUrl && <li className="break-all pt-1">{t.payButton ? `${t.button} opens` : 'Button opens'} <code className="font-mono text-gray-700">{t.buttonUrl}</code></li>}
            {t.payButtonUrl && <li className="break-all">{t.payButton} opens <code className="font-mono text-gray-700">{t.payButtonUrl}</code>: the invoice’s Enfinito Pay link, for what is due</li>}
          </ol>
        </div>
      )}
    </div>
  )
}

function TemplatesCard({ connected, reloadKey }) {
  const [d, setD] = useState(null)
  const [busy, setBusy] = useState(null)

  const load = useCallback((fresh = false) => {
    send('GET', `/api/settings/whatsapp/templates${fresh ? '?fresh=1' : ''}`).then(j => setD(j.data)).catch(err => setD({ error: err.message, templates: {} }))
  }, [])
  useEffect(() => { if (connected) load() }, [connected, load, reloadKey])

  async function act(action) {
    setBusy(action)
    try {
      const j = await send('POST', '/api/settings/whatsapp/templates', { action })
      const ok = j.data.results.filter(r => r.ok)
      const bad = j.data.results.filter(r => !r.ok)
      if (ok.length) toast.success(`${ok.length} template${ok.length === 1 ? '' : 's'} sent to Meta for review`)
      for (const r of bad) toast.error(`${r.name}: ${r.error}`, { duration: 8000 })
      if (!ok.length && !bad.length) toast('Nothing to submit')
      setD(j.data.statuses)
    } catch (err) { toast.error(err.message) }
    finally { setBusy(null) }
  }

  const list = d ? Object.values(d.templates ?? {}) : []
  const missing = list.filter(t => t.status === 'MISSING' && !t.needsBank).length
  const differs = list.filter(t => t.differs && t.status !== 'MISSING').length
  const approved = list.filter(t => t.status === 'APPROVED').length

  return (
    <Card>
      <CardHeader>
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-gray-200/80 bg-white shadow-xs"><FileText className="size-4 text-gray-700" /></div>
          <div className="min-w-0">
            <CardTitle>Message templates</CardTitle>
            <CardDescription>Every message the CRM sends on WhatsApp. Meta must approve each one first. Wording from the Enfinito template pack; none carries a password.</CardDescription>
          </div>
        </div>
        {d && !d.error && <CardAction><Badge variant={approved === list.length ? 'success' : 'default'}>{approved} of {list.length} approved</Badge></CardAction>}
      </CardHeader>
      <CardContent className="space-y-4">
        {!connected ? (
          <p className="text-[13px] text-muted-foreground">Save the connection first: the templates are read from and submitted to the WhatsApp Business account.</p>
        ) : !d ? <LoadingSpinner className="py-8" /> : d.error ? (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" /><span>{d.error}</span>
          </div>
        ) : (
          <>
            {!d.hasBank && (
              <p className="flex items-start gap-1.5 text-[13px] text-amber-700">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                The invoice, payment details and reminder templates carry your bank details. Choose the bank account under Payment details first.
              </p>
            )}
            {TEMPLATE_GROUPS.map(g => {
              const rows = list.filter(t => t.group === g.id)
              if (!rows.length) return null
              return (
                <section key={g.id} aria-label={g.label}>
                  <div className="mb-2 flex items-baseline justify-between gap-3">
                    <h4 className="text-[13px] font-semibold text-gray-900">{g.label}</h4>
                    <span className="text-xs text-muted-foreground">{g.hint}</span>
                  </div>
                  <div className="divide-y divide-gray-100 overflow-hidden rounded-lg border border-gray-200/80">
                    {rows.map(t => <TemplateRow key={t.key} t={t} />)}
                  </div>
                </section>
              )
            })}
          </>
        )}
      </CardContent>
      {connected && d && !d.error && (
        <CardFooter className="flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={() => { setD(null); load(true) }} disabled={!!busy}><RefreshCw /> Refresh</Button>
          {differs > 0 && (
            <Button variant="outline" onClick={() => act('update')} loading={busy === 'update'}>{busy !== 'update' && <RefreshCw />} Update {differs} at Meta</Button>
          )}
          <Button onClick={() => act('submit')} loading={busy === 'submit'} disabled={!missing}>
            {busy !== 'submit' && <UploadCloud />} {missing ? `Submit ${missing} to Meta` : 'All submitted'}
          </Button>
        </CardFooter>
      )}
    </Card>
  )
}

// ── Payment details ──────────────────────────────────────────────────────────

function PaymentDetailsCard({ data, onSaved }) {
  const saved = data.settings.paymentDetails
  const [ids, setIds] = useState(saved.accountIds)
  const [note, setNote] = useState(saved.note)
  const [saving, setSaving] = useState(false)
  useEffect(() => { setIds(saved.accountIds); setNote(saved.note) }, [saved])
  const dirty = JSON.stringify(ids) !== JSON.stringify(saved.accountIds) || note !== saved.note
  const toggle = (id) => setIds(cur => (cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id]))

  async function save() {
    setSaving(true)
    try {
      const j = await send('PUT', '/api/settings/whatsapp/meta', { paymentDetails: { accountIds: ids, note } })
      toast.success('Payment details saved. Update the templates at Meta if their text changed.')
      onSaved(j.data)
    } catch (err) { toast.error(err.message) }
    finally { setSaving(false) }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-gray-200/80 bg-white shadow-xs"><Landmark className="size-4 text-gray-700" /></div>
          <div className="min-w-0">
            <CardTitle>Payment details</CardTitle>
            <CardDescription>The accounts clients pay into: printed in the invoice, reminder and payment-details templates, and on the invoice page they open.</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {data.accounts.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">No bank or mobile wallet accounts yet. Add them in Accounts → Money accounts.</p>
        ) : (
          <div className="divide-y divide-gray-100 overflow-hidden rounded-lg border border-gray-200/80">
            {data.accounts.map(a => {
              const on = ids.includes(a.id)
              return (
                <label key={a.id} className={cn('flex cursor-pointer items-start gap-3 px-4 py-3 hover:bg-gray-50/70', on && 'bg-emerald-50/40')}>
                  <input type="checkbox" checked={on} onChange={() => toggle(a.id)} className="mt-0.5 size-4 rounded border-gray-300 text-gray-900" />
                  {a.type === 'MFS' ? <Smartphone className="mt-0.5 size-4 shrink-0 text-gray-400" /> : <Landmark className="mt-0.5 size-4 shrink-0 text-gray-400" />}
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-gray-900">{a.name} <span className="font-normal text-muted-foreground">· {a.typeLabel}{a.currency !== 'BDT' ? ` · ${a.currency}` : ''}</span></span>
                    <span className="block truncate text-xs text-muted-foreground">{a.detail || '—'}</span>
                    {!a.complete && (
                      <span className="block text-xs text-amber-700">
                        Missing the {(a.missing?.length ? a.missing : ['bank details']).join(', ').replace(/, ([^,]*)$/, ' and $1')}: add {a.missing?.length > 1 ? 'them' : 'it'} in{' '}
                        <a href={`/admin/finance/accounts/${a.id}`} className="underline underline-offset-2">Finance → Money accounts</a>
                        {' '}(Edit). The templates print {a.missing?.length > 1 ? 'them' : 'it'}.
                      </span>
                    )}
                  </span>
                  {on && <Badge variant="outline">{ids.indexOf(a.id) + 1}</Badge>}
                </label>
              )
            })}
          </div>
        )}
        <div>
          <label htmlFor="wa-note" className={lc}>Note on the invoice page (optional)</label>
          <textarea id="wa-note" rows={2} value={note} onChange={e => setNote(e.target.value)} maxLength={300}
            placeholder="e.g. Please add the bank charges for transfers from abroad." className={cn(textareaClass, 'min-h-0 resize-none')} />
          <p className={hc}>Shown under the accounts on the page clients open. Not part of the templates.</p>
        </div>
      </CardContent>
      <CardFooter className="justify-end">
        <Button onClick={save} loading={saving} disabled={!dirty}>{!saving && <Save />} Save</Button>
      </CardFooter>
    </Card>
  )
}

// ── Automatic messages ───────────────────────────────────────────────────────

function NumberField({ label, value, onChange, min = 0, max = 30, suffix }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-gray-700">{label}</span>
      <span className="flex items-center gap-2">
        <input type="number" min={min} max={max} value={value} onChange={e => onChange(Math.max(min, Math.min(max, Number(e.target.value) || 0)))}
          className={cn(inputClass, 'w-20 tabular-nums')} />
        {suffix && <span className="text-[13px] text-muted-foreground">{suffix}</span>}
      </span>
    </label>
  )
}

function AutomationCard({ data, onSaved }) {
  const s = data.settings
  const [auto, setAuto] = useState(s.auto)
  const [r, setR] = useState(s.reminders)
  const [adv, setAdv] = useState({ templatePrefix: s.templatePrefix, language: s.language })
  const [showAdv, setShowAdv] = useState(false)
  const [saving, setSaving] = useState(false)
  useEffect(() => { setAuto(s.auto); setR(s.reminders); setAdv({ templatePrefix: s.templatePrefix, language: s.language }) }, [s])
  const setA = (k, v) => setAuto(x => ({ ...x, [k]: v }))
  const setRem = (k, v) => setR(x => ({ ...x, [k]: v }))
  const dirty = JSON.stringify([auto, r, adv]) !== JSON.stringify([s.auto, s.reminders, { templatePrefix: s.templatePrefix, language: s.language }])

  async function save() {
    setSaving(true)
    try {
      const j = await send('PUT', '/api/settings/whatsapp/meta', { auto, reminders: r, ...adv })
      toast.success('Automatic messages saved')
      onSaved(j.data)
    } catch (err) { toast.error(err.message) }
    finally { setSaving(false) }
  }

  const schedule = [
    r.daysBefore > 0 && `${r.daysBefore} day${r.daysBefore === 1 ? '' : 's'} before the due date`,
    r.onDueDate && 'on the due date',
    r.overdueMax > 0 && (r.overdueEvery > 0 && r.overdueMax > 1 ? `the day after it, then every ${r.overdueEvery} days, ${r.overdueMax} at most` : 'the day after it'),
  ].filter(Boolean)

  return (
    <Card>
      <CardHeader>
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-gray-200/80 bg-white shadow-xs"><Zap className="size-4 text-gray-700" /></div>
          <div className="min-w-0">
            <CardTitle>Automatic messages</CardTitle>
            <CardDescription>What goes out without anyone pressing send, once its template is approved. Each goes once per event.</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="divide-y divide-gray-100 rounded-lg border border-gray-200/80 px-4">
          <SwitchRow label="Invoice, when it is issued" hint="enf_svc_invoice with the bank details, when a draft invoice is marked sent." on={auto.invoiceOnIssue} onChange={v => setA('invoiceOnIssue', v)} />
          <SwitchRow label="Quotation, when it is marked sent" hint="enf_svc_quotation, from the quotation’s Mark as sent." on={auto.quotationOnSend} onChange={v => setA('quotationOnSend', v)} />
          <SwitchRow label="Payment confirmation" hint="After each payment is confirmed: “bank transfer verified” (enf_svc_payment_received), “payment received” for cash, cheque, mobile wallet or card (enf_svc_payment_confirmed), or “payment successful” for Enfinito Pay (enf_svc_payment_success), with the balance left." on={auto.paymentReceived} onChange={v => setA('paymentReceived', v)} />
          <SwitchRow label="Paid invoice" hint="enf_svc_invoice_paid with the paid invoice, when the last payment lands." on={auto.invoicePaid} onChange={v => setA('invoicePaid', v)} />
          <SwitchRow label="Client portal" hint="enf_portal_invite with the activation link when a client (or a person on one) is added, and enf_portal_activated once they set their password." on={auto.clientPortal !== false} onChange={v => setA('clientPortal', v)} />
          <SwitchRow label="Team & partners" hint="Onboarding invites, new staff accounts (no password: it goes by email), profiles for HR to review, approvals, and freelancer / agency invites with their set-password link." on={auto.team !== false} onChange={v => setA('team', v)} />
          <SwitchRow label="Envo & NCOM bills" hint="Customers who pay inside Envo or NCOM: their unpaid bill (envo_payment_due / ncom_payment_due, 30 minutes after it arrives) with Pay Now to their billing and the CRM's invoice, a reminder before the due date (the days set below), and each payment (…_payment_success). Sent within the reminder hours." on={auto.products !== false} onChange={v => setA('products', v)} />
          <SwitchRow label="Due reminders" on={r.enabled} onChange={v => setRem('enabled', v)}
            hint={r.enabled ? (schedule.length ? `While unpaid: ${schedule.join('; ')}. From ${r.hour}:00 (Dhaka), never after 21:00, at most one a day.` : 'No reminder is set below.') : 'No automatic reminders. Staff can still send one from the invoice.'}>
            {r.enabled && (
              <div className="mt-3 grid grid-cols-2 gap-4 rounded-lg bg-gray-50/80 p-3 sm:grid-cols-4">
                <NumberField label="Before the due date" value={r.daysBefore} onChange={v => setRem('daysBefore', v)} suffix="days" />
                <NumberField label="Overdue: every" value={r.overdueEvery} onChange={v => setRem('overdueEvery', v)} suffix="days" />
                <NumberField label="Overdue: at most" value={r.overdueMax} max={10} onChange={v => setRem('overdueMax', v)} suffix="times" />
                <NumberField label="Send from" value={r.hour} max={20} onChange={v => setRem('hour', v)} suffix=":00" />
                <label className="col-span-2 flex items-center gap-2 text-[13px] text-gray-700 sm:col-span-4">
                  <input type="checkbox" checked={r.onDueDate} onChange={e => setRem('onDueDate', e.target.checked)} className="size-4 rounded border-gray-300" />
                  Also on the due date itself
                </label>
              </div>
            )}
          </SwitchRow>
        </div>
        <button type="button" onClick={() => setShowAdv(v => !v)} className="mt-4 flex items-center gap-1.5 text-[13px] font-medium text-gray-500 hover:text-gray-900">
          {showAdv ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />} Template names and language
        </button>
        {showAdv && (
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="wa-prefix" className={lc}>Name prefix</label>
              <input id="wa-prefix" value={adv.templatePrefix} onChange={e => setAdv(a => ({ ...a, templatePrefix: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') }))} className={cn(inputClass, 'font-mono')} />
              <p className={hc}>Templates are named <code className="font-mono">{adv.templatePrefix || 'enf'}_svc_invoice</code>, <code className="font-mono">{adv.templatePrefix || 'enf'}_portal_invite</code>… Change it only to keep a second CRM (e.g. <code className="font-mono">demo</code>) apart on a shared WhatsApp account.</p>
            </div>
            <div>
              <label htmlFor="wa-lang" className={lc}>Language</label>
              <select id="wa-lang" value={adv.language} onChange={e => setAdv(a => ({ ...a, language: e.target.value }))} className={selectClass}>
                <option value="en">English (en)</option>
                <option value="en_US">English US (en_US)</option>
                <option value="en_GB">English UK (en_GB)</option>
              </select>
            </div>
          </div>
        )}
      </CardContent>
      <CardFooter className="justify-end">
        <Button onClick={save} loading={saving} disabled={!dirty}>{!saving && <Save />} Save</Button>
      </CardFooter>
    </Card>
  )
}

// ── Message log ──────────────────────────────────────────────────────────────

const LOG_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'failed', label: 'Not sent' },
  { id: 'replies', label: 'Replies' },
  { id: 'auto', label: 'Automatic' },
]

function LogCard({ reloadKey, last30 }) {
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [range, setRange] = useState(NO_RANGE)
  const [rows, setRows] = useState(null)
  const [more, setMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)

  const query = useCallback(() => {
    const qs = addRange(new URLSearchParams({ filter, limit: '30' }), range)
    if (search.trim()) qs.set('search', search.trim())
    return qs
  }, [filter, search, range])

  const load = useCallback(() => {
    setRows(null)
    send('GET', `/api/settings/whatsapp/messages?${query()}`).then(j => { setRows(j.data); setMore(j.more) }).catch(() => setRows([]))
  }, [query])
  useEffect(() => { load() }, [load, reloadKey])

  async function loadMore() {
    setLoadingMore(true)
    try {
      const j = await send('GET', `/api/settings/whatsapp/messages?${query()}&before=${encodeURIComponent(rows[rows.length - 1].createdAt)}`)
      setRows(r => [...r, ...j.data]); setMore(j.more)
    } catch (err) { toast.error(err.message) }
    finally { setLoadingMore(false) }
  }

  const sent = ['SENT', 'DELIVERED', 'READ'].reduce((n, k) => n + (last30?.[k] ?? 0), 0)
  return (
    <Card>
      <CardHeader>
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-gray-200/80 bg-white shadow-xs"><History className="size-4 text-gray-700" /></div>
          <div className="min-w-0">
            <CardTitle>Message log</CardTitle>
            <CardDescription>
              {sent} sent in the last 30 days{last30?.READ ? `, ${last30.READ} read` : ''}{last30?.FAILED ? `, ${last30.FAILED} failed` : ''}.
            </CardDescription>
          </div>
        </div>
        <CardAction>
          <Button variant="ghost" size="icon-sm" onClick={load} aria-label="Refresh" title="Refresh"><RefreshCw /></Button>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-1.5" role="tablist">
          {LOG_FILTERS.map(f => (
            <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} onClick={() => setFilter(f.id)}
              className={cn('rounded-md px-2.5 py-1 text-[13px] font-medium', filter === f.id ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-100')}>
              {f.label}
            </button>
          ))}
        </div>
        <ListFilters search={search} onSearch={setSearch} range={range} onRange={setRange} debounceMs={300} placeholder="Name, number or text…" dateLabel="Any day" />
        {!rows ? <LoadingSpinner className="py-8" /> : rows.length === 0 && (search.trim() || range.from || range.to) ? (
          <NoMatches onClear={() => { setSearch(''); setRange(NO_RANGE) }} />
        ) : rows.length === 0 ? (
          <EmptyState icon={MessageCircle} title="No messages yet" description="Messages sent from invoices and quotations, and clients’ replies, show here." />
        ) : (
          <div className="divide-y divide-gray-100 overflow-hidden rounded-lg border border-gray-200/80">
            {rows.map(m => <MessageRow key={m.id} m={m} showDoc />)}
          </div>
        )}
        {more && rows?.length > 0 && (
          <div className="flex justify-center"><Button variant="ghost" size="sm" onClick={loadMore} loading={loadingMore}>Older messages</Button></div>
        )}
      </CardContent>
    </Card>
  )
}

// ── Section ──────────────────────────────────────────────────────────────────

export default function WhatsAppSettings() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [tplKey, setTplKey] = useState(0)

  const load = useCallback(() => {
    setError(null)
    send('GET', '/api/settings/whatsapp/meta').then(j => setData(j.data)).catch(err => setError(err.message))
  }, [])
  useEffect(() => { load() }, [load])

  const onSaved = useCallback((d) => { setData(d); setTplKey(k => k + 1) }, [])
  const connected = useMemo(() => !!(data?.settings.phoneNumberId && data?.settings.accessToken && data?.settings.wabaId), [data])

  if (error) {
    return (
      <Card>
        <EmptyState icon={AlertTriangle} title="WhatsApp settings could not be loaded" description={error}
          action={<Button variant="outline" onClick={load}>Retry</Button>} />
      </Card>
    )
  }
  if (!data) return <LoadingSpinner className="py-16" />

  return (
    <div className="space-y-4">
      <ConnectionCard data={data} onSaved={onSaved} />
      <TemplatesCard connected={connected} reloadKey={tplKey} />
      <PaymentDetailsCard data={data} onSaved={onSaved} />
      <AutomationCard data={data} onSaved={onSaved} />
      <LogCard reloadKey={tplKey} last30={data.last30} />
      <p className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
        <ExternalLink className="size-3.5" />
        Templates, quality rating and billing are managed in <a href="https://business.facebook.com/wa/manage/home/" target="_blank" rel="noopener noreferrer" className="font-medium text-gray-700 underline-offset-4 hover:underline">WhatsApp Manager</a>.
      </p>
    </div>
  )
}
