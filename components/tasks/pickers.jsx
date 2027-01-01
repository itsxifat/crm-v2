'use client'

import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { Check, ChevronDown, Loader2, Search, X } from 'lucide-react'
import Avatar from '@/components/ui/Avatar'
import { Input } from '@/components/ui/Input'
import { cn } from '@/lib/utils'
import { call } from './api'

/** Fetch `url(q)` while typing; the newest answer wins. null while nothing has arrived. */
function useSearch(url, q, on = true) {
  const [found, setFound] = useState(null)
  const seq = useRef(0), make = useRef(url)
  make.current = url
  useEffect(() => {
    if (!on) return undefined
    const n = ++seq.current
    const t = setTimeout(async () => {
      try { const { data } = await call(make.current(q)); if (n === seq.current) setFound(data) } catch (err) { if (n === seq.current) { setFound([]); toast.error(err.message) } }
    }, q ? 220 : 0)
    return () => clearTimeout(t)
  }, [q, on])
  return found
}

const plate = (p) => [p.onProject && 'on this project', p.open ? `${p.open} open` : 'nothing open', p.late && `${p.late} late`, p.away && 'on leave today'].filter(Boolean).join(', ')

/** Pick one or several employees, seeing what each already has to do. */
export function PeoplePick({ value, onChange, projectId, single = false }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(true)
  const found = useSearch((s) => `/api/work/people?${new URLSearchParams({ search: s, ...(projectId ? { projectId } : {}) })}`, `${q}`, true)
  const toggle = (p) => { onChange(value.some(x => x.id === p.id) ? value.filter(x => x.id !== p.id) : single ? [p] : [...value, p]); if (single) setOpen(false) }

  if (single && value.length && !open) return (
    <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center gap-2.5 rounded-lg border border-input bg-white px-3 py-2 text-left shadow-xs outline-none hover:border-gray-300 focus-visible:ring-[3px] focus-visible:ring-ring/30">
      <Avatar name={value[0].name} src={value[0].avatar} size="xs" /><span className="min-w-0 flex-1 truncate text-sm text-gray-900">{value[0].name}</span><span className="text-[13px] text-muted-foreground">Change</span>
    </button>
  )
  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-gray-400" />
        <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Name, department or role" className="pl-9" aria-label="Search employees" />
        {found === null && <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-gray-400" />}
      </div>
      <div className="mt-2 max-h-52 min-h-[6rem] overflow-y-auto rounded-lg border border-gray-200/80 p-1" role="listbox" aria-multiselectable={!single} aria-label="Employees">
        {found?.length === 0 && <p className="px-4 py-8 text-center text-sm text-muted-foreground">{q ? `Nobody matches "${q}"` : 'There are no employees yet'}</p>}
        {found?.map(p => {
          const on = value.some(x => x.id === p.id)
          return (
            <button key={p.id} type="button" role="option" aria-selected={on} disabled={!p.ready} onClick={() => toggle(p)}
              className={cn('flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors', p.ready ? 'hover:bg-gray-100' : 'cursor-not-allowed opacity-50', on && 'bg-gray-100')}>
              <Avatar name={p.name} src={p.avatar} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-gray-900">{p.name}{p.me && <span className="font-normal text-gray-400"> (you)</span>}</span>
                <span className="block truncate text-xs text-muted-foreground">{p.ready ? p.sub || 'Employee' : 'Has no access to Tasks'}</span>
              </span>
              {p.ready && <span className={cn('shrink-0 text-right text-xs', p.late || p.away ? 'text-orange-700' : 'text-muted-foreground')}>{plate(p)}</span>}
              <span className={cn('flex size-5 shrink-0 items-center justify-center border', single ? 'rounded-full' : 'rounded-md', on ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-300')}>{on && <Check className="size-3.5" />}</span>
            </button>
          )
        })}
      </div>
      {!single && value.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {value.map(p => <span key={p.id} className="inline-flex items-center gap-1 rounded-full bg-gray-100 py-1 pl-2.5 pr-1 text-[13px] text-gray-900">{p.name}<button type="button" onClick={() => toggle(p)} aria-label={`Leave out ${p.name}`} className="inline-flex size-5 items-center justify-center rounded-full text-gray-500 hover:bg-gray-200"><X className="size-3" /></button></span>)}
        </div>
      )}
    </div>
  )
}

/** One record found by typing. `row(item)` → { id, name, sub }. */
export function SearchPick({ value, onChange, url, row, placeholder, empty = 'Nothing found', label, clearable = true }) {
  const [open, setOpen] = useState(false), [q, setQ] = useState('')
  const box = useRef(null)
  const found = useSearch(url, q, open)?.map(row)
  useEffect(() => {
    if (!open) return undefined
    const away = (e) => { if (!box.current?.contains(e.target)) setOpen(false) }
    window.addEventListener('mousedown', away)
    return () => window.removeEventListener('mousedown', away)
  }, [open])
  const choose = (v) => { onChange(v); setOpen(false); setQ('') }
  return (
    <div ref={box} onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false) } }}>
      <div className="flex h-9 items-center rounded-lg border border-input bg-white shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/30">
        <button type="button" onClick={() => setOpen(o => !o)} aria-label={label} aria-expanded={open} className="flex h-full min-w-0 flex-1 items-center justify-between gap-2 px-3 text-left text-sm outline-none">
          <span className={cn('truncate', value ? 'text-gray-900' : 'text-gray-400')}>{value ? value.name : placeholder}{value?.sub && <span className="text-gray-400"> · {value.sub}</span>}</span>
          {!(value && clearable) && <ChevronDown className="size-4 shrink-0 text-gray-400" />}
        </button>
        {value && clearable && <button type="button" onClick={() => onChange(null)} aria-label="Clear" className="mr-1 inline-flex size-7 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-900"><X className="size-4" /></button>}
      </div>
      {open && (
        <div className="mt-1.5 overflow-hidden rounded-lg border border-gray-200/80 bg-white">
          <div className="flex items-center gap-2 border-b border-gray-100 px-3 py-2">
            <Search className="size-4 text-gray-400" />
            <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Type to search" aria-label={`Search ${label ?? ''}`} className="flex-1 border-0 bg-transparent p-0 text-sm outline-none focus:ring-0" />
            {!found && <Loader2 className="size-4 animate-spin text-gray-400" />}
          </div>
          <div className="max-h-48 overflow-y-auto p-1">
            {found?.length === 0 && <p className="px-3 py-5 text-center text-sm text-muted-foreground">{empty}</p>}
            {found?.map(r => <button key={r.id} type="button" onClick={() => choose(r)} className="flex w-full items-baseline justify-between gap-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-gray-100"><span className="min-w-0 truncate text-gray-900">{r.name}</span>{r.sub && <span className="shrink-0 text-xs text-muted-foreground">{r.sub}</span>}</button>)}
          </div>
        </div>
      )}
    </div>
  )
}

export const ProjectPick = (p) => <SearchPick {...p} label="Project" placeholder="None, a general task" empty="No project found" url={(q) => `/api/projects?${new URLSearchParams({ search: q, limit: '30' })}`} row={(r) => ({ id: r.id, name: r.name, sub: r.projectCode })} />
export const CheckerPick = (p) => <SearchPick {...p} label="Who checks it" placeholder="You" empty="Nobody found" url={(q) => `/api/work/people?${new URLSearchParams({ for: 'check', search: q })}`} row={(r) => ({ id: r.userId, name: r.name })} />
