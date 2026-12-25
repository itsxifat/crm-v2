import connectDB from '@/lib/mongodb'
import { Notification } from '@/models'
import { pushSoon } from '@/lib/mobile/push'

/**
 * Create a notification for one or more users: it shows under the bell in the CRM and
 * is pushed to their phones (lib/mobile/push.js).
 *
 * @param {Object|Object[]} opts
 * @param {string|string[]} opts.userId  - Recipient user ID(s)
 * @param {string}          opts.title   - Short heading
 * @param {string}          opts.message - Body text
 * @param {string}          opts.type    - e.g. 'TASK', 'INVOICE', 'PAYMENT', 'QUOTATION', 'LEAVE', 'GENERAL'
 * @param {string}          [opts.link]  - Optional link to navigate to
 * @param {boolean}         [opts.push]  - false = bell only (the caller pushes it itself)
 */
export async function createNotification({ userId, title, message, type, link = null, push = true }) {
  try {
    await connectDB()
    const userIds = Array.isArray(userId) ? userId : [userId]
    const docs = userIds
      .filter(Boolean)
      .map(uid => ({ userId: uid, title, message, type, link, isRead: false }))
    if (!docs.length) return []
    const saved = await Notification.insertMany(docs)
    const items = saved.map(n => ({ userId: n.userId, title, message, type, link, notificationId: n._id }))
    if (push) pushSoon(items)
    return items
  } catch (err) {
    // Non-critical — log but never throw
    console.error('[createNotification]', err)
    return []
  }
}
