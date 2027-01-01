'use client'

/**
 * Configuration → Mobile app: the Firebase key pushes go out with, and the phones signed
 * in. Super Admin only (the key is a secret and never comes back from the server).
 */
import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { BellRing, Save, Send, Smartphone, Upload } from 'lucide-react'
import { cn, formatDate } from '@/lib/utils'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import { Card, CardHeader, CardTitle, CardDescription, CardAction, CardContent, CardFooter } from '@/components/ui/Card'
import { Field, Textarea } from '@/components/ui/Input'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import EmptyState from '@/components/ui/EmptyState'
import { FilteredList } from '@/components/ui/ListFilters'

async function call(method, url, body) {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  const j = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(j.error || `Request failed (${res.status})`)
  return j.data
}

export default function MobileAppSettings() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(null)

  const load = useCallback(async () => {
    try { setData(await call('GET', '/api/settings/push')); setError(null) } catch (err) { setError(err.message) }
  }, [])
  useEffect(() => { load() }, [load])

  async function run(name, fn) {
    setBusy(name)
    try { await fn() } catch (err) { toast.error(err.message) } finally { setBusy(null) }
  }
  const save = (patch, done) => run('save', async () => {
    setData(await call('PUT', '/api/settings/push', patch))
    setKey('')
    toast.success(done)
  })
  const test = () => run('test', async () => {
    const r = await call('POST', '/api/settings/push/test')
    if (!r.phones) toast('The key works. Sign in to the app on your phone to receive a test.')
    else if (r.delivered) toast.success(`Sent to ${r.delivered} of your phones`)
    else toast.error(r.error || 'Google did not accept the push')
  })
  const signOut = (d) => run(d.id, async () => {
    if (!confirm(`Sign ${d.person} out of ${d.name ?? 'this phone'}?`)) return
    await call('DELETE', `/api/mobile/devices/${d.id}`)
    toast.success('Signed out')
    await load()
  })

  if (error) return <EmptyState icon={Smartphone} title="Could not load the mobile app settings" description={error} action={<Button variant="outline" onClick={load}>Try again</Button>} />
  if (!data) return <div className="flex justify-center py-16"><LoadingSpinner /></div>

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Push notifications</CardTitle>
            <CardDescription>{data.hasKey ? `Firebase project ${data.projectId}` : 'Needs a key from a Firebase project'}</CardDescription>
          </div>
          <CardAction>
            {!data.enabled ? <Badge>Off</Badge> : <Badge variant="success" dot>On</Badge>}
          </CardAction>
        </CardHeader>
        <CardContent className="space-y-4">
          <Field label="Firebase service account" htmlFor="fcm-key"
            hint={data.canSaveSecrets ? 'Firebase console, Project settings, Service accounts, Generate new private key' : 'Set ENCRYPTION_MASTER_KEY on the server to save keys'}>
            <Textarea id="fcm-key" value={key} onChange={e => setKey(e.target.value)} spellCheck={false} disabled={!data.canSaveSecrets}
              placeholder={data.hasKey ? `Saved (${data.clientEmail}). Paste a new file to replace it` : '{ "type": "service_account", … }'}
              className="min-h-[110px] font-mono text-xs" />
          </Field>
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-gray-600 hover:text-gray-900">
            <Upload className="size-4" /> Choose the JSON file
            <input type="file" accept="application/json,.json" className="sr-only" disabled={!data.canSaveSecrets}
              onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setKey(await f.text()) }} />
          </label>
        </CardContent>
        <CardFooter className="flex-wrap justify-end">
          {data.hasKey && <Button variant="ghost" onClick={() => save({ enabled: !data.enabled }, data.enabled ? 'Push is off' : 'Push is on')} disabled={!!busy}>{data.enabled ? 'Turn off' : 'Turn on'}</Button>}
          {data.enabled && <Button variant="outline" onClick={test} loading={busy === 'test'} disabled={!!busy}>{busy !== 'test' && <Send />} Send me a test</Button>}
          <Button onClick={() => save({ serviceAccount: key, enabled: true }, 'Key saved, push is on')} loading={busy === 'save'} disabled={!key.trim() || !!busy}>{busy !== 'save' && <Save />} Save key</Button>
        </CardFooter>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader>
          <div>
            <CardTitle>Phones</CardTitle>
            <CardDescription>{data.phones} signed in, {data.reachable} reachable by push</CardDescription>
          </div>
        </CardHeader>
        {data.devices.length === 0 ? (
          <EmptyState icon={Smartphone} title="No phones yet" description="Phones appear here once someone signs in to the app." />
        ) : (
          <FilteredList rows={data.devices} text={d => [d.person, d.name, d.appVersion]} date={d => d.lastSeenAt} placeholder="Person or phone…" dateLabel="Last used any day" className="border-t border-gray-100 px-5 py-3">{shown => (
            <ul className="divide-y divide-gray-100 border-t border-gray-100">
              {shown.map(d => (
                <li key={d.id} className="flex items-center gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-gray-900">{d.person}</p>
                    <p className="truncate text-[13px] text-muted-foreground">{[d.name ?? 'Android phone', d.appVersion && `app ${d.appVersion}`, `last used ${formatDate(d.lastSeenAt)}`].filter(Boolean).join(', ')}</p>
                  </div>
                  <BellRing className={cn('size-4 shrink-0', d.push ? 'text-gray-700' : 'text-gray-300')} aria-label={d.push ? 'Push reaches this phone' : 'Push does not reach this phone'} />
                  <Button variant="ghost" size="sm" onClick={() => signOut(d)} disabled={!!busy}>Sign out</Button>
                </li>
              ))}
            </ul>
          )}</FilteredList>
        )}
      </Card>
    </div>
  )
}
