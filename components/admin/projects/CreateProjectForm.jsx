'use client'

import { useState, useEffect, useMemo, useRef } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Loader2, ArrowLeft, Plus, RefreshCw, Package, Repeat } from 'lucide-react'
import toast from 'react-hot-toast'
import ClientSearch from '@/components/ui/ClientSearch'
import Select from '@/components/ui/Select'
import DatePicker from '@/components/ui/DatePicker'
import Button from '@/components/ui/Button'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Input, Textarea, Field } from '@/components/ui/Input'
import { cn } from '@/lib/utils'
import { dhakaDayKey } from '@/lib/dhakaTime'
import { projectVentureIds } from '@/lib/units'
import TeamMembersField, { teamFromProject } from '@/components/admin/projects/TeamMembersField'

const schema = z.object({
  name:             z.string().min(1, 'Project name required'),
  description:      z.string().optional(),
  clientId:         z.string().min(1, 'Client required'),
  // Every venture working on the project; the first is the lead.
  ventures:         z.array(z.string().min(1)).min(1, 'Choose at least one venture'),
  category:         z.string().min(1, 'Category required'),
  subcategory:      z.string().optional(),
  projectType:      z.enum(['FIXED', 'MONTHLY'], { required_error: 'Project type required' }),
  projectManagerId: z.string().optional(),
  // People on the project's team (staff logins): they see the project and submit
  // their own expenses on it from My Expenses.
  teamMembers:      z.array(z.object({ id: z.string().min(1), name: z.string().optional(), avatar: z.string().nullable().optional() })).default([]),
  priority:         z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
  startDate:        z.string().optional(),
  deadline:         z.string().optional(),
  budget:           z.coerce.number().min(0).optional(),
  currency:         z.string().default('BDT'),
  tags:             z.string().optional(),
})

// toJSON strips _id → id; we must use .id not ._id when extracting populated refs
function extractId(ref) {
  if (!ref) return ''
  if (typeof ref === 'string') return ref
  return ref.id ?? ref._id?.toString() ?? ''
}

const VENTURE_DOT = {
  ENSTUDIO: 'bg-violet-500',
  ENTECH:   'bg-blue-500',
  ENMARK:   'bg-emerald-500',
  _default: 'bg-gray-400',
}

const PRIORITY_CONFIG = {
  LOW:    { label: 'Low',    color: 'text-gray-500'  },
  MEDIUM: { label: 'Medium', color: 'text-amber-600' },
  HIGH:   { label: 'High',   color: 'text-orange-600'},
  URGENT: { label: 'Urgent', color: 'text-red-600'   },
}

const optionCard = (active) => cn(
  'rounded-lg border p-4 text-left transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
  active
    ? 'border-gray-900 bg-white ring-1 ring-gray-900'
    : 'border-gray-200/80 bg-white hover:bg-gray-50'
)

function SectionCard({ title, children }) {
  return (
    <Card>
      <CardHeader className="px-6 pb-4 pt-5">
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="px-6 pb-6">{children}</CardContent>
    </Card>
  )
}

