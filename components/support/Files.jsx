'use client'

import { useRef } from 'react'
import toast from 'react-hot-toast'
import { Download, File as FileIcon, FileText, Paperclip, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { fileSize, filesProblem } from '@/lib/support/constants'

/** Add picked, pasted or dropped files to a list; what can't go is said and left out. */
export function addFiles(list, more) {
  let next = list
  for (const f of more) {
    if (next.some(x => x.name === f.name && x.size === f.size && x.lastModified === f.lastModified)) continue
    const problem = filesProblem([...next, f])
    if (problem) { toast.error(problem); continue }
    next = [...next, f]
  }
  return next
}

/** The files of a paste or drop event; [] when it holds only text. */
export const eventFiles = (e) => [...((e.clipboardData ?? e.dataTransfer)?.files ?? [])]

export function AttachButton({ onFiles, disabled, label = 'Attach files', className }) {
  const input = useRef(null)
  return (
    <>
      <input ref={input} type="file" multiple className="hidden" aria-label={label} onChange={(e) => { onFiles([...e.target.files]); e.target.value = '' }} />
      <button type="button" disabled={disabled} onClick={() => input.current?.click()}
        className={cn('inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-[13px] font-medium text-gray-600 outline-none transition-colors hover:bg-gray-100 hover:text-gray-900 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50', className)}>
        <Paperclip className="size-4" /> {label}
      </button>
    </>
  )
}

/** Files waiting to be sent. */
export function PickedFiles({ files, onRemove, disabled }) {
  if (!files.length) return null
  return (
    <ul className="flex flex-wrap gap-2">
      {files.map((f, i) => (
        <li key={`${f.name}${f.size}${i}`} className="flex max-w-full items-center gap-2 rounded-lg border border-gray-200/80 bg-gray-50 py-1 pl-2.5 pr-1 text-[13px]">
          <FileIcon className="size-3.5 shrink-0 text-gray-400" />
          <span className="truncate text-gray-900">{f.name}</span>
          <span className="shrink-0 text-xs text-gray-400">{fileSize(f.size)}</span>
          <button type="button" disabled={disabled} onClick={() => onRemove(i)} aria-label={`Remove ${f.name}`} className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-gray-400 hover:bg-gray-200/70 hover:text-gray-900"><X className="size-3.5" /></button>
        </li>
      ))}
    </ul>
  )
}


/** The files of a message: pictures shown, the rest as links. `base` is the route that serves them. */
export function SentFiles({ files, className, base = '/api/support/files' }) {
  const url = (f, save) => `${base}/${f.id}${save ? '?download=1' : ''}`
  if (!files.length) return null
  const pictures = files.filter(f => f.type.startsWith('image/')), rest = files.filter(f => !f.type.startsWith('image/'))
  return (
    <div className={cn('space-y-2', className)}>
      {pictures.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {pictures.map(f => (
            <a key={f.id} href={url(f)} target="_blank" rel="noopener noreferrer" title={`${f.name} (${fileSize(f.size)})`} className="block overflow-hidden rounded-lg border border-gray-200/80 bg-gray-50 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
              {/* eslint-disable-next-line @next/next/no-img-element -- access-checked file, not for the image optimizer */}
              <img src={url(f)} alt={f.name} loading="lazy" className="h-32 w-auto max-w-[220px] object-cover" />
            </a>
          ))}
        </div>
      )}
      {rest.map(f => {
        const opens = f.type === 'application/pdf'
        return (
          <a key={f.id} href={url(f, !opens)} {...(opens ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            className="flex w-full max-w-sm items-center gap-2.5 rounded-lg border border-gray-200/80 bg-white px-3 py-2 text-[13px] outline-none transition-colors hover:border-gray-300 focus-visible:ring-[3px] focus-visible:ring-ring/50">
            {opens ? <FileText className="size-4 shrink-0 text-gray-500" /> : <FileIcon className="size-4 shrink-0 text-gray-500" />}
            <span className="min-w-0 flex-1 truncate font-medium text-gray-900">{f.name}</span>
            <span className="shrink-0 text-xs text-gray-400">{fileSize(f.size)}</span>
            {!opens && <Download className="size-3.5 shrink-0 text-gray-400" />}
          </a>
        )
      })}
    </div>
  )
}
