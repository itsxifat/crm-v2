'use client'
/** components/tasks/api.js — browser helpers of the task screens. */
import { call, postForm } from '@/components/support/api'

export { call, useLive } from '@/components/support/api'

/** Send JSON, with files when there are any (then as a form, with upload progress). */
export function send(url, method, body, files, onProgress) {
  if (!files?.length) return call(url, { method, body })
  return postForm(url, { data: JSON.stringify(body) }, files, onProgress, method)
}
