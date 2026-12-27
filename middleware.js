import { getToken, decode } from 'next-auth/jwt'
import { NextResponse } from 'next/server'
import { clientIpFromHeaders } from '@/lib/clientIp'
import { phoneWsOrigins } from '@/lib/telephony/csp'

// ── Security headers applied to EVERY response ────────────────────────────────
const SECURITY_HEADERS = {
  // Block embedding in iframes (clickjacking)
  'X-Frame-Options': 'DENY',
  // Prevent MIME-type sniffing
  'X-Content-Type-Options': 'nosniff',
  // Stop browser from sending Referer header to other origins
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  // Disable access to sensitive browser APIs from this origin's scripts. The microphone
  // is this origin's only: staff call clients from the browser (components/telephony).
  'Permissions-Policy': 'camera=(), microphone=(self), geolocation=(), payment=(), usb=()',
  // XSS protection for older browsers
  'X-XSS-Protection': '1; mode=block',
  // Enable HSTS — only served over HTTPS; 1 year; include subdomains
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
  // Content Security Policy — restrict where resources can load from
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'", // Next.js needs unsafe-inline/eval in dev
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    // The browser phone's SIP WebSocket to Envo (lib/telephony/csp.js).
    ["connect-src 'self'", ...phoneWsOrigins()].join(' '),
    "frame-ancestors 'none'",
    "form-action 'self'",
    "base-uri 'self'",
  ].join('; '),
  // Prevent browsers from caching sensitive API responses
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
  'Pragma': 'no-cache',
  'Expires': '0',
}

// ── Bot / crawler / scraper user-agent blocklist ──────────────────────────────
const BOT_UA_PATTERNS = [
  /bot/i, /crawl/i, /spider/i, /scrape/i, /slurp/i, /wget/i, /curl/i,
  /python-requests/i, /python-urllib/i, /go-http-client/i, /java\//i,
  /axios/i, /libwww/i, /lwp-/i, /jakarta/i, /httrack/i, /harvest/i,
  /nutch/i, /archiver/i, /extract/i, /scan/i, /grabber/i, /fetch/i,
  /scrapy/i, /mechanize/i, /headless/i, /phantomjs/i, /selenium/i,
  /puppeteer/i, /playwright/i, /webdriver/i, /htmlunit/i,
]

function isBotUserAgent(ua) {
  if (!ua) return true  // no UA = automated
  return BOT_UA_PATTERNS.some(p => p.test(ua))
}

// ── In-process rate limiter (per IP, resets per window) ───────────────────────
// Works for single-server / PM2 deployments.
// For multi-instance / serverless, replace with Redis-backed limiter.
const _rateStore = new Map()
// General API budget. A dashboard SPA fires many calls per page load (widgets,
// lookups, session refreshes), so this must comfortably exceed normal bursts.
const API_RATE_LIMIT   = 600  // requests per window (10/sec)
const API_RATE_WINDOW  = 60 * 1000  // 1-minute window
// Brute-force budget. Applies ONLY to real sign-in attempts (credential POSTs),
// NOT to NextAuth's frequent session/csrf/providers reads. Middleware cannot tell
// success from failure, so this per-IP ceiling is kept well above a shared office
// NAT's daily logins; per-account lockout (10 failures) lives in lib/auth.js.
const LOGIN_RATE_LIMIT  = 100  // sign-in attempts per IP per window before throttling
const LOGIN_RATE_WINDOW = 15 * 60 * 1000  // 15 minutes

function checkRate(key, limit, window) {
  const now   = Date.now()
  const entry = _rateStore.get(key) ?? { count: 0, since: now }
  if (now - entry.since > window) { entry.count = 0; entry.since = now }
  entry.count++
  _rateStore.set(key, entry)

  const remaining = Math.max(0, limit - entry.count)
  const reset     = Math.ceil((entry.since + window - now) / 1000)
  return { allowed: entry.count <= limit, remaining, reset }
}

// Periodically evict stale entries to prevent memory growth
setInterval(() => {
  const cutoff = Date.now() - LOGIN_RATE_WINDOW
  for (const [key, val] of _rateStore) {
    if (val.since < cutoff) _rateStore.delete(key)
  }
}, 5 * 60 * 1000)

// ── Helpers ────────────────────────────────────────────────────────────────────
function getIP(req) {
  // Trusted-proxy hop (right-most X-Forwarded-For entry), not the client-supplied first one.
  return clientIpFromHeaders(h => req.headers.get(h), req.ip || '0.0.0.0')
}

