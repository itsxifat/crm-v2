/**
 * lib/mobile/tokens.js — sign-in for the mobile app.
 *
 * The app holds two tokens:
 *   access  — a normal next-auth session JWT, 30 minutes, sent as `Authorization: Bearer`.
 *             middleware.js hands it to the routes as the session cookie, so every API
 *             route works for the app exactly as for the browser, same permissions included.
 *   refresh — random, 60 days from last use, stored hashed on the MobileDevice. Trading it
 *             in rotates it.
 * The JWT names its device (`mob`); lib/auth.js checks it on every request, so signing a
 * phone out works at once.
 */
import crypto from 'crypto'
import { encode } from 'next-auth/jwt'
import { authOptions, sessionUserFor } from '@/lib/auth'
import { User, MobileDevice, CompanyMembership } from '@/models'
import { isValidObjectId } from '@/lib/objectId'

export const ACCESS_TTL_S  = 30 * 60
const REFRESH_TTL_MS       = 60 * 24 * 60 * 60 * 1000

const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex')
const same   = (a, b) => !!a && !!b && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b))

/** next-auth's JWT claims for this person on this phone. */
export async function mintClaims(user, device) {
  const sessionUser = await sessionUserFor(user)
  const token = await authOptions.callbacks.jwt({
    token: { sub: sessionUser.id, name: sessionUser.name, email: sessionUser.email, picture: null },
    user:  sessionUser,
  })
  if (user.role === 'CLIENT' && device.activeClientId) {
    const member = await CompanyMembership.exists({ userId: user._id, clientId: device.activeClientId, status: 'ACTIVE' })
    if (member) token.activeClientId = String(device.activeClientId)
  }
  return {
    ...token,
    mob: String(device._id),
    // Sessions older than a password reset are refused: count from the real sign-in.
    authAt: new Date(device.signedInAt).getTime(),
    // Permissions stay out of the token (90+ of them make a 4 KB header); a zero sync time
    // has lib/auth.js read them fresh on each request, so role changes apply at once.
    permissions: null,
    roleSyncedAt: 0,
  }
}

export async function mintSessionJwt(user, device, maxAge = ACCESS_TTL_S) {
  return encode({ token: await mintClaims(user, device), secret: process.env.NEXTAUTH_SECRET, maxAge })
}

async function tokenPair(user, device, secret) {
  return {
    accessToken:     await mintSessionJwt(user, device),
    accessExpiresAt: Date.now() + ACCESS_TTL_S * 1000,
    refreshToken:    `${device._id}.${secret}`,
  }
}

const text = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)

/** A fresh sign-in on a phone (replaces an earlier sign-in of the same person there). */
export async function signInDevice(user, info = {}, ip = null) {
  const secret = crypto.randomBytes(32).toString('base64url')
  const now    = new Date()
  const installId = text(info.installId, 64) ?? crypto.randomUUID()
  const device = await MobileDevice.findOneAndUpdate(
    { userId: user._id, installId },
    {
      $set: {
        name:       text(info.name, 80),
        platform:   info.platform === 'ios' ? 'ios' : 'android',
        osVersion:  text(info.osVersion, 40),
        appVersion: text(info.appVersion, 40),
        refreshHash: sha256(secret), prevHash: null,
        signedInAt: now, lastSeenAt: now, lastIp: ip,
        expiresAt:  new Date(now.getTime() + REFRESH_TTL_MS),
        revokedAt:  null, pushToken: null, activeClientId: null,
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  )
  return { device, ...(await tokenPair(user, device, secret)) }
}

/**
 * Trade a refresh token for a new pair. Returns null when it is no longer good.
 * The previous token is accepted until the current one is used (a phone may never see the
 * reply to its refresh); anything older has been replayed, so the device is signed out.
 */
export async function refreshDevice(refreshToken, info = {}, ip = null) {
  const [id, secret] = String(refreshToken ?? '').split('.')
  if (!isValidObjectId(id) || !secret) return null
  const device = await MobileDevice.findById(id)
  if (!device || device.revokedAt || device.expiresAt < new Date()) return null

  const hash = sha256(secret)
  const isCurrent = same(hash, device.refreshHash)
  if (!isCurrent && !same(hash, device.prevHash)) {
    await revokeDevice({ _id: device._id })
    return null
  }

  const user = await User.findById(device.userId).lean()
  if (!user || !user.isActive ||
      (user.passwordChangedAt && new Date(user.passwordChangedAt) > new Date(device.signedInAt))) {
    await revokeDevice({ _id: device._id })
    return null
  }

  const next = crypto.randomBytes(32).toString('base64url')
  const now  = new Date()
  // Conditional on the hash we checked, so two refreshes at once cannot both rotate from it.
  const updated = await MobileDevice.findOneAndUpdate(
    { _id: device._id, revokedAt: null, refreshHash: device.refreshHash },
    { $set: {
      refreshHash: sha256(next), prevHash: hash,
      lastSeenAt: now, lastIp: ip, expiresAt: new Date(now.getTime() + REFRESH_TTL_MS),
      ...(text(info.appVersion, 40) && { appVersion: text(info.appVersion, 40) }),
      ...(text(info.osVersion, 40)  && { osVersion:  text(info.osVersion, 40) }),
    } },
    { new: true },
  )
  if (!updated) return { conflict: true }
  return { device: updated, user, ...(await tokenPair(user, updated, next)) }
}

/** Sign phones out. Their pushes stop too. */
export function revokeDevice(filter) {
  return MobileDevice.updateMany(
    { ...filter, revokedAt: null },
    { $set: { revokedAt: new Date(), pushToken: null, refreshHash: null, prevHash: null } },
  )
}

/** Sign out the phone holding this refresh token (current or previous). */
export async function signOutWithToken(refreshToken) {
  const [id, secret] = String(refreshToken ?? '').split('.')
  if (!isValidObjectId(id) || !secret) return
  const hash = sha256(secret)
  await revokeDevice({ _id: id, $or: [{ refreshHash: hash }, { prevHash: hash }] })
}
