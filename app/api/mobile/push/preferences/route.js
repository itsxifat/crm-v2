export const dynamic = 'force-dynamic'
import { z } from 'zod'
import { PushPreference } from '@/models'
import { route, json, fail, readBody } from '@/lib/mobile/http'
import { PUSH_CATEGORIES, CATEGORY_KEYS, isTimeOfDay } from '@/lib/mobile/categories'

const schema = z.object({
  muted:        z.array(z.enum(CATEGORY_KEYS)).max(CATEGORY_KEYS.length),
  quietEnabled: z.boolean(),
  quietFrom:    z.string().refine(isTimeOfDay),
  quietTo:      z.string().refine(isTimeOfDay),
  morningBrief: z.boolean(),
}).partial().strict()

const shape = (p) => ({
  categories:   PUSH_CATEGORIES.map(({ key, label }) => ({ key, label, on: !p?.muted?.includes(key) })),
  muted:        p?.muted ?? [],
  quietEnabled: p?.quietEnabled ?? false,
  quietFrom:    p?.quietFrom ?? '22:00',
  quietTo:      p?.quietTo ?? '08:00',
  morningBrief: p?.morningBrief ?? true,
})

// GET / PUT /api/mobile/push/preferences — what this person wants on their phone.
export const GET = route('GET /api/mobile/push/preferences', async ({ session }) =>
  json({ data: shape(await PushPreference.findOne({ userId: session.user.id }).lean()) }))

export const PUT = route('PUT /api/mobile/push/preferences', async ({ request, session }) => {
  const parsed = schema.safeParse(await readBody(request))
  if (!parsed.success) return fail('Some choices are not valid', 422)
  const saved = await PushPreference.findOneAndUpdate(
    { userId: session.user.id }, { $set: parsed.data }, { upsert: true, new: true, setDefaultsOnInsert: true },
  ).lean()
  return json({ data: shape(saved) })
})
