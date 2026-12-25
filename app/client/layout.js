import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import { APP_VIEW_COOKIE } from '@/lib/mobile/appView'
import ClientNav from './ClientNav'

export const metadata = {
  title: { default: 'Client Portal', template: '%s | Client Portal' },
}

export default async function ClientLayout({ children }) {
  const session = await getServerSession(authOptions)

  if (!session || session.user.role !== 'CLIENT') {
    redirect('/login')
  }

  return (
    <div className="min-h-screen bg-gray-50/50">
      {!cookies().has(APP_VIEW_COOKIE) && <ClientNav user={session.user} />}
      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>
    </div>
  )
}
