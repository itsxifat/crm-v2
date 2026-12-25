/** lib/mobile/broadcast.js — a notification a person writes and sends to many. */
import { z } from 'zod'
import { PushBroadcast } from '@/models'
import { createNotification } from '@/lib/createNotification'
import { isValidObjectId } from '@/lib/objectId'
import { pushItems } from './push'
import { audienceUserIds } from './audience'

export const broadcastSchema = z.object({
  title:   z.string().trim().min(1, 'Write a title').max(80),
  message: z.string().trim().min(1, 'Write a message').max(400),
  // A page of this CRM, opened when the notification is tapped.
  link:    z.string().trim().max(300).regex(/^\/(?![/\\])[^\\\s]*$/, 'The link must be a CRM page, like /admin/tasks').nullish().or(z.literal('')),
  audience: z.object({
    type:        z.enum(['ALL_STAFF', 'ROLES', 'DEPARTMENTS', 'USERS', 'CLIENTS', 'FREELANCERS']),
    roles:       z.array(z.enum(['SUPER_ADMIN', 'MANAGER', 'EMPLOYEE'])).max(3).default([]),
    departments: z.array(z.string().trim().min(1).max(120)).max(100).default([]),
    userIds:     z.array(z.string().refine(isValidObjectId, 'Unknown person')).max(1000).default([]),
  }),
})

export async function sendBroadcast({ title, message, link, audience }, session) {
  const userIds = await audienceUserIds(audience)
  if (!userIds.length) return { error: 'Nobody matches that audience' }
  const doc = await PushBroadcast.create({
    title, message, link: link || null, audience,
    sentById: session.user.id, sentByName: session.user.name ?? session.user.email ?? null, recipients: userIds.length,
  })
  const items = await createNotification({ userId: userIds, title, message, type: 'ANNOUNCEMENT', link: link || null, push: false })
  const result = await pushItems(items)
  doc.delivered = result.delivered
  doc.failed = result.failed
  await doc.save()
  return { broadcast: doc.toJSON(), pushReady: result.skipped !== 'NOT_CONFIGURED' }
}
