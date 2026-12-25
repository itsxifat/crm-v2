export const dynamic = 'force-dynamic'
import { Notification, PushPreference } from '@/models'
import { route, json } from '@/lib/mobile/http'
import { howToShow } from '@/lib/mobile/push'

const MAX = 5

// GET /api/mobile/push/new?after=<now of the last answer>
// For phones without Firebase, which ask now and then: what came in since, minus what the
// person turned off. The cursor is the server's clock, so a wrong phone clock misses nothing.
export const GET = route('GET /api/mobile/push/new', async ({ request, session }) => {
  const now   = new Date()
  const after = new Date(new URL(request.url).searchParams.get('after') || NaN)
  if (Number.isNaN(+after)) return json({ data: [], now })   // first time: old news is not news
  const userId = session.user.id
  const [rows, pref] = await Promise.all([
    Notification.find({ userId, isRead: false, createdAt: { $gt: after, $lte: now } }).sort({ createdAt: -1 }).limit(50).lean(),
    PushPreference.findOne({ userId }).lean(),
  ])
  const data = []
  for (const n of rows) {
    const how = howToShow(n.type, pref)
    if (how) data.push({ id: String(n._id), title: n.title, message: n.message, type: n.type, link: n.link ?? null, channel: how.silent ? 'quiet' : how.channel })
    if (data.length === MAX) break
  }
  return json({ data: data.reverse(), now })
})