function addSecurityHeaders(response) {
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    response.headers.set(key, value)
  }
  // Never reveal server tech stack
  response.headers.delete('x-powered-by')
  response.headers.delete('server')
  return response
}

function blockedResponse(message, status = 403) {
  const res = NextResponse.json({ error: message }, { status })
  addSecurityHeaders(res)
  return res
}

// ── Route definitions ─────────────────────────────────────────────────────────
const ROLE_ROUTES = {
  SUPER_ADMIN: ['/admin'],
  MANAGER:     ['/admin'],
  EMPLOYEE:    ['/admin'],
  FREELANCER:  ['/freelancer'],
  CLIENT:      ['/client'],
  VENDOR:      ['/vendor'],
}

const ROLE_DASHBOARDS = {
  SUPER_ADMIN: '/admin',
  MANAGER:     '/admin',
  EMPLOYEE:    '/admin',
  FREELANCER:  '/freelancer',
  CLIENT:      '/client',
  VENDOR:      '/vendor',
}

// Pages open to EVERY signed-in role: /notifications is the shared
// "view all notifications" page linked from the client/freelancer bell.
const SHARED_ROUTES = ['/notifications']

// Pages an employee may still open while onboarding is pending: their own
// profile/KYC, and the equipment issued to them (handover acknowledgement
// usually happens on day one, before onboarding is approved). That includes the
// asset-label QR resolver, which only sends the holder on to My Assets — its API
// checks custody itself (trailing slash: the resolver page only).
const ONBOARDING_OPEN_PAGES = ['/admin/profile', '/admin/my-assets', '/admin/inventory/assets/tag/']

function hasAccess(role, pathname) {
  if (SHARED_ROUTES.some(r => pathname.startsWith(r))) return true
  return (ROLE_ROUTES[role] || []).some(r => pathname.startsWith(r))
}

// ── Mobile app sessions ───────────────────────────────────────────────────────
// The Android app sends its session JWT (lib/mobile/tokens.js) as `Authorization:
// Bearer` on API calls. Routes read the session from the cookie, so a valid bearer
// token is handed on as that cookie — and replaces any cookie the phone also sent.
const SESSION_COOKIE = (process.env.NEXTAUTH_URL || '').startsWith('https://')
  ? '__Secure-next-auth.session-token'
  : 'next-auth.session-token'

async function readBearer(req) {
  const header = req.headers.get('authorization') || ''
  if (!req.nextUrl.pathname.startsWith('/api/') || !header.startsWith('Bearer ')) return null
  const jwt   = header.slice(7).trim()
  const token = await decode({ token: jwt, secret: process.env.NEXTAUTH_SECRET }).catch(() => null)
  // Only tokens issued to a phone: a browser session is not accepted this way.
  if (!token?.mob) return { token: null, headers: null }
  const headers = new Headers(req.headers)
  headers.set('cookie', `${SESSION_COOKIE}=${jwt}`)
  return { token, headers }
}

