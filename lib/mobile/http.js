/** lib/mobile/http.js — shared bits of the /api/mobile routes. */
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { decode } from 'next-auth/jwt'
import { headers } from 'next/headers'
import { authOptions } from '@/lib/auth'
import connectDB from '@/lib/mongodb'
import { clientIpFromHeaders } from '@/lib/clientIp'

export const json = (body, status = 200) => NextResponse.json(body, { status })
export const fail = (error, status, extra = {}) => NextResponse.json({ error, ...extra }, { status })

export const requestIp = (request) => clientIpFromHeaders(h => request.headers.get(h), null)

/** Wrap a handler: connects, signs in, logs and maps errors. `auth: false` for public ones. */
export function route(tag, handler, { auth = true } = {}) {
  return async (request, ctx) => {
    try {
      const session = auth ? await getServerSession(authOptions) : null
      if (auth && !session) return fail('Unauthorised', 401)
      await connectDB()
      return await handler({ request, session, params: ctx?.params ?? {} })
    } catch (err) {
      console.error(`[${tag}]`, err)
      return fail('Internal server error', 500)
    }
  }
}

export async function readBody(request) {
  try {
    const b = await request.json()
    return b && typeof b === 'object' && !Array.isArray(b) ? b : null
  } catch { return null }
}

/**
 * The session behind a bearer token, for routes middleware.js does not run on (its matcher
 * skips image paths, so uploaded pictures reach their route without the cookie set).
 */
export async function bearerSession(request) {
  const auth = request.headers.get('authorization') ?? ''
  if (!auth.startsWith('Bearer ')) return null
  const claims = await decode({ token: auth.slice(7), secret: process.env.NEXTAUTH_SECRET }).catch(() => null)
  if (!claims?.mob) return null
  try {
    const token = await authOptions.callbacks.jwt({ token: claims })
    return await authOptions.callbacks.session({ session: { user: { name: token.name, email: token.email } }, token })
  } catch { return null }   // signed out, disabled or password changed
}

/** The MobileDevice id behind this request, or null when it comes from a browser. */
export async function currentDeviceId() {
  const auth = headers().get('authorization') ?? ''
  if (!auth.startsWith('Bearer ')) return null
  const claims = await decode({ token: auth.slice(7), secret: process.env.NEXTAUTH_SECRET }).catch(() => null)
  return claims?.mob ?? null
}
