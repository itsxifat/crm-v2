/**
 * lib/tasks/files.js — SERVER-ONLY: files on tasks, from the giver and with each hand-in.
 *
 * Kept in storage/uploads/task-files/<uuid>, a folder the general /uploads route does not
 * know: the only way to one is GET /api/work/files/<id>, which checks the task.
 */
import path from 'path'
import { UPLOAD_ROOT } from '@/lib/uploads'
import { Task } from '@/models'
import { dropFiles, readStored, storeFiles } from '@/lib/support/files'

const ROOT = path.join(UPLOAD_ROOT, 'task-files')

export const store = (files) => storeFiles(files, ROOT)
export const read  = (key) => readStored(key, ROOT)

/** Delete files for good, except those another task still has (one file, a task per person). */
export async function drop(files) {
  const keys = (files ?? []).map(f => f.key)
  if (!keys.length) return
  const used = new Set(await Task.find({ 'files.key': { $in: keys } }).distinct('files.key'))
  await dropFiles(files.filter(f => !used.has(f.key)), ROOT)
}