export default function CreateProjectForm({ project }) {
  const router   = useRouter()
  const isEdit   = !!project
  // Allow pre-selecting a client when arriving from a client/company page.
  const prefillClientId = useSearchParams().get('clientId') ?? ''
  const [managers,      setManagers]      = useState([])
  const [ventures,      setVentures]      = useState([])
  const [svcMap,        setSvcMap]        = useState({})
  const [configLoading, setConfigLoading] = useState(true)

  const { register, control, handleSubmit, watch, setValue, getValues, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: isEdit ? {
      name:             project.name             ?? '',
      description:      project.description      ?? '',
      clientId:         extractId(project.clientId),
      ventures:         projectVentureIds(project),
      category:         project.category          ?? '',
      subcategory:      project.subcategory       ?? '',
      projectType:      project.projectType       ?? 'FIXED',
      projectManagerId: extractId(project.projectManagerId),
      teamMembers:      teamFromProject(project),
      priority:         project.priority          ?? 'MEDIUM',
      // Calendar day in the business timezone (Asia/Dhaka), not the UTC date.
      startDate:        project.startDate ? dhakaDayKey(project.startDate) : '',
      deadline:         project.deadline  ? dhakaDayKey(project.deadline)  : '',
      budget:           project.budget    ?? '',
      currency:         'BDT',
      tags:             project.tags       ?? '',
    } : {
      clientId: prefillClientId,
      ventures: [],
      teamMembers: [],
      priority: 'MEDIUM',
      currency: 'BDT',
      projectType: undefined,
    },
  })

  const chosen      = watch('ventures')
  const projectType = watch('projectType')
  const budget      = watch('budget')
  const category    = watch('category')

  useEffect(() => {
    fetch('/api/employees?limit=200')
      .then(r => r.json())
      .then(j => setManagers((j.data ?? []).filter(e => e.userId?.id).map(e => ({ id: e.userId.id, name: e.userId.name }))))
  }, [])

  useEffect(() => {
    fetch('/api/config')
      .then(r => r.json())
      .then(j => {
        const cfg = j.data ?? {}
        setVentures((cfg.ventures ?? []).filter(v => v.active !== false))
        const map = {}
        for (const [vid, services] of Object.entries(cfg.services ?? {})) {
          map[vid] = {}
          for (const svc of services) map[vid][svc.label] = svc.subcategories ?? []
        }
        setSvcMap(map)
      })
      .catch(() => toast.error('Failed to load config'))
      .finally(() => setConfigLoading(false))
  }, [])

  const selected = useMemo(() => (Array.isArray(chosen) ? chosen : []), [chosen])

  // Categories of every chosen venture (a label two ventures share is listed
  // once, with the subcategories of both).
  const catMap = useMemo(() => {
    const out = {}
    for (const vid of selected) {
      for (const [label, subs] of Object.entries(svcMap[vid] ?? {})) {
        out[label] = [...new Set([...(out[label] ?? []), ...subs])]
      }
    }
    return out
  }, [selected, svcMap])

  // When the ventures change (create or edit), drop a category / subcategory
  // that none of them offers.
  const ventureKey  = selected.join('|')
  const prevVenture = useRef(ventureKey)
  useEffect(() => {
    if (prevVenture.current === ventureKey) return
    prevVenture.current = ventureKey
    const cat = getValues('category')
    if (!cat || !Object.prototype.hasOwnProperty.call(catMap, cat)) {
      setValue('category', ''); setValue('subcategory', '')
    } else if (!(catMap[cat] ?? []).includes(getValues('subcategory'))) {
      setValue('subcategory', '')
    }
  }, [ventureKey, catMap, getValues, setValue])

  const categories    = Object.keys(catMap)
  const subcategories = category ? (catMap[category] ?? []) : []
  const budgetNum     = Number(budget) || 0

  // Click a card to add or remove its venture; the first chosen is the lead.
  function toggleVenture(id) {
    const next = selected.includes(id) ? selected.filter(v => v !== id) : [...selected, id]
    setValue('ventures', next, { shouldValidate: true })
  }
  function makeLead(id) {
    setValue('ventures', [id, ...selected.filter(v => v !== id)], { shouldValidate: true })
  }
  // A venture no longer active stays on a project that already has it.
  const ventureCards = [
    ...ventures,
    ...selected.filter(id => !ventures.some(v => v.id === id)).map(id => ({ id, label: id, description: 'Inactive' })),
  ]

  async function onSubmit(data) {
    try {
      // The team as login ids; the project manager leads it and is not listed twice.
      const body = {
        ...data,
        venture: data.ventures[0],
        teamMembers: data.teamMembers.map(m => m.id).filter(id => id !== data.projectManagerId),
      }
      // Monthly retainers have billing periods, not a deadline.
      if (body.projectType === 'MONTHLY') body.deadline = ''
      // Create: omit empty optional fields. Edit: send them as null so a
      // cleared value is actually cleared (PUT only touches fields present).
      const clear = (k) => { if (isEdit) body[k] = null; else delete body[k] }
      if (!body.description)                              clear('description')
      if (!body.subcategory)                              clear('subcategory')
      if (!body.projectManagerId)                         clear('projectManagerId')
      if (!body.startDate)                                clear('startDate')
      if (!body.deadline)                                 clear('deadline')
      if (body.budget   === '' || body.budget   == null)  delete body.budget
      if (!body.tags)                                     clear('tags')

      const url    = isEdit ? `/api/projects/${project.id}` : '/api/projects'
      const method = isEdit ? 'PUT' : 'POST'
      const res    = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const json   = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Failed')
      toast.success(isEdit ? 'Project updated' : 'Project created')
      router.push(`/admin/projects/${json.data.id}`)
    } catch (err) {
      toast.error(err.message)
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">

      {/* ── Ventures ── */}
      <SectionCard title="Ventures">
        {configLoading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Loading…
          </div>
        ) : (
          <>
            <p className="-mt-2 mb-3 text-xs text-muted-foreground">
              Choose every venture that works on this project. The lead venture sets the project code.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {ventureCards.map(v => {
                const active = selected.includes(v.id)
                const lead   = selected[0] === v.id
                return (
                  <div key={v.id} className="relative">
                    <button type="button" aria-pressed={active}
                      onClick={() => toggleVenture(v.id)}
                      className={cn(optionCard(active), 'w-full')}>
                      <div className="mb-1 flex items-center gap-2 pr-12">
                        <span className={cn('size-2 rounded-full', VENTURE_DOT[v.id] ?? VENTURE_DOT._default)} />
                        <p className="text-sm font-medium text-gray-900">{v.label}</p>
                      </div>
                      {v.description && <p className="text-xs leading-relaxed text-muted-foreground">{v.description}</p>}
                    </button>
                    {lead && (
                      <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-gray-900 px-2 py-0.5 text-[10px] font-medium text-white">
                        Lead
                      </span>
                    )}
                    {active && !lead && (
                      <button type="button" onClick={() => makeLead(v.id)}
                        className="absolute right-2 top-2.5 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground hover:bg-gray-100 hover:text-gray-900">
                        Make lead
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
            {selected.length > 1 && (
              <p className="mt-3 text-xs text-muted-foreground">
                Each invoice line names the venture that did the work, and income is split between ventures by line.
              </p>
            )}
          </>
        )}
        {errors.ventures && <p className="mt-2 text-xs text-red-600">{errors.ventures.message}</p>}
      </SectionCard>

      {/* ── Project Type ── */}
      <SectionCard title="Project type">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {[
            { value: 'FIXED',   label: 'Fixed project',    desc: 'One-time delivery with a deadline', icon: Package },
            { value: 'MONTHLY', label: 'Monthly retainer', desc: 'Recurring, billed each period',      icon: Repeat },
          ].map(({ value, label, desc, icon: Icon }) => {
            const active = projectType === value
            return (
              <button key={value} type="button"
                // The lifecycle is fixed once the project exists (the API rejects a change).
                disabled={isEdit && !active}
                title={isEdit ? 'Project type can’t be changed after creation' : undefined}
                onClick={() => {
                  if (isEdit) return
                  setValue('projectType', value, { shouldValidate: true })
                  if (value === 'MONTHLY') setValue('deadline', '')
                }}
                className={cn(optionCard(active), 'flex items-start gap-3', isEdit && !active && 'cursor-not-allowed opacity-40 hover:bg-white')}>
                <Icon className={cn('mt-0.5 size-4 shrink-0', active ? 'text-gray-900' : 'text-gray-400')} />
                <div>
                  <p className="text-sm font-medium text-gray-900">{label}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{desc}</p>
                </div>
              </button>
            )
          })}
        </div>
        {errors.projectType && <p className="mt-2 text-xs text-red-600">{errors.projectType.message}</p>}
      </SectionCard>

      {/* ── Details ── */}
      <SectionCard title="Details">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Project name" required error={errors.name?.message} className="sm:col-span-2">
            <Input {...register('name')} placeholder="e.g. Brand identity redesign" invalid={!!errors.name} />
          </Field>

          <Field label="Client" required error={errors.clientId?.message} className="sm:col-span-2">
            <ClientSearch
              value={watch('clientId') ?? ''}
              onChange={id => setValue('clientId', id, { shouldValidate: true })}
              error={undefined}
            />
          </Field>

          <Field label="Category" required error={errors.category?.message}>
            <Controller name="category" control={control} render={({ field }) => (
              <Select value={field.value} onChange={v => {
                // Subcategories belong to a category — reset on change.
                if ((v ?? '') !== field.value) setValue('subcategory', '')
                field.onChange(v ?? '')
              }}
                options={categories.map(c => ({ value: c, label: c }))}
                placeholder={selected.length ? 'Select…' : 'Choose a venture first'}
                disabled={selected.length === 0 || configLoading}
              />
            )} />
          </Field>
          <Field label="Subcategory">
            <Controller name="subcategory" control={control} render={({ field }) => (
              <Select value={field.value} onChange={v => field.onChange(v ?? '')}
                options={subcategories.map(s => ({ value: s, label: s }))}
                placeholder="Optional"
                disabled={!category || subcategories.length === 0}
              />
            )} />
          </Field>

          <Field label="Description" className="sm:col-span-2">
            <Textarea rows={3} {...register('description')} placeholder="Scope and goals…" className="resize-none" />
          </Field>
        </div>
      </SectionCard>

      {/* ── Schedule ── */}
      <SectionCard title="Schedule">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Order date">
            <div className="flex h-9 w-full items-center justify-between rounded-lg border border-input bg-gray-50 px-3 text-sm text-gray-500">
              <span>{isEdit && project.orderDate ? new Date(project.orderDate).toLocaleDateString() : 'Today'}</span>
              <span className="text-xs text-gray-400">Auto</span>
            </div>
          </Field>
          <Field label="Start date">
            <Controller name="startDate" control={control} render={({ field }) => (
              <DatePicker value={field.value || null} onChange={v => field.onChange(v ?? '')} />
            )} />
          </Field>
          <Field
            label="Deadline"
            error={errors.deadline?.message}
            hint={projectType === 'MONTHLY' ? 'N/A for retainers' : undefined}
          >
            <Controller name="deadline" control={control} render={({ field }) => (
              <DatePicker value={field.value || null} onChange={v => field.onChange(v ?? '')}
                disabled={projectType === 'MONTHLY'} />
            )} />
          </Field>
        </div>
      </SectionCard>

      {/* ── Team ── */}
      <SectionCard title="Team & classification">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Project manager">
            <Controller name="projectManagerId" control={control} render={({ field }) => (
              <Select value={field.value} onChange={v => field.onChange(v ?? '')}
                options={managers.map(m => ({ value: m.id, label: m.name }))}
                placeholder="Unassigned"
              />
            )} />
          </Field>
          <Field label="Priority">
            <Controller name="priority" control={control} render={({ field }) => (
              <Select value={field.value} onChange={v => field.onChange(v ?? 'MEDIUM')}
                options={Object.entries(PRIORITY_CONFIG).map(([v, c]) => ({ value: v, label: c.label }))}
                placeholder="Select…"
              />
            )} />
          </Field>
          <Field label="Team members" className="sm:col-span-2"
            hint="They see this project and submit their own expenses on it from My expenses.">
            <Controller name="teamMembers" control={control} render={({ field }) => (
              <TeamMembersField value={field.value ?? []} onChange={field.onChange}
                excludeIds={[watch('projectManagerId')]} />
            )} />
          </Field>
          <Field label="Tags" className="sm:col-span-2">
            <Input {...register('tags')} placeholder="e.g. design, branding" />
          </Field>
        </div>
      </SectionCard>

      {/* ── Financials ── */}
      <SectionCard title="Financials">
        <div className="space-y-4">
          <Field label="Project value (৳)" hint="Net amount the client pays, in BDT">
            <Input type="number" step="0.01" min="0"
              {...register('budget')}
              onKeyDown={e => { if (e.key === '-' || e.key === 'e') e.preventDefault() }}
              placeholder="0.00" />
          </Field>

          {budgetNum > 0 && (
            <div className="flex items-center justify-between rounded-lg bg-gray-50 px-4 py-3">
              <span className="text-sm text-muted-foreground">Project value</span>
              <span className="text-base font-semibold tabular-nums text-gray-900">
                ৳{budgetNum.toLocaleString('en-BD', { minimumFractionDigits: 2 })}
              </span>
            </div>
          )}
        </div>
      </SectionCard>

      {/* ── Footer ── */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-8 pt-2">
        <Button variant="ghost" onClick={() => router.back()}>
          <ArrowLeft /> Back
        </Button>
        <Button type="submit" loading={isSubmitting}>
          {!isSubmitting && (isEdit ? <RefreshCw /> : <Plus />)}
          {isEdit ? 'Save changes' : 'Create project'}
        </Button>
      </div>
    </form>
  )
}