// ── Main middleware ───────────────────────────────────────────────────────────
export default async function middleware(req) {
    const { pathname } = req.nextUrl
    const bearer       = await readBearer(req)
    const token        = bearer ? bearer.token : await getToken({ req, secret: process.env.NEXTAUTH_SECRET })
    const ip           = getIP(req)
    const ua           = req.headers.get('user-agent') || ''

    // Scheduler calls to /api/cron/* carry x-cron-secret and no session; the
    // route handler verifies the secret itself (constant-time), so skip the
    // bot-UA block and the session requirement for them.
    const isCronCall = pathname.startsWith('/api/cron/') && !!req.headers.get('x-cron-secret')
    // Enfinito Pay / encloud webhooks are server-to-server calls with any (or no)
    // user agent; the route verifies their HMAC signature itself.
    const isWebhook = pathname.startsWith('/api/webhooks/')

    // ── 1. Block bots and headless browsers on ALL routes ──────────────────
    if (!isCronCall && !isWebhook && isBotUserAgent(ua)) {
      return blockedResponse('Automated access is not permitted.', 403)
    }

    // ── 2. API route security ───────────────────────────────────────────────
    if (pathname.startsWith('/api/')) {
      // CORS — only same-origin requests accepted on API routes
      const origin = req.headers.get('origin')
      const host   = req.headers.get('host')
      if (origin) {
        try {
          const originHost = new URL(origin).host
          if (originHost !== host) {
            return blockedResponse('Cross-origin requests are not permitted.', 403)
          }
        } catch {
          return blockedResponse('Invalid origin.', 403)
        }
      }

      // Rate limit — the strict brute-force budget applies ONLY to real sign-in
      // attempts (the credential POST). NextAuth's session/csrf/providers reads
      // are frequent and benign, so they ride the general API budget instead —
      // otherwise normal panel usage (useSession polling, session update()) trips
      // the limit and locks customers out before they do anything suspicious.
      const isLoginAttempt =
        req.method === 'POST' &&
        (pathname.startsWith('/api/auth/callback/credentials') ||
         pathname.startsWith('/api/auth/signin') ||
         pathname.startsWith('/api/mobile/auth/login'))
      // A signed-in phone has a budget of its own: mobile networks put many phones
      // behind one address.
      const rlKey     = isLoginAttempt ? `login:${ip}` : bearer?.token ? `api:mob:${token.mob}` : `api:${ip}`
      const rlLimit   = isLoginAttempt ? LOGIN_RATE_LIMIT  : API_RATE_LIMIT
      const rlWindow  = isLoginAttempt ? LOGIN_RATE_WINDOW : API_RATE_WINDOW
      const rl        = checkRate(rlKey, rlLimit, rlWindow)

      if (!rl.allowed) {
        const res = blockedResponse('Too many requests. Please slow down.', 429)
        res.headers.set('Retry-After',        String(rl.reset))
        res.headers.set('X-RateLimit-Limit',  String(rlLimit))
        res.headers.set('X-RateLimit-Remaining', '0')
        res.headers.set('X-RateLimit-Reset',  String(rl.reset))
        return res
      }
    }

    // ── 3a. Public API routes (no auth, no redirect) ─────────────────────────
    // /api/pay/<token> — a customer's payment link (token-validated by the route).
    // /api/doc/<token> — an invoice / quotation opened from a WhatsApp message (token-validated).
    // /api/my-details/<token> — someone filling in their own missing details (token-validated).
    // /api/mobile/auth/ — the app signing in and refreshing (credential / token checked there).
    const publicApiRoutes = ['/api/gain', '/api/auth/', '/api/mobile/auth/', '/api/account-recovery', '/api/freelancers/invite/', '/api/pay/', '/api/doc/', '/api/my-details/', '/api/webhooks/']
    // New-hire onboarding: GET/PATCH /api/onboarding/<token> and the upload
    // endpoint validate the onboarding token themselves. The HR-only list/create
    // (/api/onboarding) and /api/onboarding/<token>/approve are NOT public.
    const isPublicOnboardingApi =
      pathname === '/api/onboarding/upload' || /^\/api\/onboarding\/[^/]+\/?$/.test(pathname)
    if (isCronCall || isPublicOnboardingApi || publicApiRoutes.some(r => pathname.startsWith(r))) {
      return addSecurityHeaders(NextResponse.next())
    }

    // ── 3a'. Public onboarding page — opened by a new hire with no account.
    // Token-validated by its API; never redirect, even for signed-in users.
    if (pathname.startsWith('/onboarding/')) {
      return addSecurityHeaders(NextResponse.next())
    }

    // ── 3a''. Public payment page — a customer paying an invoice from a link.
    // Token-validated by its API; never redirect, even for signed-in users.
    if (pathname.startsWith('/pay/')) {
      return addSecurityHeaders(NextResponse.next())
    }

    // ── 3a'''. Public document page — an invoice / quotation a client opens from a
    // WhatsApp message. Token-validated by its API; never redirect.
    if (pathname.startsWith('/doc/')) {
      return addSecurityHeaders(NextResponse.next())
    }

    // ── 3a''''. Public details page — an employee, freelancer or agency filling in their
    // own details from a WhatsApp message. Token-validated by its API; never redirect.
    if (pathname.startsWith('/my-details/')) {
      return addSecurityHeaders(NextResponse.next())
    }

    // ── 3b. Public page routes ───────────────────────────────────────────────
    const publicRoutes = ['/login', '/register', '/forgot-password', '/reset-password', '/activate', '/freelancer/invite']
    if (publicRoutes.some(r => pathname.startsWith(r))) {
      if (token) {
        const dashboard = ROLE_DASHBOARDS[token.role] || '/admin'
        return addSecurityHeaders(NextResponse.redirect(new URL(dashboard, req.url)))
      }
      // The freelancer invite page lives under app/freelancer/layout.js, which
      // otherwise redirects session-less visitors to /login. Flag the request
      // (overwriting any client-sent value) so that layout renders it bare.
      if (pathname.startsWith('/freelancer/invite')) {
        const headers = new Headers(req.headers)
        headers.set('x-freelancer-invite', '1')
        return addSecurityHeaders(NextResponse.next({ request: { headers } }))
      }
      return addSecurityHeaders(NextResponse.next())
    }

    // ── 4. Require authentication ────────────────────────────────────────────
    if (!token) {
      // The app needs a status it can act on, not a redirect to a web page.
      if (bearer) return blockedResponse('Unauthorised', 401)
      const loginUrl = new URL('/login', req.url)
      loginUrl.searchParams.set('callbackUrl', pathname)
      return addSecurityHeaders(NextResponse.redirect(loginUrl))
    }

    const role = token.role

    if (bearer) return addSecurityHeaders(NextResponse.next({ request: { headers: bearer.headers } }))

    // Uploaded files (e.g. PDFs — images skip middleware via the matcher) are
    // served by an auth-checking route handler; don't bounce them through the
    // onboarding / KYC / company gates below, which only make sense for pages.
    if (pathname.startsWith('/uploads/')) {
      // Allow same-origin embedding so the in-app PDF viewer (<embed>) can show
      // uploaded files; cross-origin framing stays blocked.
      const res = addSecurityHeaders(NextResponse.next())
      res.headers.set('X-Frame-Options', 'SAMEORIGIN')
      res.headers.set('Content-Security-Policy',
        SECURITY_HEADERS['Content-Security-Policy'].replace("frame-ancestors 'none'", "frame-ancestors 'self'"))
      return res
    }

    // ── 5. Employee onboarding gate ──────────────────────────────────────────
    // Only applies when employee onboarding (profile + KYC) is REQUIRED by config
    // and this employee hasn't been approved yet. `needsOnboarding` is computed in
    // the JWT (auth.js) from the live config, so turning the requirement off frees
    // employees immediately, and turning it on later re-gates anyone unapproved.
    // Excludes /api/ — otherwise the employee's own profile page can't load/save
    // (its GET/PUT /api/employee/profile and POST /api/upload calls would be
    // redirected to the HTML page). API routes enforce their own auth.
    if (role === 'EMPLOYEE' && token.needsOnboarding && !pathname.startsWith('/api/')) {
      if (!ONBOARDING_OPEN_PAGES.some(p => pathname.startsWith(p))) {
        return addSecurityHeaders(NextResponse.redirect(new URL('/admin/profile', req.url)))
      }
      return addSecurityHeaders(NextResponse.next())
    }

    // ── 5a. Freelancer / Agency KYC gate (page routes only) ──────────────────────
    // Same shape as the employee gate. `needsVerification` is config-driven
    // (verification.freelancer) and clears on admin approval. Excludes /api/ so the
    // freelancer's own KYC form can load/upload/submit.
    if (role === 'FREELANCER' && token.needsVerification && !pathname.startsWith('/api/')) {
      if (!pathname.startsWith('/freelancer/verification')) {
        return addSecurityHeaders(NextResponse.redirect(new URL('/freelancer/verification', req.url)))
      }
      return addSecurityHeaders(NextResponse.next())
    }

    // ── 5b. Client gates (page routes only): forced password change, then company selection
    if (role === 'CLIENT' && !pathname.startsWith('/api/')) {
      if (token.mustChangePassword) {
        // First-time set only — a just-activated client has no current password,
        // so send them to the dedicated set-password page (never the change form).
        if (!pathname.startsWith('/client/set-password')) {
          return addSecurityHeaders(NextResponse.redirect(new URL('/client/set-password', req.url)))
        }
      } else if (!token.activeClientId) {
        // Force the company chooser ONLY when there's an actual choice to make
        // (member of 2+ companies). A client with zero companies is a valid
        // individual who can still use the panel, so we never trap them on the
        // chooser dead-end. companyCount is undefined on sessions issued before it
        // existed — treat that as "force" (safe); the next token re-sync fills it in.
        const count      = token.companyCount
        const mustChoose = count === undefined ? true : count >= 2
        if (mustChoose && !pathname.startsWith('/client/select-company')) {
          return addSecurityHeaders(NextResponse.redirect(new URL('/client/select-company', req.url)))
        }
      }
    }

    // ── 6. Role-based access (page routes only — API routes handle their own auth)
    if (!pathname.startsWith('/api/') && !hasAccess(role, pathname)) {
      const dashboard = ROLE_DASHBOARDS[role] || '/admin'
      return addSecurityHeaders(NextResponse.redirect(new URL(dashboard, req.url)))
    }

    return addSecurityHeaders(NextResponse.next())
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|css|js|woff2)|public).*)',
  ],
}
