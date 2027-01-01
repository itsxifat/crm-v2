/** lib/tasks/weights.js — SERVER-ONLY: how much each part of the score counts (Setting task_score_weights). */
import { Setting } from '@/models'
import { DEFAULT_WEIGHTS, cleanWeights } from './score'

const KEY = 'task_score_weights'

export async function getWeights() {
  const s = await Setting.findOne({ key: KEY }).select('value').lean()
  try { return cleanWeights(JSON.parse(s?.value ?? '')) ?? DEFAULT_WEIGHTS } catch { return DEFAULT_WEIGHTS }
}
export const saveWeights = (weights) => Setting.updateOne({ key: KEY }, { $set: { value: JSON.stringify(weights), group: 'tasks' } }, { upsert: true })
