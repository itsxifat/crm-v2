'use client'

import { Suspense, useEffect, useRef } from 'react'
import { useSearchParams } from 'next/navigation'

const OBJECT_ID = /^[a-f0-9]{24}$/i

function Reader({ param, onOpen }) {
  const value = useSearchParams().get(param)
  const open = useRef(onOpen)
  open.current = onOpen
  useEffect(() => {
    if (value && OBJECT_ID.test(value)) open.current(value)
  }, [value])
  return null
}

/**
 * Opens one record from the address bar: `?<param>=<id>` calls onOpen(id) on
 * arrival and whenever the id changes (the universal search ⌘K links here while
 * the page may already be open). Renders nothing; carries its own Suspense
 * boundary, so the page needs none for useSearchParams.
 */
export default function DeepLink({ param, onOpen }) {
  return (
    <Suspense fallback={null}>
      <Reader param={param} onOpen={onOpen} />
    </Suspense>
  )
}

/** Drops `?<param>=` from the address once its record is closed, so the same link opens it again. */
export function clearDeepLink(param) {
  if (typeof window === 'undefined') return
  const url = new URL(window.location.href)
  if (!url.searchParams.has(param)) return
  url.searchParams.delete(param)
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`)
}
