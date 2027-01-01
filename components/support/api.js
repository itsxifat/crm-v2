'use client'

/** components/support/api.js — browser helpers of the ticket screens. */

import { useCallback, useEffect, useRef, useState } from 'react'

export async function call(url, { method = 'GET', body } = {}) {
  let res
  try {
    res = await fetch(url, { method, cache: 'no-store', ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) })
  } catch { throw new Error('No connection. Check your internet and try again') }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Try again'), { status: res.status })
  return data
}

/** POST a form with files; onProgress gets 0–1 while they upload. */
export function postForm(url, fields, files, onProgress, method = 'POST') {
  const form = new FormData()
  for (const [k, v] of Object.entries(fields)) if (v !== null && v !== undefined) form.append(k, v)
  for (const f of files ?? []) form.append('files', f, f.name)
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest()
    x.open(method, url)
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total) }
    x.onload = () => {
      let data = {}
      try { data = JSON.parse(x.responseText) } catch { /* not ours: a proxy's page */ }
      if (x.status >= 200 && x.status < 300) resolve(data)
      else reject(Object.assign(new Error(data.error || (x.status === 413 ? 'The files are too large to send together' : 'It was not sent. Try again')), { status: x.status }))
    }
    x.onerror = () => reject(new Error('No connection. Nothing was sent, try again'))
    x.send(form)
  })
}

/**
 * Load a URL and keep it fresh while the page is looked at.
 * @returns {{ data, error, loading, reload, setData }}
 */
export function useLive(url, { every = 0 } = {}) {
  const [state, setState] = useState({ data: null, error: null, url: null })
  const seq = useRef(0)
  const load = useCallback(async () => {
    const n = ++seq.current
    try {
      const data = await call(url)
      if (n === seq.current) setState({ data, error: null, url })
      return data
    } catch (err) {
      // A refresh that fails keeps what is on screen.
      if (n === seq.current) setState(s => (s.url === url && s.data && err.status !== 404 ? s : { data: null, error: err, url }))
      return null
    }
  }, [url])
  useEffect(() => {
    load()
    if (!every) return undefined
    const tick = () => { if (!document.hidden) load() }
    const t = setInterval(tick, every)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick) }
  }, [load, every])
  const setData = useCallback((data) => { seq.current++; setState(s => ({ ...s, data, error: null })) }, [])
  return { data: state.data, error: state.error, loading: state.url !== url, reload: load, setData }
}
