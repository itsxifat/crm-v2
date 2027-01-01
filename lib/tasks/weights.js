/**
 * lib/tasks/weights.js — SERVER-ONLY: the two choices behind the score.
 *   task_score_weights   how much each part counts
 *   task_score_from      'YYYY-MM-DD': only work given on or after this day is scored
 */
import { Setting } from '@/models'
import { parseDhakaDay } from '@/lib/dhakaTime'
import { DEFAULT_WEIGHTS, cleanWeights } from './score'

const WEIGHTS = 'task_score_weights', FROM = 'task_score_from'

/** { weights, from: 'YYYY-MM-DD' | null, start: Date | null } */
export async function getRules() {
  const rows = new Map((await Setting.find({ key: { $in: [WEIGHTS, FROM] } }).select('key value').lean()).map(s => [s.key, s.value]))
  let weights = null
  try { weights = cleanWeights(JSON.parse(rows.get(WEIGHTS) ?? '')) } catch { /* not set */ }
  const day = parseDhakaDay(rows.get(FROM))
  return { weights: weights ?? DEFAULT_WEIGHTS, from: day ? rows.get(FROM) : null, start: day?.start ?? null }
}

const save = (key, value) => Setting.updateOne({ key }, { $set: { value, group: 'tasks' } }, { upsert: true })
export const saveWeights = (weights) => save(WEIGHTS, JSON.stringify(weights))
/** `day` null counts everything again. */
export const saveFrom = (day) => (day ? save(FROM, day) : Setting.deleteOne({ key: FROM }))
